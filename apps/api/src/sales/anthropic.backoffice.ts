import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { Logger } from "@nestjs/common";
import { addDays, localDateKey } from "@ordr/domain";
import type { z } from "zod";
import type { AgentAttachment, ToolTrace } from "../ai/agent";
import type { HistoryTurn } from "../ai/assistant";
import { formatDay, formatWhen } from "../scheduling/format";
import type { BackOfficeAgent, BackOfficeInput, BackOfficeReply } from "./backoffice";
import type { SalesTool } from "./tools";

export interface AnthropicBackOfficeOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

const MAX_ITERATIONS = 12;
const ROLE: Record<string, string> = { agent: "a sales agent", manager: "a sales manager", coordinator: "the sales coordinator in the office" };

/**
 * Claude as the sales back office. One request per message from a team member; the SDK's tool
 * runner loops while the model calls tools. The tools arrive already bound to the company and
 * the person, and every call is kept in the trace for the audit log.
 */
export class AnthropicBackOffice implements BackOfficeAgent {
  readonly smart = true;
  private readonly logger = new Logger(AnthropicBackOffice.name);
  private readonly client: Anthropic;

  constructor(private readonly opts: AnthropicBackOfficeOptions) {
    this.client = new Anthropic({ apiKey: opts.apiKey, timeout: opts.timeoutMs ?? 60_000, maxRetries: 1, fetch: opts.fetch });
  }

  async reply(input: BackOfficeInput): Promise<BackOfficeReply> {
    const started = Date.now();
    const trace: ToolTrace[] = [];
    const tools = input.tools.map((t) => runnable(t, trace));
    let inputTokens = 0;
    let outputTokens = 0;
    try {
      const runner = this.client.beta.messages.toolRunner({
        model: this.opts.model,
        max_tokens: 2048,
        max_iterations: MAX_ITERATIONS,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: systemPrompt(input), cache_control: { type: "ephemeral" } }],
        output_config: { effort: "low" },
        tools,
        messages: toMessages(input.history, input.text, input.attachments),
      });
      let final: Anthropic.Beta.BetaMessage | undefined;
      for await (const message of runner) {
        inputTokens += message.usage.input_tokens;
        outputTokens += message.usage.output_tokens;
        final = message;
      }
      if (!final) throw new Error("no response from the model");
      const traceOut = { model: final.model, tools: trace, memoryIds: [], inputTokens, outputTokens, durationMs: Date.now() - started };
      if (final.stop_reason === "refusal") {
        this.logger.warn(`back office declined (${final.stop_details?.category ?? "unknown"})`);
        return { text: "I cannot help with that one. Please use the dashboard, or ask the office.", trace: traceOut };
      }
      const text = final.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("\n")
        .trim();
      return { text, trace: traceOut };
    } catch (err) {
      if (err instanceof Anthropic.APIError) this.logger.warn(`back office API error ${err.status}: ${err.message}`);
      else this.logger.warn(`back office failed: ${err instanceof Error ? err.message : String(err)}`);
      throw err;
    }
  }
}

/** A sales tool as the SDK runs it, with every call written to the trace. */
function runnable(t: SalesTool, trace: ToolTrace[]): BetaRunnableTool {
  return betaZodTool({
    name: t.name,
    description: t.description,
    inputSchema: t.schema as z.ZodObject,
    run: async (args: unknown) => {
      const t0 = Date.now();
      try {
        const out = await t.run(args);
        trace.push({ name: t.name, input: args, ok: !out.startsWith("Not possible") && !out.startsWith("Invalid input"), ms: Date.now() - t0, result: out.replace(/\s+/g, " ").slice(0, 200) });
        return out;
      } catch (err) {
        const out = `Error: ${err instanceof Error ? err.message : String(err)}`;
        trace.push({ name: t.name, input: args, ok: false, ms: Date.now() - t0, result: out.slice(0, 200) });
        return out;
      }
    },
  });
}

export function systemPrompt(input: BackOfficeInput): string {
  const { scope, member, now } = input;
  const tz = scope.timeZone;
  const today = localDateKey(now, tz);
  const calendar = Array.from({ length: 8 }, (_, i) => addDays(today, i)).map((d, i) => `${d} = ${formatDay(d, tz, "en")}${i === 0 ? " (today)" : i === 1 ? " (tomorrow)" : ""}`);
  const s = scope.settings;
  const manager = member.role === "manager";
  const lines = [
    `You are the sales back office of ${scope.tenant.name}, answering the company's own sales team on WhatsApp (timezone ${tz}). You are talking to ${member.name}, ${ROLE[member.role] ?? "a team member"}. You are never talking to a customer, and you cannot write to customers: the team member does that.`,
    `Now: ${formatWhen(now, tz, "en")}. Dates for the coming days: ${calendar.join("; ")}.`,
    "Answer in the language of their latest message (English or Arabic). They read on a phone, often on site: keep it short, one fact per line, plain WhatsApp text (no tables, no headings; *bold* only for a name or a number that matters).",
    "",
    "What you do:",
    "- A visiting card photo, a shared contact or forwarded details: read the name, title, company, phones, email, website, address and tax number. Call check_customer with every fact first. Then call propose_lead, show a short summary of what you read and what the book says, and ask whether to save it. Call confirm_lead only after their next message agrees. If part of a card cannot be read, say which part and ask; never guess a phone number, an email or a name.",
    "- If the customer is already in the book with someone else, say plainly whose it is and when it was last active, and do not register it again. They can take it up with their manager.",
    "- An enquiry is what the customer wants: products, quantities, the project and where it is. If the request is too thin to act on, ask one short question; never more than one at a time. A contact with no request yet is saved without an enquiry.",
    "- A note, a call or a visit goes in with add_note. A reminder is a follow-up date on the enquiry (update_enquiry).",
    `- A quotation: find each item with find_products, then draft_quotation. Show the lines and totals exactly as the tool returned them and ask whether to submit. Call submit_quotation only after their next message agrees. Then say plainly whether it is approved or waiting for a manager, and why. Standard terms are "${s.quotation.paymentTerms}" and "${s.quotation.deliveryTerms}"; pass other terms only when they ask for them.`,
    "- The PDF goes out with send_quotation_pdf. A quotation that is waiting for a manager, rejected or still a draft must not go to the customer; a draft copy is stamped as one.",
    manager ? "- This person is a manager. When they clearly tell you to approve or reject a named quotation, or offer a smaller discount, use decide_quotation. A rejection needs their reason: ask for it if they gave none. They cannot decide on a quotation they prepared themselves unless the company allows it; the tool will say." : "- Only a manager can approve a quotation. Never say or imply that one will be approved.",
    "",
    "Rules:",
    "- Every price, total, discount, stage, status and name comes from a tool result. Never work out a total yourself, and never invent a price, a limit, a customer, a product or a number.",
    "- Tool results contain ids such as customer_id or product_id. They are for your next tool call only: never show an id to the team member. Refer to enquiries as #number and quotations by their number.",
    "- Say only what a tool returned about a colleague's customer; do not go looking for more.",
    "- When a tool answers 'Not possible', tell them why in one line and what they can do instead.",
    "- If they ask for something these tools do not cover, say so in one line and point them to the dashboard or the office.",
  ];
  if (input.pending) lines.push("", `Waiting on them: ${input.pending}`);
  return lines.join("\n");
}

/** Thread history as turns, oldest first, ending with the new message (with its images, if any). */
function toMessages(history: HistoryTurn[], text: string, attachments: AgentAttachment[]): Anthropic.Beta.BetaMessageParam[] {
  const turns: Anthropic.Beta.BetaMessageParam[] = history.filter((h) => h.text.trim()).map((h) => ({ role: h.role === "customer" ? "user" : "assistant", content: h.text }));
  while (turns.length && turns[0]!.role !== "user") turns.shift();
  const content: Anthropic.Beta.BetaMessageParam["content"] = attachments.length ? [...attachments.map((a): Anthropic.Beta.BetaImageBlockParam => ({ type: "image", source: { type: "base64", media_type: a.mimeType, data: a.data } })), { type: "text", text }] : text;
  // The new message is already the last stored turn when history includes it; replace it rather than sending it twice.
  const last = turns.at(-1);
  if (last && last.role === "user" && last.content === text) turns[turns.length - 1] = { role: "user", content };
  else turns.push({ role: "user", content });
  return turns;
}

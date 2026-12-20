import type { AgentAttachment, AgentTrace, ToolTrace } from "../ai/agent";
import type { HistoryTurn } from "../ai/assistant";
import type { SalesScope } from "./sales.service";
import type { SalesTool } from "./tools";
import type { SalesMember } from "./types";

/**
 * The back-office assistant: it answers the company's own sales team, not customers. It reads
 * what a team member sends (a card photo, a voice note as text, a forwarded contact) and acts
 * only through the tools it is given, which are already bound to that company and that person.
 */
export interface BackOfficeInput {
  scope: SalesScope;
  member: SalesMember;
  /** The message as text: typed words, a transcript, or a note such as "[sent an image]". */
  text: string;
  /** Images that came with the message, ready for the model. */
  attachments: AgentAttachment[];
  history: HistoryTurn[];
  now: Date;
  tools: SalesTool[];
  /** Something the person still owes an answer to, e.g. the reason for a rejection they started with a button. */
  pending?: string;
}

export interface BackOfficeReply {
  text: string;
  trace?: AgentTrace;
}

export interface BackOfficeAgent {
  /** True when a language model reads the messages; false for the fixed commands. */
  readonly smart: boolean;
  reply(input: BackOfficeInput): Promise<BackOfficeReply>;
}

const HELP = [
  "I can help with these when you send the word:",
  "• *due*: your follow-ups for today",
  "• *enquiries*: your open enquiries",
  "• *quotations*: your quotations",
  "• *find* and a name: look a customer up, e.g. find Alfa Contracting",
  "• *waiting*: quotations waiting for your approval (managers)",
  "Reading visiting cards and preparing quotations in chat needs the assistant, which is not switched on for this number yet. Use the dashboard for those.",
].join("\n");

/**
 * Without a language model the desk still answers a handful of fixed words, so the team can
 * look things up and managers can approve with the buttons.
 */
export class BasicBackOffice implements BackOfficeAgent {
  readonly smart = false;

  async reply(input: BackOfficeInput): Promise<BackOfficeReply> {
    const started = Date.now();
    const words = input.text.trim().toLowerCase();
    const trace: ToolTrace[] = [];
    const call = async (name: string, args: unknown): Promise<string> => {
      const tool = input.tools.find((t) => t.name === name);
      if (!tool) return "That is not available for your role.";
      const t0 = Date.now();
      const out = await tool.run(args);
      trace.push({ name, input: args, ok: !out.startsWith("Not possible"), ms: Date.now() - t0 });
      return out;
    };
    let text: string;
    if (/^(due|today|follow[- ]?ups?)\b/.test(words)) text = await call("follow_ups", {});
    else if (/^enquir/.test(words)) text = await call("list_enquiries", {});
    else if (/^quot/.test(words)) text = await call("list_quotations", {});
    else if (/^(waiting|approvals?)\b/.test(words)) text = await call("list_quotations", { waiting_for_me: true });
    else if (/^(find|check|search)\s+\S/.test(words)) {
      const name = input.text.trim().replace(/^\S+\s+/, "");
      text = (await call("check_customer", { company: name })).replace(/\s*\(customer_id [^)]+\)/g, "").replace(/\nTell the team member.*$/s, "");
    } else text = HELP;
    return { text: text.replace(/\s*\((?:customer|product|contact|draft)_id [^)]+\)/g, ""), trace: { model: "none", tools: trace, memoryIds: [], inputTokens: 0, outputTokens: 0, durationMs: Date.now() - started } };
  }
}

import { Inject, Injectable, Logger } from "@nestjs/common";
import { type InboundContent, type OutboundMessage, text } from "@ordr/whatsapp";
import type { AgentAttachment } from "../ai/agent";
import type { HistoryTurn } from "../ai/assistant";
import { textOf } from "../conversation/inbound-text";
import { agentTextOf } from "../conversation/preview";
import type { AgentRunRepository, CatalogRepository, ConversationRepository, DedupeStore, TenantContext } from "../ports";
import { businessProfile } from "../tenant-profile";
import { TOKENS } from "../tokens";
import type { BackOfficeAgent } from "./backoffice";
import { SalesNotifier } from "./notifier";
import { APPROVAL_BUTTON, QuotationService } from "./quotation.service";
import { managerCanDecide, mayDecide } from "./quote";
import { type SalesScope, SalesService } from "./sales.service";
import { salesTools, type SalesToolContext } from "./tools";
import { SalesError, type SalesMember } from "./types";

const HISTORY_TURNS = 24;
/** A stranger gets the "this number is for the team" reply at most this often. */
const STRANGER_REPLY_SECONDS = 6 * 60 * 60;
/** How long a tapped Reject or Change waits for its reason or figure. */
const PENDING_DECISION_MS = 30 * 60_000;

export interface SalesInbound {
  ctx: TenantContext;
  scope: SalesScope;
  from: string;
  messageId: string;
  content: InboundContent;
  conversationId: string;
  /** What the engine made of a media message: caption, transcript or a note, and any images. */
  received?: { text: string; attachments: AgentAttachment[] } | null;
}

interface PendingDecision {
  quotationId: string;
  number: string;
  decision: "reject" | "offer";
}

const UNAVAILABLE: Record<string, string> = {
  en: "The assistant is briefly unavailable. Your message is kept; please try again in a minute or use the dashboard.",
  ar: "المساعد غير متاح حالياً. تم حفظ رسالتك؛ حاول مرة أخرى بعد دقيقة أو استخدم لوحة التحكم.",
};

/**
 * A message that reached a Sales Desk number. The number belongs to the team: a registered,
 * active team member talks to the back-office assistant; anyone else gets one fixed reply and
 * nothing more. Approval buttons are settled here by the rules, never by the model.
 */
@Injectable()
export class SalesInboundService {
  private readonly logger = new Logger(SalesInboundService.name);

  constructor(
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(QuotationService) private readonly quotations: QuotationService,
    @Inject(SalesNotifier) private readonly notifier: SalesNotifier,
    @Inject(TOKENS.BackOfficeAgent) private readonly agent: BackOfficeAgent,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.AgentRunRepository) private readonly runs: AgentRunRepository,
    @Inject(TOKENS.DedupeStore) private readonly dedupe: DedupeStore,
  ) {}

  /** Whether pictures should be fetched for the assistant to read (visiting cards). */
  get readsImages(): boolean {
    return this.agent.smart;
  }

  /** The reply to send back, in order. Empty when there is nothing to say. */
  async handle(input: SalesInbound): Promise<OutboundMessage[]> {
    const { ctx, scope } = input;
    const tenantId = ctx.tenant.id;
    const member = await this.sales.memberByPhone(tenantId, input.from);
    if (!member) return this.stranger(input);

    const tapped = input.content.kind === "button" ? APPROVAL_BUTTON.exec(input.content.id) : null;
    if (tapped) return [text(await this.button(scope, member, tapped[1] as "ok" | "no" | "chg", tapped[2]!, input.messageId))];

    const said = input.received?.text ?? textOf(input.content);
    if (said === null) return [];

    const pending = await this.pendingDecision(tenantId, member);
    if (pending && !this.agent.smart && input.content.kind === "text") return [text(await this.answerPending(scope, member, pending.draftId, pending.decision, said))];

    const image = input.received?.attachments.find((a) => a.kind === "image");
    let cardFileId: string | undefined;
    if (image) {
      try {
        cardFileId = (await this.sales.repo.saveFile(tenantId, { kind: "card", mimeType: image.mimeType, data: Buffer.from(image.data, "base64") })).id;
      } catch (err) {
        this.logger.warn(`tenant ${tenantId}: image from +${input.from} not kept: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    const toolCtx: SalesToolContext = { scope, member, actor: this.sales.actorForMember(member), inboundMessageId: input.messageId, cardFileId, files: [], touched: new Set() };
    const tools = salesTools(toolCtx, { sales: this.sales, quotations: this.quotations, catalog: this.catalog });
    const started = Date.now();
    try {
      const reply = await this.agent.reply({
        scope,
        member,
        text: said,
        attachments: input.received?.attachments ?? [],
        history: await this.history(input.conversationId),
        now: this.sales.now(),
        tools,
        pending: pending ? `${member.name} tapped ${pending.decision.decision === "reject" ? "Reject" : "Change"} on ${pending.decision.number} and still owes ${pending.decision.decision === "reject" ? "the reason" : "the largest discount they would approve, as a percentage"}. If this message gives it, call decide_quotation for ${pending.decision.number} with decision "${pending.decision.decision}". If it is about something else, answer that and remind them in one line.` : undefined,
      });
      if (pending && reply.trace?.tools.some((t) => t.name === "decide_quotation" && t.ok)) await this.sales.repo.deleteDraft(tenantId, pending.draftId);
      await this.record(input, reply.trace, started);
      const out: OutboundMessage[] = reply.text ? [text(reply.text)] : [];
      for (const file of toolCtx.files) out.push(this.notifier.fileDocument(tenantId, file));
      return out;
    } catch (err) {
      await this.record(input, undefined, started, err);
      this.logger.warn(`tenant ${tenantId}: back office failed for +${input.from}: ${err instanceof Error ? err.message : String(err)}`);
      return [text(UNAVAILABLE[member.language ?? ctx.tenant.defaultLanguage] ?? UNAVAILABLE.en!)];
    }
  }

  /** Someone who is not on the team wrote to the team's number: one polite line, not more than once every few hours. */
  private async stranger(input: SalesInbound): Promise<OutboundMessage[]> {
    const { tenant } = input.ctx;
    if (!(await this.dedupe.claim(`sales:stranger:${tenant.id}:${input.from}`, STRANGER_REPLY_SECONDS))) return [];
    const phone = businessProfile(tenant.settings).phone;
    this.logger.log(`tenant ${tenant.id}: +${input.from} is not on the sales team; fixed reply sent`);
    return [text(`This number is used by the ${tenant.name} sales team and is not monitored for customer messages.${phone ? ` To reach ${tenant.name}, please call ${phone}.` : ` Please contact ${tenant.name} through your usual contact there.`}`)];
  }

  /** Approve, Reject or Change, tapped under an approval request. */
  private async button(scope: SalesScope, member: SalesMember, verb: "ok" | "no" | "chg", quotationId: string, messageId: string): Promise<string> {
    const tenantId = scope.tenant.id;
    const actor = this.sales.actorForMember(member);
    try {
      if (verb === "ok") {
        const q = await this.quotations.decide(tenantId, actor, quotationId, { decision: "approve" });
        return `${q.number} approved. ${q.approval?.requestedByName ?? "The person who prepared it"} has been told.`;
      }
      const q = await this.sales.repo.getQuotation(tenantId, quotationId);
      if (!q) throw new SalesError("not_found", "that quotation is gone");
      if (q.status !== "awaiting_approval") throw new SalesError("conflict", q.approval?.decidedByName ? `${q.number} was already decided by ${q.approval.decidedByName}` : `${q.number} is no longer waiting for approval`);
      const team = await this.sales.repo.listMembers(tenantId);
      const allowed = mayDecide(actor, q, scope.settings, { hasManager: managerCanDecide(team, q, scope.settings) });
      if (!allowed.ok) throw new SalesError("forbidden", allowed.reason);
      const decision: PendingDecision = { quotationId, number: q.number, decision: verb === "no" ? "reject" : "offer" };
      await this.sales.repo.saveDraft(tenantId, { memberId: member.id, kind: "decision", payload: decision, inboundMessageId: messageId });
      return verb === "no" ? `Why are you rejecting ${q.number}? Reply with the reason and I will pass it on.` : `What is the largest discount you would approve on ${q.number}? Reply with the percentage, e.g. 7. The largest discount on it now is ${q.maxDiscountPercent}%.`;
    } catch (err) {
      if (err instanceof SalesError) return `Not possible: ${err.message}.`;
      throw err;
    }
  }

  private async pendingDecision(tenantId: string, member: SalesMember): Promise<{ draftId: string; decision: PendingDecision } | null> {
    if (member.role !== "manager") return null;
    const draft = await this.sales.repo.latestDraft(tenantId, member.id, "decision");
    if (!draft) return null;
    const p = draft.payload as Partial<PendingDecision> | null;
    const fresh = this.sales.now().getTime() - new Date(draft.createdAt).getTime() <= PENDING_DECISION_MS;
    if (!fresh || !p || typeof p.quotationId !== "string" || typeof p.number !== "string" || (p.decision !== "reject" && p.decision !== "offer")) {
      await this.sales.repo.deleteDraft(tenantId, draft.id);
      return null;
    }
    return { draftId: draft.id, decision: { quotationId: p.quotationId, number: p.number, decision: p.decision } };
  }

  /** Without a language model the next words are the reason or the figure. */
  private async answerPending(scope: SalesScope, member: SalesMember, draftId: string, pending: PendingDecision, said: string): Promise<string> {
    const tenantId = scope.tenant.id;
    const actor = this.sales.actorForMember(member);
    if (/^(cancel|never ?mind|stop)\b/i.test(said.trim())) {
      await this.sales.repo.deleteDraft(tenantId, draftId);
      return `Left as it is: ${pending.number} is still waiting for a decision.`;
    }
    try {
      if (pending.decision === "reject") {
        const q = await this.quotations.decide(tenantId, actor, pending.quotationId, { decision: "reject", note: said });
        await this.sales.repo.deleteDraft(tenantId, draftId);
        return `${q.number} rejected. ${q.approval?.requestedByName ?? "The person who prepared it"} has been told why.`;
      }
      const figure = /(\d+(?:[.,]\d+)?)/.exec(said);
      if (!figure) return `Reply with the largest discount you would approve on ${pending.number} as a number, e.g. 7. Or reply "cancel".`;
      const note = said.replace(figure[0], "").replace(/%/g, "").trim() || undefined;
      const q = await this.quotations.decide(tenantId, actor, pending.quotationId, { decision: "offer", discountPercent: Number(figure[1]!.replace(",", ".")), note });
      await this.sales.repo.deleteDraft(tenantId, draftId);
      return `${q.approval?.requestedByName ?? "The person who prepared it"} has been told you would approve ${q.number} at up to ${q.approval?.offeredDiscountPercent}% discount.`;
    } catch (err) {
      if (!(err instanceof SalesError)) throw err;
      if (err.code !== "invalid") await this.sales.repo.deleteDraft(tenantId, draftId);
      return `Not possible: ${err.message}.`;
    }
  }

  private async history(conversationId: string): Promise<HistoryTurn[]> {
    const messages = await this.conversations.listMessages(conversationId, { limit: HISTORY_TURNS });
    return messages.map((m) => ({ role: m.direction === "in" ? "customer" : "bot", text: agentTextOf(m.payload) }));
  }

  private async record(input: SalesInbound, trace: { model: string; tools: Array<{ name: string; input: unknown; ok: boolean; ms: number; result?: string }>; inputTokens: number; outputTokens: number; durationMs: number } | undefined, started: number, err?: unknown): Promise<void> {
    try {
      await this.runs.record({ tenantId: input.ctx.tenant.id, conversationId: input.conversationId, inboundMessageId: input.messageId, channel: "whatsapp", model: trace?.model ?? "unknown", tools: trace?.tools ?? [], memoryIds: [], inputTokens: trace?.inputTokens ?? 0, outputTokens: trace?.outputTokens ?? 0, durationMs: trace?.durationMs ?? Date.now() - started, outcome: err ? "error" : "replied", error: err ? (err instanceof Error ? err.message : String(err)).slice(0, 500) : undefined });
    } catch (e) {
      this.logger.warn(`back office run not recorded: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}

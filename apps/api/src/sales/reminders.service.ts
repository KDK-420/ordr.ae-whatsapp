import { Inject, Injectable, Logger } from "@nestjs/common";
import { addDays, localDateKey } from "@ordr/domain";
import type { TenantRepository } from "../ports";
import { TOKENS } from "../tokens";
import { SALES_DAILY_PURPOSE, SALES_UPDATE_PURPOSE, SalesNotifier } from "./notifier";
import { QuotationService } from "./quotation.service";
import { workingHoursBetween } from "./quote";
import { type SalesScope, SalesService } from "./sales.service";
import type { SalesEnquiry, SalesMember, SalesQuotation, SalesRepository } from "./types";
import { accountActive } from "../operators/types";

const oneLine = (s: string, max: number): string => s.replace(/\s+/g, " ").trim().slice(0, max);
const first = (name: string): string => name.trim().split(/\s+/)[0] ?? name;

export interface SalesTickResult {
  expired: number;
  approvalReminders: number;
  digests: number;
  summaries: number;
}

/**
 * What the desk does by the clock for each sales company: lets quotations past their validity
 * run out, reminds the manager of an approval that has waited too long (and tells the agent when
 * it has waited a whole day), sends each agent the morning list of follow-ups, and the manager
 * the summary of the day. All of it only inside the company's working hours.
 */
@Injectable()
export class SalesRemindersService {
  private readonly logger = new Logger(SalesRemindersService.name);
  private lastRun = 0;

  constructor(
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(QuotationService) private readonly quotations: QuotationService,
    @Inject(SalesNotifier) private readonly notifier: SalesNotifier,
    @Inject(TOKENS.SalesRepository) private readonly repo: SalesRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
  ) {}

  /** Runs at most every few minutes however often it is called; `force` is for tests. */
  async tick(now = new Date(), opts: { force?: boolean } = {}): Promise<SalesTickResult> {
    const out: SalesTickResult = { expired: 0, approvalReminders: 0, digests: 0, summaries: 0 };
    if (!opts.force && now.getTime() - this.lastRun < 5 * 60_000) return out;
    this.lastRun = now.getTime();
    for (const { tenant } of await this.tenants.list()) {
      if (!accountActive(tenant.settings)) continue;
      const scope = this.sales.scopeOf(tenant);
      if (!scope) continue;
      try {
        const one = await this.company(scope, now);
        out.expired += one.expired;
        out.approvalReminders += one.approvalReminders;
        out.digests += one.digests;
        out.summaries += one.summaries;
      } catch (err) {
        this.logger.error(`tenant ${tenant.id}: sales reminders failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return out;
  }

  private clock(scope: SalesScope, now: Date): { today: string; hour: number; working: boolean } {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: scope.timeZone, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now).map((p) => [p.type, p.value]));
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday!);
    const hour = Number(parts.hour);
    const { workingDays, workingHours } = scope.settings;
    return { today: localDateKey(now, scope.timeZone), hour, working: workingDays.includes(day) && hour >= workingHours.start && hour < workingHours.end };
  }

  private async company(scope: SalesScope, now: Date): Promise<SalesTickResult> {
    const out: SalesTickResult = { expired: 0, approvalReminders: 0, digests: 0, summaries: 0 };
    const tenantId = scope.tenant.id;
    out.expired = await this.quotations.expireDue(scope);
    const clock = this.clock(scope, now);
    if (!clock.working) return out;
    const team = (await this.repo.listMembers(tenantId)).filter((m) => m.isActive);
    if (!team.length) return out;

    out.approvalReminders = await this.approvals(scope, team, now);

    const dueDigest = team.filter((m) => m.role === "agent" && m.lastDigestOn !== clock.today && clock.hour >= scope.settings.digestHour && clock.hour < scope.settings.digestHour + 4);
    // A summary hour at or after closing time is sent in the last working hour instead.
    const summaryHour = Math.min(scope.settings.summaryHour, scope.settings.workingHours.end - 1);
    const summaryFor = team.filter((m) => m.role === "manager" && m.lastSummaryOn !== clock.today && clock.hour >= summaryHour);
    if (!dueDigest.length && !summaryFor.length) return out;

    const [enquiries, quotations] = await Promise.all([this.repo.listEnquiries(tenantId, {}), this.repo.listQuotations(tenantId, {})]);
    for (const member of dueDigest) {
      // Marked first: a list that could not be sent is not tried again every few minutes all morning.
      await this.repo.updateMember(tenantId, member.id, { lastDigestOn: clock.today });
      if (await this.digest(scope, member, enquiries, quotations, clock.today)) out.digests++;
    }
    for (const member of summaryFor) {
      await this.repo.updateMember(tenantId, member.id, { lastSummaryOn: clock.today });
      if (await this.summary(scope, member, team, enquiries, quotations, clock.today)) out.summaries++;
    }
    return out;
  }

  /** A quotation that has waited: the managers are asked again, and after a working day the agent is told it is still open. */
  private async approvals(scope: SalesScope, team: SalesMember[], now: Date): Promise<number> {
    const rules = scope.settings.approvals;
    let count = 0;
    for (const q of await this.repo.listQuotations(scope.tenant.id, { statuses: ["awaiting_approval"] })) {
      const approval = q.approval;
      if (!approval) continue;
      const waited = workingHoursBetween(new Date(approval.requestedAt), now, scope.settings, scope.timeZone);
      const stage = !approval.escalatedAt && waited >= rules.escalateHours ? "escalation" : !approval.remindedAt && !approval.escalatedAt && waited >= rules.reminderHours ? "reminder" : null;
      if (!stage) continue;
      const stamp = now.toISOString();
      // Only while it is still waiting: a decision that arrives at the same moment wins.
      const marked = await this.repo.moveQuotation(scope.tenant.id, q.id, ["awaiting_approval"], { approval: { ...approval, remindedAt: approval.remindedAt ?? stamp, ...(stage === "escalation" ? { escalatedAt: stamp } : {}) } });
      if (!marked) continue;
      const { asked } = await this.quotations.askApprovers(scope, marked, approval.requestedByMemberId, { again: stage });
      count++;
      if (stage !== "escalation") continue;
      const requester = approval.requestedByMemberId ? team.find((m) => m.id === approval.requestedByMemberId) : undefined;
      if (!requester) continue;
      const message = asked.length ? `${q.number} is still waiting for approval. I reminded ${asked.join(" and ")} again; a call may be quicker.` : `${q.number} is still waiting for approval and I could not reach a manager. Please call them.`;
      await this.notifier.tell(scope.tenant, requester, { body: message, template: { purpose: SALES_UPDATE_PURPOSE, values: { tenant: oneLine(scope.tenant.name, 60), subject: q.number, message: oneLine(message, 500) } } });
    }
    return count;
  }

  /** The agent's morning list: what is overdue, what is due today, what waits on them. Nothing is sent on an empty day. */
  private async digest(scope: SalesScope, member: SalesMember, enquiries: SalesEnquiry[], quotations: SalesQuotation[], today: string): Promise<boolean> {
    const mine = enquiries.filter((e) => e.status === "open" && e.ownerId === member.id && e.nextFollowUpAt);
    const dayOf = (e: SalesEnquiry) => localDateKey(new Date(e.nextFollowUpAt!), scope.timeZone);
    const overdue = mine.filter((e) => dayOf(e) < today).sort((a, b) => a.nextFollowUpAt!.localeCompare(b.nextFollowUpAt!));
    const due = mine.filter((e) => dayOf(e) === today);
    const myQuotes = quotations.filter((q) => q.ownerId === member.id);
    const offered = myQuotes.filter((q) => q.status === "changes_offered");
    const approved = myQuotes.filter((q) => q.status === "approved");
    const expiring = myQuotes.filter((q) => q.status === "sent" && q.validUntil >= today && q.validUntil <= addDays(today, 2));
    if (!overdue.length && !due.length && !offered.length && !approved.length && !expiring.length) return false;

    const accounts = new Map((await this.repo.listAccounts(scope.tenant.id, { includeArchived: true })).map((a) => [a.id, a.name]));
    const row = (e: SalesEnquiry) => `• #${e.number} ${accounts.get(e.accountId) ?? "Customer"}: ${e.followUpNote ?? e.title}`;
    const lines = [`Good morning ${first(member.name)}. Your list for today:`];
    if (overdue.length) lines.push("", `Overdue (${overdue.length})`, ...overdue.slice(0, 8).map(row));
    if (due.length) lines.push("", `Due today (${due.length})`, ...due.slice(0, 8).map(row));
    if (offered.length) lines.push("", ...offered.map((q) => `• ${q.number}: the manager offered ${q.approval?.offeredDiscountPercent ?? "a lower"}% instead. Accept it or change the quotation.`));
    if (approved.length) lines.push("", ...approved.map((q) => `• ${q.number} for ${accounts.get(q.accountId) ?? "the customer"} is approved and not sent yet.`));
    if (expiring.length) lines.push("", ...expiring.map((q) => `• ${q.number} for ${accounts.get(q.accountId) ?? "the customer"} runs out on ${q.validUntil}.`));
    lines.push("", 'Reply with an enquiry number to update it, for example "#12 visited, send quotation".');

    const parts = [overdue.length ? `${overdue.length} overdue` : "", due.length ? `${due.length} follow-up${due.length === 1 ? "" : "s"} due today` : "", offered.length ? `${offered.length} quotation${offered.length === 1 ? "" : "s"} with a changed offer` : "", approved.length ? `${approved.length} approved to send` : "", expiring.length ? `${expiring.length} running out soon` : ""].filter(Boolean);
    const sent = await this.notifier.tell(scope.tenant, member, { body: lines.join("\n"), template: { purpose: SALES_DAILY_PURPOSE, values: { name: first(member.name), tenant: oneLine(scope.tenant.name, 60), summary: `${parts.join(", ")}.` } } });
    return sent.ok;
  }

  /** The manager's end of the day: what came in, what went out, what was won and lost, and what still waits for them. */
  private async summary(scope: SalesScope, member: SalesMember, team: SalesMember[], enquiries: SalesEnquiry[], quotations: SalesQuotation[], today: string): Promise<boolean> {
    const on = (iso: string | undefined) => !!iso && localDateKey(new Date(iso), scope.timeZone) === today;
    const fresh = enquiries.filter((e) => on(e.createdAt));
    const won = enquiries.filter((e) => e.status === "won" && on(e.closedAt));
    const lost = enquiries.filter((e) => e.status === "lost" && on(e.closedAt));
    const sent = quotations.filter((q) => on(q.sentAt));
    const waiting = quotations.filter((q) => q.status === "awaiting_approval");
    const overdue = enquiries.filter((e) => e.status === "open" && e.nextFollowUpAt && localDateKey(new Date(e.nextFollowUpAt), scope.timeZone) < today);
    if (!fresh.length && !won.length && !lost.length && !sent.length && !waiting.length && !overdue.length) return false;

    const money = (minor: number) => this.sales.money(scope, minor);
    const sum = (rows: Array<{ valueMinor?: number }>) => rows.reduce((t, r) => t + (r.valueMinor ?? 0), 0);
    const names = new Map(team.map((m) => [m.id, first(m.name)]));
    const byAgent = [...new Set(fresh.map((e) => e.ownerId))].map((id) => `${id ? (names.get(id) ?? "Someone") : "Unassigned"} ${fresh.filter((e) => e.ownerId === id).length}`);
    const lines = [`Today at ${scope.tenant.name}:`, `• New enquiries: ${fresh.length}${byAgent.length ? ` (${byAgent.join(", ")})` : ""}`, `• Quotations sent: ${sent.length}${sent.length ? `, ${money(sent.reduce((t, q) => t + q.totalMinor, 0))}` : ""}`, `• Won: ${won.length}${won.length ? `, ${money(sum(won))}` : ""}`, `• Lost: ${lost.length}`, `• Follow-ups overdue: ${overdue.length}`];
    if (waiting.length) lines.push("", `Waiting for approval: ${waiting.map((q) => q.number).join(", ")}`);
    const short = [`${fresh.length} new enquir${fresh.length === 1 ? "y" : "ies"}`, `${sent.length} quotation${sent.length === 1 ? "" : "s"} sent`, `${won.length} won`, `${lost.length} lost`, `${overdue.length} follow-up${overdue.length === 1 ? "" : "s"} overdue`, waiting.length ? `${waiting.length} waiting for your approval` : ""].filter(Boolean);
    const result = await this.notifier.tell(scope.tenant, member, { body: lines.join("\n"), template: { purpose: SALES_DAILY_PURPOSE, values: { name: first(member.name), tenant: oneLine(scope.tenant.name, 60), summary: `${short.join(", ")}.` } } });
    return result.ok;
  }
}

import type { SalesSettings } from "./settings";
import type { QuotationLine, SalesActor, SalesQuotation } from "./types";

/**
 * Quotation arithmetic and the approval rules. Prices are before VAT, in the smallest unit of
 * the currency (fils), and every figure on a quotation is worked out here, never by the assistant.
 */

export interface LineInput {
  offeringId?: string;
  description: string;
  unit?: string;
  quantity: number;
  listPriceMinor: number;
  /** The price offered per unit. Leave out to use `discountPercent`, or the list price. */
  unitPriceMinor?: number;
  discountPercent?: number;
  minPriceMinor?: number;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

export function priceLine(input: LineInput): QuotationLine {
  const list = Math.max(0, Math.round(input.listPriceMinor));
  let unit: number;
  if (input.unitPriceMinor !== undefined) unit = Math.max(0, Math.round(input.unitPriceMinor));
  else if (input.discountPercent !== undefined) unit = Math.round(list * (1 - Math.min(100, Math.max(0, input.discountPercent)) / 100));
  else unit = list;
  // A price above the list price is not a discount; one with no list price cannot be measured against it.
  const discountPercent = list > 0 && unit < list ? round2((1 - unit / list) * 100) : 0;
  const quantity = Math.max(0, round2(input.quantity));
  return {
    offeringId: input.offeringId,
    description: input.description.trim(),
    unit: input.unit?.trim() || undefined,
    quantity,
    listPriceMinor: list,
    unitPriceMinor: unit,
    discountPercent,
    minPriceMinor: input.minPriceMinor !== undefined ? Math.round(input.minPriceMinor) : undefined,
    lineTotalMinor: Math.round(quantity * unit),
  };
}

export interface Totals {
  subtotalMinor: number;
  discountMinor: number;
  vatRate: number;
  vatMinor: number;
  totalMinor: number;
  maxDiscountPercent: number;
}

export function totalsOf(lines: QuotationLine[], vatRate: number): Totals {
  const subtotalMinor = lines.reduce((sum, l) => sum + l.lineTotalMinor, 0);
  const listMinor = lines.reduce((sum, l) => sum + Math.round(l.quantity * Math.max(l.listPriceMinor, l.unitPriceMinor)), 0);
  const vatMinor = Math.round(subtotalMinor * vatRate);
  return { subtotalMinor, discountMinor: Math.max(0, listMinor - subtotalMinor), vatRate, vatMinor, totalMinor: subtotalMinor + vatMinor, maxDiscountPercent: lines.reduce((max, l) => Math.max(max, l.discountPercent), 0) };
}

const sameWords = (a: string, b: string): boolean => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");
const percent = (n: number): string => `${round2(n)}%`;

/**
 * Why this quotation needs a manager before it can go to the customer; empty when it does not.
 * `ownLimit` is the discount the person preparing it may give by themselves (null: the company rule).
 */
export function approvalReasons(q: Pick<SalesQuotation, "lines" | "totalMinor" | "maxDiscountPercent" | "paymentTerms" | "deliveryTerms" | "currency">, settings: SalesSettings, ownLimit: number | null, money: (minor: number) => string): string[] {
  const rules = settings.approvals;
  if (!rules.enabled) return [];
  const reasons: string[] = [];
  const limit = ownLimit ?? rules.discountAbovePercent;
  if (limit !== null && q.maxDiscountPercent > limit) reasons.push(`Discount of ${percent(q.maxDiscountPercent)} is above the ${percent(limit)} limit`);
  if (rules.belowMinimumPrice) {
    for (const l of q.lines) if (l.minPriceMinor !== undefined && l.unitPriceMinor < l.minPriceMinor) reasons.push(`${l.description} at ${money(l.unitPriceMinor)} is below its minimum price of ${money(l.minPriceMinor)}`);
  }
  if (rules.totalAboveMinor !== null && q.totalMinor > rules.totalAboveMinor) reasons.push(`Total of ${money(q.totalMinor)} is above ${money(rules.totalAboveMinor)}`);
  if (rules.changedTerms) {
    if (!sameWords(q.paymentTerms, settings.quotation.paymentTerms)) reasons.push(`Payment terms differ from the standard: "${q.paymentTerms}"`);
    if (!sameWords(q.deliveryTerms, settings.quotation.deliveryTerms)) reasons.push(`Delivery terms differ from the standard: "${q.deliveryTerms}"`);
  }
  return reasons;
}

/**
 * Whether this person may decide on the quotation. One level: a sales manager (and the company
 * owner when the setting says so, or when no manager is left who could), and never the person
 * who asked, unless the company allows that.
 */
export function mayDecide(actor: SalesActor, q: Pick<SalesQuotation, "approval">, settings: SalesSettings, team: { hasManager: boolean }): { ok: true } | { ok: false; reason: string } {
  const rules = settings.approvals;
  const ownerAllowed = rules.approvers === "managers_and_owner" || !team.hasManager;
  if (actor.role === "owner" ? !ownerAllowed : actor.role !== "manager") return { ok: false, reason: ownerAllowed ? "only a sales manager or the owner can approve quotations" : "only a sales manager can approve quotations" };
  const asked = q.approval;
  const own = !!asked && ((!!asked.requestedByMemberId && asked.requestedByMemberId === actor.memberId) || (!!asked.requestedByUserId && asked.requestedByUserId === actor.userId));
  if (own && !rules.allowSelfApproval) return { ok: false, reason: "you prepared this quotation, so another manager has to approve it" };
  return { ok: true };
}

/**
 * Whether a manager other than the person who asked could decide this quotation. When there is
 * none (a team without a manager, or the only manager prepared it and may not approve their own),
 * the company owner decides, so a quotation never waits for nobody.
 */
export function managerCanDecide(team: Array<{ id: string; role: string; isActive: boolean }>, q: Pick<SalesQuotation, "approval">, settings: SalesSettings): boolean {
  return team.some((m) => m.isActive && m.role === "manager" && (settings.approvals.allowSelfApproval || m.id !== q.approval?.requestedByMemberId));
}

/** Hours inside the working week between two moments, to the minute. */
export function workingHoursBetween(from: Date, to: Date, settings: Pick<SalesSettings, "workingDays" | "workingHours">, timeZone: string): number {
  if (to <= from) return 0;
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" });
  const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  let minutes = 0;
  // Stepping by the quarter hour is exact enough for "two working hours" and cheap for a wait of days.
  const STEP = 15;
  const end = Math.min(to.getTime(), from.getTime() + 60 * 24 * 60 * 60_000);
  for (let t = from.getTime(); t < end; t += STEP * 60_000) {
    const p = Object.fromEntries(parts.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    const day = DAYS.indexOf(p.weekday!);
    const hour = Number(p.hour) + Number(p.minute) / 60;
    if (settings.workingDays.includes(day) && hour >= settings.workingHours.start && hour < settings.workingHours.end) minutes += Math.min(STEP, (end - t) / 60_000);
  }
  return minutes / 60;
}

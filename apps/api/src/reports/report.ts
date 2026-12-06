import { addDays, localDateKey, type Order, vatIncludedIn } from "@ordr/domain";
import type { ClassBooking, ClassPass } from "../classes/types";
import type { PaymentIntentRecord } from "../ports";
import type { Expense, OrderPaymentRecord, PaymentMethod } from "../suite/types";

/**
 * The financial report, worked out from what is already recorded: orders and bookings, class
 * passes and single class places, the money ledger, online payments and expenses. Pure: the
 * service loads the rows, this file adds them up, so the sums can be tested without a database.
 *
 * Rules, the same for every kind of business:
 * - A sale counts on the day it was ordered or booked, in the business's timezone.
 * - Cancelled, rejected, failed, no-show and not-yet-paid online checkouts are not sales.
 * - Money counts on the day it was received or given back.
 * - Amounts are in minor units (fils) and include VAT unless the name says net.
 */

/** Statuses that mean nothing was sold. */
const NOT_SOLD = new Set(["cancelled", "rejected", "failed", "no_show", "refunded", "expired"]);
/** An online checkout the customer has not paid yet: not a sale, and not a cancellation either. */
const NOT_YET = new Set(["pending_payment"]);

export type SaleType = "order" | "booking" | "appointment" | "stay" | "pass" | "class";

/** One thing sold: an order or booking, a class pass, or a single class place paid at the venue. */
export interface Sale {
  /** "o:<order id>", "p:<pass id>" or "c:<class booking id>". */
  key: string;
  /** What staff call it: "#42", "Pass", "Class". */
  ref: string;
  type: SaleType;
  at: Date;
  status: string;
  source: string;
  customerId: string;
  totalMinor: number;
  vatMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  /** Received so far, less what was given back, whenever that happened. */
  paidMinor: number;
  branchId?: string;
  resourceId?: string;
  fulfilment?: string;
  propertyId?: string;
  nights?: number;
  /** Class sales: the program, for the academy block. */
  programId?: string;
  lines: Array<{ title: string; quantity: number; totalMinor: number }>;
}

export interface ReportTotals {
  /** Everything sold, VAT included, after discounts. */
  salesMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  vatMinor: number;
  /** Sales without VAT. */
  netMinor: number;
  count: number;
  averageMinor: number;
  cancelled: number;
  /** Money received in the period, and money given back in it. */
  collectedMinor: number;
  refundedMinor: number;
  /** The VAT inside the money given back. */
  refundVatMinor: number;
  /** Of the period's sales, what is still owed today. */
  unpaidMinor: number;
  /** Expenses without their VAT, and what is left of net sales after them. */
  expensesMinor: number;
  profitMinor: number;
}

export interface Group {
  key: string;
  label: string;
  count: number;
  salesMinor: number;
}

export interface FinancialReport {
  /** Local dates, inclusive. */
  from: string;
  to: string;
  timezone: string;
  currency: string;
  blueprintId: string;
  totals: ReportTotals;
  previous: { from: string; to: string; totals: ReportTotals };
  byDay: Array<{ date: string; salesMinor: number; count: number; collectedMinor: number }>;
  bySource: Group[];
  byType: Group[];
  byMethod: Array<{ method: string; amountMinor: number; count: number; refundedMinor: number }>;
  topItems: Array<{ title: string; quantity: number; salesMinor: number }>;
  /** Present only when the business has what they describe. */
  byBranch?: Group[];
  byFulfilment?: Group[];
  byResource?: Group[];
  classes?: { passMinor: number; passCount: number; singleMinor: number; singleCount: number; byProgram: Group[] };
  stays?: { nights: number; salesMinor: number; averageNightMinor: number; byProperty: Group[] };
  expensesByCategory: Group[];
  vat: { onSalesMinor: number; onRefundsMinor: number; onExpensesMinor: number; dueMinor: number; taxableSalesMinor: number };
  /** The largest amounts still owed from the period's sales. */
  unpaid: Array<{ key: string; ref: string; type: SaleType; at: string; customerId: string; customerName?: string; dueMinor: number }>;
}

/** Rows for one period, as the repositories return them. */
export interface PeriodData {
  orders: Order[];
  passes: ClassPass[];
  /** Class places booked in the period (any status). */
  places: ClassBooking[];
  /** Ledger lines and paid online checkouts from the start of the period up to now. */
  ledger: OrderPaymentRecord[];
  intents: PaymentIntentRecord[];
  expenses: Expense[];
}

export interface Lookup {
  timezone: string;
  currency: string;
  blueprintId: string;
  vatRate: number;
  branches: Map<string, string>;
  resources: Map<string, string>;
  properties: Map<string, string>;
  /** Class time → its program and coach. */
  schedules: Map<string, { offeringId: string; resourceId?: string }>;
  /** Class program → name and the price of one session. */
  programs: Map<string, { name: string; priceMinor: number }>;
  customers?: Map<string, string>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const sum = <T>(rows: T[], f: (r: T) => number): number => rows.reduce((n, r) => n + f(r), 0);

/** What was received for each sale so far (money given back does not make a sale owed again), and the money that moved in [from, to). */
export function moneyOf(data: PeriodData, from: Date, to: Date) {
  const paid = new Map<string, number>();
  const add = (key: string, amount: number) => paid.set(key, (paid.get(key) ?? 0) + amount);
  const keyOf = (p: OrderPaymentRecord): string | null => (p.orderId ? `o:${p.orderId}` : p.passId ? `p:${p.passId}` : p.classBookingId ? `c:${p.classBookingId}` : null);
  /** Money in and out during the period, one line each. */
  const moves: Array<{ at: Date; method: string; amountMinor: number; refund: boolean }> = [];
  const onlineInLedger = new Set<string>();
  for (const p of data.ledger) {
    const key = keyOf(p);
    if (key) add(key, p.kind === "refund" ? 0 : p.amountMinor);
    if (p.orderId && p.method === "online" && p.kind === "payment") onlineInLedger.add(p.orderId);
    const at = new Date(p.createdAt);
    if (at >= from && at < to) moves.push({ at, method: p.method, amountMinor: p.amountMinor, refund: p.kind === "refund" });
  }
  // An online checkout that went through is money received even though the till never wrote it down.
  for (const i of data.intents) {
    if (onlineInLedger.has(i.orderId) || !i.paidAt) continue;
    add(`o:${i.orderId}`, i.amountMinor);
    const at = new Date(i.paidAt);
    if (at >= from && at < to) moves.push({ at, method: "online", amountMinor: i.amountMinor, refund: false });
  }
  return { paid, moves };
}

function nightsOf(o: Order): number | undefined {
  if (o.kind !== "stay" || !o.scheduledAt || !o.checkOutAt) return undefined;
  return Math.max(1, Math.round((Date.parse(o.checkOutAt) - Date.parse(o.scheduledAt)) / DAY_MS));
}

/** Everything sold in the period and how many things were called off. */
export function salesOf(data: PeriodData, look: Lookup, paid: Map<string, number>): { sales: Sale[]; cancelled: number } {
  const sales: Sale[] = [];
  let cancelled = 0;
  for (const o of data.orders) {
    if (NOT_YET.has(o.status)) continue;
    if (NOT_SOLD.has(o.status)) {
      cancelled += 1;
      continue;
    }
    const key = `o:${o.id}`;
    // A paid order with nothing written down (older data) is trusted as paid in full.
    const recorded = paid.get(key) ?? 0;
    sales.push({
      key,
      ref: `#${o.number}`,
      type: o.kind,
      at: new Date(o.createdAt),
      status: o.status,
      source: o.source,
      customerId: o.customerId,
      totalMinor: o.totalMinor,
      vatMinor: o.vatMinor,
      discountMinor: o.discountMinor ?? 0,
      deliveryFeeMinor: o.deliveryFeeMinor,
      paidMinor: o.paymentStatus === "paid" && !paid.has(key) ? o.totalMinor : recorded,
      branchId: o.branchId,
      resourceId: o.resourceId,
      fulfilment: o.fulfillmentType,
      propertyId: o.propertyId,
      nights: nightsOf(o),
      lines: o.items.map((i) => ({ title: i.variantTitle ? `${i.title} (${i.variantTitle})` : i.title, quantity: i.quantity, totalMinor: i.lineTotalMinor })),
    });
  }
  const vat = (amount: number) => (look.vatRate > 0 ? vatIncludedIn(amount, look.vatRate) : 0);
  for (const p of data.passes) {
    if (p.status === "cancelled") {
      cancelled += 1;
      continue;
    }
    const key = `p:${p.id}`;
    sales.push({ key, ref: "Pass", type: "pass", at: new Date(p.createdAt), status: p.status, source: "staff", customerId: p.customerId, totalMinor: p.pricePaidMinor, vatMinor: vat(p.pricePaidMinor), discountMinor: 0, deliveryFeeMinor: 0, paidMinor: paid.get(key) ?? 0, lines: [{ title: `Pass: ${p.name}`, quantity: 1, totalMinor: p.pricePaidMinor }] });
  }
  for (const b of data.places) {
    // A place taken from a pass was paid for with the pass; one on the waiting list is not sold yet.
    if (b.passId || b.status === "waitlisted") continue;
    if (b.status === "cancelled" || b.status === "no_show") {
      cancelled += 1;
      continue;
    }
    const schedule = look.schedules.get(b.scheduleId);
    const program = schedule ? look.programs.get(schedule.offeringId) : undefined;
    const fee = program?.priceMinor ?? 0;
    const key = `c:${b.id}`;
    sales.push({ key, ref: "Class", type: "class", at: new Date(b.createdAt), status: b.status, source: b.source === "whatsapp" || b.source === "web" ? b.source : "staff", customerId: b.customerId, totalMinor: fee, vatMinor: vat(fee), discountMinor: 0, deliveryFeeMinor: 0, paidMinor: paid.get(key) ?? 0, resourceId: schedule?.resourceId, programId: schedule?.offeringId, lines: [{ title: program?.name ?? "Class", quantity: 1, totalMinor: fee }] });
  }
  return { sales, cancelled };
}

function totalsOf(sales: Sale[], cancelled: number, moves: Array<{ amountMinor: number; refund: boolean }>, expenses: Expense[], vatRate: number): ReportTotals {
  const salesMinor = sum(sales, (s) => s.totalMinor);
  const vatMinor = sum(sales, (s) => s.vatMinor);
  const expensesMinor = sum(expenses, (e) => e.amountMinor - e.vatMinor);
  const refundedMinor = sum(moves.filter((m) => m.refund), (m) => m.amountMinor);
  // Money given back in the period comes off the profit and the VAT, on the day it was returned.
  const refundVatMinor = vatRate > 0 ? vatIncludedIn(refundedMinor, vatRate) : 0;
  return {
    salesMinor,
    discountMinor: sum(sales, (s) => s.discountMinor),
    deliveryFeeMinor: sum(sales, (s) => s.deliveryFeeMinor),
    vatMinor,
    netMinor: salesMinor - vatMinor,
    count: sales.length,
    averageMinor: sales.length ? Math.round(salesMinor / sales.length) : 0,
    cancelled,
    collectedMinor: sum(moves.filter((m) => !m.refund), (m) => m.amountMinor),
    refundedMinor,
    refundVatMinor,
    unpaidMinor: sum(sales, (s) => Math.max(0, s.totalMinor - s.paidMinor)),
    expensesMinor,
    profitMinor: salesMinor - vatMinor - (refundedMinor - refundVatMinor) - expensesMinor,
  };
}

function group(sales: Sale[], keyOf: (s: Sale) => string | undefined, labelOf: (key: string) => string): Group[] {
  const m = new Map<string, Group>();
  for (const s of sales) {
    const key = keyOf(s);
    if (!key) continue;
    const g = m.get(key) ?? { key, label: labelOf(key), count: 0, salesMinor: 0 };
    g.count += 1;
    g.salesMinor += s.totalMinor;
    m.set(key, g);
  }
  return [...m.values()].sort((a, b) => b.salesMinor - a.salesMinor || b.count - a.count);
}

/** Totals for a period, without the breakdowns: the comparison period and the all-merchants view use this. */
export function totalsFor(data: PeriodData, look: Lookup, bounds: { from: Date; to: Date }): ReportTotals {
  const { paid, moves } = moneyOf(data, bounds.from, bounds.to);
  const { sales, cancelled } = salesOf(data, look, paid);
  return totalsOf(sales, cancelled, moves, data.expenses, look.vatRate);
}

const TYPE_LABEL: Record<SaleType, string> = { order: "Orders", booking: "Bookings", appointment: "Appointments", stay: "Stays", pass: "Class passes", class: "Single classes" };
const SOURCE_LABEL: Record<string, string> = { whatsapp: "WhatsApp", web: "Website", pos: "Till", staff: "Staff" };
const FULFILMENT_LABEL: Record<string, string> = { delivery: "Delivery", pickup: "Pickup", dine_in: "Dine in", in_store: "In store", at_home: "At home", stay: "Stay" };
export const METHOD_LABEL: Record<PaymentMethod, string> = { cash: "Cash", card: "Card", online: "Online", transfer: "Bank transfer", other: "Other" };

export function buildReport(input: { fromDate: string; toDate: string; bounds: { from: Date; to: Date }; data: PeriodData; previous: { fromDate: string; toDate: string; totals: ReportTotals }; look: Lookup }): FinancialReport {
  const { fromDate, toDate, bounds, data, look } = input;
  const { paid, moves } = moneyOf(data, bounds.from, bounds.to);
  const { sales, cancelled } = salesOf(data, look, paid);
  const day = (at: Date) => localDateKey(at, look.timezone);

  const days = new Map<string, { date: string; salesMinor: number; count: number; collectedMinor: number }>();
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) days.set(d, { date: d, salesMinor: 0, count: 0, collectedMinor: 0 });
  for (const s of sales) {
    const d = days.get(day(s.at));
    if (!d) continue;
    d.salesMinor += s.totalMinor;
    d.count += 1;
  }
  for (const m of moves) {
    const d = days.get(day(m.at));
    if (d) d.collectedMinor += m.refund ? -m.amountMinor : m.amountMinor;
  }

  const methods = new Map<string, { method: string; amountMinor: number; count: number; refundedMinor: number }>();
  for (const m of moves) {
    const g = methods.get(m.method) ?? { method: m.method, amountMinor: 0, count: 0, refundedMinor: 0 };
    if (m.refund) g.refundedMinor += m.amountMinor;
    else {
      g.amountMinor += m.amountMinor;
      g.count += 1;
    }
    methods.set(m.method, g);
  }

  const items = new Map<string, { title: string; quantity: number; salesMinor: number }>();
  for (const line of sales.flatMap((s) => s.lines)) {
    const i = items.get(line.title) ?? { title: line.title, quantity: 0, salesMinor: 0 };
    i.quantity += line.quantity;
    i.salesMinor += line.totalMinor;
    items.set(line.title, i);
  }

  const byBranch = group(sales, (s) => s.branchId, (k) => look.branches.get(k) ?? "Branch");
  const byResource = group(sales, (s) => s.resourceId, (k) => look.resources.get(k) ?? "Removed");
  const byFulfilment = group(sales, (s) => s.fulfilment, (k) => FULFILMENT_LABEL[k] ?? k);
  const stays = sales.filter((s) => s.type === "stay");
  const classSales = sales.filter((s) => s.type === "pass" || s.type === "class");
  const passes = sales.filter((s) => s.type === "pass");
  const singles = sales.filter((s) => s.type === "class");
  const nights = sum(stays, (s) => s.nights ?? 0);

  const categories = new Map<string, Group>();
  for (const e of data.expenses) {
    const g = categories.get(e.category) ?? { key: e.category, label: e.category, count: 0, salesMinor: 0 };
    g.count += 1;
    g.salesMinor += e.amountMinor;
    categories.set(e.category, g);
  }

  const totals = totalsOf(sales, cancelled, moves, data.expenses, look.vatRate);
  const vatOnExpenses = sum(data.expenses, (e) => e.vatMinor);
  return {
    from: fromDate,
    to: toDate,
    timezone: look.timezone,
    currency: look.currency,
    blueprintId: look.blueprintId,
    totals,
    previous: { from: input.previous.fromDate, to: input.previous.toDate, totals: input.previous.totals },
    byDay: [...days.values()],
    bySource: group(sales, (s) => s.source, (k) => SOURCE_LABEL[k] ?? k),
    byType: group(sales, (s) => s.type, (k) => TYPE_LABEL[k as SaleType] ?? k),
    byMethod: [...methods.values()].sort((a, b) => b.amountMinor - a.amountMinor),
    topItems: [...items.values()].sort((a, b) => b.salesMinor - a.salesMinor || b.quantity - a.quantity).slice(0, 10),
    byBranch: look.branches.size > 1 && byBranch.length ? byBranch : undefined,
    byFulfilment: byFulfilment.length > 1 ? byFulfilment : undefined,
    byResource: byResource.length ? byResource : undefined,
    classes: classSales.length
      ? { passMinor: sum(passes, (s) => s.totalMinor), passCount: passes.length, singleMinor: sum(singles, (s) => s.totalMinor), singleCount: singles.length, byProgram: group(singles, (s) => s.programId, (k) => look.programs.get(k)?.name ?? "Class") }
      : undefined,
    stays: stays.length ? { nights, salesMinor: sum(stays, (s) => s.totalMinor), averageNightMinor: nights ? Math.round(sum(stays, (s) => s.totalMinor) / nights) : 0, byProperty: group(stays, (s) => s.propertyId, (k) => look.properties.get(k) ?? "Property") } : undefined,
    expensesByCategory: [...categories.values()].sort((a, b) => b.salesMinor - a.salesMinor),
    vat: { onSalesMinor: totals.vatMinor, onRefundsMinor: totals.refundVatMinor, onExpensesMinor: vatOnExpenses, dueMinor: totals.vatMinor - totals.refundVatMinor - vatOnExpenses, taxableSalesMinor: totals.netMinor },
    unpaid: sales
      .map((s) => ({ key: s.key, ref: s.ref, type: s.type, at: s.at.toISOString(), customerId: s.customerId, customerName: look.customers?.get(s.customerId), dueMinor: Math.max(0, s.totalMinor - s.paidMinor) }))
      .filter((u) => u.dueMinor > 0)
      .sort((a, b) => b.dueMinor - a.dueMinor)
      .slice(0, 25),
  };
}

const csvCell = (v: string | number | undefined): string => {
  const s = v === undefined ? "" : String(v);
  // A cell starting with =, +, - or @ would run as a formula in a spreadsheet: a customer's name must never do that.
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const csv = (head: string[], rows: Array<Array<string | number | undefined>>): string => [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
/** "125.50" from 12550: amounts in a CSV are plain numbers a spreadsheet can add up. */
export const amount = (minor: number): string => (minor / 100).toFixed(2);

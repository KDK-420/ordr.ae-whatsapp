import { Inject, Injectable } from "@nestjs/common";
import { addDays, localDateKey, localized, type Tenant, zonedToUtc } from "@ordr/domain";
import type { ClassRepository } from "../classes/types";
import { OrderService } from "../orders/order.service";
import type { CatalogRepository, ConversationRepository, OrderRepository, PaymentIntentRepository, PropertyRepository, ResourceRepository, TenantRepository } from "../ports";
import type { PaymentMethod, SuiteRepository } from "../suite/types";
import { TOKENS } from "../tokens";
import { amount, buildReport, csv, type FinancialReport, type Lookup, METHOD_LABEL, moneyOf, type PeriodData, type ReportTotals, type Sale, salesOf, totalsFor } from "./report";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/** The longest period one report covers. */
export const MAX_DAYS = 366;
/** Far enough ahead to mean "up to now" in a query. */
const FOREVER = new Date("2999-01-01T00:00:00Z");

export class ReportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportError";
  }
}

const daysBetween = (fromDate: string, toDate: string): number => Math.round((Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000) + 1;

/**
 * Financial reports for every kind of business: what was sold, what was collected, what is still
 * owed and what was spent, for any period. Loads the rows; the sums are in report.ts.
 */
@Injectable()
export class ReportsService {
  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.SuiteRepository) private readonly suite: SuiteRepository,
    @Inject(TOKENS.PaymentIntentRepository) private readonly intents: PaymentIntentRepository,
    @Inject(TOKENS.ClassRepository) private readonly classes: ClassRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.ResourceRepository) private readonly resources: ResourceRepository,
    @Inject(TOKENS.PropertyRepository) private readonly properties: PropertyRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(OrderService) private readonly orderService: OrderService,
  ) {}

  /** Overridable in tests. */
  now: () => Date = () => new Date();

  /** Checks a period and completes it: no dates means this month so far, in the business's timezone. */
  period(tenant: Pick<Tenant, "timezone">, from?: string, to?: string): { fromDate: string; toDate: string } {
    const today = localDateKey(this.now(), tenant.timezone || "Asia/Dubai");
    const fromDate = from || `${today.slice(0, 7)}-01`;
    const toDate = to || (from ? from : today);
    if (!DATE.test(fromDate) || !DATE.test(toDate) || Number.isNaN(Date.parse(`${fromDate}T00:00:00Z`)) || Number.isNaN(Date.parse(`${toDate}T00:00:00Z`))) throw new ReportError("from and to must be dates like 2026-12-31");
    if (toDate < fromDate) throw new ReportError("the last day is before the first day");
    if (daysBetween(fromDate, toDate) > MAX_DAYS) throw new ReportError("a report covers at most one year");
    return { fromDate, toDate };
  }

  private bounds(tenant: Pick<Tenant, "timezone">, fromDate: string, toDate: string): { from: Date; to: Date } {
    const tz = tenant.timezone || "Asia/Dubai";
    return { from: zonedToUtc(fromDate, "00:00", tz), to: zonedToUtc(addDays(toDate, 1), "00:00", tz) };
  }

  private async load(tenantId: string, bounds: { from: Date; to: Date }, fromDate: string, toDate: string, branchId?: string): Promise<PeriodData> {
    const [orders, passes, places, ledger, intents, expenses] = await Promise.all([
      this.orders.listCreated(tenantId, { ...bounds, branchId }),
      // Class sales and passes belong to the business, not to a branch: a branch report leaves them out.
      branchId ? Promise.resolve([]) : this.classes.listPasses(tenantId),
      branchId ? Promise.resolve([]) : this.classes.listBookings(tenantId, { createdFrom: bounds.from, createdTo: bounds.to }),
      // Money for a sale never arrives before the sale: from the start of the period up to now covers both what was collected in it and what its sales have been paid since.
      this.suite.listPayments(tenantId, { from: bounds.from, kind: "all", branchId }),
      this.intents.listPaid(tenantId, bounds.from, FOREVER),
      this.suite.listExpenses(tenantId, { fromDate, toDate, branchId }),
    ]);
    const inPeriod = (iso: string) => new Date(iso) >= bounds.from && new Date(iso) < bounds.to;
    const orderIds = new Set(orders.map((o) => o.id));
    return {
      orders,
      passes: passes.filter((p) => inPeriod(p.createdAt)),
      places,
      ledger,
      // With a branch chosen, only that branch's online payments count.
      intents: branchId ? intents.filter((i) => orderIds.has(i.orderId)) : intents,
      expenses,
    };
  }

  private async lookup(tenant: Tenant, names: boolean): Promise<Lookup> {
    const settings = await this.orderService.settingsFor(tenant.id);
    const lang = tenant.defaultLanguage || "en";
    const [branches, resources, properties, schedules, offerings] = await Promise.all([
      this.suite.listBranches(tenant.id, { includeInactive: true }),
      names ? this.resources.list(tenant.id, { includeInactive: true }) : Promise.resolve([]),
      names ? this.properties.list(tenant.id, { includeInactive: true }) : Promise.resolve([]),
      this.classes.listSchedules(tenant.id, { includeInactive: true }),
      this.catalog.listAllOfferings(tenant.id),
    ]);
    return {
      timezone: tenant.timezone || "Asia/Dubai",
      currency: settings.currency,
      blueprintId: tenant.blueprintId,
      vatRate: settings.vatRate,
      branches: new Map(branches.map((b) => [b.id, b.name])),
      resources: new Map(resources.map((r) => [r.id, localized(r.name, lang)])),
      properties: new Map(properties.map((p) => [p.id, localized(p.name, lang)])),
      schedules: new Map(schedules.map((s) => [s.id, { offeringId: s.offeringId, resourceId: s.resourceId }])),
      programs: new Map(offerings.filter((o) => o.type === "class").map((o) => [o.id, { name: localized(o.name, lang), priceMinor: o.priceMinor }])),
    };
  }

  private async tenant(tenantId: string): Promise<Tenant> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new ReportError("tenant not found");
    return tenant;
  }

  async report(tenantId: string, opts: { from?: string; to?: string; branchId?: string } = {}): Promise<FinancialReport> {
    const tenant = await this.tenant(tenantId);
    const { fromDate, toDate } = this.period(tenant, opts.from, opts.to);
    const bounds = this.bounds(tenant, fromDate, toDate);
    // The same number of days, straight before.
    const length = daysBetween(fromDate, toDate);
    const prevTo = addDays(fromDate, -1);
    const prevFrom = addDays(prevTo, -(length - 1));
    const prevBounds = this.bounds(tenant, prevFrom, prevTo);
    const [look, data, previous] = await Promise.all([this.lookup(tenant, true), this.load(tenantId, bounds, fromDate, toDate, opts.branchId), this.load(tenantId, prevBounds, prevFrom, prevTo, opts.branchId)]);
    const first = buildReport({ fromDate, toDate, bounds, data, look, previous: { fromDate: prevFrom, toDate: prevTo, totals: totalsFor(previous, look, prevBounds) } });
    // Names for the list of what is still owed.
    const people = await this.conversations.findCustomersByIds([...new Set(first.unpaid.map((u) => u.customerId))]);
    const names = new Map(people.map((c) => [c.id, c.name || (c.waId ? `+${c.waId}` : "")]));
    return { ...first, unpaid: first.unpaid.map((u) => ({ ...u, customerName: names.get(u.customerId) || undefined })) };
  }

  /** Totals only, for one business and period: the daily summary and the all-merchants view. */
  async totals(tenant: Tenant, fromDate: string, toDate: string): Promise<ReportTotals & { currency: string }> {
    const bounds = this.bounds(tenant, fromDate, toDate);
    const [look, data] = await Promise.all([this.lookup(tenant, false), this.load(tenant.id, bounds, fromDate, toDate)]);
    return { ...totalsFor(data, look, bounds), currency: look.currency };
  }

  /** Every business's totals for a period, largest sales first. Platform admins only. */
  async allMerchants(from?: string, to?: string): Promise<{ from: string; to: string; tenants: Array<{ tenantId: string; name: string; slug: string; blueprintId: string; currency: string; totals: ReportTotals }> }> {
    const { fromDate, toDate } = this.period({ timezone: "Asia/Dubai" }, from, to);
    const rows = [];
    for (const { tenant } of await this.tenants.list()) {
      const { currency, ...totals } = await this.totals(tenant, fromDate, toDate);
      rows.push({ tenantId: tenant.id, name: tenant.name, slug: tenant.slug, blueprintId: tenant.blueprintId, currency, totals });
    }
    rows.sort((a, b) => b.totals.salesMinor - a.totals.salesMinor || a.name.localeCompare(b.name));
    return { from: fromDate, to: toDate, tenants: rows };
  }

  /** Every payment and refund of the period, newest first, with who it was from: the Payments screen. */
  async payments(tenantId: string, opts: { from?: string; to?: string; branchId?: string } = {}): Promise<PaymentsView> {
    const tenant = await this.tenant(tenantId);
    const { fromDate, toDate } = this.period(tenant, opts.from, opts.to);
    const bounds = this.bounds(tenant, fromDate, toDate);
    const [look, data] = await Promise.all([this.lookup(tenant, true), this.load(tenantId, bounds, fromDate, toDate, opts.branchId)]);
    const { sales } = salesOf(data, look, moneyOf(data, bounds.from, bounds.to).paid);
    const lines = paymentLines(data, bounds, sales).reverse();
    const people = await this.conversations.findCustomersByIds([...new Set(lines.flatMap((l) => (l.customerId ? [l.customerId] : [])))]);
    const names = new Map(people.map((c) => [c.id, c.name || (c.waId ? `+${c.waId}` : "")]));
    const received = lines.filter((l) => l.kind === "payment");
    const refunds = lines.filter((l) => l.kind === "refund");
    const sum = (rows: PaymentLine[]) => rows.reduce((n, l) => n + l.amountMinor, 0);
    return {
      from: fromDate,
      to: toDate,
      timezone: tenant.timezone || "Asia/Dubai",
      currency: look.currency,
      receivedMinor: sum(received),
      refundedMinor: sum(refunds),
      count: received.length,
      refundCount: refunds.length,
      payments: lines.map((l) => ({ id: l.id, at: l.at.toISOString(), kind: l.kind, ref: l.ref, orderId: l.orderId, customerName: l.customerId ? names.get(l.customerId) || undefined : undefined, method: l.method, amountMinor: l.amountMinor, reference: l.reference, note: l.note, createdBy: l.createdBy })),
    };
  }

  /** A spreadsheet of the period for the accountant: every sale, every payment and refund, or every expense. */
  async export(tenantId: string, kind: "sales" | "payments" | "expenses", opts: { from?: string; to?: string; branchId?: string } = {}): Promise<{ filename: string; body: string }> {
    const tenant = await this.tenant(tenantId);
    const { fromDate, toDate } = this.period(tenant, opts.from, opts.to);
    const bounds = this.bounds(tenant, fromDate, toDate);
    const tz = tenant.timezone || "Asia/Dubai";
    const [look, data] = await Promise.all([this.lookup(tenant, true), this.load(tenantId, bounds, fromDate, toDate, opts.branchId)]);
    const filename = `${tenant.slug}-${kind}-${fromDate}-to-${toDate}.csv`;
    const time = (at: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(at);

    if (kind === "expenses") {
      return { filename, body: csv(["Date", "Category", "Paid to", "Note", `Amount (${look.currency})`, "VAT in the amount", "Amount without VAT"], [...data.expenses].reverse().map((e) => [e.date, e.category, e.vendor, e.note, amount(e.amountMinor), amount(e.vatMinor), amount(e.amountMinor - e.vatMinor)])) };
    }

    const { sales } = salesOf(data, look, moneyOf(data, bounds.from, bounds.to).paid);
    if (kind === "payments") {
      const lines = paymentLines(data, bounds, sales);
      return { filename, body: csv(["Date", "Time", "Kind", "For", "Method", `Amount (${look.currency})`, "Reference", "Note", "Recorded by"], lines.map((l) => [localDateKey(l.at, tz), time(l.at), l.kind === "refund" ? "Refund" : "Payment", l.ref, METHOD_LABEL[l.method] ?? l.method, amount(l.kind === "refund" ? -l.amountMinor : l.amountMinor), l.reference, l.note, l.createdBy])) };
    }

    const people = await this.conversations.findCustomersByIds([...new Set(sales.map((s) => s.customerId))]);
    const names = new Map(people.map((c) => [c.id, c.name || (c.waId ? `+${c.waId}` : "")]));
    return {
      filename,
      body: csv(
        ["Date", "Time", "Reference", "Type", "Status", "Customer", "From", "Items", `Total (${look.currency})`, "VAT in the total", "Total without VAT", "Discount", "Delivery fee", "Paid", "Still owed"],
        sales
          .sort((a, b) => a.at.getTime() - b.at.getTime())
          .map((s) => [localDateKey(s.at, tz), time(s.at), s.ref, s.type, s.status, names.get(s.customerId), s.source, s.lines.map((l) => `${l.quantity} x ${l.title}`).join("; "), amount(s.totalMinor), amount(s.vatMinor), amount(s.totalMinor - s.vatMinor), amount(s.discountMinor), amount(s.deliveryFeeMinor), amount(s.paidMinor), amount(Math.max(0, s.totalMinor - s.paidMinor))]),
      ),
    };
  }
}

interface PaymentLine {
  id: string;
  at: Date;
  kind: "payment" | "refund";
  /** "#42", "Pass" or "Class". */
  ref: string;
  orderId?: string;
  customerId?: string;
  method: PaymentMethod;
  amountMinor: number;
  reference?: string;
  note?: string;
  createdBy?: string;
}

export interface PaymentsView {
  from: string;
  to: string;
  timezone: string;
  currency: string;
  receivedMinor: number;
  refundedMinor: number;
  count: number;
  refundCount: number;
  payments: Array<Omit<PaymentLine, "at" | "customerId"> & { at: string; customerName?: string }>;
}

/** The money that moved in the period, oldest first: what the desk wrote down, and online checkouts that went through without a desk entry. */
function paymentLines(data: PeriodData, bounds: { from: Date; to: Date }, sales: Sale[]): PaymentLine[] {
  const bySale = new Map(sales.map((s) => [s.key, s]));
  const orders = new Map(data.orders.map((o) => [o.id, o]));
  const lines: PaymentLine[] = [];
  const online = new Set(data.ledger.filter((p) => p.orderId && p.method === "online" && p.kind === "payment").map((p) => p.orderId));
  // Money for an order that was later cancelled is still money that moved: its number and customer come from the order itself.
  const who = (key: string, orderId?: string) => {
    const sale = bySale.get(key);
    const order = orderId ? orders.get(orderId) : undefined;
    return { ref: sale?.ref ?? (order ? `#${order.number}` : key.startsWith("p:") ? "Pass" : key.startsWith("c:") ? "Class" : "Order"), customerId: sale?.customerId ?? order?.customerId };
  };
  for (const p of data.ledger) {
    const at = new Date(p.createdAt);
    if (at < bounds.from || at >= bounds.to) continue;
    const key = p.orderId ? `o:${p.orderId}` : p.passId ? `p:${p.passId}` : `c:${p.classBookingId}`;
    lines.push({ id: p.id, at, kind: p.kind, ...who(key, p.orderId), orderId: p.orderId, method: p.method, amountMinor: p.amountMinor, reference: p.reference, note: p.note, createdBy: p.createdBy });
  }
  for (const i of data.intents) {
    if (online.has(i.orderId) || !i.paidAt) continue;
    const at = new Date(i.paidAt);
    if (at < bounds.from || at >= bounds.to) continue;
    lines.push({ id: `intent:${i.id}`, at, kind: "payment", ...who(`o:${i.orderId}`, i.orderId), orderId: i.orderId, method: "online", amountMinor: i.amountMinor, reference: i.providerRef });
  }
  return lines.sort((a, b) => a.at.getTime() - b.at.getTime());
}

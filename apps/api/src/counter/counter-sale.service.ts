import { randomBytes } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { machineFor } from "@ordr/flow-schema";
import { addDays, localDateKey, zonedToUtc, type Order, type OrderItem, type Tenant } from "@ordr/domain";
import { OrderService } from "../orders/order.service";
import type { ConversationRepository, OrderRepository } from "../ports";
import { SuiteService } from "../suite/suite.service";
import type { SuiteRepository } from "../suite/types";
import { TOKENS } from "../tokens";
import { CounterError, type CounterSession } from "./counter.service";
import { counterText, type CounterLang } from "./counter.i18n";
import { receiptSettings } from "./counter.catalogue";
import type { CounterCatalogue } from "./counter.catalogue";
import { invoiceNo, receiptHtml, receiptText, type ReceiptItem, type ReceiptSale } from "./receipt";
import { buildSale, type ComputedSale, type SaleInput, type SaleRow } from "./sale";
import { daySummary, type DaySummary } from "./day";

/** A counter customer who gave no number. One per tenant, as the suite's own till uses. */
const WALK_IN_WA_ID = "pos:walk-in";

/** AED to fils. Every figure the counter computes is money to two decimals. */
const minor = (aed: number): number => Math.round(aed * 100);

/** A sale that ended in one of these is not part of what the shop took today. */
const CANCELLED = new Set(["cancelled", "rejected", "void", "refunded"]);

/** A weighed line keeps quantity 1 and carries the amount; a counted one carries whole units. */
const WEIGHED_UNITS = new Set(["kg", "g", "l", "ml"]);

/**
 * Takes the sale the counter screen sends, prices it by the shop's own rules and writes it as an
 * ordinary order of this tenant, so the day report, the reports and the dashboard see it without
 * knowing the counter exists. It answers with the invoice, ready to print and to send.
 */
@Injectable()
export class CounterSaleService {
  private readonly logger = new Logger(CounterSaleService.name);

  constructor(
    @Inject(OrderService) private readonly orderService: OrderService,
    @Inject(SuiteService) private readonly suite: SuiteService,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.ConversationRepository) private readonly customers: ConversationRepository,
    @Inject(TOKENS.SuiteRepository) private readonly repo: SuiteRepository,
  ) {}

  /**
   * The `sale` action. Everything the screen sends is read here and nothing is trusted: a line may
   * name a product and an amount, and at most a label price that rounds to the catalogue's own.
   */
  async sell(
    tenant: Tenant,
    session: CounterSession,
    catalogue: CounterCatalogue,
    body: Record<string, unknown>,
    lang: CounterLang,
  ): Promise<{ sale: { id: number; no: string; total: number; change: number; customer: string | null }; html: string; text: string }> {
    const input = readSaleInput(body);
    const result = buildSale(input, {
      product: (id) => catalogue.product(id),
      isOwner: session.owner !== null,
      maxDiscountPercent: maxDiscount(tenant),
    });
    if (!result.ok) throw new CounterError(400, counterText(result.error.en, lang, ...result.error.args));

    const order = await this.record(tenant, session, result.sale);
    const no = invoiceNo(order.number);
    const slip = this.invoice(tenant, session, result.sale, no, order.createdAt);

    this.logger.log(`counter sale ${no} at ${tenant.slug}: ${result.sale.rows.length} line(s), ${result.sale.total} AED by ${who(session)}`);
    return {
      sale: { id: order.number, no, total: result.sale.total, change: result.sale.change, customer: result.sale.customer },
      html: receiptHtml(slip, receiptSettings(tenant)),
      text: receiptText(slip, receiptSettings(tenant)),
    };
  }

  /**
   * The `day` action: how the shop's own day has gone, as the till asks for it. Only this till's
   * sales (`source: "pos"`) — an order a customer placed on the website is not money that came
   * across this counter, and the old application's till never saw one.
   *
   * The day is the shop's local day, not UTC: a sale rung up at 01:00 in Abu Dhabi belongs to
   * that date, and reading it in UTC would file it under the day before.
   */
  async day(tenant: Tenant, at = new Date()): Promise<DaySummary> {
    const tz = tenant.timezone || "Asia/Dubai";
    const key = localDateKey(at, tz);
    const from = zonedToUtc(key, "00:00", tz);
    const to = zonedToUtc(addDays(key, 1), "00:00", tz);
    const orders = await this.orders.listCreated(tenant.id, { from, to });
    return daySummary(
      key,
      orders
        .filter((o) => o.source === "pos")
        .map((o) => ({ totalMinor: o.totalMinor, method: o.paymentMethod ?? null, cancelled: CANCELLED.has(o.status) })),
    );
  }

  /** Writes the sale as an order, and the money taken against it. */
  private async record(tenant: Tenant, session: CounterSession, sale: ComputedSale): Promise<Order> {
    const branch = await this.suite.branch(tenant.id);
    const blueprint = await this.orderService.blueprintFor(tenant.id);
    const phone = sale.customer?.replace(/\D/g, "") || undefined;
    const customer = await this.customers.upsertCustomer(tenant.id, phone ?? WALK_IN_WA_ID, phone ? undefined : "Walk-in");
    const now = new Date();

    const order = await this.orderService.placeThrough(
      tenant.id,
      (outbox) =>
        this.orders.create(
          {
            tenantId: tenant.id,
            customerId: customer.id,
            kind: "order",
            // A sale at a counter is over the moment it is rung up: the customer is already
            // walking out with the goods. It is never "placed", or a till would set off the
            // new-order alert on the phone app and sit in the Orders list all day.
            initialStatus: finishedStatus(machineFor(blueprint, "order")),
            // Nothing is delivered or prepared: the customer is at the counter with the goods.
            fulfillmentType: "pickup",
            source: "pos",
            items: sale.rows.map(orderLine),
            currency: "AED",
            subtotalMinor: minor(sale.subtotal),
            deliveryFeeMinor: 0,
            // Whether this tenant charges VAT and what is inside the total is the invoice's own
            // business; the order carries the money as it was taken.
            vatMinor: 0,
            totalMinor: minor(sale.total),
            paymentStatus: sale.unpaid ? "unpaid" : "paid",
            paymentMethod: sale.method,
            branchId: branch.id,
            contactPhone: phone,
            discountMinor: minor(sale.discount),
            notes: sale.orderRef ? `Talabat ${sale.orderRef}` : undefined,
            publicToken: randomBytes(16).toString("base64url"),
            firedAt: now,
            completedAt: now,
          },
          outbox,
        ),
      { branchId: branch.id, source: "pos" },
    );

    // Talabat pays its own way later, so nothing is taken at the counter and no payment is written.
    if (!sale.unpaid) {
      await this.repo.addPayment({
        tenantId: tenant.id,
        orderId: order.id,
        branchId: branch.id,
        method: sale.method === "cash" ? "cash" : sale.method === "card" ? "card" : "transfer",
        amountMinor: minor(sale.total),
        tenderedMinor: sale.method === "cash" ? minor(sale.paid) : undefined,
        changeMinor: sale.method === "cash" ? minor(sale.change) : undefined,
        createdBy: who(session),
      });
    }
    return order;
  }

  /** The sale as the invoice needs it. */
  private invoice(tenant: Tenant, session: CounterSession, sale: ComputedSale, no: string, createdAt: string): ReceiptSale {
    void tenant;
    return {
      no,
      at: new Date(createdAt),
      staffName: session.owner?.name ?? session.staff?.name ?? "",
      items: sale.rows.map(
        (r): ReceiptItem => ({ nameEn: r.product.nameEn, nameAr: r.product.nameAr, unit: r.product.unit, qty: r.qty, price: r.price, lineTotal: r.lineTotal }),
      ),
      subtotal: sale.subtotal,
      discount: sale.discount,
      total: sale.total,
      paid: sale.paid,
      changeDue: sale.change,
      method: sale.method,
      orderRef: sale.orderRef,
    };
  }
}

/**
 * The state a finished sale starts in. A counter sale has nothing left to do, so it begins in the
 * machine's own completed state rather than its initial one. "completed" when the machine has it;
 * otherwise the first terminal state that is not a cancellation; and if a machine names no such
 * state, its initial one, because inventing a state the machine does not know would be worse.
 */
export function finishedStatus(machine: { initial: string; terminal: string[] }): string {
  const done = machine.terminal.filter((s) => s !== "cancelled" && s !== "rejected" && s !== "void");
  return done.includes("completed") ? "completed" : (done[0] ?? machine.initial);
}

/** One priced counter line as an order line. */
export function orderLine(row: SaleRow): OrderItem {
  const weighed = WEIGHED_UNITS.has(row.product.unit ?? "") || !Number.isInteger(row.qty);
  return {
    offeringId: row.product.id,
    title: row.product.nameEn,
    quantity: weighed ? 1 : row.qty,
    unitPriceMinor: minor(row.price),
    modifiers: [],
    lineTotalMinor: minor(row.lineTotal),
    measure: weighed ? row.qty : undefined,
    measureUnit: weighed ? (row.product.unit ?? undefined) : undefined,
    lineSource: row.source === "scan" ? "label" : "hand",
  };
}

/** Who took the sale, for the payment's own record. */
const who = (session: CounterSession): string =>
  session.owner !== null ? `owner:${session.owner.name}` : `staff:${session.staff?.number ?? "?"}`;

/** The percent a staff member may take off, from the tenant's settings. */
function maxDiscount(tenant: Tenant): number {
  const settings = tenant.settings as { counter?: { maxDiscountPercent?: unknown } } | null | undefined;
  const value = settings?.counter?.maxDiscountPercent;
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : 10;
}

/** The screen's body, read without trusting any of it. */
export function readSaleInput(body: Record<string, unknown>): SaleInput {
  const raw = Array.isArray(body.lines) ? body.lines : [];
  const discount = body.discount !== null && typeof body.discount === "object" ? (body.discount as Record<string, unknown>) : null;
  return {
    lines: raw.map((l) => {
      const line = l !== null && typeof l === "object" ? (l as Record<string, unknown>) : {};
      return {
        id: typeof line.id === "string" ? line.id : "",
        qty: Number(line.qty ?? 0),
        line: line.line === null || line.line === undefined ? null : Number(line.line),
        source: typeof line.source === "string" ? line.source : null,
      };
    }),
    method: typeof body.method === "string" ? body.method : "",
    paid: Number(body.paid ?? 0),
    customer: typeof body.customer === "string" ? body.customer : "",
    discount: discount ? { type: typeof discount.type === "string" ? discount.type : null, value: Number(discount.value ?? 0) } : null,
    orderRef: typeof body.order_ref === "string" ? body.order_ref : "",
    talabatTotal: body.talabat_total === null || body.talabat_total === undefined ? null : Number(body.talabat_total),
  };
}

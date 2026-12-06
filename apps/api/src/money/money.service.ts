import { Inject, Injectable } from "@nestjs/common";
import type { Order } from "@ordr/domain";
import type { ClassBooking, ClassPass, ClassRepository } from "../classes/types";
import type { CatalogRepository, OrderRepository, PaymentIntentRepository } from "../ports";
import { RealtimeHub } from "../suite/realtime";
import { type Expense, type ExpenseInput, type OrderPaymentRecord, PAYMENT_METHODS, type PaymentMethod, type SuiteRepository } from "../suite/types";
import { TOKENS } from "../tokens";

export class MoneyError extends Error {
  constructor(
    readonly code: "not_found" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "MoneyError";
  }
}

/** Where a sale stands: what it costs, what came in, what went back, what is still owed. */
export interface MoneyView {
  totalMinor: number;
  paidMinor: number;
  refundedMinor: number;
  /** Still owed: the total less everything received. Money given back does not make it owed again. */
  dueMinor: number;
  /** The most that can still be written down as received: the total less what was kept. */
  payableMinor: number;
  /** What could still be given back: received less already refunded. */
  refundableMinor: number;
  entries: OrderPaymentRecord[];
}

export interface PayInput {
  method: PaymentMethod;
  /** Omitted: everything still owed (a payment) or everything received (a refund). */
  amountMinor?: number;
  reference?: string;
  note?: string;
  actor?: string;
}

/** Orders in these states took no money and should take none. */
const CALLED_OFF = new Set(["cancelled", "rejected", "failed", "no_show", "expired"]);
const clip = (v: string | undefined, max: number): string | undefined => v?.trim().slice(0, max) || undefined;

/**
 * The money ledger for every kind of business: staff write down what a customer paid for an
 * order, a booking, a class pass or a single class, and what was given back. Nothing here moves
 * money; it records what happened at the desk so the reports can show collected and owed.
 */
@Injectable()
export class MoneyService {
  constructor(
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.SuiteRepository) private readonly repo: SuiteRepository,
    @Inject(TOKENS.PaymentIntentRepository) private readonly intents: PaymentIntentRepository,
    @Inject(TOKENS.ClassRepository) private readonly classes: ClassRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(RealtimeHub) private readonly hub: RealtimeHub,
  ) {}

  private view(totalMinor: number, entries: OrderPaymentRecord[], extraPaidMinor = 0): MoneyView {
    const paidMinor = entries.filter((e) => e.kind === "payment").reduce((n, e) => n + e.amountMinor, 0) + extraPaidMinor;
    const refundedMinor = entries.filter((e) => e.kind === "refund").reduce((n, e) => n + e.amountMinor, 0);
    return { totalMinor, paidMinor, refundedMinor, dueMinor: Math.max(0, totalMinor - paidMinor), payableMinor: Math.max(0, totalMinor - (paidMinor - refundedMinor)), refundableMinor: Math.max(0, paidMinor - refundedMinor), entries };
  }

  private check(input: PayInput, limitMinor: number, nothing: string, tooMuch: string, usualMinor = limitMinor): number {
    if (!PAYMENT_METHODS.includes(input.method)) throw new MoneyError("invalid", "choose how it was paid");
    if (limitMinor <= 0) throw new MoneyError("invalid", nothing);
    const amount = input.amountMinor ?? (usualMinor || limitMinor);
    if (!Number.isInteger(amount) || amount <= 0) throw new MoneyError("invalid", "the amount must be more than zero");
    if (amount > limitMinor) throw new MoneyError("invalid", tooMuch);
    return amount;
  }

  // ---- orders, bookings, stays ----

  private async order(tenantId: string, orderId: string): Promise<Order> {
    const order = await this.orders.findById(tenantId, orderId);
    if (!order) throw new MoneyError("not_found", "order not found");
    return order;
  }

  private async orderView(order: Order): Promise<MoneyView> {
    const entries = await this.repo.listPayments(order.tenantId, { orderId: order.id, kind: "all" });
    // A card payment taken by the online checkout is money received, though the ledger has no line for it.
    const intent = entries.some((e) => e.method === "online" && e.kind === "payment") ? null : await this.intents.findByOrder(order.tenantId, order.id);
    const online = intent?.status === "paid" ? intent.amountMinor : 0;
    // An order marked paid with nothing written down (older data) is taken as paid in full.
    const trusted = order.paymentStatus === "paid" && entries.length === 0 && online === 0 ? order.totalMinor : online;
    return this.view(order.totalMinor, entries, trusted);
  }

  async orderMoney(tenantId: string, orderId: string): Promise<MoneyView> {
    return this.orderView(await this.order(tenantId, orderId));
  }

  /** Writes down money received for an order and marks it paid once the total is covered. */
  async payOrder(tenantId: string, orderId: string, input: PayInput): Promise<{ order: Order; money: MoneyView }> {
    const order = await this.order(tenantId, orderId);
    if (CALLED_OFF.has(order.status)) throw new MoneyError("invalid", `this order is ${order.status.replace(/_/g, " ")}; no payment is due`);
    const before = await this.orderView(order);
    const amount = this.check(input, before.payableMinor, "this order is already paid", "the amount is more than what is still owed", before.dueMinor);
    await this.repo.addPayment({ tenantId, orderId, branchId: order.branchId, method: input.method, amountMinor: amount, reference: clip(input.reference, 80), note: clip(input.note, 200), createdBy: input.actor });
    // Paid once the total is covered; an order paid in full stays paid after part of it was given back.
    const covered = before.paidMinor - before.refundedMinor + amount >= order.totalMinor || (order.paymentStatus === "paid" && before.dueMinor === 0);
    const updated = await this.orders.patch(tenantId, orderId, { paymentStatus: covered ? "paid" : "pending", paymentMethod: input.method });
    this.hub.emit(tenantId, { type: "order.paid", orderId, branchId: order.branchId });
    return { order: updated, money: await this.orderView(updated) };
  }

  /** Writes down money given back. The money itself is returned by staff: nothing is sent to a card or a bank from here. */
  async refundOrder(tenantId: string, orderId: string, input: PayInput): Promise<{ order: Order; money: MoneyView }> {
    const order = await this.order(tenantId, orderId);
    const before = await this.orderView(order);
    const amount = this.check(input, before.refundableMinor, "nothing was received for this order, so there is nothing to give back", "the amount is more than what was received");
    await this.repo.addPayment({ tenantId, orderId, branchId: order.branchId, kind: "refund", method: input.method, amountMinor: amount, reference: clip(input.reference, 80), note: clip(input.note, 200), createdBy: input.actor });
    const updated = amount >= before.refundableMinor ? await this.orders.patch(tenantId, orderId, { paymentStatus: "refunded" }) : order;
    this.hub.emit(tenantId, { type: "order.paid", orderId, branchId: order.branchId });
    return { order: updated, money: await this.orderView(updated) };
  }

  // ---- class passes ----

  private async pass(tenantId: string, passId: string): Promise<ClassPass> {
    const pass = await this.classes.getPass(tenantId, passId);
    if (!pass) throw new MoneyError("not_found", "pass not found");
    return pass;
  }

  async passMoney(tenantId: string, passId: string): Promise<MoneyView> {
    const pass = await this.pass(tenantId, passId);
    return this.view(pass.pricePaidMinor, await this.repo.listPayments(tenantId, { passId, kind: "all" }));
  }

  async payPass(tenantId: string, passId: string, input: PayInput): Promise<MoneyView> {
    const before = await this.passMoney(tenantId, passId);
    const amount = this.check(input, before.payableMinor, "this pass is already paid", "the amount is more than what is still owed", before.dueMinor);
    await this.repo.addPayment({ tenantId, passId, method: input.method, amountMinor: amount, reference: clip(input.reference, 80), note: clip(input.note, 200), createdBy: input.actor });
    return this.passMoney(tenantId, passId);
  }

  async refundPass(tenantId: string, passId: string, input: PayInput): Promise<MoneyView> {
    const before = await this.passMoney(tenantId, passId);
    const amount = this.check(input, before.refundableMinor, "nothing was received for this pass, so there is nothing to give back", "the amount is more than what was received");
    await this.repo.addPayment({ tenantId, passId, kind: "refund", method: input.method, amountMinor: amount, reference: clip(input.reference, 80), note: clip(input.note, 200), createdBy: input.actor });
    return this.passMoney(tenantId, passId);
  }

  /** Money for several passes at once, for the list of a family's passes. Unknown ids are left out. */
  async passesMoney(tenantId: string, passIds: string[]): Promise<Record<string, { totalMinor: number; paidMinor: number; refundedMinor: number; dueMinor: number }>> {
    const out: Record<string, { totalMinor: number; paidMinor: number; refundedMinor: number; dueMinor: number }> = {};
    for (const id of [...new Set(passIds)].slice(0, 200)) {
      const pass = await this.classes.getPass(tenantId, id);
      if (!pass) continue;
      const v = this.view(pass.pricePaidMinor, await this.repo.listPayments(tenantId, { passId: id, kind: "all" }));
      out[id] = { totalMinor: v.totalMinor, paidMinor: v.paidMinor, refundedMinor: v.refundedMinor, dueMinor: v.dueMinor };
    }
    return out;
  }

  // ---- a single class place, paid at the venue ----

  private async place(tenantId: string, bookingId: string): Promise<{ booking: ClassBooking; feeMinor: number }> {
    const booking = await this.classes.getBooking(tenantId, bookingId);
    if (!booking) throw new MoneyError("not_found", "class booking not found");
    // A place taken from a pass was paid for with the pass.
    if (booking.passId) return { booking, feeMinor: 0 };
    const schedule = await this.classes.getSchedule(tenantId, booking.scheduleId);
    const program = schedule ? await this.catalog.getOffering(tenantId, schedule.offeringId) : null;
    return { booking, feeMinor: program?.priceMinor ?? 0 };
  }

  async placeMoney(tenantId: string, bookingId: string): Promise<MoneyView> {
    const { feeMinor } = await this.place(tenantId, bookingId);
    return this.view(feeMinor, await this.repo.listPayments(tenantId, { classBookingId: bookingId, kind: "all" }));
  }

  async payPlace(tenantId: string, bookingId: string, input: PayInput): Promise<MoneyView> {
    const { booking } = await this.place(tenantId, bookingId);
    if (booking.passId) throw new MoneyError("invalid", "this place was taken from a pass; nothing more is due");
    if (booking.status === "cancelled" || booking.status === "waitlisted") throw new MoneyError("invalid", `this place is ${booking.status}; no payment is due`);
    const before = await this.placeMoney(tenantId, bookingId);
    const amount = this.check(input, before.payableMinor, "this class is already paid", "the amount is more than what is still owed", before.dueMinor);
    await this.repo.addPayment({ tenantId, classBookingId: bookingId, method: input.method, amountMinor: amount, reference: clip(input.reference, 80), note: clip(input.note, 200), createdBy: input.actor });
    return this.placeMoney(tenantId, bookingId);
  }

  async refundPlace(tenantId: string, bookingId: string, input: PayInput): Promise<MoneyView> {
    const before = await this.placeMoney(tenantId, bookingId);
    const amount = this.check(input, before.refundableMinor, "nothing was received for this class, so there is nothing to give back", "the amount is more than what was received");
    await this.repo.addPayment({ tenantId, classBookingId: bookingId, kind: "refund", method: input.method, amountMinor: amount, reference: clip(input.reference, 80), note: clip(input.note, 200), createdBy: input.actor });
    return this.placeMoney(tenantId, bookingId);
  }

  /** What each place in one session costs, has paid and still owes, for the roster. Places taken from a pass are left out: they owe nothing. */
  async sessionMoney(tenantId: string, scheduleId: string, date: string): Promise<Record<string, { feeMinor: number; paidMinor: number; refundedMinor: number; dueMinor: number }>> {
    const schedule = await this.classes.getSchedule(tenantId, scheduleId);
    if (!schedule) throw new MoneyError("not_found", "class not found");
    const feeMinor = (await this.catalog.getOffering(tenantId, schedule.offeringId))?.priceMinor ?? 0;
    const out: Record<string, { feeMinor: number; paidMinor: number; refundedMinor: number; dueMinor: number }> = {};
    for (const b of await this.classes.listBookings(tenantId, { scheduleId, date })) {
      if (b.passId || b.status === "waitlisted" || b.status === "cancelled") continue;
      const v = this.view(feeMinor, await this.repo.listPayments(tenantId, { classBookingId: b.id, kind: "all" }));
      out[b.id] = { feeMinor, paidMinor: v.paidMinor, refundedMinor: v.refundedMinor, dueMinor: v.dueMinor };
    }
    return out;
  }

  // ---- expenses ----

  listExpenses(tenantId: string, fromDate: string, toDate: string): Promise<Expense[]> {
    return this.repo.listExpenses(tenantId, { fromDate, toDate });
  }

  private checkExpense(e: ExpenseInput): void {
    if (!Number.isInteger(e.amountMinor) || e.amountMinor <= 0) throw new MoneyError("invalid", "the amount must be more than zero");
    const vat = e.vatMinor ?? 0;
    if (!Number.isInteger(vat) || vat < 0 || vat >= e.amountMinor) throw new MoneyError("invalid", "the VAT must be less than the amount");
  }

  async addExpense(tenantId: string, input: ExpenseInput): Promise<Expense> {
    this.checkExpense(input);
    return this.repo.addExpense(tenantId, input);
  }

  /** Replaces an expense: every field is given again, so the amount and its VAT are always checked together. */
  async updateExpense(tenantId: string, id: string, input: ExpenseInput): Promise<Expense> {
    this.checkExpense(input);
    const updated = await this.repo.updateExpense(tenantId, id, { ...input, vatMinor: input.vatMinor ?? 0, vendor: input.vendor ?? "", note: input.note ?? "", branchId: input.branchId ?? "" });
    if (!updated) throw new MoneyError("not_found", "expense not found");
    return updated;
  }

  async deleteExpense(tenantId: string, id: string): Promise<void> {
    if (!(await this.repo.deleteExpense(tenantId, id))) throw new MoneyError("not_found", "expense not found");
  }
}

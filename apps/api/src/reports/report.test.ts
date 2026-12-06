import type { Order } from "@ordr/domain";
import { describe, expect, it } from "vitest";
import type { ClassBooking, ClassPass } from "../classes/types";
import type { PaymentIntentRecord } from "../ports";
import type { Expense, OrderPaymentRecord } from "../suite/types";
import { amount, buildReport, csv, type Lookup, type PeriodData, totalsFor } from "./report";

const TZ = "Asia/Dubai";
/** December 2026 in Dubai. */
const bounds = { from: new Date("2026-11-30T20:00:00Z"), to: new Date("2026-12-31T20:00:00Z") };

let n = 0;
const order = (p: Partial<Order>): Order =>
  ({ id: `o${++n}`, tenantId: "t", number: n, kind: "order", status: "completed", fulfillmentType: "pickup", source: "whatsapp", customerId: "c1", items: [{ offeringId: "x", title: "Fries", quantity: 2, unitPriceMinor: 1050, modifiers: [], lineTotalMinor: 2100 }], currency: "AED", subtotalMinor: 2100, deliveryFeeMinor: 0, vatMinor: 100, totalMinor: 2100, paymentStatus: "unpaid", createdAt: "2026-12-05T08:00:00Z", updatedAt: "2026-12-05T08:00:00Z", ...p }) as Order;
const pay = (p: Partial<OrderPaymentRecord>): OrderPaymentRecord => ({ id: `p${++n}`, tenantId: "t", kind: "payment", method: "cash", amountMinor: 0, createdAt: "2026-12-05T09:00:00Z", ...p });
const look: Lookup = {
  timezone: TZ,
  currency: "AED",
  blueprintId: "academy",
  vatRate: 0.05,
  branches: new Map(),
  resources: new Map([["r1", "Coach Omar"]]),
  properties: new Map([["prop1", "Palm Lagoon"]]),
  schedules: new Map([["s1", { offeringId: "kids", resourceId: "r1" }]]),
  programs: new Map([["kids", { name: "Kids Foil", priceMinor: 9000 }]]),
};
const none: PeriodData = { orders: [], passes: [], places: [], ledger: [], intents: [], expenses: [] };
const build = (data: Partial<PeriodData>) => buildReport({ fromDate: "2026-12-01", toDate: "2026-12-31", bounds, data: { ...none, ...data }, look, previous: { fromDate: "2026-10-31", toDate: "2026-11-30", totals: totalsFor(none, look, bounds) } });

describe("financial report", () => {
  it("adds up sales, leaves out what was called off, and counts each on the day it was ordered", () => {
    const a = order({ createdAt: "2026-12-05T08:00:00Z", discountMinor: 200 });
    const b = order({ createdAt: "2026-12-05T21:30:00Z", totalMinor: 4200, vatMinor: 200, source: "web", fulfillmentType: "delivery", deliveryFeeMinor: 1000 });
    const r = build({ orders: [a, b, order({ status: "cancelled" }), order({ status: "rejected" }), order({ status: "pending_payment" })] });
    expect(r.totals).toMatchObject({ salesMinor: 6300, vatMinor: 300, netMinor: 6000, count: 2, averageMinor: 3150, cancelled: 2, discountMinor: 200, deliveryFeeMinor: 1000, unpaidMinor: 6300, collectedMinor: 0, profitMinor: 6000 });
    // 21:30 UTC on the 5th is already the 6th in Dubai.
    expect(r.byDay.filter((d) => d.count).map((d) => [d.date, d.salesMinor])).toEqual([["2026-12-05", 2100], ["2026-12-06", 4200]]);
    expect(r.byDay).toHaveLength(31);
    expect(r.bySource.map((g) => [g.label, g.salesMinor])).toEqual([["Website", 4200], ["WhatsApp", 2100]]);
    expect(r.byFulfilment?.map((g) => g.label)).toEqual(["Delivery", "Pickup"]);
    expect(r.topItems).toEqual([{ title: "Fries", quantity: 4, salesMinor: 4200 }]);
  });

  it("counts money on the day it moved, by method, and works out what is still owed", () => {
    const a = order({ totalMinor: 2100 });
    const b = order({ totalMinor: 5000, vatMinor: 238 });
    const c = order({ totalMinor: 3000, vatMinor: 143, paymentStatus: "paid" });
    const online = order({ totalMinor: 1000, vatMinor: 48, paymentStatus: "paid", status: "paid" });
    const intent = { id: "i1", tenantId: "t", orderId: online.id, provider: "mock", amountMinor: 1000, currency: "AED", status: "paid", checkoutUrl: "", expiresAt: "2026-12-06T00:00:00Z", createdAt: "2026-12-05T08:00:00Z", paidAt: "2026-12-05T08:05:00Z" } as unknown as PaymentIntentRecord;
    const ledger = [
      pay({ orderId: a.id, amountMinor: 2100, method: "cash" }),
      pay({ orderId: b.id, amountMinor: 2000, method: "card" }),
      pay({ orderId: b.id, amountMinor: 500, method: "card", kind: "refund", createdAt: "2026-12-06T09:00:00Z" }),
      // Paid in January for a December sale: not December's money, but the sale is no longer owed.
      pay({ orderId: b.id, amountMinor: 3500, method: "transfer", createdAt: "2027-01-03T09:00:00Z" }),
    ];
    const r = build({ orders: [a, b, c, online], ledger, intents: [intent] });
    expect(r.totals).toMatchObject({ salesMinor: 11100, collectedMinor: 5100, refundedMinor: 500, unpaidMinor: 0 });
    expect(r.byMethod).toEqual([
      { method: "cash", amountMinor: 2100, count: 1, refundedMinor: 0 },
      { method: "card", amountMinor: 2000, count: 1, refundedMinor: 500 },
      { method: "online", amountMinor: 1000, count: 1, refundedMinor: 0 },
    ]);
    expect(r.byDay.find((d) => d.date === "2026-12-06")?.collectedMinor).toBe(-500);
    expect(r.unpaid).toEqual([]);

    const owed = build({ orders: [a, b], ledger: ledger.slice(0, 3) });
    // The 500 given back is not owed again: 5,000 less the 2,000 received.
    expect(owed.totals.unpaidMinor).toBe(3000);
    expect(owed.unpaid.map((u) => [u.ref, u.dueMinor])).toEqual([[`#${b.number}`, 3000]]);
  });

  it("counts class passes and single classes, but not places taken from a pass or on the waiting list", () => {
    const pass = { id: "pass1", tenantId: "t", customerId: "c1", participantId: "k1", name: "10 sessions", sessionsTotal: 10, sessionsUsed: 1, validFrom: "2026-12-01", validUntil: "2027-02-28", offeringIds: [], pricePaidMinor: 80000, status: "active", createdAt: "2026-12-02T08:00:00Z" } as ClassPass;
    const place = (p: Partial<ClassBooking>): ClassBooking => ({ id: `b${++n}`, tenantId: "t", scheduleId: "s1", date: "2026-12-07", startAt: "2026-12-07T13:00:00Z", customerId: "c2", participantId: "k2", status: "booked", source: "whatsapp", createdAt: "2026-12-03T08:00:00Z", updatedAt: "2026-12-03T08:00:00Z", ...p });
    const single = place({});
    const r = build({ passes: [pass, { ...pass, id: "pass2", status: "cancelled" }], places: [single, place({ passId: "pass1" }), place({ status: "waitlisted" }), place({ status: "cancelled" })], ledger: [pay({ passId: "pass1", amountMinor: 50000, method: "transfer" }), pay({ classBookingId: single.id, amountMinor: 9000 })] });
    expect(r.totals).toMatchObject({ salesMinor: 89000, count: 2, cancelled: 2, collectedMinor: 59000, unpaidMinor: 30000 });
    expect(r.totals.vatMinor).toBe(3810 + 429);
    expect(r.classes).toMatchObject({ passMinor: 80000, passCount: 1, singleMinor: 9000, singleCount: 1 });
    expect(r.classes?.byProgram).toEqual([{ key: "kids", label: "Kids Foil", count: 1, salesMinor: 9000 }]);
    expect(r.byResource).toEqual([{ key: "r1", label: "Coach Omar", count: 1, salesMinor: 9000 }]);
    expect(r.byType.map((g) => g.label)).toEqual(["Class passes", "Single classes"]);
    expect(r.topItems[0]).toEqual({ title: "Pass: 10 sessions", quantity: 1, salesMinor: 80000 });
  });

  it("reports stays by property and night", () => {
    const stay = order({ kind: "stay", fulfillmentType: "stay", totalMinor: 150000, vatMinor: 7143, scheduledAt: "2026-12-24T10:00:00Z", checkOutAt: "2026-12-27T08:00:00Z", propertyId: "prop1", status: "confirmed" });
    const r = build({ orders: [stay] });
    expect(r.stays).toEqual({ nights: 3, salesMinor: 150000, averageNightMinor: 50000, byProperty: [{ key: "prop1", label: "Palm Lagoon", count: 1, salesMinor: 150000 }] });
  });

  it("takes expenses off net sales for the profit, and VAT paid off VAT charged", () => {
    const expenses: Expense[] = [
      { id: "e1", tenantId: "t", date: "2026-12-01", category: "Rent", amountMinor: 105000, vatMinor: 5000, createdAt: "" },
      { id: "e2", tenantId: "t", date: "2026-12-10", category: "Salaries", amountMinor: 40000, vatMinor: 0, createdAt: "" },
    ];
    const r = build({ orders: [order({ totalMinor: 210000, vatMinor: 10000 })], expenses });
    expect(r.totals).toMatchObject({ netMinor: 200000, expensesMinor: 140000, profitMinor: 60000 });
    expect(r.vat).toEqual({ onSalesMinor: 10000, onRefundsMinor: 0, onExpensesMinor: 5000, dueMinor: 5000, taxableSalesMinor: 200000 });

    // 21,000 given back in the period: 20,000 off the profit and 1,000 off the VAT.
    const sale = order({ totalMinor: 210000, vatMinor: 10000 });
    const back = build({ orders: [sale], expenses, ledger: [pay({ orderId: sale.id, amountMinor: 210000 }), pay({ orderId: sale.id, amountMinor: 21000, kind: "refund" })] });
    expect(back.totals).toMatchObject({ salesMinor: 210000, refundedMinor: 21000, refundVatMinor: 1000, unpaidMinor: 0, profitMinor: 40000 });
    expect(back.vat).toMatchObject({ onRefundsMinor: 1000, dueMinor: 4000 });
    expect(r.expensesByCategory.map((g) => [g.label, g.salesMinor])).toEqual([["Rent", 105000], ["Salaries", 40000]]);
  });

  it("writes spreadsheets that quote awkward text and cannot run formulas", () => {
    expect(csv(["A", "B"], [["x, y", 1], ['say "hi"', amount(-1250)], ["=SUM(A1)", "@x"]])).toBe('A,B\r\nx, y,1\r\n'.replace("x, y", '"x, y"') + '"say ""hi""",-12.50\r\n' + "'=SUM(A1),'@x\r\n");
  });
});

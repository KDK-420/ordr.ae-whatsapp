import { describe, expect, it } from "vitest";
import { daySummary, type DaySale } from "./day";

const sale = (totalMinor: number, method: string | null, cancelled = false): DaySale => ({ totalMinor, method, cancelled });

/**
 * The day report is the one number in the shop that is checked against the cash in the drawer, so
 * it is worth being exact about: what counts, what does not, and what happens to money the till
 * cannot file under one of its four methods.
 */
describe("the day's takings", () => {
  it("answers the shape the till reads, with every method named even at zero", () => {
    expect(daySummary("2026-12-24", [])).toEqual({ day: "2026-12-24", count: 0, total: 0, cash: 0, card: 0, transfer: 0, talabat: 0 });
  });

  it("adds the day up by method, as the recorded day does", () => {
    // The figures of sample 27, the day the old application reported.
    const sales = [sale(2500, "cash"), sale(1968, "cash"), sale(3000, "card"), sale(2300, "talabat"), sale(100, "cash")];
    expect(daySummary("2026-12-24", sales)).toEqual({
      day: "2026-12-24",
      count: 5,
      total: 98.68,
      cash: 45.68,
      card: 30,
      transfer: 0,
      talabat: 23,
    });
  });

  it("leaves a cancelled sale out of the count and out of every figure", () => {
    const sales = [sale(2500, "cash"), sale(4000, "card", true)];
    expect(daySummary("2026-12-24", sales)).toMatchObject({ count: 1, total: 25, cash: 25, card: 0 });
  });

  it("counts money it cannot file under a method, rather than losing it", () => {
    // A sale with no method still happened and the drawer still has to balance. Dropping it from
    // the total is the one failure a day report must not have: it would hide money.
    const summary = daySummary("2026-12-24", [sale(2500, "cash"), sale(1000, null), sale(500, "cheque")]);
    expect(summary.total).toBe(40);
    expect(summary.count).toBe(3);
    expect(summary.cash + summary.card + summary.transfer + summary.talabat).toBe(25);
  });

  it("keeps the money to two decimals rather than letting cents drift", () => {
    // Three lines that a float would add to 0.30000000000000004.
    const summary = daySummary("2026-12-24", [sale(10, "cash"), sale(10, "cash"), sale(10, "cash")]);
    expect(summary.cash).toBe(0.3);
    expect(summary.total).toBe(0.3);
  });

  it("counts an unpaid Talabat sale as Talabat, because the shop is owed it", () => {
    // Talabat pays later, so nothing is taken at the counter; the day still has to show what is
    // owed, or the owner cannot tell a quiet day from an unsettled one.
    expect(daySummary("2026-12-24", [sale(2300, "talabat")])).toMatchObject({ count: 1, total: 23, talabat: 23, cash: 0 });
  });
});

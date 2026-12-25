/**
 * What the till shows the person standing at it when they ask how the day has gone: how many
 * sales, what they came to, and how the money arrived. The old application answers exactly this
 * shape and the screen reads every field by name, so the shape is the contract:
 *
 *   { day, count, total, cash, card, transfer, talabat }
 *
 * The arithmetic is here, apart from the database, because it is the part worth being sure of.
 */
import { PAY_METHODS, money, type PayMethod } from "./sale";

/** One sale, reduced to what the day summary needs. */
export interface DaySale {
  /** Minor units, as the order stores them. */
  totalMinor: number;
  /** The method the sale was rung up with; anything else is counted in the total only. */
  method: string | null;
  /** A sale that was cancelled after the fact is not part of the day's takings. */
  cancelled: boolean;
}

export interface DaySummary {
  day: string;
  count: number;
  total: number;
  cash: number;
  card: number;
  transfer: number;
  talabat: number;
}

/**
 * Sums a day's counter sales. Cancelled sales fall out of the count and every figure: the day
 * report is what the shop took, not what it rang up and then undid.
 *
 * A sale with no method, or a method the till does not know, still counts towards the total and
 * the count. Dropping it would make the four methods add up to the total by hiding money, which
 * is the one way a day report must never be wrong.
 */
export function daySummary(day: string, sales: DaySale[]): DaySummary {
  const live = sales.filter((s) => !s.cancelled);
  const byMethod = new Map<PayMethod, number>(PAY_METHODS.map((m) => [m, 0]));
  let totalMinor = 0;
  for (const sale of live) {
    totalMinor += sale.totalMinor;
    const method = PAY_METHODS.find((m) => m === sale.method);
    if (method) byMethod.set(method, byMethod.get(method)! + sale.totalMinor);
  }
  const aed = (minor: number): number => money(minor / 100);
  return {
    day,
    count: live.length,
    total: aed(totalMinor),
    cash: aed(byMethod.get("cash")!),
    card: aed(byMethod.get("card")!),
    transfer: aed(byMethod.get("transfer")!),
    talabat: aed(byMethod.get("talabat")!),
  };
}

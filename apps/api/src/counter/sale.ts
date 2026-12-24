/**
 * What happens between "the basket is full" and "a sale exists": the counter screen's own
 * arithmetic, taken rule for rule from the shop's `veg_save_sale`. Nothing here touches the
 * database or the clock, so every rule can be replayed against the shop's recorded samples.
 *
 * The order of the checks is part of the contract. The screen shows one message at a time, and
 * the staff learned which one comes first: an empty basket with no payment method chosen still
 * says "Choose how the customer pays." Keep the order as it is.
 */

/** The four ways the counter takes money. Anything else is refused before the basket is read. */
export const PAY_METHODS = ["cash", "card", "transfer", "talabat"] as const;
export type PayMethod = (typeof PAY_METHODS)[number];

export const isPayMethod = (v: unknown): v is PayMethod => typeof v === "string" && (PAY_METHODS as readonly string[]).includes(v);

/** A basket line as the screen sends it. `line` is the label's own price when one was scanned. */
export interface SaleLineInput {
  id: string;
  qty: number;
  line?: number | null;
  source?: string | null;
}

export interface SaleDiscountInput {
  type?: string | null;
  value?: number | null;
}

export interface SaleInput {
  lines: SaleLineInput[];
  method: string;
  paid?: number | null;
  customer?: string | null;
  discount?: SaleDiscountInput | null;
  /** Talabat only: the order number on the tablet, and the total Talabat shows the customer. */
  orderRef?: string | null;
  talabatTotal?: number | null;
}

/** What the sale needs to know about a product. The caller looks these up; this module does not. */
export interface SaleProduct {
  id: string;
  nameEn: string;
  nameAr: string;
  unit: string | null;
  /** The counter price in AED, or null when the product has none and cannot be sold. */
  price: number | null;
}

export interface SaleContext {
  /** Looks a basket line's product up. Returns undefined when the id is not a product. */
  product: (id: string) => SaleProduct | undefined;
  /** True for the owner, who has no discount ceiling. */
  isOwner: boolean;
  /** The percent a staff member may give without the owner. */
  maxDiscountPercent: number;
}

/** One line of the finished sale, priced. */
export interface SaleRow {
  product: SaleProduct;
  qty: number;
  price: number;
  lineTotal: number;
  source: "scan" | "tap";
}

export interface ComputedSale {
  rows: SaleRow[];
  subtotal: number;
  discount: number;
  total: number;
  paid: number;
  change: number;
  method: PayMethod;
  /** Digits, spaces and a leading + only; null when nothing is left. */
  customer: string | null;
  orderRef: string | null;
  /** Talabat is billed later: the sale is unpaid until the money arrives. */
  unpaid: boolean;
  balance: number | null;
  /** Days from the sale until a Talabat balance is due. Null for every other method. */
  dueInDays: number | null;
}

/** A refusal, in English with its `%s` arguments, so the caller can translate it. */
export interface SaleRefusal {
  en: string;
  args: Array<string | number>;
}

export type SaleResult = { ok: true; sale: ComputedSale } | { ok: false; error: SaleRefusal };

const refuse = (en: string, ...args: Array<string | number>): SaleResult => ({ ok: false, error: { en, args } });

/** Half-up to two decimals, the way the shop's `round()` behaves on money. */
export const money = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;
const round3 = (value: number): number => Math.round((value + Number.EPSILON) * 1000) / 1000;

/** At most 200 lines: more than that is a stuck screen, not a basket. */
const MAX_LINES = 200;
/** A quantity past this is a typing slip, whatever the unit. */
const MAX_QTY = 10000;
/** A Talabat order number is letters, digits and dashes. */
const ORDER_REF = /[^0-9A-Za-z-]/g;
const MAX_ORDER_REF = 40;
/** Talabat may price differently, but not by this much: the counter asks instead of guessing. */
const TALABAT_LOW = 0.5;
const TALABAT_HIGH = 3;
/** Below this the Talabat total counts as the basket total and nothing is rescaled. */
const TALABAT_SAME = 0.004;
/** Talabat settles on account; the balance is due this many days later. */
const TALABAT_DUE_DAYS = 14;

/**
 * A label's price may differ from quantity times price by rounding, and by nothing else:
 * five fils, or one per cent of the line when the line is large.
 */
export const priceTolerance = (lineTotal: number): number => Math.max(0.05, 0.01 * lineTotal);

export function buildSale(input: SaleInput, ctx: SaleContext): SaleResult {
  // 1. How the customer pays, before anything else is looked at.
  const method = input.method;
  if (!isPayMethod(method)) return refuse("Choose how the customer pays.");

  // 2. Talabat needs its order number, or the money cannot be matched to the order later.
  let orderRef: string | null = null;
  if (method === "talabat") {
    orderRef = String(input.orderRef ?? "").replace(ORDER_REF, "").trim();
    if (orderRef === "" || orderRef.length > MAX_ORDER_REF) return refuse("Type the Talabat order number.");
  }

  // 3. The basket itself.
  const lines = Array.isArray(input.lines) ? input.lines : [];
  if (lines.length === 0 || lines.length > MAX_LINES) return refuse("The basket is empty.");

  const rows: SaleRow[] = [];
  let running = 0;
  for (const l of lines) {
    const product = ctx.product(String(l?.id ?? ""));
    const qty = round3(Number(l?.qty ?? 0));
    if (!product || !Number.isFinite(qty) || qty <= 0 || qty > MAX_QTY) {
      return refuse("A line in the basket is not valid. Remove it and add it again.");
    }
    const price = product.price;
    if (price === null || !(price > 0)) {
      return refuse("A product in the basket has no price. Set its price in the admin first.");
    }
    const given = l?.line;
    const lineTotal = given !== undefined && given !== null ? money(Number(given)) : money(qty * price);
    if (!Number.isFinite(lineTotal)) return refuse("A line in the basket is not valid. Remove it and add it again.");
    if (Math.abs(lineTotal - qty * price) > priceTolerance(lineTotal)) {
      return refuse("A line price does not match the product price. Scan it again.");
    }
    running += lineTotal;
    rows.push({ product, qty, price, lineTotal, source: l?.source === "scan" ? "scan" : "tap" });
  }

  // 4. One discount on the whole sale: an amount in AED or a percent. The owner has no ceiling.
  let subtotal = money(running);
  let discount = 0;
  const d = input.discount;
  const value = Number(d?.value ?? 0);
  if (d && Number.isFinite(value) && value > 0) {
    discount = d.type === "percent" ? money((subtotal * Math.min(value, 100)) / 100) : money(value);
    if (discount > subtotal) return refuse("The discount is more than the total.");
    const max = ctx.maxDiscountPercent;
    if (!ctx.isOwner && discount > money((subtotal * max) / 100) + 0.001) {
      return refuse("Staff can give up to %s%% discount. Ask the owner.", plainPercent(max));
    }
  }
  let total = money(subtotal - discount);

  // 5. Talabat prices can differ from the shop's. The lines are stretched to the total Talabat
  //    shows, so the printed invoice matches what the customer paid there, and the last line
  //    carries whatever the rounding left over.
  const rawTalabat = input.talabatTotal;
  const talabatTotal =
    method === "talabat" && rawTalabat !== undefined && rawTalabat !== null && String(rawTalabat) !== "" ? money(Number(rawTalabat)) : null;
  if (talabatTotal !== null && Number.isFinite(talabatTotal) && Math.abs(talabatTotal - subtotal) > TALABAT_SAME) {
    if (subtotal <= 0 || talabatTotal < subtotal * TALABAT_LOW || talabatTotal > subtotal * TALABAT_HIGH) {
      return refuse("The Talabat total is too far from the basket total. Check it.");
    }
    const factor = talabatTotal / subtotal;
    let sum = 0;
    for (const row of rows) {
      row.lineTotal = money(row.lineTotal * factor);
      row.price = money(row.lineTotal / row.qty);
      sum += row.lineTotal;
    }
    const last = rows[rows.length - 1];
    if (last) {
      last.lineTotal = money(last.lineTotal + talabatTotal - sum);
      last.price = money(last.lineTotal / last.qty);
    }
    subtotal = talabatTotal;
    discount = 0;
    total = talabatTotal;
  }

  // 6. What was handed over. Only cash can be short; a card pays the total exactly, and Talabat
  //    pays nothing at the counter.
  const paid = method === "cash" ? money(Number(input.paid ?? 0)) : method === "talabat" ? 0 : total;
  if (method === "cash" && (!Number.isFinite(paid) || paid + 0.001 < total)) {
    return refuse("The cash received is less than the total.");
  }

  // Digits, spaces and a plus survive; the rest is struck out where it stands, and the spaces are
  // left as they fall. A number of "0" alone counts as none, as it does at the shop.
  const customer = String(input.customer ?? "").replace(/[^0-9+ ]/g, "");
  const noCustomer = customer === "" || customer === "0";
  const talabat = method === "talabat";

  return {
    ok: true,
    sale: {
      rows,
      subtotal,
      discount,
      total,
      paid,
      change: talabat ? 0 : money(paid - total),
      method,
      customer: noCustomer ? null : customer,
      orderRef,
      unpaid: talabat,
      balance: talabat ? total : null,
      dueInDays: talabat ? TALABAT_DUE_DAYS : null,
    },
  };
}

/** The staff ceiling as the message prints it: 10, not 10.00, and 10.5, not 10.50. */
export function plainPercent(value: number): string {
  return String(Number(value.toFixed(2)));
}

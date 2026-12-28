import type { SearchProduct } from "./search";
import { fold, type UnitKind, unitOf, westernDigits } from "./text";
import type { Flag } from "./types";

/** Grams, millilitres or metres in one of a unit. */
const SCALE: Record<string, number> = { kg: 1000, g: 1, l: 1000, ml: 1, m: 1 };

export interface PackSize {
  /** How many items one selling unit holds: 12 for "12 x 1 L", 24 for "24 pcs". 1 when it is a single item. */
  count: number;
  /** The weight, volume or length of the whole selling unit, in g, ml or m. */
  amount: number | null;
  kind: UnitKind | null;
}

/** Reads a pack size as companies write it: "12 x 1 L", "6x1.8L", "50 kg", "24 pcs", "500 ml x 24". */
export function packSize(pack: string | null | undefined): PackSize | null {
  if (!pack) return null;
  const text = fold(westernDigits(pack)).replace(/[×*]/g, "x");
  let count = 1;
  let amount: number | null = null;
  let kind: UnitKind | null = null;
  let seen = false;
  for (const part of text.split(/x/)) {
    const m = /(\d+(?:\.\d+)?)\s*(\p{L}+)?/u.exec(part);
    if (!m) continue;
    const n = Number(m[1]);
    const unit = unitOf(m[2]);
    if (!Number.isFinite(n) || n <= 0) continue;
    seen = true;
    if (unit && unit.kind !== "count" && amount === null) {
      amount = n * SCALE[unit.unit]!;
      kind = unit.kind;
    } else count *= n;
  }
  if (!seen) return null;
  return { count, amount: amount === null ? null : amount * count, kind };
}

export interface Settled {
  quantity: number | null;
  unit: string | null;
  flags: Flag[];
  note: string | null;
  /** True when the quantity was worked out from a weight or volume. */
  converted: boolean;
}

const tidyNumber = (n: number): number => Number(n.toFixed(3));
const show = (n: number): string => String(tidyNumber(n));

/**
 * Settles what was asked ("50 kg", "3 boxes", "12") against how the product is sold. A weight asked
 * of a product sold in bags is turned into bags when it makes a whole number of them; anything
 * that does not fit is flagged with the reason, never rounded or assumed.
 */
export function settle(asked: { quantity: number | null; unit: string | null }, product: Pick<SearchProduct, "pack" | "unit"> | null): Settled {
  const askedUnit = unitOf(asked.unit);
  const plainAsked = asked.unit?.trim() || null;
  if (asked.quantity === null || !Number.isFinite(asked.quantity) || asked.quantity <= 0) {
    return { quantity: null, unit: askedUnit?.unit ?? plainAsked ?? unitOf(product?.unit)?.unit ?? (product?.unit?.trim().toLowerCase() || null), flags: ["quantity"], note: "The order does not say how many.", converted: false };
  }
  const quantity = tidyNumber(asked.quantity);
  if (!product) return { quantity, unit: askedUnit?.unit ?? plainAsked, flags: [], note: null, converted: false };
  const sold = unitOf(product.unit);
  const soldName = sold?.unit ?? (product.unit?.trim().toLowerCase() || null);
  // A unit the desk does not know ("pkt of 6"): keep it as written and let a person decide.
  if (plainAsked && !askedUnit) {
    if (soldName && fold(plainAsked) === fold(soldName)) return { quantity, unit: soldName, flags: [], note: null, converted: false };
    return { quantity, unit: plainAsked, flags: ["unit"], note: `The order says "${plainAsked}"${soldName ? `; this product is sold by ${soldName}` : ""}.`, converted: false };
  }
  if (!askedUnit) return { quantity, unit: soldName, flags: [], note: null, converted: false };
  if (!soldName) return { quantity, unit: askedUnit.unit, flags: [], note: null, converted: false };
  if (askedUnit.unit === soldName) return { quantity, unit: soldName, flags: [], note: null, converted: false };
  const pack = packSize(product.pack);
  if (askedUnit.kind === "count") {
    // "Pieces" of something that comes one to a selling unit is the selling unit.
    if (askedUnit.unit === "piece" && (!pack || pack.count === 1)) return { quantity, unit: soldName, flags: [], note: null, converted: false };
    return { quantity, unit: askedUnit.unit, flags: ["unit"], note: `Asked in ${askedUnit.unit}; this product is sold by ${soldName}${product.pack ? ` (${product.pack})` : ""}.`, converted: false };
  }
  // A weight, volume or length.
  const wanted = quantity * SCALE[askedUnit.unit]!;
  if (sold && sold.kind === askedUnit.kind) return { quantity: tidyNumber(wanted / SCALE[sold.unit]!), unit: soldName, flags: [], note: null, converted: false };
  if (!pack || pack.amount === null || pack.kind !== askedUnit.kind) {
    return { quantity, unit: askedUnit.unit, flags: ["unit"], note: `Asked in ${askedUnit.unit}; this product is sold by ${soldName}${product.pack ? ` (${product.pack})` : ", and the product list does not give its pack size"}.`, converted: false };
  }
  const units = wanted / pack.amount;
  if (Math.abs(units - Math.round(units)) > 1e-6 || units < 1) {
    return { quantity, unit: askedUnit.unit, flags: ["quantity"], note: `${show(quantity)} ${askedUnit.unit} does not make a whole number of ${soldName}s of ${product.pack}.`, converted: false };
  }
  return { quantity: Math.round(units), unit: soldName, flags: [], note: `${show(quantity)} ${askedUnit.unit} asked: ${Math.round(units)} × ${product.pack}.`, converted: true };
}

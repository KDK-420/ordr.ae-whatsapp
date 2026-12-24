import { formatMoney, vatIncludedIn, vatOnTopOf } from "./money";

export interface CartModifier {
  groupId: string;
  optionId: string;
  title: string;
  priceDeltaMinor: number;
}

export interface CartItem {
  offeringId: string;
  title: string;
  quantity: number;
  unitPriceMinor: number;
  modifiers: CartModifier[];
  /** quantity x (unit price + modifier deltas), unless `lineTotalOverrideMinor` is set. */
  lineTotalMinor: number;
  notes?: string;
  /**
   * Grocery: the amount this line actually sold, when the product is measured rather than counted
   * (0.385 kg of tomatoes). The line keeps quantity 1, so nothing that counts items has to learn
   * about fractions; stock, the reports and the receipt read this instead.
   */
  measure?: number;
  /** What `measure` counts, e.g. "kg". */
  measureUnit?: string;
  /**
   * The price a scale label printed, which wins over any figure computed here. The scale weighs,
   * prints a price and the customer sees it; recomputing from a rounded weight would disagree with
   * the sticker on the bag by a fil or two. Use `labelTotalAgrees` to refuse a label that is wrong
   * by more than rounding.
   */
  lineTotalOverrideMinor?: number;
}

export interface Cart {
  currency: string;
  items: CartItem[];
  subtotalMinor: number;
}

export function emptyCart(currency: string): Cart {
  return { currency, items: [], subtotalMinor: 0 };
}

function unitWithModifiers(item: Pick<CartItem, "unitPriceMinor" | "modifiers">): number {
  return item.unitPriceMinor + item.modifiers.reduce((n, m) => n + m.priceDeltaMinor, 0);
}

function sameLine(a: CartItem, b: Omit<CartItem, "lineTotalMinor">): boolean {
  // A measured line stands alone: two labels for the same product are two separate weighings, and
  // adding them together would leave the receipt disagreeing with the stickers on the bags.
  if (a.measure !== undefined || b.measure !== undefined) return false;
  if (a.offeringId !== b.offeringId || a.notes !== b.notes) return false;
  const ids = (m: CartModifier[]) => m.map((x) => x.optionId).sort().join(",");
  return ids(a.modifiers) === ids(b.modifiers);
}

function lineTotalOf(item: CartItem): number {
  return item.lineTotalOverrideMinor ?? item.quantity * unitWithModifiers(item);
}

function recompute(items: CartItem[], currency: string): Cart {
  const withTotals = items.map((i) => ({ ...i, lineTotalMinor: lineTotalOf(i) }));
  return { currency, items: withTotals, subtotalMinor: withTotals.reduce((n, i) => n + i.lineTotalMinor, 0) };
}

/** Adds a line, merging into an identical existing line (same offering, modifiers and notes). */
export function addItem(cart: Cart, item: Omit<CartItem, "lineTotalMinor">): Cart {
  if (item.quantity < 1) throw new Error("quantity must be at least 1");
  if (item.measure !== undefined && !(item.measure > 0)) throw new Error("measure must be greater than zero");
  if (item.lineTotalOverrideMinor !== undefined && item.lineTotalOverrideMinor < 0) throw new Error("line total cannot be negative");
  const items = cart.items.map((i) => ({ ...i }));
  const existing = items.find((i) => sameLine(i, item));
  if (existing) existing.quantity += item.quantity;
  else items.push({ ...item, lineTotalMinor: 0 });
  return recompute(items, cart.currency);
}

export function removeItem(cart: Cart, index: number): Cart {
  return recompute(
    cart.items.filter((_, i) => i !== index),
    cart.currency,
  );
}

export function cartCount(cart: Cart): number {
  return cart.items.reduce((n, i) => n + i.quantity, 0);
}

/** Human readable lines, one per item, for WhatsApp text messages. */
export function describeCart(cart: Cart): string {
  if (cart.items.length === 0) return "";
  return cart.items
    .map((i) => {
      const mods = i.modifiers.length ? ` (${i.modifiers.map((m) => m.title).join(", ")})` : "";
      // A weighed line reads "0.385 kg Tomatoes", not "1 x Tomatoes", which would tell the customer nothing.
      const amount = i.measure !== undefined ? `${i.measure}${i.measureUnit ? ` ${i.measureUnit}` : ""}` : `${i.quantity} x`;
      return `${amount} ${i.title}${mods}  ${formatMoney(i.lineTotalMinor, cart.currency)}`;
    })
    .join("\n");
}

export interface Quote {
  currency: string;
  fulfillmentType: string;
  subtotalMinor: number;
  deliveryFeeMinor: number;
  /** VAT amount; included in total when vatInclusive, added on top otherwise. */
  vatMinor: number;
  vatInclusive: boolean;
  totalMinor: number;
}

export interface QuoteOptions {
  fulfillmentType: string;
  deliveryFeeMinor?: number;
  vatRate?: number;
  /** UAE menu prices are normally VAT inclusive. */
  vatInclusive?: boolean;
}

export function quote(cart: Cart, opts: QuoteOptions): Quote {
  const deliveryFeeMinor = opts.fulfillmentType === "delivery" ? (opts.deliveryFeeMinor ?? 0) : 0;
  const vatRate = opts.vatRate ?? 0;
  const vatInclusive = opts.vatInclusive ?? true;
  const net = cart.subtotalMinor + deliveryFeeMinor;
  const vatMinor = vatInclusive ? vatIncludedIn(net, vatRate) : vatOnTopOf(net, vatRate);
  const totalMinor = vatInclusive ? net : net + vatMinor;
  return { currency: cart.currency, fulfillmentType: opts.fulfillmentType, subtotalMinor: cart.subtotalMinor, deliveryFeeMinor, vatMinor, vatInclusive, totalMinor };
}

/**
 * Whether the price on a scale label agrees with the shop's own price list. The scale prints a price
 * from a weight it has rounded, so a small disagreement is normal and the label still wins. A large
 * one means the label was printed against a different price, and the sale should be refused rather
 * than quietly charging the wrong amount. The shop's rule: within 5 fils or 1% of the line,
 * whichever is larger.
 */
export function labelTotalAgrees(labelTotalMinor: number, measure: number, unitPriceMinor: number): boolean {
  const expected = measure * unitPriceMinor;
  return Math.abs(labelTotalMinor - expected) <= Math.max(5, expected * 0.01);
}

/** The measure a scale label implies: its price divided by the shop's price per unit, to 3 decimals. */
export function measureFromLabel(labelTotalMinor: number, unitPriceMinor: number): number {
  if (unitPriceMinor <= 0) throw new Error("a measured product needs a price per unit");
  return Math.round((labelTotalMinor / unitPriceMinor) * 1000) / 1000;
}

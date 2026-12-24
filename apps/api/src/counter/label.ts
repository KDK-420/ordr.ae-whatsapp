/**
 * Reading a scanned code at the counter: a scale label, a product's own barcode, a price-only
 * label, or a scale number typed into the search box. Pure: it is given the catalogue and the
 * shop's label layout and returns what the screen should do, so every rule can be tested on its
 * own against the codes recorded from the shop's scale.
 *
 * The rules and their order are the shop's (`veg_read_code` in site/lib/pos.php). The check digit
 * of a label is never verified, because the shop's scale and its staff do not agree on it.
 */

/** What the screen does with the answer. */
export type ScanHow = "sku" | "plu" | "label" | "label-piece" | "label-no-price" | "price-only";

export interface ScanResult {
  /** The product, or null when the label carries only a price. */
  id: string | null;
  qty: number | null;
  /** The price printed on the label, when it carries one. */
  line: number | null;
  how: ScanHow;
}

/** A product as the label reader needs it: how it is sold, its counter price and its numbers. */
export interface LabelProduct {
  id: string;
  /** The scale number, as text. Compared without leading zeros. */
  plu?: string;
  /** The product's own barcode. */
  sku?: string;
  unit: string;
  /** The counter price, or null when it has none. */
  price: number | null;
  /** Whether the product is on the website. Shown products win when two share a scale number. */
  shown: boolean;
}

/** Where the numbers sit on the shop's labels, and which scale numbers are sold by the piece. */
export interface LabelSettings {
  /** The first digits of a scale label, "21" at this shop. */
  prefix: string;
  /** Where the scale number starts and how long it is, counting from 1. */
  pluStart: number;
  pluLen: number;
  /** Where the value sits. */
  valStart: number;
  valLen: number;
  /** Whether the value is a price in fils or a weight in grams. */
  valKind: "price" | "weight";
  /** Scale numbers whose labels carry the number only, no price. */
  scalePieces: number[];
  /**
   * The scale number to read an all-zero label as. The shop's old tomato labels print zero;
   * without this they are simply not found.
   */
  zeroScaleFallback?: number;
}

export const DEFAULT_LABEL_SETTINGS: LabelSettings = {
  prefix: "21",
  pluStart: 3,
  pluLen: 6,
  valStart: 9,
  valLen: 4,
  valKind: "price",
  scalePieces: [],
};

/** A value of five fils or less is not a price: the label carries the number only. */
const LEAST_PRICE = 5;
const MAX_CODE_LENGTH = 40;

/** Arabic-Indic and Persian digits, as a phone keyboard or an Arabic scale prints them. */
const EASTERN_DIGITS = /[٠-٩۰-۹]/g;

/**
 * Spaces out, eastern digits turned into 0-9. Returns null when nothing usable is left: empty, too
 * long, or something other than letters, digits and a dash.
 */
export function cleanCode(raw: string): string | null {
  const code = raw
    .replace(/\s+/g, "")
    .replace(EASTERN_DIGITS, (d) => String(d.charCodeAt(0) & 0x0f));
  if (!code || code.length > MAX_CODE_LENGTH || !/^[A-Za-z0-9-]+$/.test(code)) return null;
  return code;
}

/** The scale number as it is compared: without leading zeros. All zeros never matches anything. */
export function scaleKey(value: string | number | undefined): string | null {
  if (value === undefined) return null;
  const digits = String(value).trim();
  if (!/^[0-9]+$/.test(digits)) return null;
  const trimmed = digits.replace(/^0+/, "");
  return trimmed === "" ? null : trimmed;
}

/** The catalogue, indexed the two ways a scanned code needs it. */
export class LabelCatalogue {
  private readonly bySku = new Map<string, LabelProduct>();
  private readonly byScale = new Map<string, LabelProduct>();

  constructor(products: LabelProduct[]) {
    for (const p of products) {
      if (p.sku) this.bySku.set(p.sku, p);
      const key = scaleKey(p.plu);
      if (!key) continue;
      const seen = this.byScale.get(key);
      // Shown products win, so a hidden duplicate never hides the one the customer can buy.
      if (!seen || (p.shown && !seen.shown)) this.byScale.set(key, p);
    }
  }

  sku(code: string): LabelProduct | null {
    return this.bySku.get(code) ?? null;
  }

  scale(number: string | number): LabelProduct | null {
    const key = scaleKey(number);
    return key ? (this.byScale.get(key) ?? null) : null;
  }
}

const digitsOnly = (code: string) => /^[0-9]+$/.test(code);
const at = (code: string, start: number, length: number) => code.slice(start - 1, start - 1 + length);
const round = (value: number, places: number) => {
  const f = 10 ** places;
  return Math.round((value + Number.EPSILON) * f) / f;
};

/**
 * What a scanned or typed code means. Null is "not found": the caller answers 404 with the code.
 * The order of the rules matters and follows the shop's.
 */
export function readCode(raw: string, settings: LabelSettings, catalogue: LabelCatalogue): ScanResult | null {
  const cleaned = cleanCode(raw);
  if (!cleaned) return null;
  let code = cleaned;

  // 1. The product's own barcode wins over anything a scale may have printed.
  const own = catalogue.sku(code);
  if (own) return { id: own.id, qty: null, line: null, how: "sku" };

  // 2. A label from the shop's own scale. The flag digits can change (21, 22, 28), so a 13-digit
  //    code starting with 2 counts even when it does not carry this shop's prefix.
  const scaleLabel = digitsOnly(code) && code.length >= 12 && (code.startsWith(settings.prefix) || (code.length === 13 && code.startsWith("2")));
  if (scaleLabel) {
    let number: string | number | null = at(code, settings.pluStart, settings.pluLen);

    if (scaleKey(number) === null && code.length === 13) {
      // An all-zero scale number: the whole of digits 3 to 12 is read instead, because the scale
      // prints a piece number there.
      const piece = at(code, settings.pluStart, 10);
      const asNumber = Number(piece);
      if (settings.scalePieces.includes(asNumber)) {
        const product = catalogue.scale(piece);
        // A piece label names its product or nothing: the price rules below cannot help it.
        return product ? { id: product.id, qty: 1, line: null, how: "label-piece" } : null;
      }
      number = settings.zeroScaleFallback ?? null;
    }

    const product = number === null ? null : catalogue.scale(number);
    const value = Number(at(code, settings.valStart, settings.valLen));

    if (product && Number.isFinite(value) && value > LEAST_PRICE) {
      if (settings.valKind === "weight") {
        return { id: product.id, qty: round(value / 1000, 3), line: null, how: "label" };
      }
      const line = round(value / 100, 2);
      return { id: product.id, qty: quantityForPrice(line, product), line, how: "label" };
    }
    // The value is not a price: fall through to the rules below, which may still name the product.
  }

  // 3. Any other label printed in the shop, with a scale number but no usable price.
  if (digitsOnly(code) && code.length === 13 && code.startsWith("2")) {
    const product = catalogue.scale(at(code, settings.pluStart, settings.pluLen));
    if (product) return { id: product.id, qty: null, line: null, how: "label-no-price" };
  }

  // 4. A label carrying only a price. Scanners drop the leading zero, so a 12-digit code that
  //    starts with 100000 is the same label as a 13-digit one starting with 0100000.
  if (digitsOnly(code) && code.length === 12 && code.startsWith("100000")) code = `0${code}`;
  if (digitsOnly(code) && code.length === 13 && code.startsWith("0100000")) {
    const line = round(Number(at(code, settings.valStart, settings.valLen)) / 100, 2);
    if (line > 0) return { id: null, qty: null, line, how: "price-only" };
  }

  // 5. A scale number typed into the search box by hand.
  if (digitsOnly(cleaned) && cleaned.length <= 6) {
    const product = catalogue.scale(cleaned);
    if (product) return { id: product.id, qty: null, line: null, how: "plu" };
  }

  return null;
}

/**
 * How much of a product a printed price stands for. Something sold by weight divides out; a
 * product sold by the piece can only be a whole number of pieces, and anything that does not come
 * out even is treated as one piece rather than a fraction of one.
 */
export function quantityForPrice(line: number, product: LabelProduct): number {
  const price = product.price;
  if (price === null || price <= 0) return 1;
  if (product.unit === "kg") return round(line / price, 3);
  const pieces = Math.round(line / price);
  return pieces >= 1 && Math.abs(pieces * price - line) <= 0.01 ? pieces : 1;
}

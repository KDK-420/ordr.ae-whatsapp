/**
 * How order text and product names are compared: digits in one script, letters without marks,
 * the Arabic letter forms that people use interchangeably treated as one, and the many ways of
 * writing a unit ("ctn", "cartons", "كرتون") read as the same word.
 */

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

/** Arabic and Persian digits as 0-9, with the Arabic decimal comma as a point. */
export const westernDigits = (s: string): string =>
  s
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/٫/g, ".")
    .replace(/٬/g, "");

/** Lower case, no accents or Arabic vowel marks, one form for alef, ya, and ta marbuta. */
export function fold(s: string): string {
  return westernDigits(s)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .toLowerCase();
}

export type UnitKind = "count" | "weight" | "volume" | "length";

const UNIT_WORDS: Array<[unit: string, kind: UnitKind, words: string[]]> = [
  ["carton", "count", ["carton", "cartons", "ctn", "ctns", "crtn", "ct", "كرتون", "كراتين", "كرتونه", "كرتونة"]],
  ["case", "count", ["case", "cases", "cs", "صندوق", "صناديق"]],
  ["box", "count", ["box", "boxes", "bx", "bxs", "علبه", "علبة", "علب", "علبتين"]],
  ["bag", "count", ["bag", "bags", "كيس", "اكياس", "أكياس", "شوال"]],
  ["piece", "count", ["piece", "pieces", "pc", "pcs", "ea", "each", "nos", "no", "unit", "units", "حبه", "حبة", "حبات", "قطعه", "قطعة", "قطع"]],
  ["pack", "count", ["pack", "packs", "pk", "pkt", "pkts", "packet", "packets", "عبوه", "عبوة", "عبوات", "باكيت", "باكت"]],
  ["roll", "count", ["roll", "rolls", "لفه", "لفة", "لفات", "رول"]],
  ["set", "count", ["set", "sets", "طقم", "اطقم", "أطقم"]],
  ["dozen", "count", ["dozen", "dozens", "doz", "dz", "درزن"]],
  ["bottle", "count", ["bottle", "bottles", "btl", "btls", "زجاجه", "زجاجة", "قاروره", "قارورة"]],
  ["tin", "count", ["tin", "tins", "can", "cans"]],
  ["tray", "count", ["tray", "trays", "صينيه", "صينية", "طبق"]],
  ["bundle", "count", ["bundle", "bundles", "bdl", "ربطه", "ربطة"]],
  ["pallet", "count", ["pallet", "pallets", "plt", "طبليه", "طبلية"]],
  ["drum", "count", ["drum", "drums", "برميل"]],
  ["sheet", "count", ["sheet", "sheets", "لوح", "الواح", "ألواح"]],
  ["jar", "count", ["jar", "jars"]],
  ["bucket", "count", ["bucket", "buckets", "pail", "pails", "tub", "tubs", "سطل"]],
  ["block", "count", ["block", "blocks"]],
  ["pair", "count", ["pair", "pairs", "زوج"]],
  ["kg", "weight", ["kg", "kgs", "kilo", "kilos", "kilogram", "kilograms", "كيلو", "كغ", "كجم", "كغم", "كلغ"]],
  ["g", "weight", ["g", "gm", "gms", "gr", "gram", "grams", "غرام", "جرام", "غم"]],
  ["l", "volume", ["l", "ltr", "ltrs", "lt", "litre", "litres", "liter", "liters", "لتر", "ليتر"]],
  ["ml", "volume", ["ml", "مل"]],
  ["m", "length", ["m", "mtr", "mtrs", "meter", "meters", "metre", "metres", "متر"]],
];

const UNITS = new Map<string, { unit: string; kind: UnitKind }>();
for (const [unit, kind, words] of UNIT_WORDS) for (const w of words) UNITS.set(fold(w), { unit, kind });

/** The unit a word stands for ("ctns" is carton), or null when it is not a unit. */
export function unitOf(word: string | null | undefined): { unit: string; kind: UnitKind } | null {
  if (!word) return null;
  return UNITS.get(fold(word.trim()).replace(/[^\p{L}]+/gu, "")) ?? null;
}

/** Words that carry no product: joiners, politeness and the "x" between a product and a quantity. */
const NOISE = new Set(["x", "of", "the", "and", "a", "an", "pls", "plz", "please", "kindly", "need", "send", "for", "و", "من", "مع", "لو", "سمحت"].map(fold));

/**
 * The words of a text as they are compared. Numbers and letters are separate words, so "2kg" and
 * "2 kg" are the same; a unit becomes its plain name; joiners are dropped.
 */
export function words(s: string): string[] {
  const out: string[] = [];
  for (const m of fold(s).matchAll(/\d+(?:\.\d+)?|\p{L}+/gu)) {
    const w = m[0];
    if (NOISE.has(w)) continue;
    out.push(UNITS.get(w)?.unit ?? w);
  }
  return out;
}

/** A product code as it is compared: letters and digits only. */
export const codeKey = (s: string): string => fold(s).replace(/[^\p{L}\p{N}]+/gu, "");

import { codeKey, fold, unitOf, words } from "./text";

/** A product as the search sees it. */
export interface SearchProduct {
  id: string;
  code: string;
  name: string;
  pack: string | null;
  unit: string | null;
  /** Other names the company uses for it. */
  keywords: string | null;
}

export interface Hit {
  product: SearchProduct;
  /** 0 to 1: how much of what was asked this product covers. */
  score: number;
}

const isNumber = (w: string) => /^\d/.test(w);

/** Edits between two short words, stopping early once past `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      row.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = row;
  }
  return prev[b.length]!;
}

/**
 * Finds the products a few words could mean, in a list of any size. Each word counts by how rare
 * it is in the list ("basmati" says more than "kg"); a word spelled a little differently or cut
 * short still counts, for less. It is built once per product list and reused for every line.
 */
export class ProductIndex {
  readonly size: number;
  private readonly products: SearchProduct[];
  private readonly nameWords: Array<Set<string>>;
  private readonly postings = new Map<string, number[]>();
  private readonly weight = new Map<string, number>();
  private readonly byCode = new Map<string, number>();
  private readonly byId = new Map<string, SearchProduct>();
  private readonly near = new Map<string, Array<[word: string, factor: number]>>();
  private readonly unknownWeight: number;

  constructor(products: SearchProduct[]) {
    this.products = products;
    this.size = products.length;
    this.nameWords = [];
    products.forEach((p, i) => {
      this.byId.set(p.id, p);
      const key = codeKey(p.code);
      if (key && !this.byCode.has(key)) this.byCode.set(key, i);
      const set = new Set(words(`${p.name} ${p.pack ?? ""} ${p.keywords ?? ""}`));
      this.nameWords.push(set);
      for (const w of set) {
        const list = this.postings.get(w);
        if (list) list.push(i);
        else this.postings.set(w, [i]);
      }
    });
    for (const [w, list] of this.postings) this.weight.set(w, this.rarity(list.length, w));
    this.unknownWeight = this.rarity(1, "word");
  }

  /** A word in few products says a lot; numbers and units say less than names. */
  private rarity(count: number, word: string): number {
    const base = Math.log(1 + this.size / count);
    return isNumber(word) || unitOf(word) ? base * 0.5 : base;
  }

  get(id: string): SearchProduct | undefined {
    return this.byId.get(id);
  }

  findByCode(code: string): SearchProduct | undefined {
    const i = this.byCode.get(codeKey(code));
    return i === undefined ? undefined : this.products[i];
  }

  /** Words in the list that a misspelled or shortened word could be, with how much each counts. */
  private nearWords(word: string): Array<[string, number]> {
    const known = this.near.get(word);
    if (known) return known;
    const out: Array<[string, number]> = [];
    if (!isNumber(word) && word.length >= 3) {
      const max = word.length >= 8 ? 2 : word.length >= 5 ? 1 : 0;
      for (const candidate of this.postings.keys()) {
        if (isNumber(candidate) || candidate === word) continue;
        if (word.length >= 4 && candidate.length >= 4 && (candidate.startsWith(word) || word.startsWith(candidate))) out.push([candidate, 0.8]);
        else if (max > 0 && candidate[0] === word[0] && distance(word, candidate, max) <= max) out.push([candidate, 0.7]);
      }
    }
    this.near.set(word, out);
    return out;
  }

  search(query: string, limit = 8): Hit[] {
    if (!this.size) return [];
    const asked = [...new Set(words(query))];
    const scores = new Map<number, number>();
    const matched = new Map<number, number>();
    let total = 0;
    for (const w of asked) {
      const exact = this.postings.get(w);
      const full = this.weight.get(w) ?? this.unknownWeight * (isNumber(w) || unitOf(w) ? 0.5 : 1);
      total += full;
      // Best credit per product for this word: the word itself, or the closest spelling of it.
      const credit = new Map<number, number>();
      if (exact) for (const i of exact) credit.set(i, full);
      else for (const [candidate, factor] of this.nearWords(w)) for (const i of this.postings.get(candidate)!) credit.set(i, Math.max(credit.get(i) ?? 0, full * factor));
      for (const [i, c] of credit) {
        scores.set(i, (scores.get(i) ?? 0) + c);
        matched.set(i, (matched.get(i) ?? 0) + 1);
      }
    }
    const hits: Hit[] = [];
    if (total > 0) {
      for (const [i, s] of scores) {
        // Covering what was asked matters most; a product with little else in its name is the plainer fit.
        const plain = (matched.get(i) ?? 0) / Math.max(1, this.nameWords[i]!.size);
        hits.push({ product: this.products[i]!, score: Math.min(1, (s / total) * (0.85 + 0.15 * Math.min(1, plain))) });
      }
    }
    // A product code written in the order settles it.
    for (const piece of fold(query).split(/[\s,;|]+/)) {
      const i = piece.length >= 3 ? this.byCode.get(codeKey(piece)) : undefined;
      if (i === undefined) continue;
      const product = this.products[i]!;
      const at = hits.findIndex((h) => h.product.id === product.id);
      if (at >= 0) hits.splice(at, 1);
      hits.push({ product, score: 1 });
    }
    return hits.sort((a, b) => b.score - a.score || a.product.name.length - b.product.name.length || a.product.code.localeCompare(b.product.code)).slice(0, limit);
  }
}

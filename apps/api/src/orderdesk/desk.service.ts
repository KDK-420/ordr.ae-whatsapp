import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { BlueprintRegistry, TenantRepository } from "../ports";
import { TOKENS } from "../tokens";
import { type OrderReader, type ReadLine, UnreadableOrder, MAX_TEXT } from "./reader";
import { ProductIndex, type SearchProduct } from "./search";
import { readSheet, SheetError, type Sheet } from "./sheet";
import { fold, unitOf } from "./text";
import { settle } from "./units";
import { type DeskLine, DeskError, type DeskOrder, type DeskProduct, type DeskRepository, type DeskSource, type LineValue, type ProductRef, type ProductRow } from "./types";

export const DESK_LIMITS = { pdfBytes: 4 * 1024 * 1024, products: 60_000, importRows: 20_000, shownCells: { rows: 400, columns: 20 } };

type Field = "code" | "name" | "pack" | "unit" | "keywords";
const FIELDS: Field[] = ["code", "name", "pack", "unit", "keywords"];
const plain = (s: string): string => fold(s).replace(/[^\p{L}\p{N}]+/gu, "");
const ALIASES: Record<Field, string[]> = {
  code: ["code", "itemcode", "sku", "skucode", "productcode", "itemno", "itemnumber", "partno", "partnumber", "materialcode", "material", "article", "articleno", "reference", "ref", "barcode", "الرمز", "رمز الصنف", "الكود", "كود الصنف", "رقم الصنف"],
  name: ["name", "item", "itemname", "product", "productname", "description", "itemdescription", "productdescription", "title", "الاسم", "الصنف", "اسم الصنف", "المنتج", "البيان", "الوصف"],
  pack: ["pack", "packsize", "packing", "size", "packaging", "casesize", "cartonsize", "content", "contents", "التعبئة", "حجم العبوة", "العبوة", "الحجم"],
  unit: ["unit", "uom", "units", "unitofmeasure", "sellingunit", "saleunit", "baseunit", "الوحدة", "وحدة البيع"],
  keywords: ["keywords", "othernames", "alias", "aliases", "alsoknownas", "arabicname", "namearabic", "arabic", "searchwords", "الاسم بالعربية", "الاسم العربي", "كلمات البحث"],
};

export interface ImportPreview {
  sheet: string;
  /** The column names, or "Column 3" where a column has none. */
  columns: string[];
  /** Which column each field is read from; -1 when none. */
  mapping: Record<Field, number>;
  /** The first rows as they would be imported. */
  sample: ProductRow[];
  rows: number;
  created: number;
  updated: number;
  skipped: Array<{ row: number; reason: string }>;
  /** True when nothing was written. */
  dryRun: boolean;
  truncated: boolean;
}

const refOf = (p: SearchProduct): ProductRef => ({ id: p.id, code: p.code, name: p.name, pack: p.pack, unit: p.unit });
const sameValue = (a: LineValue, b: LineValue): boolean => (a.product?.id ?? null) === (b.product?.id ?? null) && a.quantity === b.quantity && (unitOf(a.unit)?.unit ?? a.unit?.trim().toLowerCase() ?? null) === (unitOf(b.unit)?.unit ?? b.unit?.trim().toLowerCase() ?? null);

export interface NewOrder {
  source: DeskSource;
  text?: string;
  /** The uploaded PDF or spreadsheet. */
  file?: Buffer;
  filename?: string | null;
  customer?: string | null;
}

export interface LineOutcome {
  /** matched: read with no flag. flagged: left for a person. missed: the reader did not see it. */
  kind: "matched" | "flagged" | "missed";
  /** How it ended: correct, wrong, kept (a flagged suggestion that was right), fixed (a flag a person resolved), dropped, or waiting. */
  result: "correct" | "wrong" | "kept" | "fixed" | "dropped" | "waiting";
  /** What was wrong, for a matched line that was not right. */
  wrong: Array<"product" | "quantity" | "unit" | "not ordered">;
}

/** How one line of a draft turned out once a person had looked at it. */
export function outcomeOf(line: DeskLine): LineOutcome {
  if (line.origin === "reviewer") return { kind: "missed", result: "wrong", wrong: [] };
  const kind = line.flags.length ? "flagged" : "matched";
  if (line.review === "pending") return { kind, result: "waiting", wrong: [] };
  if (line.review === "confirmed") return { kind, result: kind === "matched" ? "correct" : "kept", wrong: [] };
  if (kind === "flagged") return { kind, result: line.review === "removed" ? "dropped" : "fixed", wrong: [] };
  if (line.review === "removed" || !line.final) return { kind, result: "wrong", wrong: ["not ordered"] };
  const wrong: LineOutcome["wrong"] = [];
  if ((line.final.product?.id ?? null) !== (line.draft.product?.id ?? null)) wrong.push("product");
  if (line.final.quantity !== line.draft.quantity) wrong.push("quantity");
  if (!sameValue({ ...line.draft, quantity: 0, product: null }, { ...line.final, quantity: 0, product: null })) wrong.push("unit");
  return { kind, result: "wrong", wrong };
}

export interface Tally {
  orders: number;
  /** Lines the reader produced. */
  lines: number;
  matched: number;
  flagged: number;
  /** Lines a person has looked at. */
  reviewed: number;
  /** Matched lines a person confirmed. */
  correct: number;
  /** Matched lines a person had to change or remove. */
  wrong: number;
  /** Lines the reader did not see and a person added. */
  missed: number;
  /** Flagged lines where the reader's suggestion was right. */
  flaggedKept: number;
  /** Flagged lines a person changed or removed. */
  flaggedFixed: number;
  /** Correct, as a share of the matched lines a person has checked; null before any are. */
  accuracy: number | null;
}

const emptyTally = (): Tally => ({ orders: 0, lines: 0, matched: 0, flagged: 0, reviewed: 0, correct: 0, wrong: 0, missed: 0, flaggedKept: 0, flaggedFixed: 0, accuracy: null });

function addLine(t: Tally, line: DeskLine): void {
  const o = outcomeOf(line);
  if (o.kind === "missed") {
    t.missed++;
    return;
  }
  t.lines++;
  if (o.kind === "matched") t.matched++;
  else t.flagged++;
  if (o.result === "waiting") return;
  t.reviewed++;
  if (o.result === "correct") t.correct++;
  else if (o.result === "wrong") t.wrong++;
  else if (o.result === "kept") t.flaggedKept++;
  else t.flaggedFixed++;
}
const close = (t: Tally): Tally => ({ ...t, accuracy: t.correct + t.wrong > 0 ? t.correct / (t.correct + t.wrong) : null });

export function tallyOf(orders: DeskOrder[]): Tally {
  const t = emptyTally();
  for (const order of orders) {
    t.orders++;
    for (const line of order.lines) addLine(t, line);
  }
  return close(t);
}

@Injectable()
export class DeskService {
  private readonly indexes = new Map<string, { version: string; index: ProductIndex }>();

  constructor(
    @Inject(TOKENS.DeskRepository) private readonly repo: DeskRepository,
    @Inject(TOKENS.OrderReader) private readonly reader: OrderReader,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
  ) {}

  /** True when the company's business type has the order desk. */
  async enabled(tenantId: string): Promise<boolean> {
    const tenant = await this.tenants.findById(tenantId);
    return !!tenant && (this.blueprints.get(tenant.blueprintId)?.dashboardModules ?? []).includes("orderdesk");
  }

  get smart(): boolean {
    return this.reader.smart;
  }

  /** The search index over the company's product list, rebuilt only when the list has changed. */
  async index(tenantId: string): Promise<ProductIndex> {
    const version = await this.repo.productsVersion(tenantId);
    const known = this.indexes.get(tenantId);
    if (known?.version === version) return known.index;
    const index = new ProductIndex(await this.repo.allProducts(tenantId));
    this.indexes.set(tenantId, { version, index });
    // A handful of companies use the desk at once; old indexes of others are let go.
    if (this.indexes.size > 20) this.indexes.delete(this.indexes.keys().next().value!);
    return index;
  }

  // ---- Product list ----

  listProducts(tenantId: string, q: string | undefined, page: number): Promise<{ products: DeskProduct[]; total: number }> {
    return this.repo.listProducts(tenantId, { q: q?.trim() || undefined, skip: Math.max(0, page) * 50, take: 50 });
  }

  async searchProducts(tenantId: string, q: string): Promise<ProductRef[]> {
    const index = await this.index(tenantId);
    return index.search(q, 10).map((h) => refOf(h.product));
  }

  /**
   * Reads an uploaded product list and imports it, or with `dryRun` only says what would happen.
   * The columns are found by their names; `mapping` overrides that with the columns chosen on screen.
   */
  async importProducts(tenantId: string, input: { filename: string; file: Buffer; mapping?: Partial<Record<Field, number>>; dryRun: boolean; replace?: boolean }): Promise<ImportPreview> {
    let sheet: Sheet;
    try {
      sheet = readSheet(input.filename, input.file);
    } catch (err) {
      if (err instanceof SheetError) throw new DeskError("invalid", err.message);
      throw err;
    }
    if (sheet.rows.length < 2) throw new DeskError("invalid", "This file has no rows under its column names.");
    const head = sheet.rows[0]!;
    const columns = head.map((h, i) => h || `Column ${i + 1}`);
    const mapping = Object.fromEntries(FIELDS.map((f) => [f, -1])) as Record<Field, number>;
    const taken = new Set<number>();
    for (const field of FIELDS) {
      const wanted = ALIASES[field].map(plain);
      const at = head.findIndex((h, i) => !taken.has(i) && wanted.includes(plain(h)));
      if (at >= 0) {
        mapping[field] = at;
        taken.add(at);
      }
    }
    for (const field of FIELDS) {
      const chosen = input.mapping?.[field];
      if (chosen !== undefined && Number.isInteger(chosen) && chosen >= -1 && chosen < head.length) mapping[field] = chosen;
    }
    const preview: ImportPreview = { sheet: sheet.name, columns, mapping, sample: [], rows: 0, created: 0, updated: 0, skipped: [], dryRun: input.dryRun, truncated: sheet.truncated };
    if (mapping.name < 0) {
      if (!input.dryRun) throw new DeskError("invalid", "Choose which column holds the product name.");
      return preview;
    }
    const cell = (row: string[], field: Field): string => (mapping[field] >= 0 ? (row[mapping[field]] ?? "").trim() : "");
    const rows: ProductRow[] = [];
    const seen = new Set<string>();
    const skip = (row: number, reason: string) => {
      if (preview.skipped.length < 50) preview.skipped.push({ row, reason });
    };
    let skippedCount = 0;
    sheet.rows.slice(1, 1 + DESK_LIMITS.importRows).forEach((row, i) => {
      const line = i + 2;
      const name = cell(row, "name").slice(0, 200);
      // Without a code column, the name is the code: the list is still usable, and a later import updates the same rows.
      const code = (mapping.code >= 0 ? cell(row, "code") : name).slice(0, 80);
      preview.rows++;
      if (!name) return void (skippedCount++, skip(line, "no product name"));
      if (!code) return void (skippedCount++, skip(line, "no product code"));
      const key = fold(code);
      if (seen.has(key)) return void (skippedCount++, skip(line, `the code ${code} is already on an earlier row`));
      seen.add(key);
      rows.push({ code, name, pack: cell(row, "pack").slice(0, 80) || null, unit: cell(row, "unit").slice(0, 40) || null, keywords: cell(row, "keywords").slice(0, 300) || null });
    });
    preview.sample = rows.slice(0, 5);
    if (sheet.rows.length - 1 > DESK_LIMITS.importRows) preview.truncated = true;
    const existing = input.replace ? [] : await this.repo.allProducts(tenantId);
    const known = new Set(existing.map((p) => fold(p.code)));
    preview.updated = rows.filter((r) => known.has(fold(r.code))).length;
    preview.created = rows.length - preview.updated;
    if (existing.length + preview.created > DESK_LIMITS.products) throw new DeskError("invalid", `A product list can hold ${DESK_LIMITS.products.toLocaleString("en")} products.`);
    if (input.dryRun) return preview;
    if (!rows.length) throw new DeskError("invalid", "No row of this file can be imported.");
    if (input.replace) await this.repo.clearProducts(tenantId);
    const done = await this.repo.upsertProducts(tenantId, rows);
    return { ...preview, created: done.created, updated: done.updated };
  }

  async addProducts(tenantId: string, rows: ProductRow[]): Promise<{ created: number; updated: number }> {
    return this.repo.upsertProducts(tenantId, rows);
  }

  clearProducts(tenantId: string): Promise<number> {
    return this.repo.clearProducts(tenantId);
  }

  // ---- Orders ----

  private toLine(read: ReadLine, index: ProductIndex): DeskLine {
    const product = read.productId ? index.get(read.productId) : undefined;
    return {
      id: `ln_${randomUUID()}`,
      origin: "reader",
      asWritten: read.asWritten.slice(0, 300),
      draft: { product: product ? refOf(product) : null, quantity: read.quantity, unit: read.unit },
      confidence: read.confidence,
      flags: read.flags,
      note: read.note,
      alternatives: read.alternativeIds.flatMap((id) => {
        const p = index.get(id);
        return p ? [refOf(p)] : [];
      }),
      review: "pending",
      final: null,
    };
  }

  /** Reads an order into a draft and keeps the original beside it. */
  async createOrder(tenantId: string, by: string, input: NewOrder): Promise<{ order: DeskOrder; notice: string | null }> {
    const index = await this.index(tenantId);
    if (!index.size) throw new DeskError("conflict", "Import your product list first: an order is read against it.");
    let text: string | null = null;
    let cells: string[][] | null = null;
    let fileId: string | null = null;
    const filename = input.filename?.trim().slice(0, 160) || null;
    if (input.source === "text") {
      text = (input.text ?? "").replace(/\r\n?/g, "\n").trim();
      if (text.length < 3) throw new DeskError("invalid", "Paste the order first.");
      if (text.length > MAX_TEXT) throw new DeskError("invalid", `This is longer than an order (${MAX_TEXT.toLocaleString("en")} characters at most). Paste one order at a time.`);
    } else if (input.source === "excel") {
      if (!input.file?.length) throw new DeskError("invalid", "Choose the Excel or CSV file.");
      try {
        cells = readSheet(filename ?? "order.xlsx", input.file).rows;
      } catch (err) {
        if (err instanceof SheetError) throw new DeskError("invalid", err.message);
        throw err;
      }
      if (!cells.length) throw new DeskError("invalid", "This sheet is empty.");
      cells = cells.slice(0, DESK_LIMITS.shownCells.rows).map((r) => r.slice(0, DESK_LIMITS.shownCells.columns));
      text = cells.map((r) => r.join("\t")).join("\n").slice(0, MAX_TEXT);
    } else {
      if (!input.file?.length) throw new DeskError("invalid", "Choose the PDF file.");
      if (input.file.length > DESK_LIMITS.pdfBytes) throw new DeskError("invalid", "This PDF is too large. The limit is 4 MB.");
      if (input.file.subarray(0, 1024).indexOf("%PDF-") < 0) throw new DeskError("invalid", "This file is not a PDF.");
    }
    const started = Date.now();
    let read;
    try {
      read = await this.reader.read({ source: input.source, text: text ?? undefined, cells: cells ?? undefined, pdf: input.source === "pdf" ? input.file : undefined, index });
    } catch (err) {
      if (err instanceof UnreadableOrder) throw new DeskError("conflict", err.message);
      throw err;
    }
    const readMs = Date.now() - started;
    if (!read.lines.length) throw new DeskError("invalid", "No order lines were found in this. Check that it is an order, with products and quantities.");
    if (input.source === "pdf") fileId = await this.repo.saveFile({ tenantId, mimeType: "application/pdf", filename, data: input.file! });
    const order = await this.repo.createOrder({
      tenantId,
      customer: input.customer?.trim().slice(0, 120) || read.customer || null,
      source: input.source,
      filename,
      text,
      cells,
      fileId,
      reader: read.reader,
      readMs,
      status: "draft",
      lines: read.lines.map((l) => this.toLine(l, index)),
      createdByName: by,
      reviewedAt: null,
      reviewedByName: null,
    });
    return { order, notice: read.notice };
  }

  listOrders(tenantId: string): Promise<DeskOrder[]> {
    return this.repo.listOrders(tenantId);
  }

  async order(tenantId: string, id: string): Promise<DeskOrder> {
    const order = await this.repo.findOrder(tenantId, id);
    if (!order) throw new DeskError("not_found", "This order is not here.");
    return order;
  }

  async file(tenantId: string, orderId: string) {
    const order = await this.order(tenantId, orderId);
    const file = order.fileId ? await this.repo.findFile(tenantId, order.fileId) : null;
    if (!file) throw new DeskError("not_found", "This order has no file.");
    return file;
  }

  private async save(order: DeskOrder, patch: Partial<Pick<DeskOrder, "lines" | "status" | "reviewedAt" | "reviewedByName" | "customer">>): Promise<DeskOrder> {
    const saved = await this.repo.saveReview(order.tenantId, order.id, { lines: patch.lines ?? order.lines, status: patch.status ?? order.status, reviewedAt: patch.reviewedAt !== undefined ? patch.reviewedAt : order.reviewedAt, reviewedByName: patch.reviewedByName !== undefined ? patch.reviewedByName : order.reviewedByName, customer: patch.customer !== undefined ? patch.customer : order.customer });
    if (!saved) throw new DeskError("not_found", "This order is not here.");
    return saved;
  }

  private async valueFrom(tenantId: string, input: { productId?: string | null; quantity?: number | null; unit?: string | null }, base: LineValue): Promise<LineValue> {
    let product = base.product;
    if (input.productId !== undefined) {
      if (input.productId === null) product = null;
      else if (input.productId !== base.product?.id) {
        const found = (await this.index(tenantId)).get(input.productId);
        if (!found) throw new DeskError("invalid", "This product is not in the product list.");
        product = refOf(found);
      }
    }
    let quantity = input.quantity !== undefined ? input.quantity : base.quantity;
    let unitText = input.unit !== undefined ? input.unit?.trim().slice(0, 30) || null : base.unit;
    // A new product with the quantity left alone: "50 kg" becomes one 50 kg bag when it works out exactly.
    if (product && product.id !== base.product?.id && input.quantity === undefined && input.unit === undefined) {
      const settled = settle({ quantity, unit: unitText }, product);
      if (!settled.flags.length) ({ quantity, unit: unitText } = settled);
    }
    return { product, quantity: quantity === null ? null : Number(quantity.toFixed(3)), unit: unitOf(unitText)?.unit ?? unitText };
  }

  /** A person's decision on one line: it is right, it should read differently, or it is not part of the order. */
  async reviewLine(tenantId: string, orderId: string, lineId: string, input: { action: "confirm" | "change" | "remove" | "reset"; productId?: string | null; quantity?: number | null; unit?: string | null }): Promise<DeskOrder> {
    const order = await this.order(tenantId, orderId);
    if (order.status === "reviewed") throw new DeskError("conflict", "This order's check is finished. Reopen it to change a line.");
    const at = order.lines.findIndex((l) => l.id === lineId);
    if (at < 0) throw new DeskError("not_found", "This line is not on the order.");
    const line = order.lines[at]!;
    let next: DeskLine;
    if (input.action === "reset") {
      if (line.origin === "reviewer") throw new DeskError("invalid", "Remove a line you added instead.");
      next = { ...line, review: "pending", final: null };
    } else if (input.action === "remove") {
      next = { ...line, review: "removed", final: null };
    } else {
      const base = input.action === "change" && line.final ? line.final : line.draft;
      const value = input.action === "confirm" ? line.draft : await this.valueFrom(tenantId, input, base);
      if (!value.product) throw new DeskError("invalid", "Choose the product for this line, or remove the line.");
      if (value.quantity === null || !(value.quantity > 0)) throw new DeskError("invalid", "Enter the quantity for this line.");
      next = { ...line, final: value, review: line.origin === "reviewer" ? "changed" : sameValue(value, line.draft) ? "confirmed" : "changed" };
    }
    // A line a person added and then removed was never part of the test.
    const lines = line.origin === "reviewer" && input.action === "remove" ? order.lines.filter((l) => l.id !== lineId) : order.lines.map((l, i) => (i === at ? next : l));
    return this.save(order, { lines });
  }

  /** A line the reader did not see. */
  async addLine(tenantId: string, orderId: string, input: { productId: string; quantity: number; unit?: string | null; asWritten?: string | null }): Promise<DeskOrder> {
    const order = await this.order(tenantId, orderId);
    if (order.status === "reviewed") throw new DeskError("conflict", "This order's check is finished. Reopen it to add a line.");
    const value = await this.valueFrom(tenantId, input, { product: null, quantity: null, unit: null });
    if (!value.product) throw new DeskError("invalid", "Choose the product.");
    if (value.quantity === null || !(value.quantity > 0)) throw new DeskError("invalid", "Enter the quantity.");
    const line: DeskLine = { id: `ln_${randomUUID()}`, origin: "reviewer", asWritten: input.asWritten?.trim().slice(0, 300) || "", draft: { product: null, quantity: null, unit: null }, confidence: "low", flags: [], note: null, alternatives: [], review: "changed", final: { ...value, unit: value.unit ?? unitOf(value.product.unit)?.unit ?? value.product.unit } };
    return this.save(order, { lines: [...order.lines, line] });
  }

  /** Marks every line that has no flag and is still waiting as correct. */
  async confirmUnflagged(tenantId: string, orderId: string): Promise<DeskOrder> {
    const order = await this.order(tenantId, orderId);
    if (order.status === "reviewed") throw new DeskError("conflict", "This order's check is finished.");
    return this.save(order, { lines: order.lines.map((l) => (l.review === "pending" && !l.flags.length && l.draft.product && l.draft.quantity ? { ...l, review: "confirmed" as const, final: l.draft } : l)) });
  }

  async finish(tenantId: string, orderId: string, by: string, now: Date): Promise<DeskOrder> {
    const order = await this.order(tenantId, orderId);
    const waiting = order.lines.filter((l) => l.review === "pending").length;
    if (waiting) throw new DeskError("conflict", `${waiting} ${waiting === 1 ? "line is" : "lines are"} still waiting for a decision.`);
    return this.save(order, { status: "reviewed", reviewedAt: now, reviewedByName: by });
  }

  async reopen(tenantId: string, orderId: string): Promise<DeskOrder> {
    return this.save(await this.order(tenantId, orderId), { status: "draft", reviewedAt: null, reviewedByName: null });
  }

  async setCustomer(tenantId: string, orderId: string, customer: string | null): Promise<DeskOrder> {
    return this.save(await this.order(tenantId, orderId), { customer: customer?.trim().slice(0, 120) || null });
  }

  async deleteOrder(tenantId: string, id: string): Promise<void> {
    if (!(await this.repo.deleteOrder(tenantId, id))) throw new DeskError("not_found", "This order is not here.");
  }

  // ---- Report ----

  async report(tenantId: string) {
    const orders = await this.repo.listOrders(tenantId);
    const bySource = (["text", "pdf", "excel"] as const).map((source) => ({ source, ...tallyOf(orders.filter((o) => o.source === source)) })).filter((t) => t.orders > 0);
    const byConfidence = (["high", "medium", "low"] as const).map((confidence) => {
      const t = emptyTally();
      for (const order of orders) for (const line of order.lines) if (line.origin === "reader" && line.confidence === confidence) addLine(t, line);
      return { confidence, ...close(t) };
    });
    const wrongKinds = { product: 0, quantity: 0, unit: 0, notOrdered: 0 };
    for (const order of orders)
      for (const line of order.lines) {
        const o = outcomeOf(line);
        if (o.kind !== "matched" || o.result !== "wrong") continue;
        if (o.wrong.includes("product")) wrongKinds.product++;
        if (o.wrong.includes("quantity")) wrongKinds.quantity++;
        if (o.wrong.includes("unit")) wrongKinds.unit++;
        if (o.wrong.includes("not ordered")) wrongKinds.notOrdered++;
      }
    const times = orders.map((o) => o.readMs).sort((a, b) => a - b);
    return {
      total: tallyOf(orders),
      reviewedOrders: orders.filter((o) => o.status === "reviewed").length,
      bySource,
      byConfidence,
      wrongKinds,
      readSeconds: times.length ? { median: times[Math.floor((times.length - 1) / 2)]! / 1000, slowest: times[times.length - 1]! / 1000 } : null,
      orders: orders.map((o) => ({ id: o.id, number: o.number, customer: o.customer, source: o.source, status: o.status, createdAt: o.createdAt.toISOString(), readSeconds: o.readMs / 1000, ...tallyOf([o]) })),
    };
  }

  /** Every line of every order, as a sheet a person can check the report against. */
  async reportRows(tenantId: string): Promise<{ head: string[]; rows: unknown[][] }> {
    const orders = (await this.repo.listOrders(tenantId)).slice().reverse();
    const head = ["Order", "Customer", "Received as", "Order status", "As written", "Reader: code", "Reader: product", "Reader: quantity", "Reader: unit", "Confidence", "Flagged for", "Note", "Final: code", "Final: product", "Final: quantity", "Final: unit", "Outcome", "What was wrong"];
    const words: Record<LineOutcome["result"], string> = { correct: "Matched, correct", wrong: "Matched, wrong", kept: "Flagged, suggestion was right", fixed: "Flagged, corrected by a person", dropped: "Flagged, not part of the order", waiting: "Not checked yet" };
    const rows = orders.flatMap((o) =>
      o.lines.map((l) => {
        const out = outcomeOf(l);
        return [o.number, o.customer ?? "", o.source === "text" ? "Text" : o.source === "pdf" ? "PDF" : "Excel", o.status === "reviewed" ? "Checked" : "Being checked", l.asWritten, l.draft.product?.code ?? "", l.draft.product?.name ?? "", l.draft.quantity ?? "", l.draft.unit ?? "", l.origin === "reader" ? l.confidence : "", l.flags.join(", "), l.note ?? "", l.final?.product?.code ?? "", l.final?.product?.name ?? "", l.final?.quantity ?? "", l.final?.unit ?? "", out.kind === "missed" ? "Missed by the reader" : words[out.result], out.wrong.join(", ")];
      }),
    );
    return { head, rows };
  }
}

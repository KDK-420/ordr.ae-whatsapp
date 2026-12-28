/** The order desk of a distributor: its product list, the customer orders read against it, and what a person decided on each line. */

export type DeskSource = "text" | "pdf" | "excel";
export type Confidence = "high" | "medium" | "low";
/** What a line needs a person for. */
export type Flag = "product" | "quantity" | "unit";
export type Review = "pending" | "confirmed" | "changed" | "removed";

export class DeskError extends Error {
  constructor(
    readonly code: "not_found" | "invalid" | "conflict",
    message: string,
  ) {
    super(message);
  }
}

export interface DeskProduct {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  /** What one selling unit holds, as the company writes it: "12 x 1 L", "50 kg". */
  pack: string | null;
  /** What it is sold by: carton, bag, piece. */
  unit: string | null;
  /** Other names customers use for it, in any language. */
  keywords: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductRow {
  code: string;
  name: string;
  pack?: string | null;
  unit?: string | null;
  keywords?: string | null;
}

/** A product as a line remembers it, so a line still reads the same after the product list changes. */
export interface ProductRef {
  id: string;
  code: string;
  name: string;
  pack: string | null;
  unit: string | null;
}

export interface LineValue {
  product: ProductRef | null;
  quantity: number | null;
  unit: string | null;
}

export interface DeskLine {
  id: string;
  /** "reader": read from the order. "reviewer": a line the reader missed, added by a person. */
  origin: "reader" | "reviewer";
  /** The words of the order this line came from. */
  asWritten: string;
  /** What the reader made of it. Never changed after reading. */
  draft: LineValue;
  confidence: Confidence;
  flags: Flag[];
  /** Why it is flagged, or how a quantity was worked out. */
  note: string | null;
  alternatives: ProductRef[];
  review: Review;
  /** What the person decided; null until reviewed, and for a removed line. */
  final: LineValue | null;
}

export interface DeskOrder {
  id: string;
  tenantId: string;
  /** Counts up per company. */
  number: number;
  customer: string | null;
  source: DeskSource;
  filename: string | null;
  /** The original: pasted text, or the text of a sheet. */
  text: string | null;
  /** The original sheet, for an Excel or CSV order. */
  cells: string[][] | null;
  /** The original PDF. */
  fileId: string | null;
  /** Who read it: the assistant, or the simple rules used when it is not available. */
  reader: "assistant" | "basic";
  /** How long the draft took. */
  readMs: number;
  status: "draft" | "reviewed";
  lines: DeskLine[];
  createdByName: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
  reviewedByName: string | null;
}

export interface DeskFile {
  id: string;
  tenantId: string;
  mimeType: string;
  filename: string | null;
  data: Buffer;
}

export interface DeskRepository {
  countProducts(tenantId: string): Promise<number>;
  /** Changes whenever the product list does, so a search index knows when to rebuild. */
  productsVersion(tenantId: string): Promise<string>;
  allProducts(tenantId: string): Promise<DeskProduct[]>;
  listProducts(tenantId: string, query: { q?: string; skip: number; take: number }): Promise<{ products: DeskProduct[]; total: number }>;
  /** Adds new codes and updates known ones. Codes are compared without case. */
  upsertProducts(tenantId: string, rows: ProductRow[]): Promise<{ created: number; updated: number }>;
  clearProducts(tenantId: string): Promise<number>;

  createOrder(input: Omit<DeskOrder, "id" | "number" | "createdAt">): Promise<DeskOrder>;
  /** Newest first, without the original text, sheet and file. */
  listOrders(tenantId: string): Promise<DeskOrder[]>;
  findOrder(tenantId: string, id: string): Promise<DeskOrder | null>;
  saveReview(tenantId: string, id: string, patch: Pick<DeskOrder, "lines" | "status" | "reviewedAt" | "reviewedByName"> & { customer?: string | null }): Promise<DeskOrder | null>;
  deleteOrder(tenantId: string, id: string): Promise<boolean>;

  saveFile(file: Omit<DeskFile, "id">): Promise<string>;
  findFile(tenantId: string, id: string): Promise<DeskFile | null>;
}

import { call } from "@/lib/api";

/** The order desk of a distributor: its product list, orders read into drafts, the check by a person, and the accuracy report. */

export type DeskSource = "text" | "pdf" | "excel";
export type Confidence = "high" | "medium" | "low";
export type Flag = "product" | "quantity" | "unit";
export type Review = "pending" | "confirmed" | "changed" | "removed";

export interface ProductRef {
  id: string;
  code: string;
  name: string;
  pack: string | null;
  unit: string | null;
}
export interface DeskProduct extends ProductRef {
  keywords: string | null;
}
export interface LineValue {
  product: ProductRef | null;
  quantity: number | null;
  unit: string | null;
}
export interface LineOutcome {
  kind: "matched" | "flagged" | "missed";
  result: "correct" | "wrong" | "kept" | "fixed" | "dropped" | "waiting";
  wrong: Array<"product" | "quantity" | "unit" | "not ordered">;
}
export interface DeskLine {
  id: string;
  origin: "reader" | "reviewer";
  asWritten: string;
  draft: LineValue;
  confidence: Confidence;
  flags: Flag[];
  note: string | null;
  alternatives: ProductRef[];
  review: Review;
  final: LineValue | null;
  outcome: LineOutcome;
}
export interface Tally {
  orders: number;
  lines: number;
  matched: number;
  flagged: number;
  reviewed: number;
  correct: number;
  wrong: number;
  missed: number;
  flaggedKept: number;
  flaggedFixed: number;
  accuracy: number | null;
}
export interface OrderSummary {
  id: string;
  number: number;
  customer: string | null;
  source: DeskSource;
  filename: string | null;
  reader: "assistant" | "basic";
  readMs: number;
  status: "draft" | "reviewed";
  createdByName: string | null;
  createdAt: string;
  reviewedAt: string | null;
  reviewedByName: string | null;
  hasFile: boolean;
  tally: Tally;
  waiting: number;
  lineCount: number;
}
export interface DeskOrder extends Omit<OrderSummary, "lineCount"> {
  text: string | null;
  cells: string[][] | null;
  lines: DeskLine[];
}
export interface Overview {
  products: number;
  /** True when the assistant reads orders; false when only the simple rules do. */
  assistant: boolean;
  tally: Tally;
  orders: OrderSummary[];
  samples: Array<{ name: string; customer: string; text: string }>;
}
export type Field = "code" | "name" | "pack" | "unit" | "keywords";
export interface ImportPreview {
  sheet: string;
  columns: string[];
  mapping: Record<Field, number>;
  sample: Array<{ code: string; name: string; pack: string | null; unit: string | null; keywords: string | null }>;
  rows: number;
  created: number;
  updated: number;
  skipped: Array<{ row: number; reason: string }>;
  dryRun: boolean;
  truncated: boolean;
}
export interface Report {
  total: Tally;
  reviewedOrders: number;
  bySource: Array<Tally & { source: DeskSource }>;
  byConfidence: Array<Tally & { confidence: Confidence }>;
  wrongKinds: { product: number; quantity: number; unit: number; notOrdered: number };
  readSeconds: { median: number; slowest: number } | null;
  orders: Array<Tally & { id: string; number: number; customer: string | null; source: DeskSource; status: "draft" | "reviewed"; createdAt: string; readSeconds: number }>;
}

const base = "/merchant/desk";
const json = (method: string, body?: unknown): RequestInit => ({ method, body: JSON.stringify(body ?? {}) });

export const getOverview = () => call<Overview>(`${base}/overview`);
export const listProducts = (q: string, page: number) => call<{ total: number; page: number; pageSize: number; products: DeskProduct[] }>(`${base}/products?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ""}`);
export const searchProducts = (q: string) => call<{ products: ProductRef[] }>(`${base}/products/search?q=${encodeURIComponent(q)}`);
export const importProducts = (input: { filename: string; data: string; mapping?: Partial<Record<Field, number>>; dryRun?: boolean; replace?: boolean }) => call<ImportPreview>(`${base}/products/import`, json("POST", input));
export const loadSampleProducts = () => call<{ created: number; updated: number }>(`${base}/products/sample`, json("POST"));
export const clearProducts = () => call<{ removed: number }>(`${base}/products`, { method: "DELETE" });

export type NewOrder = { source: "text"; text: string; customer?: string | null } | { source: "pdf" | "excel"; filename: string; data: string; customer?: string | null };
export const createOrder = (input: NewOrder) => call<{ order: DeskOrder; notice: string | null }>(`${base}/orders`, json("POST", input));
export const getOrder = (id: string) => call<{ order: DeskOrder }>(`${base}/orders/${encodeURIComponent(id)}`);
export const setCustomer = (id: string, customer: string | null) => call<{ order: DeskOrder }>(`${base}/orders/${encodeURIComponent(id)}`, json("PATCH", { customer }));
export const reviewLine = (id: string, lineId: string, input: { action: "confirm" | "change" | "remove" | "reset"; productId?: string | null; quantity?: number | null; unit?: string | null }) =>
  call<{ order: DeskOrder }>(`${base}/orders/${encodeURIComponent(id)}/lines/${encodeURIComponent(lineId)}`, json("PATCH", input));
export const addLine = (id: string, input: { productId: string; quantity: number; unit?: string | null; asWritten?: string | null }) => call<{ order: DeskOrder }>(`${base}/orders/${encodeURIComponent(id)}/lines`, json("POST", input));
export const confirmUnflagged = (id: string) => call<{ order: DeskOrder }>(`${base}/orders/${encodeURIComponent(id)}/confirm-unflagged`, json("POST"));
export const finishOrder = (id: string) => call<{ order: DeskOrder }>(`${base}/orders/${encodeURIComponent(id)}/finish`, json("POST"));
export const reopenOrder = (id: string) => call<{ order: DeskOrder }>(`${base}/orders/${encodeURIComponent(id)}/reopen`, json("POST"));
export const deleteOrder = (id: string) => call<{ ok: true }>(`${base}/orders/${encodeURIComponent(id)}`, { method: "DELETE" });
export const fileUrl = (id: string) => `${base}/orders/${encodeURIComponent(id)}/file`;
export const getReport = () => call<Report>(`${base}/report`);
export const reportExportUrl = `${base}/report/export`;

/** What the server accepts in one file. */
export const MAX_FILE_BYTES = { pdf: 4 * 1024 * 1024, sheet: 5 * 1024 * 1024 };

/** A chosen file as base64, the way the API takes it. */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The file could not be read."));
    reader.onload = () => {
      const url = String(reader.result);
      resolve(url.slice(url.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

export const SOURCE_LABEL: Record<DeskSource, string> = { text: "Text", pdf: "PDF", excel: "Excel" };
export const CONFIDENCE_LABEL: Record<Confidence, string> = { high: "High", medium: "Medium", low: "Low" };
export const FLAG_LABEL: Record<Flag, string> = { product: "Product unclear", quantity: "Quantity unclear", unit: "Unit unclear" };
export const percent = (part: number, whole: number): string => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : "–");
export const accuracyText = (a: number | null): string => (a === null ? "–" : `${(a * 100).toFixed(a === 1 || a === 0 ? 0 : 1)}%`);
export const productLine = (p: ProductRef): string => [p.name, p.pack].filter(Boolean).join(" · ");
/** The time zone of the person looking, for dates on screen. */
export const localZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Dubai";

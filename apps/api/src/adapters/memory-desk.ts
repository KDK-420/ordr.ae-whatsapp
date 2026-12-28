import { randomUUID } from "node:crypto";
import { fold } from "../orderdesk/text";
import type { DeskFile, DeskOrder, DeskProduct, DeskRepository, ProductRow } from "../orderdesk/types";

/** The order desk in process memory, for tests and the dev servers. Same rules as the database. */
export class InMemoryDeskRepository implements DeskRepository {
  readonly products: DeskProduct[] = [];
  readonly orders: DeskOrder[] = [];
  readonly files: DeskFile[] = [];
  private changes = 0;

  constructor(seed?: { tenantId: string; products: ProductRow[] }) {
    if (seed) void this.upsertProducts(seed.tenantId, seed.products);
  }

  async countProducts(tenantId: string): Promise<number> {
    return this.products.filter((p) => p.tenantId === tenantId).length;
  }

  async productsVersion(tenantId: string): Promise<string> {
    return `${await this.countProducts(tenantId)}:${this.changes}`;
  }

  async allProducts(tenantId: string): Promise<DeskProduct[]> {
    return this.products.filter((p) => p.tenantId === tenantId).map((p) => ({ ...p }));
  }

  async listProducts(tenantId: string, query: { q?: string; skip: number; take: number }): Promise<{ products: DeskProduct[]; total: number }> {
    const q = query.q ? fold(query.q) : "";
    const all = this.products.filter((p) => p.tenantId === tenantId && (!q || fold(`${p.code} ${p.name} ${p.keywords ?? ""}`).includes(q))).sort((a, b) => a.code.localeCompare(b.code));
    return { products: all.slice(query.skip, query.skip + query.take).map((p) => ({ ...p })), total: all.length };
  }

  async upsertProducts(tenantId: string, rows: ProductRow[]): Promise<{ created: number; updated: number }> {
    const byCode = new Map(this.products.filter((p) => p.tenantId === tenantId).map((p) => [fold(p.code), p]));
    let created = 0;
    let updated = 0;
    const now = new Date();
    for (const row of rows) {
      const known = byCode.get(fold(row.code));
      if (known) {
        Object.assign(known, { name: row.name, pack: row.pack ?? null, unit: row.unit ?? null, keywords: row.keywords ?? null, updatedAt: now });
        updated++;
      } else {
        const product: DeskProduct = { id: `dp_${randomUUID()}`, tenantId, code: row.code, name: row.name, pack: row.pack ?? null, unit: row.unit ?? null, keywords: row.keywords ?? null, createdAt: now, updatedAt: now };
        this.products.push(product);
        byCode.set(fold(row.code), product);
        created++;
      }
    }
    this.changes++;
    return { created, updated };
  }

  async clearProducts(tenantId: string): Promise<number> {
    const before = this.products.length;
    for (let i = this.products.length - 1; i >= 0; i--) if (this.products[i]!.tenantId === tenantId) this.products.splice(i, 1);
    this.changes++;
    return before - this.products.length;
  }

  async createOrder(input: Omit<DeskOrder, "id" | "number" | "createdAt">): Promise<DeskOrder> {
    const number = Math.max(0, ...this.orders.filter((o) => o.tenantId === input.tenantId).map((o) => o.number)) + 1;
    const order: DeskOrder = { ...structuredClone(input), id: `do_${randomUUID()}`, number, createdAt: new Date() };
    this.orders.push(order);
    return structuredClone(order);
  }

  async listOrders(tenantId: string): Promise<DeskOrder[]> {
    return this.orders
      .filter((o) => o.tenantId === tenantId)
      .sort((a, b) => b.number - a.number)
      .map((o) => ({ ...structuredClone(o), text: null, cells: null }));
  }

  async findOrder(tenantId: string, id: string): Promise<DeskOrder | null> {
    const order = this.orders.find((o) => o.tenantId === tenantId && o.id === id);
    return order ? structuredClone(order) : null;
  }

  async saveReview(tenantId: string, id: string, patch: Pick<DeskOrder, "lines" | "status" | "reviewedAt" | "reviewedByName"> & { customer?: string | null }): Promise<DeskOrder | null> {
    const order = this.orders.find((o) => o.tenantId === tenantId && o.id === id);
    if (!order) return null;
    Object.assign(order, structuredClone({ lines: patch.lines, status: patch.status, reviewedAt: patch.reviewedAt, reviewedByName: patch.reviewedByName }));
    if (patch.customer !== undefined) order.customer = patch.customer;
    return structuredClone(order);
  }

  async deleteOrder(tenantId: string, id: string): Promise<boolean> {
    const at = this.orders.findIndex((o) => o.tenantId === tenantId && o.id === id);
    if (at < 0) return false;
    const [order] = this.orders.splice(at, 1);
    if (order!.fileId) {
      const f = this.files.findIndex((x) => x.id === order!.fileId);
      if (f >= 0) this.files.splice(f, 1);
    }
    return true;
  }

  async saveFile(file: Omit<DeskFile, "id">): Promise<string> {
    const id = `df_${randomUUID()}`;
    this.files.push({ ...file, id });
    return id;
  }

  async findFile(tenantId: string, id: string): Promise<DeskFile | null> {
    return this.files.find((f) => f.tenantId === tenantId && f.id === id) ?? null;
  }
}

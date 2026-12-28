import { Prisma, type PrismaClient } from "@prisma/client";
import { fold } from "../orderdesk/text";
import type { DeskFile, DeskLine, DeskOrder, DeskProduct, DeskRepository, DeskSource, ProductRow } from "../orderdesk/types";

type ProductDbRow = Prisma.DeskProductGetPayload<object>;
type OrderDbRow = Omit<Prisma.DeskOrderGetPayload<object>, "text" | "cells"> & { text?: string | null; cells?: Prisma.JsonValue | null };

const toProduct = (r: ProductDbRow): DeskProduct => ({ id: r.id, tenantId: r.tenantId, code: r.code, name: r.name, pack: r.pack, unit: r.unit, keywords: r.keywords, createdAt: r.createdAt, updatedAt: r.updatedAt });

const toOrder = (r: OrderDbRow): DeskOrder => ({
  id: r.id,
  tenantId: r.tenantId,
  number: r.number,
  customer: r.customer,
  source: (["text", "pdf", "excel"].includes(r.source) ? r.source : "text") as DeskSource,
  filename: r.filename,
  text: r.text ?? null,
  cells: Array.isArray(r.cells) ? (r.cells as unknown[]).map((row) => (Array.isArray(row) ? row.map((c) => String(c ?? "")) : [])) : null,
  fileId: r.fileId,
  reader: r.reader === "assistant" ? "assistant" : "basic",
  readMs: r.readMs,
  status: r.status === "reviewed" ? "reviewed" : "draft",
  lines: Array.isArray(r.lines) ? (r.lines as unknown as DeskLine[]) : [],
  createdByName: r.createdByName,
  createdAt: r.createdAt,
  reviewedAt: r.reviewedAt,
  reviewedByName: r.reviewedByName,
});

const json = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;
/** Everything but the original text and sheet, for lists. */
const LIGHT = { id: true, tenantId: true, number: true, customer: true, source: true, filename: true, fileId: true, reader: true, readMs: true, status: true, lines: true, createdByName: true, createdAt: true, reviewedAt: true, reviewedByName: true } as const;

export class PrismaDeskRepository implements DeskRepository {
  constructor(private readonly prisma: PrismaClient) {}

  countProducts(tenantId: string): Promise<number> {
    return this.prisma.deskProduct.count({ where: { tenantId } });
  }

  async productsVersion(tenantId: string): Promise<string> {
    const a = await this.prisma.deskProduct.aggregate({ where: { tenantId }, _count: true, _max: { updatedAt: true } });
    return `${a._count}:${a._max.updatedAt?.getTime() ?? 0}`;
  }

  async allProducts(tenantId: string): Promise<DeskProduct[]> {
    return (await this.prisma.deskProduct.findMany({ where: { tenantId }, orderBy: { code: "asc" } })).map(toProduct);
  }

  async listProducts(tenantId: string, query: { q?: string; skip: number; take: number }): Promise<{ products: DeskProduct[]; total: number }> {
    const where: Prisma.DeskProductWhereInput = {
      tenantId,
      ...(query.q ? { OR: [{ code: { contains: query.q, mode: "insensitive" } }, { name: { contains: query.q, mode: "insensitive" } }, { keywords: { contains: query.q, mode: "insensitive" } }] } : {}),
    };
    const [rows, total] = await Promise.all([this.prisma.deskProduct.findMany({ where, orderBy: { code: "asc" }, skip: query.skip, take: query.take }), this.prisma.deskProduct.count({ where })]);
    return { products: rows.map(toProduct), total };
  }

  async upsertProducts(tenantId: string, rows: ProductRow[]): Promise<{ created: number; updated: number }> {
    const known = new Map((await this.prisma.deskProduct.findMany({ where: { tenantId }, select: { id: true, codeKey: true } })).map((p) => [p.codeKey, p.id]));
    const fresh: Prisma.DeskProductCreateManyInput[] = [];
    const changed: Array<{ id: string; row: ProductRow }> = [];
    const seen = new Set<string>();
    for (const row of rows) {
      const codeKey = fold(row.code);
      if (seen.has(codeKey)) continue;
      seen.add(codeKey);
      const id = known.get(codeKey);
      if (id) changed.push({ id, row });
      else fresh.push({ tenantId, code: row.code, codeKey, name: row.name, pack: row.pack ?? null, unit: row.unit ?? null, keywords: row.keywords ?? null });
    }
    for (let i = 0; i < fresh.length; i += 1000) await this.prisma.deskProduct.createMany({ data: fresh.slice(i, i + 1000), skipDuplicates: true });
    for (let i = 0; i < changed.length; i += 200) {
      await this.prisma.$transaction(changed.slice(i, i + 200).map(({ id, row }) => this.prisma.deskProduct.update({ where: { id }, data: { code: row.code, name: row.name, pack: row.pack ?? null, unit: row.unit ?? null, keywords: row.keywords ?? null } })));
    }
    return { created: fresh.length, updated: changed.length };
  }

  async clearProducts(tenantId: string): Promise<number> {
    return (await this.prisma.deskProduct.deleteMany({ where: { tenantId } })).count;
  }

  async createOrder(input: Omit<DeskOrder, "id" | "number" | "createdAt">): Promise<DeskOrder> {
    // The next number is taken by reading the last one; two orders created at the same moment collide on the unique index, and the later one tries again.
    for (let attempt = 0; ; attempt++) {
      const last = await this.prisma.deskOrder.aggregate({ where: { tenantId: input.tenantId }, _max: { number: true } });
      try {
        const row = await this.prisma.deskOrder.create({
          data: {
            tenantId: input.tenantId,
            number: (last._max.number ?? 0) + 1,
            customer: input.customer,
            source: input.source,
            filename: input.filename,
            text: input.text,
            cells: input.cells ? json(input.cells) : Prisma.JsonNull,
            fileId: input.fileId,
            reader: input.reader,
            readMs: input.readMs,
            status: input.status,
            lines: json(input.lines),
            createdByName: input.createdByName,
            reviewedAt: input.reviewedAt,
            reviewedByName: input.reviewedByName,
          },
        });
        return toOrder(row);
      } catch (err) {
        if (attempt < 5 && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
        throw err;
      }
    }
  }

  async listOrders(tenantId: string): Promise<DeskOrder[]> {
    return (await this.prisma.deskOrder.findMany({ where: { tenantId }, orderBy: { number: "desc" }, select: LIGHT, take: 2000 })).map(toOrder);
  }

  async findOrder(tenantId: string, id: string): Promise<DeskOrder | null> {
    const row = await this.prisma.deskOrder.findFirst({ where: { tenantId, id } });
    return row ? toOrder(row) : null;
  }

  async saveReview(tenantId: string, id: string, patch: Pick<DeskOrder, "lines" | "status" | "reviewedAt" | "reviewedByName"> & { customer?: string | null }): Promise<DeskOrder | null> {
    const done = await this.prisma.deskOrder.updateMany({ where: { tenantId, id }, data: { lines: json(patch.lines), status: patch.status, reviewedAt: patch.reviewedAt, reviewedByName: patch.reviewedByName, ...(patch.customer !== undefined ? { customer: patch.customer } : {}) } });
    return done.count ? this.findOrder(tenantId, id) : null;
  }

  async deleteOrder(tenantId: string, id: string): Promise<boolean> {
    const order = await this.prisma.deskOrder.findFirst({ where: { tenantId, id }, select: { fileId: true } });
    if (!order) return false;
    await this.prisma.$transaction([this.prisma.deskOrder.deleteMany({ where: { tenantId, id } }), ...(order.fileId ? [this.prisma.deskFile.deleteMany({ where: { tenantId, id: order.fileId } })] : [])]);
    return true;
  }

  async saveFile(file: Omit<DeskFile, "id">): Promise<string> {
    return (await this.prisma.deskFile.create({ data: { tenantId: file.tenantId, mimeType: file.mimeType, filename: file.filename, data: new Uint8Array(file.data) }, select: { id: true } })).id;
  }

  async findFile(tenantId: string, id: string): Promise<DeskFile | null> {
    const row = await this.prisma.deskFile.findFirst({ where: { tenantId, id } });
    return row ? { id: row.id, tenantId: row.tenantId, mimeType: row.mimeType, filename: row.filename, data: Buffer.from(row.data as Uint8Array) } : null;
  }
}

import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { DeskService, outcomeOf, tallyOf } from "./desk.service";
import { SAMPLE_ORDERS, SAMPLE_PRODUCTS } from "./sample";
import { DeskError, type DeskOrder } from "./types";

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) throw new BadRequestException(res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return res.data;
}

function rethrow(err: unknown): never {
  if (err instanceof DeskError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "invalid") throw new BadRequestException(err.message);
    throw new ConflictException(err.message);
  }
  throw err;
}

/** A file sent from the browser: base64, 5 MB at most once decoded, which fits the 8 MB the API takes in one request. */
const FileData = z.string().min(8).max(7_000_000).regex(/^[A-Za-z0-9+/]+=*$/, "not a file");
const Column = z.number().int().min(-1).max(60);
const ImportSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  data: FileData,
  mapping: z.object({ code: Column, name: Column, pack: Column, unit: Column, keywords: Column }).partial().optional(),
  dryRun: z.boolean().optional(),
  replace: z.boolean().optional(),
});
const OrderSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("text"), text: z.string().min(1).max(40_000), customer: z.string().trim().max(120).nullable().optional() }),
  z.object({ source: z.literal("pdf"), filename: z.string().trim().max(200).nullable().optional(), data: FileData, customer: z.string().trim().max(120).nullable().optional() }),
  z.object({ source: z.literal("excel"), filename: z.string().trim().max(200).nullable().optional(), data: FileData, customer: z.string().trim().max(120).nullable().optional() }),
]);
const Quantity = z.number().positive().max(1_000_000);
const LineSchema = z.object({
  action: z.enum(["confirm", "change", "remove", "reset"]),
  productId: z.string().min(1).max(80).nullable().optional(),
  quantity: Quantity.nullable().optional(),
  unit: z.string().trim().max(30).nullable().optional(),
});
const AddLineSchema = z.object({ productId: z.string().min(1).max(80), quantity: Quantity, unit: z.string().trim().max(30).nullable().optional(), asWritten: z.string().trim().max(300).nullable().optional() });

const csvCell = (v: unknown): string => {
  const s = v === undefined || v === null ? "" : String(v);
  // A cell that starts like a formula would run in a spreadsheet; a leading apostrophe keeps it as text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** An order as a screen needs it: its lines with how each turned out, and the count of what is left to do. */
const view = (order: DeskOrder) => ({
  ...order,
  createdAt: order.createdAt.toISOString(),
  reviewedAt: order.reviewedAt?.toISOString() ?? null,
  hasFile: !!order.fileId,
  fileId: undefined,
  tenantId: undefined,
  lines: order.lines.map((l) => ({ ...l, outcome: outcomeOf(l) })),
  tally: tallyOf([order]),
  waiting: order.lines.filter((l) => l.review === "pending").length,
});
const summary = (order: DeskOrder) => ({ ...view(order), lines: undefined, text: undefined, cells: undefined, lineCount: order.lines.filter((l) => l.origin === "reader").length });

/** The order desk of a distributor: its product list, orders read into drafts, the check by a person, and the accuracy report. */
@Controller("merchant/desk")
@UseGuards(AuthGuard)
export class DeskController {
  constructor(@Inject(DeskService) private readonly desk: DeskService) {}

  private async guard(user: AuthUser): Promise<void> {
    if (!(await this.desk.enabled(user.tenantId))) throw new ForbiddenException("the order desk is not part of this account");
  }

  @Get("overview")
  async overview(@CurrentUser() user: AuthUser) {
    await this.guard(user);
    const [products, orders] = await Promise.all([this.desk.listProducts(user.tenantId, undefined, 0), this.desk.listOrders(user.tenantId)]);
    return { products: products.total, assistant: this.desk.smart, tally: tallyOf(orders), orders: orders.map(summary), samples: SAMPLE_ORDERS };
  }

  // ----- product list -----

  @Get("products")
  async products(@CurrentUser() user: AuthUser, @Query("q") q?: string, @Query("page") page?: string) {
    await this.guard(user);
    const at = Math.min(10_000, Math.max(0, Number.parseInt(page ?? "0", 10) || 0));
    const res = await this.desk.listProducts(user.tenantId, q?.slice(0, 100), at);
    return { total: res.total, page: at, pageSize: 50, products: res.products.map((p) => ({ id: p.id, code: p.code, name: p.name, pack: p.pack, unit: p.unit, keywords: p.keywords })) };
  }

  @Get("products/search")
  async search(@CurrentUser() user: AuthUser, @Query("q") q?: string) {
    await this.guard(user);
    return { products: q?.trim() ? await this.desk.searchProducts(user.tenantId, q.slice(0, 200)) : [] };
  }

  /** Reads the uploaded list. With `dryRun` it only says which columns it found and what would happen. */
  @Post("products/import")
  @HttpCode(200)
  async importProducts(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.guard(user);
    const input = parse(ImportSchema, body);
    return this.desk.importProducts(user.tenantId, { filename: input.filename, file: Buffer.from(input.data, "base64"), mapping: input.mapping, dryRun: input.dryRun ?? false, replace: input.replace }).catch(rethrow);
  }

  /** A made-up product list, to try the desk before bringing in a real one. */
  @Post("products/sample")
  @HttpCode(200)
  async sample(@CurrentUser() user: AuthUser) {
    await this.guard(user);
    return this.desk.addProducts(user.tenantId, SAMPLE_PRODUCTS);
  }

  @Delete("products")
  async clearProducts(@CurrentUser() user: AuthUser) {
    await this.guard(user);
    if (user.role !== "owner") throw new ForbiddenException("only the owner can empty the product list");
    return { removed: await this.desk.clearProducts(user.tenantId) };
  }

  // ----- orders -----

  @Post("orders")
  async create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.guard(user);
    const input = parse(OrderSchema, body);
    const res = await this.desk
      .createOrder(user.tenantId, user.name, input.source === "text" ? { source: "text", text: input.text, customer: input.customer } : { source: input.source, file: Buffer.from(input.data, "base64"), filename: input.filename, customer: input.customer })
      .catch(rethrow);
    return { order: view(res.order), notice: res.notice };
  }

  @Get("orders/:id")
  async order(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.guard(user);
    return { order: view(await this.desk.order(user.tenantId, id).catch(rethrow)) };
  }

  /** The original PDF, for signed-in users of the company only. */
  @Get("orders/:id/file")
  async file(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res() res: Response) {
    await this.guard(user);
    const file = await this.desk.file(user.tenantId, id).catch(rethrow);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file.data);
  }

  @Patch("orders/:id")
  async update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.guard(user);
    const input = parse(z.object({ customer: z.string().trim().max(120).nullable() }), body);
    return { order: view(await this.desk.setCustomer(user.tenantId, id, input.customer).catch(rethrow)) };
  }

  @Patch("orders/:id/lines/:lineId")
  async line(@CurrentUser() user: AuthUser, @Param("id") id: string, @Param("lineId") lineId: string, @Body() body: unknown) {
    await this.guard(user);
    return { order: view(await this.desk.reviewLine(user.tenantId, id, lineId, parse(LineSchema, body)).catch(rethrow)) };
  }

  @Post("orders/:id/lines")
  async addLine(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.guard(user);
    return { order: view(await this.desk.addLine(user.tenantId, id, parse(AddLineSchema, body)).catch(rethrow)) };
  }

  @Post("orders/:id/confirm-unflagged")
  @HttpCode(200)
  async confirmUnflagged(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.guard(user);
    return { order: view(await this.desk.confirmUnflagged(user.tenantId, id).catch(rethrow)) };
  }

  @Post("orders/:id/finish")
  @HttpCode(200)
  async finish(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.guard(user);
    return { order: view(await this.desk.finish(user.tenantId, id, user.name, new Date()).catch(rethrow)) };
  }

  @Post("orders/:id/reopen")
  @HttpCode(200)
  async reopen(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.guard(user);
    return { order: view(await this.desk.reopen(user.tenantId, id).catch(rethrow)) };
  }

  @Delete("orders/:id")
  async remove(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.guard(user);
    await this.desk.deleteOrder(user.tenantId, id).catch(rethrow);
    return { ok: true };
  }

  // ----- report -----

  @Get("report")
  async report(@CurrentUser() user: AuthUser) {
    await this.guard(user);
    return this.desk.report(user.tenantId);
  }

  @Get("report/export")
  async exportReport(@CurrentUser() user: AuthUser, @Res() res: Response) {
    await this.guard(user);
    const { head, rows } = await this.desk.reportRows(user.tenantId);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="order-accuracy.csv"');
    res.setHeader("Cache-Control", "private, no-store");
    // The byte order mark makes Excel read Arabic correctly.
    res.send(`\uFEFF${[head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`);
  }
}

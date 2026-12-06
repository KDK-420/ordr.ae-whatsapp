import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { PAYMENT_METHODS } from "../suite/types";
import { MoneyError, MoneyService, type PayInput } from "./money.service";

const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "must be a date like 2026-12-31");
const PaySchema = z.object({
  method: z.enum(PAYMENT_METHODS as [string, ...string[]]),
  /** Minor units (fils). Omitted: the whole amount still owed, or the whole amount received for a refund. */
  amountMinor: z.number().int().positive().max(100_000_000).optional(),
  reference: z.string().trim().max(80).optional(),
  note: z.string().trim().max(200).optional(),
});
const ExpenseSchema = z.object({
  date: DateKey,
  category: z.string().trim().min(1).max(40),
  amountMinor: z.number().int().positive().max(1_000_000_000),
  vatMinor: z.number().int().min(0).max(1_000_000_000).optional(),
  vendor: z.string().trim().max(80).optional(),
  note: z.string().trim().max(200).optional(),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return parsed.data;
}
function rethrow(err: unknown): never {
  if (err instanceof MoneyError) throw err.code === "not_found" ? new NotFoundException(err.message) : new BadRequestException(err.message);
  throw err;
}
const pay = (user: AuthUser, body: unknown): PayInput => ({ ...(parse(PaySchema, body) as Omit<PayInput, "actor">), actor: `user:${user.email}` });
/** Giving money back, and the business's expenses, are the owner's to record. */
function ownerOnly(user: AuthUser, what: string): void {
  if (user.role !== "owner" && !user.platformAdmin) throw new ForbiddenException(`only owners can ${what}`);
}

/**
 * The money ledger: what was received and given back for an order or booking, a class pass or a
 * single class place, and what the business spent. It records what happened at the desk; it does
 * not charge or refund a card.
 */
@Controller("merchant/money")
@UseGuards(AuthGuard)
export class MoneyController {
  constructor(@Inject(MoneyService) private readonly money: MoneyService) {}

  @Get("orders/:id")
  order(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.money.orderMoney(user.tenantId, id).catch(rethrow);
  }

  @Post("orders/:id/payments")
  @HttpCode(201)
  payOrder(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.money.payOrder(user.tenantId, id, pay(user, body)).catch(rethrow);
  }

  @Post("orders/:id/refunds")
  @HttpCode(201)
  refundOrder(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    ownerOnly(user, "record a refund");
    return this.money.refundOrder(user.tenantId, id, pay(user, body)).catch(rethrow);
  }

  /** `?ids=a,b,c`: what each pass cost, has paid and still owes. */
  @Get("passes")
  passes(@CurrentUser() user: AuthUser, @Query("ids") ids?: string) {
    return this.money.passesMoney(user.tenantId, (ids ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  }

  @Get("passes/:id")
  pass(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.money.passMoney(user.tenantId, id).catch(rethrow);
  }

  @Post("passes/:id/payments")
  @HttpCode(201)
  payPass(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.money.payPass(user.tenantId, id, pay(user, body)).catch(rethrow);
  }

  @Post("passes/:id/refunds")
  @HttpCode(201)
  refundPass(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    ownerOnly(user, "record a refund");
    return this.money.refundPass(user.tenantId, id, pay(user, body)).catch(rethrow);
  }

  /** `?scheduleId=..&date=YYYY-MM-DD`: what each place in one class session owes. */
  @Get("sessions")
  session(@CurrentUser() user: AuthUser, @Query("scheduleId") scheduleId?: string, @Query("date") date?: string) {
    if (!scheduleId || !DateKey.safeParse(date).success) throw new BadRequestException("scheduleId and date are required");
    return this.money.sessionMoney(user.tenantId, scheduleId, date!).catch(rethrow);
  }

  @Get("places/:id")
  place(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.money.placeMoney(user.tenantId, id).catch(rethrow);
  }

  @Post("places/:id/payments")
  @HttpCode(201)
  payPlace(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.money.payPlace(user.tenantId, id, pay(user, body)).catch(rethrow);
  }

  @Post("places/:id/refunds")
  @HttpCode(201)
  refundPlace(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    ownerOnly(user, "record a refund");
    return this.money.refundPlace(user.tenantId, id, pay(user, body)).catch(rethrow);
  }

  @Get("expenses")
  expenses(@CurrentUser() user: AuthUser, @Query("from") from?: string, @Query("to") to?: string) {
    ownerOnly(user, "see expenses");
    if (!DateKey.safeParse(from).success || !DateKey.safeParse(to).success) throw new BadRequestException("from and to must be dates like 2026-12-31");
    return this.money.listExpenses(user.tenantId, from!, to!);
  }

  @Post("expenses")
  @HttpCode(201)
  addExpense(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    ownerOnly(user, "record expenses");
    return this.money.addExpense(user.tenantId, { ...parse(ExpenseSchema, body), createdBy: `user:${user.email}` }).catch(rethrow);
  }

  @Put("expenses/:id")
  updateExpense(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    ownerOnly(user, "change expenses");
    return this.money.updateExpense(user.tenantId, id, parse(ExpenseSchema, body)).catch(rethrow);
  }

  @Delete("expenses/:id")
  @HttpCode(204)
  async deleteExpense(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    ownerOnly(user, "delete expenses");
    await this.money.deleteExpense(user.tenantId, id).catch(rethrow);
  }
}

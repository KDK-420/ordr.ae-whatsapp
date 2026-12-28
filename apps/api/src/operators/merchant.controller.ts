import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, Header, HttpCode, Inject, NotFoundException, Param, Patch, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { SESSION_COOKIE } from "../auth/auth.guard";
import { Audit, clientIp, CurrentOperator, OperatorArea, Requires } from "./operator.guard";
import { MerchantError, MerchantService } from "./merchant.service";
import { ACCOUNT_STATUSES, can, type OperatorRecord } from "./types";

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return parsed.data;
}

function rethrow(err: unknown): never {
  if (err instanceof MerchantError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "conflict") throw new ConflictException(err.message);
    throw new BadRequestException(err.message);
  }
  throw err;
}

const ProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    defaultLanguage: z.enum(["en", "ar"]).optional(),
    timezone: z.string().min(3).max(60).optional(),
    contact: z.object({ name: z.string().trim().max(100).optional(), phone: z.string().trim().max(30).optional(), email: z.union([z.string().email().max(200), z.literal("")]).optional() }).optional(),
  })
  .refine((p) => Object.keys(p).length > 0, "nothing to change");
const PROFILE_WORDS: Record<string, string> = { name: "name", defaultLanguage: "main language", timezone: "time zone", contact: "contact details" };
const StatusSchema = z.object({ status: z.enum(ACCOUNT_STATUSES), reason: z.string().trim().max(300).default("") });
const UserSchema = z.object({ email: z.string().email().max(200), name: z.string().trim().min(1).max(100), role: z.enum(["owner", "staff"]) });
const UserPatchSchema = z.object({ name: z.string().trim().min(1).max(100).optional(), role: z.enum(["owner", "staff"]).optional(), isActive: z.boolean().optional() }).refine((p) => Object.keys(p).length > 0, "nothing to change");

/** One merchant at a time: its page, its status, its people, its notes, its data, and opening it for support. */
@Controller("merchant/admin")
@OperatorArea()
export class MerchantController {
  constructor(@Inject(MerchantService) private readonly merchants: MerchantService) {}

  @Get("merchants")
  @Requires("merchants.read")
  async list() {
    return { merchants: await this.merchants.list() };
  }

  @Get("tenants/:tenantId")
  @Requires("merchants.read")
  detail(@Param("tenantId") tenantId: string) {
    return this.merchants.detail(tenantId).catch(rethrow);
  }

  @Patch("tenants/:tenantId")
  @Requires("merchants.write")
  @Audit("merchant.update", (_p, b) => `Changed ${Object.keys(b).map((k) => PROFILE_WORDS[k] ?? k).join(", ")}${typeof b.name === "string" ? ` (name is now ${b.name})` : ""}`)
  update(@Param("tenantId") tenantId: string, @Body() body: unknown) {
    return this.merchants.updateProfile(tenantId, parse(ProfileSchema, body)).catch(rethrow);
  }

  /** Suspending and reactivating is for support and owners; archiving is for owners. */
  @Post("tenants/:tenantId/status")
  @HttpCode(200)
  @Requires("merchants.suspend")
  @Audit("merchant.status", (_p, b) => `Status set to ${String(b.status)}${b.reason ? `: ${String(b.reason)}` : ""}`)
  status(@CurrentOperator() operator: OperatorRecord, @Param("tenantId") tenantId: string, @Body() body: unknown) {
    const input = parse(StatusSchema, body);
    if (input.status === "archived" && !can(operator.role, "merchants.archive")) throw new ForbiddenException("only an owner can archive a merchant");
    return this.merchants.setStatus(tenantId, input.status, input.reason, operator).catch(rethrow);
  }

  @Post("tenants/:tenantId/users")
  @HttpCode(201)
  @Requires("merchants.write")
  @Audit("merchant.user_add", (_p, b) => `Added ${String(b.role)} ${String(b.email)}`)
  addUser(@Param("tenantId") tenantId: string, @Body() body: unknown) {
    return this.merchants.addUser(tenantId, parse(UserSchema, body)).catch(rethrow);
  }

  @Patch("tenants/:tenantId/users/:userId")
  @Requires("merchants.write")
  @Audit("merchant.user_update", (p, b) => `Changed user ${p.userId}: ${Object.entries(b).map(([k, v]) => `${k} to ${String(v)}`).join(", ")}`)
  updateUser(@Param("tenantId") tenantId: string, @Param("userId") userId: string, @Body() body: unknown) {
    return this.merchants.updateUser(tenantId, userId, parse(UserPatchSchema, body)).catch(rethrow);
  }

  @Post("tenants/:tenantId/users/:userId/reset-password")
  @HttpCode(200)
  @Requires("merchants.write")
  @Audit("merchant.user_reset_password", (p) => `Reset the password of user ${p.userId}`)
  resetPassword(@Param("tenantId") tenantId: string, @Param("userId") userId: string) {
    return this.merchants.resetUserPassword(tenantId, userId).catch(rethrow);
  }

  @Post("tenants/:tenantId/notes")
  @HttpCode(201)
  @Requires("merchants.write")
  @Audit("merchant.note", () => "Added a note")
  addNote(@CurrentOperator() operator: OperatorRecord, @Param("tenantId") tenantId: string, @Body() body: unknown) {
    const { body: text } = parse(z.object({ body: z.string().trim().min(1).max(2000) }), body);
    return this.merchants.addNote(tenantId, text, operator).catch(rethrow);
  }

  /** A download, and it leaves a line in the record although it changes nothing: data left the platform. */
  @Get("tenants/:tenantId/export")
  @Requires("merchants.write")
  @Audit("merchant.export", () => "Downloaded the merchant's data")
  @Header("Cache-Control", "no-store")
  async export(@Param("tenantId") tenantId: string, @Res({ passthrough: true }) res: Response) {
    const data = await this.merchants.export(tenantId).catch(rethrow);
    const slug = (data.profile as { slug: string }).slug;
    res.setHeader("Content-Disposition", `attachment; filename="${slug}-${new Date().toISOString().slice(0, 10)}.json"`);
    return data;
  }

  /**
   * Opens the merchant's dashboard in this browser, as the merchant's owner, for an hour. The
   * service writes the record itself, before the session exists, so there is no @Audit here.
   */
  @Post("tenants/:tenantId/open")
  @HttpCode(200)
  @Requires("merchants.open")
  @Audit("merchant.open", () => "Asked to open the merchant", { onlyRefusals: true })
  async open(@CurrentOperator() operator: OperatorRecord, @Param("tenantId") tenantId: string, @Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(300) }), body);
    const session = await this.merchants.open(tenantId, reason, operator, clientIp(req)).catch(rethrow);
    const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
    res.cookie(SESSION_COOKIE, session.token, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: new Date(session.expiresAt).getTime() - Date.now() });
    return { expiresAt: session.expiresAt, user: session.user };
  }
}

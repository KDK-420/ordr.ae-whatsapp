import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, HttpException, Inject, NotFoundException, Param, Patch, Post, Query, Req, Res, UnauthorizedException } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import { AuditService } from "./audit.service";
import { AllowBeforeOwnPassword, Audit, clientIp, CurrentOperator, OPERATOR_COOKIE, OperatorArea, Requires } from "./operator.guard";
import { MIN_PASSWORD_LENGTH, OperatorError, OperatorService, type OperatorSession } from "./operator.service";
import { OPERATOR_ROLES, type OperatorRecord, permissionsOf, publicOperator } from "./types";

const SignInSchema = z.object({ email: z.string().email().max(200), password: z.string().min(1).max(200) });
const CodeSchema = z.object({ challenge: z.string().min(10).max(2000), code: z.string().trim().min(6).max(20) });
const PasswordSchema = z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(200) });
const CreateSchema = z.object({ email: z.string().email().max(200), name: z.string().trim().min(1).max(100), role: z.enum(OPERATOR_ROLES) });
const PatchSchema = z.object({ name: z.string().trim().min(1).max(100).optional(), role: z.enum(OPERATOR_ROLES).optional(), isActive: z.boolean().optional() }).refine((p) => Object.keys(p).length > 0, "nothing to change");

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return parsed.data;
}

export function rethrowOperator(err: unknown): never {
  if (err instanceof OperatorError) {
    if (err.code === "unauthorized") throw new UnauthorizedException(err.message);
    if (err.code === "locked") throw new HttpException(err.message, 429);
    if (err.code === "forbidden") throw new ForbiddenException(err.message);
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "conflict") throw new ConflictException(err.message);
    throw new BadRequestException(err.message);
  }
  throw err;
}

const isSecure = (req: Request): boolean => req.secure || req.headers["x-forwarded-proto"] === "https";

/** Signing in to the admin area. These routes have no session yet, so they write the record themselves. */
@Controller("merchant/admin/auth")
export class OperatorAuthController {
  constructor(
    @Inject(OperatorService) private readonly operators: OperatorService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /** Step one. Answers with what comes next: a code, or setting the authenticator app up first. */
  @Post("sign-in")
  @HttpCode(200)
  async signIn(@Body() body: unknown, @Req() req: Request) {
    const parsed = SignInSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("email and password are required");
    const email = parsed.data.email.trim().toLowerCase();
    try {
      return await this.operators.startSignIn(email, parsed.data.password);
    } catch (err) {
      await this.audit.record({ id: null, email }, "auth.sign_in", `Sign-in refused for ${email}: ${err instanceof Error ? err.message : "error"}`, { ok: false, ip: clientIp(req) });
      rethrowOperator(err);
    }
  }

  /** Step two. Sets the session cookie; the first time, also returns the recovery codes, once. */
  @Post("code")
  @HttpCode(200)
  async code(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { challenge, code } = parse(CodeSchema, body);
    let session: OperatorSession;
    try {
      session = await this.operators.finishSignIn(challenge, code);
    } catch (err) {
      await this.audit.record({ id: null, email: this.operators.challengeEmail(challenge) ?? "unknown" }, "auth.code", `Sign-in code refused: ${err instanceof Error ? err.message : "error"}`, { ok: false, ip: clientIp(req) });
      rethrowOperator(err);
    }
    this.setCookie(req, res, session.token);
    await this.audit.record({ id: session.operator.id, email: session.operator.email }, "auth.sign_in", session.recoveryCodes ? "Signed in and switched two-step sign-in on" : "Signed in", { ip: clientIp(req) });
    return { operator: session.operator, permissions: permissionsOf(session.operator.role), expiresAt: session.expiresAt, token: session.token, recoveryCodes: session.recoveryCodes };
  }

  @Post("sign-out")
  @HttpCode(204)
  signOut(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(OPERATOR_COOKIE, { path: "/" });
  }

  private setCookie(req: Request, res: Response, token: string): void {
    res.cookie(OPERATOR_COOKIE, token, { httpOnly: true, sameSite: "lax", secure: isSecure(req), path: "/", maxAge: this.operators.sessionSeconds * 1000 });
  }
}

/** The signed-in operator's own account, the team, and the record of what everybody did. */
@Controller("merchant/admin")
@OperatorArea()
export class OperatorController {
  constructor(
    @Inject(OperatorService) private readonly operators: OperatorService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  @Get("me")
  @AllowBeforeOwnPassword()
  me(@CurrentOperator() operator: OperatorRecord) {
    return { operator: publicOperator(operator), permissions: permissionsOf(operator.role), recoveryCodesLeft: operator.recoveryCodes.length };
  }

  @Post("me/password")
  @HttpCode(200)
  @AllowBeforeOwnPassword()
  @Requires("account.own")
  @Audit("account.password", () => "Changed their own password")
  async password(@CurrentOperator() operator: OperatorRecord, @Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const parsed = PasswordSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(`the new password needs at least ${MIN_PASSWORD_LENGTH} characters`);
    const session = await this.operators.changePassword(operator.id, parsed.data.currentPassword, parsed.data.newPassword).catch(rethrowOperator);
    res.cookie(OPERATOR_COOKIE, session.token, { httpOnly: true, sameSite: "lax", secure: isSecure(req), path: "/", maxAge: this.operators.sessionSeconds * 1000 });
    return { operator: session.operator, expiresAt: session.expiresAt };
  }

  @Post("me/recovery-codes")
  @HttpCode(200)
  @Requires("account.own")
  @Audit("account.recovery_codes", () => "Made new recovery codes")
  async recoveryCodes(@CurrentOperator() operator: OperatorRecord, @Body() body: unknown) {
    const { code } = parse(z.object({ code: z.string().trim().min(6).max(10) }), body);
    return { recoveryCodes: await this.operators.replaceRecoveryCodes(operator.id, code).catch(rethrowOperator) };
  }

  @Post("me/sign-out-everywhere")
  @HttpCode(204)
  @Requires("account.own")
  @Audit("account.sign_out_everywhere", () => "Signed out of every browser")
  async signOutEverywhere(@CurrentOperator() operator: OperatorRecord, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.operators.signOutEverywhere(operator.id).catch(rethrowOperator);
    res.clearCookie(OPERATOR_COOKIE, { path: "/" });
  }

  @Get("operators")
  @Requires("operators.manage")
  async list() {
    return { operators: await this.operators.list(), roles: OPERATOR_ROLES.map((role) => ({ role, permissions: permissionsOf(role) })) };
  }

  @Post("operators")
  @HttpCode(201)
  @Requires("operators.manage")
  @Audit("operator.create", (_p, b) => `Added operator ${String(b.email)} as ${String(b.role)}`)
  create(@Body() body: unknown) {
    return this.operators.create(parse(CreateSchema, body)).catch(rethrowOperator);
  }

  @Patch("operators/:operatorId")
  @Requires("operators.manage")
  @Audit("operator.update", (p, b) => `Changed operator ${p.operatorId}: ${Object.entries(b).map(([k, v]) => `${k} to ${String(v)}`).join(", ")}`)
  update(@CurrentOperator() operator: OperatorRecord, @Param("operatorId") id: string, @Body() body: unknown) {
    return this.operators.update(operator.id, id, parse(PatchSchema, body)).catch(rethrowOperator);
  }

  @Post("operators/:operatorId/reset-password")
  @HttpCode(200)
  @Requires("operators.manage")
  @Audit("operator.reset_password", (p) => `Reset the password of operator ${p.operatorId}`)
  resetPassword(@Param("operatorId") id: string) {
    return this.operators.resetPassword(id).catch(rethrowOperator);
  }

  @Post("operators/:operatorId/reset-two-step")
  @HttpCode(200)
  @Requires("operators.manage")
  @Audit("operator.reset_two_step", (p) => `Reset two-step sign-in of operator ${p.operatorId}`)
  resetTwoStep(@Param("operatorId") id: string) {
    return this.operators.resetTwoStep(id).catch(rethrowOperator);
  }

  /** The record, newest first. `before` is the `at` of the last line of the previous page. */
  @Get("audit")
  @Requires("audit.read")
  async auditLog(@Query("tenantId") tenantId?: string, @Query("operatorId") operatorId?: string, @Query("action") action?: string, @Query("before") before?: string, @Query("limit") limit?: string) {
    const at = before ? new Date(before) : undefined;
    if (at && Number.isNaN(at.getTime())) throw new BadRequestException("before must be a date");
    const entries = await this.audit.list({ tenantId: tenantId || undefined, operatorId: operatorId || undefined, action: action || undefined, before: at, limit: limit ? Number(limit) || undefined : undefined });
    return { entries: entries.map((e) => ({ ...e, at: e.at.toISOString() })) };
  }
}

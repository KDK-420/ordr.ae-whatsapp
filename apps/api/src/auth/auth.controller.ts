import { BadRequestException, Body, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Post, Req, Res, UseGuards } from "@nestjs/common";
import type { Request, Response } from "express";
import { z } from "zod";
import type { AppConfig } from "../config";
import type { BlueprintRegistry, TenantRepository } from "../ports";
import { promoSettings } from "../promo/types";
import { TOKENS } from "../tokens";
import { AgentAllowed, AuthGuard, CrewAllowed, CurrentUser, SESSION_COOKIE } from "./auth.guard";
import { AuthService, type AuthUser } from "./auth.service";
import { tenantModules, tenantTheme } from "../suite/types";
import { brandingView } from "../tenant-branding";

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  /** A business's own app sends its slug, so only that business's staff can sign in there. */
  slug: z.string().min(1).max(63).optional(),
});

/** A company's web address, as in <slug>.ordr.ae. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

const isSecure = (req: Request): boolean => req.secure || req.headers["x-forwarded-proto"] === "https";

@Controller("merchant")
export class AuthController {
  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
  ) {}

  /** Returns the token in the body and also sets it as an httpOnly cookie for the dashboard. */
  @Post("auth/login")
  @HttpCode(200)
  async login(@Body() body: unknown, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException("email and password are required");
    const session = await this.auth.login(parsed.data.email, parsed.data.password, parsed.data.slug);
    res.cookie(SESSION_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecure(req),
      path: "/",
      maxAge: this.config.AUTH_TOKEN_TTL_SECONDS * 1000,
    });
    return session;
  }

  /** Swaps a valid token for a new one with a full lifetime. The cookie, when there is one, follows. */
  @Post("auth/refresh")
  @HttpCode(200)
  @CrewAllowed()
  @AgentAllowed()
  @UseGuards(AuthGuard)
  async refresh(@CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // A support session ends when it ends. Refreshing it would turn it into the owner's own login.
    if (user.support) throw new ForbiddenException("a support session cannot be extended; open the merchant again from the admin area");
    const session = await this.auth.refresh(user.id);
    if (!req.headers.authorization?.startsWith("Bearer ")) {
      res.cookie(SESSION_COOKIE, session.token, { httpOnly: true, sameSite: "lax", secure: isSecure(req), path: "/", maxAge: this.config.AUTH_TOKEN_TTL_SECONDS * 1000 });
    }
    return session;
  }

  /**
   * What a company's own sign-in page (<slug>.ordr.ae/login) shows before anyone signs in: its
   * name, its logo or brand text, and its colours. Public, and nothing else about the company.
   */
  @Get("auth/company/:slug")
  async company(@Param("slug") slug: string) {
    const key = slug.toLowerCase();
    const tenant = SLUG.test(key) ? await this.tenants.findBySlug(key) : null;
    if (!tenant) throw new NotFoundException("no such company");
    const brand = brandingView(tenant.settings, tenant.name);
    const { staffColors, primary, accent, ink, background, text } = tenantTheme(tenant.settings);
    return { slug: tenant.slug, name: tenant.name, brand: { logoUrl: brand.logoUrl, text: brand.text }, theme: { staffColors, primary, accent, ink, background, text } };
  }

  @Post("auth/logout")
  @HttpCode(204)
  logout(@Res({ passthrough: true }) res: Response): void {
    res.clearCookie(SESSION_COOKIE, { path: "/" });
  }

  @Get("me")
  @CrewAllowed()
  @AgentAllowed()
  @UseGuards(AuthGuard)
  async me(@CurrentUser() user: AuthUser) {
    const tenant = await this.tenants.findById(user.tenantId);
    const blueprint = tenant ? this.blueprints.get(tenant.blueprintId) : undefined;
    return {
      user,
      tenant: tenant
        ? {
            id: tenant.id,
            name: tenant.name,
            slug: tenant.slug,
            blueprintId: tenant.blueprintId,
            defaultLanguage: tenant.defaultLanguage,
            timezone: tenant.timezone,
            /** Dashboard sections this vertical uses, from the blueprint (e.g. "calendar", "resources"). */
            modules: blueprint?.dashboardModules ?? [],
            /** Restaurant suite modules this tenant has (storefront, pos, kds, inventory, whatsapp). */
            suite: tenantModules(tenant.settings),
            /** The offers flyer add-on is switched on for this shop. */
            promo: promoSettings(tenant.settings).monthlyLimit > 0,
            /** The logo to show (null in text mode) and the text to write next to or instead of it. */
            branding: brandingView(tenant.settings, tenant.name),
          }
        : null,
    };
  }
}

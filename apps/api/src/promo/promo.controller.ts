import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { Audit, OperatorArea, Requires } from "../operators/operator.guard";
import type { TenantRepository } from "../ports";
import { TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import { PromoError, PromoService } from "./promo.service";
import { HEADLINE_MAX, PROMO_LIMIT_MAX, PROMO_SLABS, promoSettings } from "./types";

const Flyer = z
  .object({
    headline: z.string().trim().min(1).max(HEADLINE_MAX + 50),
    imageUrl: z.string().url().max(400),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    repeatWeekly: z.boolean().default(false),
  })
  .strict();
const FlyerPatch = Flyer.partial().strict();
const Test = z.object({ phone: z.string().trim().min(7).max(30) }).strict();
/** `agreed` must be true: the shop confirms the customer asked for offers. */
const Subscriber = z.object({ phone: z.string().trim().min(7).max(30), name: z.string().trim().max(80).optional(), agreed: z.literal(true) }).strict();
const Slab = z.object({ monthlyLimit: z.number().int().min(0).max(PROMO_LIMIT_MAX) }).strict();

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return parsed.data;
}

function rethrow(err: unknown): never {
  if (err instanceof PromoError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "conflict") throw new ConflictException(err.message);
    if (err.code === "off") throw new ForbiddenException(err.message);
    throw new BadRequestException(err.message);
  }
  throw err;
}

/** A flyer costs the shop money for every customer it reaches, so scheduling one and changing the list are the owner's. */
function requireOwner(user: AuthUser): void {
  if (user.role !== "owner" && !user.platformAdmin) throw new ForbiddenException("only the owner can do this");
}

function requireTeam(user: AuthUser): void {
  if (user.role === "crew" || user.role === "agent") throw new ForbiddenException("not for this sign-in");
}

/** The offers flyer, for the shop: its schedule, what went out, and the customers who agreed to receive offers. */
@Controller("merchant/promo")
@UseGuards(AuthGuard)
export class PromoController {
  constructor(@Inject(PromoService) private readonly promo: PromoService) {}

  @Get()
  overview(@CurrentUser() user: AuthUser) {
    requireTeam(user);
    return this.promo.overview(user.tenantId).catch(rethrow);
  }

  @Post("flyers")
  @HttpCode(201)
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    requireOwner(user);
    return this.promo.createFlyer(user.tenantId, { name: user.name }, parse(Flyer, body)).catch(rethrow);
  }

  @Patch("flyers/:id")
  edit(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requireOwner(user);
    return this.promo.editFlyer(user.tenantId, id, parse(FlyerPatch, body)).catch(rethrow);
  }

  @Post("flyers/:id/cancel")
  @HttpCode(200)
  cancel(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    requireOwner(user);
    return this.promo.cancelFlyer(user.tenantId, id).catch(rethrow);
  }

  @Post("flyers/:id/test")
  @HttpCode(200)
  test(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requireOwner(user);
    return this.promo.sendTest(user.tenantId, id, parse(Test, body).phone).catch(rethrow);
  }

  @Get("subscribers")
  subscribers(@CurrentUser() user: AuthUser, @Query("q") q?: string) {
    requireTeam(user);
    return this.promo.subscribers(user.tenantId, typeof q === "string" ? q.slice(0, 60) : undefined).catch(rethrow);
  }

  @Post("subscribers")
  @HttpCode(201)
  add(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    requireOwner(user);
    const { phone, name } = parse(Subscriber, body);
    return this.promo.addSubscriber(user.tenantId, { name: user.name }, { phone, name }).catch(rethrow);
  }

  @Delete("subscribers/:waId")
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Param("waId") waId: string): Promise<void> {
    requireOwner(user);
    await this.promo.removeSubscriber(user.tenantId, waId).catch(rethrow);
  }
}

/** The platform sets each shop's allowance: how many flyers a month it may send. Zero switches the add-on off. */
@Controller("merchant/admin/tenants/:tenantId/promo")
@OperatorArea()
export class PromoAdminController {
  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(PromoService) private readonly promo: PromoService,
    @Inject(TemplateService) private readonly templates: TemplateService,
  ) {}

  @Get()
  @Requires("merchants.read")
  async get(@Param("tenantId") tenantId: string) {
    const o = await this.promo.overview(tenantId).catch(rethrow);
    return { monthlyLimit: o.monthlyLimit, usedThisMonth: o.usedThisMonth, subscribers: o.subscribers, template: o.template, slabs: PROMO_SLABS };
  }

  @Post()
  @HttpCode(200)
  @Requires("merchants.write")
  @Audit("merchant.offers_pack", (_p, b) => `Offers flyer pack set to ${String(b.monthlyLimit)} a month`)
  async set(@Param("tenantId") tenantId: string, @Body() body: unknown) {
    const { monthlyLimit } = parse(Slab, body);
    const saved = await this.tenants.updateSettings(tenantId, { promo: { monthlyLimit } });
    if (!saved) throw new NotFoundException("shop not found");
    // With an allowance the shop needs the offers message approved: send it to Meta now, not at the next round of housekeeping.
    if (monthlyLimit > 0) void this.templates.ensure(tenantId).catch(() => undefined);
    return { monthlyLimit: promoSettings(saved.settings).monthlyLimit };
  }
}

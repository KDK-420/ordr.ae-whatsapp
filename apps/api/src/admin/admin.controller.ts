import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, PayloadTooLargeException, Post, UseGuards } from "@nestjs/common";
import { blueprints } from "@ordr/blueprints";
import { z } from "zod";
import { DEMO_SETS } from "../actions/demo";
import { SUITE_MODULES, SWATCHES } from "../suite/types";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { AdminError, AdminService } from "./admin.service";
import { NumberSetupService } from "./number-setup.service";
import { IMAGE_TYPES, MAX_IMAGE_BYTES } from "../media/media.controller";
import { displayPhoneInput } from "../phone-input";

const CreateTenantSchema = z.object({
  name: z.string().trim().min(2).max(80),
  blueprintId: z.string().min(1).max(40),
  ownerEmail: z.string().email().max(200),
  ownerName: z.string().trim().min(1).max(100),
  defaultLanguage: z.enum(["en", "ar"]).optional(),
  timezone: z.string().min(3).max(60).optional(),
  numberId: z.string().min(1).optional(),
  seedDemo: z.boolean().optional(),
  /** Restaurant suite: the modules this merchant gets, and the swatch its site and staff apps are painted with. */
  modules: z.array(z.enum(SUITE_MODULES)).max(SUITE_MODULES.length).optional(),
  swatch: z.enum(SWATCHES).optional(),
  /** A fuller demo than the plain catalog; "coffee" needs the restaurant vertical. */
  demoSet: z.enum(DEMO_SETS).optional(),
  /** Academy demos: also load made-up families with passes and class places. */
  sampleBookings: z.boolean().optional(),
  /**
   * A shop we built ourselves to show a business owner what theirs could look like. Every public
   * page of it says so, and it can be retired in one call when the conversation ends.
   */
  isDemo: z.boolean().optional(),
});

/** Marking a shop as a demo, and retiring or restoring one. */
const DemoSchema = z.object({ isDemo: z.boolean().optional(), retired: z.boolean().optional() });

const AddNumberSchema = z.object({
  phoneNumberId: z.string().trim().min(5).max(40),
  wabaId: z.string().trim().min(5).max(40),
  displayPhone: displayPhoneInput("enter the number with its country code, like +971 50 123 4567"),
  accessToken: z.string().trim().min(20).max(1000),
  label: z.string().trim().max(80).optional(),
});

const AssignSchema = z.object({ tenantId: z.string().min(1) });

/** Meta's own limits for the profile customers see in WhatsApp. An empty text clears a field, except "about", which Meta does not allow empty. */
const PROFILE_VERTICALS = ["ALCOHOL", "APPAREL", "AUTO", "BEAUTY", "EDU", "ENTERTAIN", "EVENT_PLAN", "FINANCE", "GOVT", "GROCERY", "HEALTH", "HOTEL", "NONPROFIT", "ONLINE_GAMBLING", "OTC_DRUGS", "OTHER", "PHYSICAL_GAMBLING", "PROF_SERVICES", "RESTAURANT", "RETAIL", "TRAVEL"] as const;
const ProfileSchema = z
  .object({
    about: z.string().trim().min(1, "cannot be empty").max(139),
    description: z.string().trim().max(512),
    address: z.string().trim().max(256),
    email: z.union([z.string().trim().email().max(128), z.literal("")]),
    websites: z.array(z.string().trim().url().max(256).regex(/^https?:\/\//i, "must start with http:// or https://")).max(2),
    vertical: z.union([z.enum(PROFILE_VERTICALS), z.literal("")]),
  })
  .partial()
  .refine((p) => Object.keys(p).length > 0, "nothing to change");
const RegisterSchema = z.object({ pin: z.string().regex(/^\d{6}$/, "must be 6 digits") });
const RequestCodeSchema = z.object({ method: z.enum(["SMS", "VOICE"]), language: z.enum(["en_US", "ar"]).default("en_US") });
const VerifyCodeSchema = z.object({ code: z.string().transform((s) => s.replace(/[\s-]/g, "")).refine((s) => /^\d{4,8}$/.test(s), "enter the code from the SMS or call") });
const DisplayNameSchema = z.object({ name: z.string().trim().min(3, "at least 3 characters").max(100) });
const PictureSchema = z.object({
  /** data:image/jpeg;base64,... as a browser's FileReader produces it. */
  dataUrl: z.string().min(30).max(Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 64),
});

function requirePlatformAdmin(user: AuthUser): void {
  if (!user.platformAdmin) throw new ForbiddenException("platform admins only");
}

function rethrow(err: unknown): never {
  if (err instanceof AdminError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "conflict") throw new ConflictException(err.message);
    throw new BadRequestException(err.message);
  }
  throw err;
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return parsed.data;
}

/** Platform operator console: tenants and the WhatsApp number pool. */
@Controller("merchant/admin")
@UseGuards(AuthGuard)
export class AdminController {
  constructor(
    @Inject(AdminService) private readonly admin: AdminService,
    @Inject(NumberSetupService) private readonly setup: NumberSetupService,
  ) {}

  @Get("overview")
  async overview(@CurrentUser() user: AuthUser) {
    requirePlatformAdmin(user);
    const [tenants, numbers] = await Promise.all([this.admin.listTenants(), this.admin.listNumbers()]);
    return {
      tenants,
      numbers: numbers.map(publicNumber),
      verticals: Object.values(blueprints).map((b) => ({ id: b.id, name: b.description ?? b.id, languages: b.languages })),
    };
  }

  @Post("tenants")
  @HttpCode(201)
  createTenant(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    requirePlatformAdmin(user);
    return this.admin.createTenant(parse(CreateTenantSchema, body)).catch(rethrow);
  }

  /**
   * Marks a shop as a demo, retires it or brings it back. Retiring takes down every public page
   * at once — the shop, the storefront, the one-page site and the web chat — and keeps all of its
   * work, so bringing it back is one call and nothing has to be rebuilt. It is not a delete.
   */
  @Post("tenants/:tenantId/demo")
  @HttpCode(200)
  async setDemo(@CurrentUser() user: AuthUser, @Param("tenantId") tenantId: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    const demo = await this.admin.setDemo(tenantId, parse(DemoSchema, body ?? {})).catch(rethrow);
    return { demo };
  }

  /** Adds the example coffee shop (menu, stations, stock) to an existing events or restaurant business. */
  @Post("tenants/:tenantId/shop")
  @HttpCode(200)
  async addShop(@CurrentUser() user: AuthUser, @Param("tenantId") tenantId: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    const { modules } = parse(z.object({ modules: z.array(z.enum(SUITE_MODULES)).max(SUITE_MODULES.length).optional() }), body ?? {});
    const tenant = await this.admin.addShop(tenantId, modules).catch(rethrow);
    return { modules: (tenant.settings.modules as string[] | undefined) ?? [] };
  }

  /** Replaces the example coffee menu with RAZAT Cafe's own (copied from its Talabat page). */
  @Post("tenants/:tenantId/menu")
  @HttpCode(200)
  async loadMenu(@CurrentUser() user: AuthUser, @Param("tenantId") tenantId: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    parse(z.object({ menu: z.literal("razat") }), body ?? {});
    return this.admin.loadRazatMenu(tenantId).catch(rethrow);
  }

  @Post("tenants/:tenantId/owners/:userId/reset-password")
  @HttpCode(200)
  resetOwnerPassword(@CurrentUser() user: AuthUser, @Param("tenantId") tenantId: string, @Param("userId") userId: string) {
    requirePlatformAdmin(user);
    return this.admin.resetOwnerPassword(tenantId, userId).catch(rethrow);
  }

  /** The merchant's WhatsApp templates and their review status at Meta. */
  @Get("tenants/:tenantId/templates")
  templates(@CurrentUser() user: AuthUser, @Param("tenantId") tenantId: string) {
    requirePlatformAdmin(user);
    return this.admin.templatesOf(tenantId).catch(rethrow);
  }

  /** Sends Meta the templates it does not have yet and reads back the review status of all of them. */
  @Post("tenants/:tenantId/templates")
  @HttpCode(200)
  sendTemplates(@CurrentUser() user: AuthUser, @Param("tenantId") tenantId: string) {
    requirePlatformAdmin(user);
    return this.admin.sendTemplates(tenantId).catch(rethrow);
  }

  @Post("numbers")
  @HttpCode(201)
  addNumber(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    requirePlatformAdmin(user);
    return this.admin
      .addNumber(parse(AddNumberSchema, body))
      .then(publicNumber)
      .catch(rethrow);
  }

  @Post("numbers/:id/assign")
  @HttpCode(200)
  assign(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    return this.admin
      .assignNumber(id, parse(AssignSchema, body).tenantId)
      .then(publicNumber)
      .catch(rethrow);
  }

  @Post("numbers/:id/release")
  @HttpCode(200)
  release(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    requirePlatformAdmin(user);
    return this.admin.releaseNumber(id).then(publicNumber).catch(rethrow);
  }

  /** How the number stands with Meta right now, and the profile customers see. */
  @Get("numbers/:id/whatsapp")
  whatsapp(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    requirePlatformAdmin(user);
    return this.setup.overview(id).catch(rethrow);
  }

  @Post("numbers/:id/whatsapp/request-code")
  @HttpCode(204)
  async requestCode(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    const { method, language } = parse(RequestCodeSchema, body);
    await this.setup.requestCode(id, method, language).catch(rethrow);
  }

  @Post("numbers/:id/whatsapp/verify-code")
  @HttpCode(200)
  verifyCode(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    return this.setup.verifyCode(id, parse(VerifyCodeSchema, body).code).catch(rethrow);
  }

  @Post("numbers/:id/whatsapp/register")
  @HttpCode(200)
  register(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    return this.setup.register(id, parse(RegisterSchema, body).pin).catch(rethrow);
  }

  @Post("numbers/:id/whatsapp/display-name")
  @HttpCode(200)
  displayName(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    return this.setup.setDisplayName(id, parse(DisplayNameSchema, body).name).catch(rethrow);
  }

  @Post("numbers/:id/whatsapp/profile")
  @HttpCode(200)
  profile(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    return this.setup.updateProfile(id, parse(ProfileSchema, body)).catch(rethrow);
  }

  @Post("numbers/:id/whatsapp/picture")
  @HttpCode(200)
  picture(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    requirePlatformAdmin(user);
    const m = /^data:([a-z0-9.+/-]+);base64,(.+)$/is.exec(parse(PictureSchema, body).dataUrl);
    if (!m) throw new BadRequestException("dataUrl must be a base64 data: URL");
    const mimeType = m[1]!.toLowerCase();
    if (!IMAGE_TYPES.has(mimeType)) throw new BadRequestException("only JPEG and PNG images are accepted");
    const data = Buffer.from(m[2]!, "base64");
    if (data.byteLength === 0) throw new BadRequestException("empty image");
    if (data.byteLength > MAX_IMAGE_BYTES) throw new PayloadTooLargeException("images must be 5 MB or smaller");
    return this.setup.setPicture(id, { data, mimeType }).catch(rethrow);
  }
}

/** Never returns the access token. */
const publicNumber = (n: { id: string; phoneNumberId: string; wabaId: string; displayPhone: string; label?: string; tenantId: string | null; createdAt: string }) => ({
  id: n.id,
  phoneNumberId: n.phoneNumberId,
  wabaId: n.wabaId,
  displayPhone: n.displayPhone,
  label: n.label,
  tenantId: n.tenantId,
  createdAt: n.createdAt,
});

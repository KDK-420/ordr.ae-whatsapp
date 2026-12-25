import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { LoyaltyError, LoyaltyService, type LoyaltyWho } from "./loyalty.service";
import { REWARD_MAX, STAMPS_MAX, STAMPS_MIN } from "./types";

const Name = z.string().trim().min(1).max(80);
const Phone = z.string().trim().max(30);
const Note = z.string().trim().max(200).optional();

const SettingsSchema = z
  .object({
    enabled: z.boolean().optional(),
    stampsNeeded: z.number().int().min(STAMPS_MIN).max(STAMPS_MAX).optional(),
    reward: z.object({ en: z.string().trim().min(1).max(REWARD_MAX).optional(), ar: z.string().trim().min(1).max(REWARD_MAX).optional() }).optional(),
    minOrderMinor: z.number().int().min(0).max(100_000_000).optional(),
  })
  .strict();
const CreateSchema = z.object({ name: Name, phone: Phone.optional().nullable() }).strict();
const PatchSchema = z.object({ name: Name.optional(), phone: Phone.nullable().optional() }).strict();
const NoteSchema = z.object({ note: Note }).strict();

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {});
  if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return parsed.data;
}

function rethrow(err: unknown): never {
  if (err instanceof LoyaltyError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    // The card that already has the phone comes back with the refusal, so the screen opens it.
    if (err.code === "conflict") throw new ConflictException(err.card ? { message: err.message, card: err.card } : err.message);
    throw new BadRequestException(err.message);
  }
  throw err;
}

const who = (user: AuthUser): LoyaltyWho => ({ userId: user.id, name: user.name });

/**
 * The stamp card. The workers use every route here at the counter — find a customer, add one,
 * stamp the card, hand over the reward — so a staff login is enough. Only the rules of the card
 * (how many stamps, what the reward is) are the owner's to change.
 */
@Controller("merchant/loyalty")
@UseGuards(AuthGuard)
export class LoyaltyController {
  constructor(@Inject(LoyaltyService) private readonly loyalty: LoyaltyService) {}

  @Get("settings")
  settings(@CurrentUser() user: AuthUser) {
    return this.loyalty.settings(user.tenantId).catch(rethrow);
  }

  @Put("settings")
  updateSettings(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    if (user.role !== "owner" && !user.platformAdmin) throw new ForbiddenException("only owners can change the stamp card");
    return this.loyalty.updateSettings(user.tenantId, parse(SettingsSchema, body)).catch(rethrow);
  }

  @Get("customers")
  async search(@CurrentUser() user: AuthUser, @Query("q") q: string | undefined) {
    return { customers: await this.loyalty.search(user.tenantId, q).catch(rethrow) };
  }

  @Post("customers")
  @HttpCode(201)
  create(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.loyalty.create(user.tenantId, parse(CreateSchema, body)).catch(rethrow);
  }

  @Get("customers/:id")
  get(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.loyalty.get(user.tenantId, id).catch(rethrow);
  }

  @Patch("customers/:id")
  update(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.loyalty.update(user.tenantId, id, parse(PatchSchema, body)).catch(rethrow);
  }

  @Post("customers/:id/stamps")
  @HttpCode(200)
  stamp(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.loyalty.stamp(user.tenantId, id, who(user), parse(NoteSchema, body).note ?? null).catch(rethrow);
  }

  @Post("customers/:id/redeem")
  @HttpCode(200)
  redeem(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.loyalty.redeem(user.tenantId, id, who(user), parse(NoteSchema, body).note ?? null).catch(rethrow);
  }

  @Get("customers/:id/history")
  async history(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return { events: await this.loyalty.history(user.tenantId, id).catch(rethrow) };
  }
}

/**
 * The customer's side of the card, for the shop's own app: no sign-in, proven by an order's
 * tracking token instead (see LoyaltyService.customerCard).
 */
@Controller("v1/shop")
export class CustomerLoyaltyController {
  constructor(@Inject(LoyaltyService) private readonly loyalty: LoyaltyService) {}

  @Get(":slug/loyalty/me")
  me(@Param("slug") slug: string, @Query("token") token: string | undefined) {
    return this.loyalty.customerCard(slug, typeof token === "string" ? token : "").catch(rethrow);
  }
}

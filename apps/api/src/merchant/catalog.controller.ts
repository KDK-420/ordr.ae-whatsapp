import { BadRequestException, Body, Controller, ForbiddenException, Get, Inject, NotFoundException, Optional, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import type { CatalogRepository, PropertyRepository } from "../ports";
import { SalesService } from "../sales/sales.service";
import { SalesError } from "../sales/types";
import { TOKENS } from "../tokens";

/** { en: "Burgers", ar: "برجر" }: at least one language with text. */
const LocalizedText = z
  .record(z.string().min(2).max(8), z.string().trim().max(200))
  .transform((t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v.length > 0)))
  .refine((t) => Object.keys(t).length > 0, "at least one language is required");

const OptionalText = z
  .record(z.string().min(2).max(8), z.string().trim().max(1000))
  .transform((t) => Object.fromEntries(Object.entries(t).filter(([, v]) => v.length > 0)))
  .transform((t) => (Object.keys(t).length ? t : null))
  .nullable();

const Minor = z.number().int().min(0).max(100_000_000);

export const CategorySchema = z.object({ name: LocalizedText, sortOrder: z.number().int().min(0).optional(), isActive: z.boolean().optional() });

const OptionSchema = z.object({ name: LocalizedText, priceDeltaMinor: z.number().int().min(-100_000_000).max(100_000_000).default(0), sortOrder: z.number().int().min(0).optional(), isActive: z.boolean().optional() });
const GroupSchema = z
  .object({ name: LocalizedText, minSelect: z.number().int().min(0).default(0), maxSelect: z.number().int().min(1).default(1), sortOrder: z.number().int().min(0).optional(), options: z.array(OptionSchema).min(1).max(50) })
  .refine((g) => g.minSelect <= g.maxSelect, "minSelect cannot exceed maxSelect");

export const OfferingSchema = z.object({
  categoryId: z.string().min(1).nullable().optional(),
  type: z.enum(["product", "service", "stay", "class"]).optional(),
  name: LocalizedText,
  description: OptionalText.optional(),
  priceMinor: Minor,
  currency: z.string().length(3).optional(),
  durationMinutes: z.number().int().min(1).max(24 * 60).nullable().optional(),
  imageUrl: z.string().url().max(500).nullable().optional(),
  /** Stays: the resort the room type belongs to, how many guests one unit sleeps, how many units exist. */
  propertyId: z.string().min(1).nullable().optional(),
  maxGuests: z.number().int().min(1).max(50).nullable().optional(),
  units: z.number().int().min(1).max(10_000).nullable().optional(),
  /** Sales price lists: unit of sale ("bag", "ton"), product code and the lowest price a quotation may offer without approval. */
  unit: z.string().trim().min(1).max(20).nullable().optional(),
  code: z.string().trim().min(1).max(40).nullable().optional(),
  minPriceMinor: Minor.nullable().optional(),
  sortOrder: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
  modifierGroups: z.array(GroupSchema).max(20).optional(),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) throw new BadRequestException(res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return res.data;
}

@Controller("merchant/catalog")
@UseGuards(AuthGuard)
export class MerchantCatalogController {
  constructor(
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.PropertyRepository) private readonly properties: PropertyRepository,
    @Optional() @Inject(SalesService) private readonly sales?: SalesService,
  ) {}

  /** A sales company's price list sets what a quotation may offer without approval, so only the owner or a sales manager changes it. */
  private async mayChange(user: AuthUser): Promise<void> {
    await this.sales?.managerOnlyInDesk(user, "change the price list").catch((err: unknown) => {
      if (err instanceof SalesError) throw new ForbiddenException(err.message);
      throw err;
    });
  }

  @Get()
  async all(@CurrentUser() user: AuthUser) {
    const [categories, offerings] = await Promise.all([this.catalog.listAllCategories(user.tenantId), this.catalog.listAllOfferings(user.tenantId)]);
    return { categories, offerings };
  }

  @Post("categories")
  async createCategory(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.mayChange(user);
    return this.catalog.createCategory(user.tenantId, parse(CategorySchema, body));
  }

  @Patch("categories/:id")
  async updateCategory(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.mayChange(user);
    const updated = await this.catalog.updateCategory(user.tenantId, id, parse(CategorySchema.partial(), body));
    if (!updated) throw new NotFoundException("category not found");
    return updated;
  }

  @Post("offerings")
  async createOffering(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.mayChange(user);
    const input = parse(OfferingSchema, body);
    await this.assertCategory(user.tenantId, input.categoryId);
    await this.assertProperty(user.tenantId, input.propertyId);
    if (input.type === "stay" && !input.propertyId) throw new BadRequestException("a room type needs a propertyId");
    return this.catalog.createOffering(user.tenantId, input);
  }

  @Patch("offerings/:id")
  async updateOffering(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.mayChange(user);
    const patch = parse(OfferingSchema.partial(), body);
    await this.assertCategory(user.tenantId, patch.categoryId);
    await this.assertProperty(user.tenantId, patch.propertyId);
    const updated = await this.catalog.updateOffering(user.tenantId, id, patch);
    if (!updated) throw new NotFoundException("offering not found");
    return updated;
  }

  private async assertProperty(tenantId: string, propertyId: string | null | undefined): Promise<void> {
    if (!propertyId) return;
    if (!(await this.properties.get(tenantId, propertyId))) throw new BadRequestException("propertyId does not belong to this tenant");
  }

  private async assertCategory(tenantId: string, categoryId: string | null | undefined): Promise<void> {
    if (!categoryId) return;
    const categories = await this.catalog.listAllCategories(tenantId);
    if (!categories.some((c) => c.id === categoryId)) throw new BadRequestException("categoryId does not belong to this tenant");
  }
}

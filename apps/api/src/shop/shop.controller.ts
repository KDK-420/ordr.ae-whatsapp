import { BadRequestException, Body, Controller, Delete, Get, Headers, HttpCode, Inject, Param, Post, Put, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { RateLimiter } from "../suite/rate-limit";
import { ShopService } from "./shop.service";

const Language = z.enum(["en", "ar"]).optional();
const ProductId = z.string().min(1).max(150);
export const ShopSessionSchema = z.object({ language: Language });
export const ShopQuantitySchema = z.object({ quantity: z.number().int().min(0).max(50), language: Language });
const OptionIds = z.array(z.string().min(1).max(150)).max(20).optional();
export const ShopAddSchema = z.object({ lines: z.array(z.object({ productId: ProductId, quantity: z.number().int().min(1).max(50), optionIds: OptionIds, notes: z.string().trim().max(200).optional() })).min(1).max(60), language: Language });
export const ShopListSchema = z.object({
  text: z.string().max(4000).optional(),
  // A phone photo scaled down by the page; four megabytes of base64 is far more than a readable list needs.
  photo: z.object({ mediaType: z.enum(["image/jpeg", "image/png", "image/webp"]), data: z.string().min(100).max(4_000_000).regex(/^[A-Za-z0-9+/=]+$/) }).optional(),
  language: Language,
});
export const ShopCheckoutSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(8).max(20),
  fulfillment: z.enum(["delivery", "pickup"]),
  address: z.string().trim().max(300).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  notes: z.string().trim().max(500).optional(),
  /** The customer ticked "send me this shop's offers on WhatsApp". */
  offers: z.boolean().optional(),
  language: Language,
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body ?? {});
  if (!res.success) throw new BadRequestException(res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return res.data;
}

const bearer = (header: string | undefined) => /^Bearer\s+(.+)$/i.exec(header ?? "")?.[1]?.trim();

/**
 * Public, no login: a grocery's shopping site. A visitor gets an anonymous session token that
 * holds their basket; everything that changes or reads a basket needs it. Shops of other kinds
 * of business look like they do not exist.
 */
@Controller("v1/shop")
export class ShopController {
  constructor(
    @Inject(ShopService) private readonly shop: ShopService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  @Get(":slug")
  get(@Param("slug") slug: string, @Query("lang") lang?: string) {
    return this.shop.shop(slug.toLowerCase(), lang);
  }

  @Post(":slug/session")
  @HttpCode(201)
  start(@Param("slug") slug: string, @Body() body: unknown, @Req() req: Request) {
    // One per visitor and visit; a script making thousands would fill the shop's customer list.
    this.limiter.hit(`shop-session:${slug.toLowerCase()}:${req.ip}`, 20, 10 * 60_000);
    return this.shop.start(slug.toLowerCase(), parse(ShopSessionSchema, body).language);
  }

  @Get(":slug/basket")
  async basket(@Param("slug") slug: string, @Headers("authorization") auth: string | undefined, @Query("lang") lang?: string) {
    const { tenant, session } = await this.shop.visitor(slug.toLowerCase(), bearer(auth));
    return this.shop.basket(tenant, session, lang);
  }

  @Put(":slug/basket/items/:productId")
  async setQuantity(@Param("slug") slug: string, @Param("productId") productId: string, @Headers("authorization") auth: string | undefined, @Body() body: unknown, @Req() req: Request) {
    this.limiter.hit(`shop-basket:${req.ip}`, 300, 60_000);
    const { tenant, session } = await this.shop.visitor(slug.toLowerCase(), bearer(auth));
    const input = parse(ShopQuantitySchema, body);
    return this.shop.setQuantity(tenant, session, productId, input.quantity, input.language);
  }

  /** One line of the basket, a product with its chosen options, by the lineId the basket gives. */
  @Put(":slug/basket/lines/:lineId")
  async setLine(@Param("slug") slug: string, @Param("lineId") lineId: string, @Headers("authorization") auth: string | undefined, @Body() body: unknown, @Req() req: Request) {
    this.limiter.hit(`shop-basket:${req.ip}`, 300, 60_000);
    const { tenant, session } = await this.shop.visitor(slug.toLowerCase(), bearer(auth));
    const input = parse(ShopQuantitySchema, body);
    if (lineId.length > 600) throw new BadRequestException("that line is not in the basket");
    return this.shop.setLine(tenant, session, lineId, input.quantity, input.language);
  }

  @Post(":slug/basket/items")
  @HttpCode(200)
  async add(@Param("slug") slug: string, @Headers("authorization") auth: string | undefined, @Body() body: unknown, @Req() req: Request) {
    this.limiter.hit(`shop-basket:${req.ip}`, 300, 60_000);
    const { tenant, session } = await this.shop.visitor(slug.toLowerCase(), bearer(auth));
    const input = parse(ShopAddSchema, body);
    return this.shop.addMany(tenant, session, input.lines, input.language);
  }

  @Delete(":slug/basket")
  async empty(@Param("slug") slug: string, @Headers("authorization") auth: string | undefined) {
    const { tenant, session } = await this.shop.visitor(slug.toLowerCase(), bearer(auth));
    return this.shop.empty(tenant, session);
  }

  @Post(":slug/list")
  @HttpCode(200)
  async list(@Param("slug") slug: string, @Headers("authorization") auth: string | undefined, @Body() body: unknown, @Req() req: Request) {
    // Each one is a model request the shop pays for.
    this.limiter.hit(`shop-list:${slug.toLowerCase()}:${req.ip}`, 15, 10 * 60_000);
    const { tenant } = await this.shop.visitor(slug.toLowerCase(), bearer(auth));
    return this.shop.readList(tenant, parse(ShopListSchema, body));
  }

  @Post(":slug/checkout")
  @HttpCode(201)
  async checkout(@Param("slug") slug: string, @Headers("authorization") auth: string | undefined, @Body() body: unknown, @Req() req: Request) {
    // A person orders a few times an hour at most; a script that floods the shop with orders is stopped here.
    this.limiter.hit(`shop-order:${slug.toLowerCase()}:${req.ip}`, 12, 10 * 60_000);
    const { tenant, session } = await this.shop.visitor(slug.toLowerCase(), bearer(auth));
    const input = parse(ShopCheckoutSchema, body);
    if (input.fulfillment === "delivery" && !input.address?.trim() && (input.latitude === undefined || input.longitude === undefined)) throw new BadRequestException("a delivery needs an address or your location");
    return this.shop.checkout(tenant, session, input);
  }

  @Get(":slug/orders/:token")
  track(@Param("slug") slug: string, @Param("token") token: string, @Query("lang") lang?: string) {
    return this.shop.track(slug.toLowerCase(), token, lang);
  }
}

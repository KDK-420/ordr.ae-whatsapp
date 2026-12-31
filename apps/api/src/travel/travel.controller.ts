import { BadRequestException, Body, ConflictException, Controller, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { MerchantOrdersService } from "../merchant/merchant-orders.service";
import { TravelDeskService } from "./travel.service";
import { TravelError } from "./types";

const QuoteSchema = z.object({
  totalMinor: z.number().int().min(1).max(1_000_000_000),
  summary: z.string().trim().min(3).max(1500),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD"),
});

/** The agency's side of a travel request. */
@Controller("merchant/travel")
@UseGuards(AuthGuard)
export class TravelController {
  constructor(
    @Inject(TravelDeskService) private readonly travel: TravelDeskService,
    @Inject(MerchantOrdersService) private readonly orders: MerchantOrdersService,
  ) {}

  /** Prices a request and sends the quote to the traveller. */
  @Post(":id/quote")
  @HttpCode(200)
  async quote(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    const parsed = QuoteSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
    try {
      await this.travel.quote(user.tenantId, id, parsed.data, `user:${user.email}`);
    } catch (err) {
      if (err instanceof TravelError) {
        if (err.code === "not_found") throw new NotFoundException(err.message);
        if (err.code === "invalid") throw new BadRequestException(err.message);
        throw new ConflictException(err.message);
      }
      throw err;
    }
    return this.orders.get(user.tenantId, id);
  }
}

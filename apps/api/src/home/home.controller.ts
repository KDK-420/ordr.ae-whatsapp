import { BadRequestException, Controller, Get, Header, Inject, Query, UseGuards } from "@nestjs/common";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { type HomePeriod, HomeService } from "./home.service";

/** The owner's first screen: money, what is coming up and what needs a word with someone. */
@Controller("merchant/home")
@UseGuards(AuthGuard)
export class HomeController {
  constructor(@Inject(HomeService) private readonly home: HomeService) {}

  /** `?period=day|week|month` for the money block (default month). Staff who are not owners get no money. */
  @Get()
  @Header("Cache-Control", "no-store")
  view(@CurrentUser() user: AuthUser, @Query("period") period?: string) {
    if (period !== undefined && period !== "day" && period !== "week" && period !== "month") throw new BadRequestException("period must be day, week or month");
    return this.home.view(user.tenantId, { owner: user.role === "owner" || !!user.platformAdmin, period: period as HomePeriod | undefined });
  }
}

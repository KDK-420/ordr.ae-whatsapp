import { BadRequestException, Controller, Get, Header, Inject, NotFoundException, Param, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { RateLimiter } from "../suite/rate-limit";
import { AvailabilityService, MAX_DAYS } from "./availability.service";
import { SiteService } from "./site.service";

/** Public, read-only: what a customer page shows. No login, and unpublished tenants look like they do not exist. */
@Controller("v1/sites")
export class SiteController {
  constructor(
    @Inject(SiteService) private readonly sites: SiteService,
    @Inject(AvailabilityService) private readonly availability: AvailabilityService,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  /** Caddy's on-demand TLS check: 200 means "issue a certificate for this host", anything else refuses. */
  @Get("tls-check")
  async tlsCheck(@Query("domain") domain: string | undefined) {
    if (!domain || !(await this.sites.allowsCertificate(domain))) throw new NotFoundException("no published site on that host");
    return { ok: true };
  }

  @Get(":slug")
  async site(@Param("slug") slug: string, @Query("lang") lang: string | undefined) {
    const site = await this.sites.publicSite(slug.toLowerCase(), lang);
    if (!site) throw new NotFoundException("no such site");
    return site;
  }

  /**
   * What can be booked in the coming days: class sessions with places left, and free appointment
   * times. For the business's own website, so any origin may read it; it carries counts and
   * times only, and browsers and proxies may keep an answer for half a minute.
   */
  @Get(":slug/availability")
  @Header("Access-Control-Allow-Origin", "*")
  @Header("Cache-Control", "public, max-age=30")
  async slots(@Param("slug") slug: string, @Query("from") from: string | undefined, @Query("days") days: string | undefined, @Query("lang") lang: string | undefined, @Query("service") service: string | undefined, @Req() req: Request) {
    this.limiter.hit(`availability:${req.ip}`, 120, 60_000);
    if (from !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(from)) throw new BadRequestException("from must be a date, YYYY-MM-DD");
    const count = days === undefined ? undefined : Number(days);
    if (count !== undefined && (!Number.isInteger(count) || count < 1 || count > MAX_DAYS)) throw new BadRequestException(`days must be a whole number from 1 to ${MAX_DAYS}`);
    const found = await this.availability.forSlug(slug.toLowerCase(), { from, days: count, lang, service: service?.slice(0, 80) });
    if (!found) throw new NotFoundException("no such site");
    return found;
  }
}

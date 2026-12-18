import { Controller, Get, Header, Inject, NotFoundException, Param, Query } from "@nestjs/common";
import type { AppConfig } from "../config";
import type { BlueprintRegistry, TenantRepository } from "../ports";
import { SiteService } from "../site/site.service";
import { tenantModules, tenantTheme } from "../suite/types";
import { brandingView } from "../tenant-branding";
import { businessProfile } from "../tenant-profile";
import { TOKENS } from "../tokens";

const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const LANGUAGES = ["en", "ar"];

/**
 * The launch screen of a business's own app. Each business ships its own branded app built for its
 * slug; on start the app reads its name, logo, colours and which features to show from here, so the
 * owner can change them in the dashboard without a new release.
 */
@Controller("v1/apps")
export class AppConfigController {
  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(SiteService) private readonly sites: SiteService,
  ) {}

  @Get(":slug")
  @Header("Cache-Control", "public, max-age=60")
  async get(@Param("slug") raw: string, @Query("lang") lang?: string) {
    const slug = raw.toLowerCase();
    const tenant = SUBDOMAIN.test(slug) ? await this.tenants.findBySlug(slug) : null;
    if (!tenant) throw new NotFoundException("no such business");
    const modules = tenantModules(tenant.settings);
    const ordering = modules.includes("storefront");
    const site = !ordering && (await this.sites.publishedTenant(slug)) !== null;
    // A business with neither an online store nor a published page has nothing to show in an app yet.
    if (!ordering && !site) throw new NotFoundException("no such business");
    const fulfillment = this.blueprints.get(tenant.blueprintId)?.fulfillmentTypes ?? [];
    const theme = tenantTheme(tenant.settings);
    const language = lang && LANGUAGES.includes(lang) ? lang : tenant.defaultLanguage;
    return {
      slug: tenant.slug,
      name: tenant.name,
      language,
      defaultLanguage: tenant.defaultLanguage,
      languages: LANGUAGES,
      timezone: tenant.timezone,
      branding: brandingView(tenant.settings, tenant.name),
      theme: { primary: theme.primary, accent: theme.accent, ink: theme.ink, background: theme.background, text: theme.text, logoUrl: theme.logoUrl ?? null, coverImageUrl: theme.coverImageUrl ?? null, tagline: theme.tagline ?? null },
      profile: businessProfile(tenant.settings),
      features: {
        ordering,
        pickup: ordering && fulfillment.includes("pickup"),
        delivery: ordering && fulfillment.includes("delivery"),
        dineIn: ordering && fulfillment.includes("dine_in"),
        events: tenant.blueprintId === "events",
        bookings: site,
        chat: true,
      },
      api: { store: ordering ? `/v1/store/${tenant.slug}` : null, site: site ? `/v1/sites/${tenant.slug}` : null },
      webUrl: `https://${tenant.slug}.${this.config.SITE_BASE_DOMAIN}`,
    };
  }
}

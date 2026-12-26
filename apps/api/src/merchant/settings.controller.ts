import { BadRequestException, Body, Controller, ForbiddenException, Get, Inject, NotFoundException, Patch, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { conversationStyle } from "../ai/agent";
import { AssistantService } from "../ai/assistant.service";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { alertLanguages, alertPlace, handoffNumbers, MAX_ALERT_PLACE, MAX_HANDOFF_NUMBERS } from "../conversation/handoff-notifier";
import { staffAlerts } from "../conversation/staff-alerts";
import { anyLanguage } from "../ai/anthropic.agent";
import { dailySummarySettings, MAX_SUMMARY_NUMBERS } from "../reports/daily-summary.service";
import type { AppConfig } from "../config";
import type { BlueprintRegistry, TenantRepository } from "../ports";
import { businessProfile } from "../tenant-profile";
import { siteSettings } from "../site/site.service";
import { brandingPatch, brandingSettings, MAX_BRAND_TEXT } from "../tenant-branding";
import { TOKENS } from "../tokens";
import { phoneInput } from "../phone-input";

const optionalText = (max: number) => z.string().trim().max(max).optional();

const PatchSchema = z.object({
  conversationStyle: z.enum(["guided", "natural"]).optional(),
  /** Short facts the assistant may share: parking, policies, anything else customers ask. */
  facts: z.array(z.string().trim().min(1).max(300)).max(30).optional(),
  /** Where the branch is and how to reach it; shared by the agent and added to confirmations. Empty strings clear a field. */
  profile: z
    .object({
      address: optionalText(300),
      mapsUrl: z.union([z.string().trim().url().max(500), z.literal("")]).optional(),
      phone: optionalText(40),
      hours: optionalText(300),
    })
    .optional(),
  /** The public page at <slug>.<base domain>. Nothing is visible until `published` is true. */
  site: z
    .object({
      published: z.boolean(),
      headline: optionalText(120),
      about: optionalText(1200),
      heroImageUrl: z.union([z.string().trim().url().max(500), z.literal("")]).optional(),
    })
    .optional(),
  /** The business's own logo, or a text (its name when empty) shown in its place. The logo is an uploaded image's URL or a path on this site. */
  branding: z
    .object({
      mode: z.enum(["logo", "text"]),
      logoUrl: z.union([z.string().trim().max(500).regex(/^(https?:\/\/|\/)\S+$/, "must be an image URL"), z.literal("")]).optional(),
      text: optionalText(MAX_BRAND_TEXT),
    })
    .optional(),
  /** Staff WhatsApp numbers (E.164 digits, "+" and spaces tolerated) alerted when the bot hands a thread over. An empty list clears them. */
  handoffNumbers: z.array(phoneInput("must be a phone number in international format")).max(MAX_HANDOFF_NUMBERS).optional(),
  /** Also tell those numbers about every new order from the online shop or WhatsApp, and every new chat. */
  staffAlerts: z.object({ newOrders: z.boolean(), newChats: z.boolean() }).optional(),
  /** The assistant answers in whatever language the customer writes, not only Arabic or English. */
  replyInAnyLanguage: z.boolean().optional(),
  /** Where the team opens chats and orders when it works in the shop's own app, named in alerts instead of a dashboard link. Empty: the link. */
  alertOpenIn: z
    .object({
      chats: z.string().trim().max(MAX_ALERT_PLACE),
      orders: z.string().trim().max(MAX_ALERT_PLACE),
      /** The same in Arabic, for a team that reads its alerts in both. */
      ar: z.object({ chats: z.string().trim().max(MAX_ALERT_PLACE), orders: z.string().trim().max(MAX_ALERT_PLACE) }).optional(),
    })
    .optional(),
  /** The languages the team reads its alerts in, the first on top. Empty: the alert keeps its usual language. */
  alertLanguages: z.array(z.enum(["en", "ar"])).max(2).optional(),
  /** The day's sales, sent to these WhatsApp numbers once a day at this local time. */
  dailySummary: z
    .object({
      enabled: z.boolean(),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "must be a time like 21:00"),
      numbers: z.array(phoneInput("must be a phone number in international format")).max(MAX_SUMMARY_NUMBERS),
    })
    .optional(),
});

/** Tenant-level settings an owner can change: how the bot talks and what it knows. */
@Controller("merchant/settings")
@UseGuards(AuthGuard)
export class MerchantSettingsController {
  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(AssistantService) private readonly assistant: AssistantService,
  ) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    return this.view(user.tenantId);
  }

  @Patch()
  async patch(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    if (user.role !== "owner") throw new ForbiddenException("only owners can change settings");
    const parsed = PatchSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
    const patch: Record<string, unknown> = {};
    if (parsed.data.conversationStyle) patch.conversationStyle = parsed.data.conversationStyle;
    if (parsed.data.facts) patch.facts = parsed.data.facts;
    if (parsed.data.profile) patch.profile = businessProfile({ profile: parsed.data.profile });
    if (parsed.data.site) patch.site = siteSettings({ site: parsed.data.site });
    if (parsed.data.handoffNumbers) patch.handoffNumbers = handoffNumbers({ handoffNumbers: parsed.data.handoffNumbers });
    if (parsed.data.staffAlerts) patch.staffAlerts = parsed.data.staffAlerts;
    if (parsed.data.replyInAnyLanguage !== undefined) patch.replyInAnyLanguage = parsed.data.replyInAnyLanguage;
    if (parsed.data.alertOpenIn) patch.alertOpenIn = parsed.data.alertOpenIn;
    if (parsed.data.alertLanguages) patch.alertLanguages = parsed.data.alertLanguages;
    if (parsed.data.branding) {
      const current = await this.tenants.findById(user.tenantId);
      if (!current) throw new NotFoundException("tenant not found");
      const before = brandingSettings(current.settings);
      const next = { mode: parsed.data.branding.mode, logoUrl: parsed.data.branding.logoUrl ?? before.logoUrl, text: parsed.data.branding.text ?? before.text };
      if (next.mode === "logo" && !next.logoUrl) throw new BadRequestException("branding.logoUrl: upload a logo first");
      Object.assign(patch, brandingPatch(current.settings, next));
    }
    if (parsed.data.dailySummary) {
      // Keeps the day it was last sent, so changing the time does not send today's a second time.
      const current = await this.tenants.findById(user.tenantId);
      patch.dailySummary = { ...dailySummarySettings({ dailySummary: parsed.data.dailySummary }), lastSent: current ? dailySummarySettings(current.settings).lastSent : undefined };
    }
    if (!(await this.tenants.updateSettings(user.tenantId, patch))) throw new NotFoundException("tenant not found");
    return this.view(user.tenantId);
  }

  private async view(tenantId: string) {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new NotFoundException("tenant not found");
    const blueprint = this.blueprints.get(tenant.blueprintId);
    const facts = Array.isArray(tenant.settings.facts) ? (tenant.settings.facts as unknown[]).filter((f): f is string => typeof f === "string") : [];
    return {
      conversationStyle: blueprint ? conversationStyle(tenant, blueprint) : "guided",
      /** What the vertical uses when the tenant has not chosen. */
      defaultStyle: blueprint && (blueprint.settings as Record<string, unknown>).conversationStyle === "natural" ? "natural" : "guided",
      facts,
      profile: businessProfile(tenant.settings),
      site: siteSettings(tenant.settings),
      siteUrl: `https://${tenant.slug}.${this.config.SITE_BASE_DOMAIN}`,
      handoffNumbers: handoffNumbers(tenant.settings),
      staffAlerts: staffAlerts(tenant.settings),
      replyInAnyLanguage: anyLanguage(tenant.settings),
      alertOpenIn: {
        chats: alertPlace(tenant.settings, "chats") ?? "",
        orders: alertPlace(tenant.settings, "orders") ?? "",
        ar: { chats: alertPlace(tenant.settings, "chats", "ar") ?? "", orders: alertPlace(tenant.settings, "orders", "ar") ?? "" },
      },
      alertLanguages: alertLanguages(tenant.settings) ?? [],
      branding: brandingSettings(tenant.settings),
      dailySummary: (({ enabled, time, numbers }) => ({ enabled, time, numbers }))(dailySummarySettings(tenant.settings)),
      /** Natural style needs the model; without the key it silently runs guided. */
      assistantAvailable: this.assistant.conversational,
    };
  }
}

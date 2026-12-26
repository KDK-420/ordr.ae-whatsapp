import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import type { DomainEvent } from "@ordr/domain";
import { type MessageSender, type OutboundMessage, text } from "@ordr/whatsapp";
import type { AppConfig } from "../config";
import type { ConversationRepository, EventBus, TenantContext, TenantRepository } from "../ports";
import { HANDOFF_ALERT_PURPOSE, TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import type { HandedOverPayload } from "./conversation.service";

/** Meta allows free-form messages only within 24 hours of the recipient's last message. */
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** Staff numbers to alert, at most. */
export const MAX_HANDOFF_NUMBERS = 5;
/** Long customer messages are cut so the alert stays one glance. */
const PREVIEW_MAX = 160;

/** The `handoffNumbers` tenant setting as a clean list of E.164 digits, whatever was stored. */
export function handoffNumbers(settings: Record<string, unknown>): string[] {
  const raw = Array.isArray(settings.handoffNumbers) ? settings.handoffNumbers : [];
  const out: string[] = [];
  for (const n of raw) {
    if (typeof n !== "string") continue;
    const digits = n.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 15 && !out.includes(digits)) out.push(digits);
  }
  return out.slice(0, MAX_HANDOFF_NUMBERS);
}

/** "Sara (+971500000000)" or "+971500000000" when the profile has no name. */
export function customerLabel(name: string | undefined, waId: string): string {
  const who = name?.trim();
  return who ? `${who} (+${waId})` : `+${waId}`;
}

/** Where a shop's team works, when it is not this dashboard: "the 420 Vegetables app → WhatsApp". */
export const MAX_ALERT_PLACE = 80;
export function alertPlace(settings: Record<string, unknown>, kind: "chats" | "orders", lang?: string): string | null {
  const open = settings.alertOpenIn && typeof settings.alertOpenIn === "object" ? (settings.alertOpenIn as Record<string, unknown>) : {};
  // A language of its own ("ar": { chats, orders }) wins over the plain wording.
  const own = lang && open[lang] && typeof open[lang] === "object" ? (open[lang] as Record<string, unknown>)[kind] : undefined;
  const clean = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, MAX_ALERT_PLACE) : "");
  return clean(own) || clean(open[kind]) || null;
}

export type AlertLang = "en" | "ar";

/** The languages a shop's team reads its alerts in, the first on top; null when the shop never chose (the alert keeps its usual language). */
export function alertLanguages(settings: Record<string, unknown>): AlertLang[] | null {
  const raw = Array.isArray(settings.alertLanguages) ? settings.alertLanguages : [];
  const out: AlertLang[] = [];
  for (const l of raw) if ((l === "en" || l === "ar") && !out.includes(l)) out.push(l);
  return out.length ? out : null;
}

/** One language's version of an alert: the free text, and the values for that language's template. */
export interface AlertPart {
  lang: string;
  body: string;
  values: Record<string, string | number>;
}

/**
 * Sends one alert to each staff number: inside the 24 hour window one text holding every
 * language's version, outside it the approved template in each language (one message each).
 * `fallbacks` is tried only for a single-language alert, as before. One number failing does not
 * stop the others; the first transport error is rethrown after all of them so the outbox retries.
 */
export async function deliverStaffAlert(
  deps: { sender: MessageSender; templates: TemplateService; conversations: ConversationRepository; logger: Logger },
  ctx: TenantContext,
  numbers: string[],
  what: string,
  purpose: string,
  parts: AlertPart[],
  fallbacks: string[],
): Promise<void> {
  const lastInbound = await deps.conversations.lastInboundAtByWaId(ctx.tenant.id, numbers);
  let failure: unknown;
  for (const to of numbers) {
    const at = lastInbound.get(to);
    const messages: Array<{ message: OutboundMessage; kind: string }> = [];
    if (at && Date.now() - at.getTime() <= SERVICE_WINDOW_MS) {
      messages.push({ message: text(parts.map((p) => p.body).join("\n\n")), kind: "text" });
    } else {
      for (const part of parts) {
        const tpl = await deps.templates.approved(ctx.tenant.id, purpose, part.lang, parts.length === 1 ? fallbacks : []);
        if (tpl) messages.push({ message: deps.templates.render(tpl, part.values), kind: `template.${tpl.name}/${tpl.language}` });
      }
      if (messages.length === 0) {
        deps.logger.warn(`${what}: ${to} is outside the 24h window and no approved "${purpose}" template exists; not alerted`);
        continue;
      }
    }
    for (const { message, kind } of messages) {
      try {
        await deps.sender.send({ phoneNumberId: ctx.channel.phoneNumberId, accessToken: ctx.channel.accessToken, to }, message);
        deps.logger.log(`${what}: alerted ${to} (${kind})`);
      } catch (err) {
        deps.logger.error(`${what}: alert to ${to} failed: ${err instanceof Error ? err.message : String(err)}`);
        failure ??= err;
      }
    }
  }
  if (failure) throw failure;
}

export function clipPreview(preview: string): string {
  const one = preview.replace(/\s+/g, " ").trim();
  return one.length > PREVIEW_MAX ? `${one.slice(0, PREVIEW_MAX - 1)}…` : one;
}

/**
 * Pings the merchant's staff on WhatsApp when the bot hands a thread to a person. The alert goes
 * out from the number the customer wrote to, as a text inside the 24 hour window and as the
 * approved `ordr_handoff_alert` template outside it. One staff number failing does not stop the
 * others; a transport error is rethrown so the outbox relay retries the event.
 */
@Injectable()
export class HandoffNotifier implements OnModuleInit {
  private readonly logger = new Logger(HandoffNotifier.name);

  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.EventBus) private readonly bus: EventBus,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.MessageSender) private readonly sender: MessageSender,
    @Inject(TemplateService) private readonly templates: TemplateService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe("conversation.handed_over", (event) => this.onHandedOver(event));
  }

  async onHandedOver(event: DomainEvent): Promise<void> {
    const payload = event.payload as HandedOverPayload;
    // Alert from the number the customer wrote to; the tenant's newest real number only when that channel is gone or is web chat.
    const byChannel = await this.tenants.findContextByChannelId(payload.channelId);
    const ctx = (byChannel?.channel.provider === "meta_cloud" ? byChannel : null) ?? (await this.tenants.findContextById(event.tenantId));
    if (!ctx) {
      this.logger.warn(`handoff ${payload.conversationId}: tenant ${event.tenantId} has no active WhatsApp channel; staff not alerted`);
      return;
    }
    const numbers = handoffNumbers(ctx.tenant.settings).filter((n) => n !== payload.waId);
    if (numbers.length === 0) {
      this.logger.log(`handoff ${payload.conversationId}: no handoffNumbers configured for tenant ${event.tenantId}; staff not alerted`);
      return;
    }

    const customer = customerLabel(payload.customerName, payload.waId);
    const preview = clipPreview(payload.preview);
    const reason = payload.reason?.trim();
    const inbox = `${this.config.PUBLIC_BASE_URL.replace(/\/$/, "")}/inbox`;
    // A shop whose team works in its own app names that app instead of a dashboard link.
    const part = (lang: string): AlertPart => {
      const place = alertPlace(ctx.tenant.settings, "chats", lang);
      const body =
        lang === "ar"
          ? [`${customer} يحتاج إلى موظف: "${preview}".`, reason ? `السبب: ${reason}` : null, place ? `افتح ${place} للرد.` : `رد من صندوق الرسائل: ${inbox}`]
          : [`${customer} needs a person: "${preview}".`, reason ? `Reason: ${reason}` : null, place ? `Open ${place} to reply.` : `Reply in the inbox: ${inbox}`];
      return { lang, body: body.filter(Boolean).join("\n"), values: { customer, preview, url: place ?? inbox } };
    };
    // A shop that chose its team's languages gets each of them; otherwise the alert is as it always was: English text, the shop's template.
    const chosen = alertLanguages(ctx.tenant.settings);
    const parts = chosen ? chosen.map(part) : [{ ...part("en"), lang: ctx.tenant.defaultLanguage }];
    await deliverStaffAlert({ sender: this.sender, templates: this.templates, conversations: this.conversations, logger: this.logger }, ctx, numbers, `handoff ${payload.conversationId}`, HANDOFF_ALERT_PURPOSE, parts, ["en"]);
  }

}

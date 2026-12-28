import { Inject, Injectable, Logger } from "@nestjs/common";
import { localDateKey, localTime, type Tenant, zonedToUtc } from "@ordr/domain";
import { type MessageSender, type OutboundMessage, text } from "@ordr/whatsapp";
import type { AppConfig } from "../config";
import type { TenantRepository } from "../ports";
import { TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import { type FlyerStats, HEADLINE_MAX, monthStart, promoPhone, type PromoFlyer, type PromoRepository, promoSettings, type PromoSubscriber, readOfferWord, type SendStatus, STOP_PAYLOAD, WEEKLY_OFFERS_PURPOSE } from "./types";

/** A flyer whose time passed this long ago is not sent late: last week's prices help nobody. */
export const GIVE_UP_MS = 24 * 60 * 60_000;
const WEEK_MS = 7 * 24 * 60 * 60_000;
/** How far ahead a flyer may be scheduled. */
const MAX_AHEAD_MS = 90 * 24 * 60 * 60_000;
const MAX_WAITING = 20;
/** Messages sent side by side, and how long one round of housekeeping may keep sending. */
const SIDE_BY_SIDE = 8;
const ROUND_MS = 40_000;
/** Rounds in which WhatsApp refused everything before the flyer is given up. */
const MAX_REFUSED_ROUNDS = 3;
const HISTORY = 40;

export class PromoError extends Error {
  constructor(
    readonly code: "not_found" | "bad_request" | "off" | "conflict",
    message: string,
  ) {
    super(message);
    this.name = "PromoError";
  }
}

export interface FlyerView extends FlyerStats {
  id: string;
  headline: string;
  imageUrl: string;
  sendAt: string;
  /** The day and time on the shop's clock, as its form shows them. */
  date: string;
  time: string;
  repeatWeekly: boolean;
  status: PromoFlyer["status"];
  note: string | null;
  audience: number;
  skipped: number;
  createdByName: string | null;
}

export interface SubscriberView {
  waId: string;
  name: string | null;
  source: PromoSubscriber["source"];
  sourceNote: string | null;
  subscribedAt: string;
}

export interface PromoOverview {
  /** False until the platform gives the shop an allowance. */
  enabled: boolean;
  monthlyLimit: number;
  usedThisMonth: number;
  subscribers: number;
  /** Where the offers message stands with WhatsApp; null before it was sent in. */
  template: { status: string; reason: string | null } | null;
  /** The shop's WhatsApp number and the link a customer taps to ask for offers; null without a number. */
  number: string | null;
  joinLink: string | null;
  timezone: string;
  flyers: FlyerView[];
}

export interface FlyerInput {
  headline: string;
  imageUrl: string;
  /** On the shop's clock. */
  date: string;
  time: string;
  repeatWeekly: boolean;
}

const COPY = {
  joined: { en: (shop: string) => `You will now receive offers from ${shop} here on WhatsApp. Send STOP at any time to stop them.`, ar: (shop: string) => `ستصلك عروض ${shop} هنا على واتساب. أرسل كلمة "إيقاف" في أي وقت لإيقافها.` },
  already: { en: (shop: string) => `You are already receiving offers from ${shop}. Send STOP at any time to stop them.`, ar: (shop: string) => `أنت تستلم عروض ${shop} بالفعل. أرسل كلمة "إيقاف" في أي وقت لإيقافها.` },
  stopped: { en: (shop: string) => `Done. You will not receive offers from ${shop} any more. Send OFFERS if you change your mind.`, ar: (shop: string) => `تم. لن تصلك عروض ${shop} بعد الآن. أرسل كلمة "عروض" إذا غيّرت رأيك.` },
} as const;

const isArabic = (s: string) => /[\u0600-\u06FF]/.test(s);
const subscriberView = (s: PromoSubscriber): SubscriberView => ({ waId: s.waId, name: s.name, source: s.source, sourceNote: s.sourceNote, subscribedAt: s.subscribedAt.toISOString() });

/**
 * The offers flyer. A shop schedules a picture and a line of text; when its time comes it goes to
 * every customer who agreed to receive that shop's offers, as an approved marketing message with a
 * button to stop. Sending ends at the shop's monthly allowance, because Meta charges for each one.
 */
@Injectable()
export class PromoService {
  private readonly logger = new Logger(PromoService.name);
  private busy = false;
  /** Flyer id → rounds in a row in which WhatsApp refused every message. */
  private readonly refused = new Map<string, number>();

  constructor(
    @Inject(TOKENS.PromoRepository) private readonly repo: PromoRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.MessageSender) private readonly sender: MessageSender,
    @Inject(TemplateService) private readonly templates: TemplateService,
    @Inject(TOKENS.Config) private readonly config: AppConfig,
  ) {}

  private async tenant(tenantId: string): Promise<Tenant> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new PromoError("not_found", "shop not found");
    return tenant;
  }

  private view(f: PromoFlyer, stats: FlyerStats | undefined, tz: string): FlyerView {
    return { id: f.id, headline: f.headline, imageUrl: f.imageUrl, sendAt: f.sendAt.toISOString(), date: localDateKey(f.sendAt, tz), time: localTime(f.sendAt, tz), repeatWeekly: f.repeatWeekly, status: f.status, note: f.note, audience: f.audience, skipped: f.skipped, createdByName: f.createdByName, ...(stats ?? { sent: 0, delivered: 0, read: 0, failed: 0 }) };
  }

  private usedSince(tenant: Tenant, now: Date): Promise<number> {
    const tz = tenant.timezone || "Asia/Dubai";
    return this.repo.countSends(tenant.id, monthStart(now, localDateKey, zonedToUtc, tz));
  }

  async overview(tenantId: string, now = new Date()): Promise<PromoOverview> {
    const tenant = await this.tenant(tenantId);
    const tz = tenant.timezone || "Asia/Dubai";
    const { monthlyLimit } = promoSettings(tenant.settings);
    const flyers = await this.repo.listFlyers(tenantId, HISTORY);
    const [stats, used, subscribers, ctx, all] = await Promise.all([
      this.repo.stats(tenantId, flyers.map((f) => f.id)),
      this.usedSince(tenant, now),
      this.repo.countSubscribers(tenantId),
      this.tenants.findContextById(tenantId),
      this.templates.list(tenantId),
    ]);
    const mine = all.filter((t) => t.purpose === WEEKLY_OFFERS_PURPOSE);
    const best = mine.find((t) => t.status === "approved") ?? mine.find((t) => t.language === tenant.defaultLanguage) ?? mine[0];
    const digits = ctx?.channel.displayPhone?.replace(/\D/g, "") ?? "";
    return {
      enabled: monthlyLimit > 0,
      monthlyLimit,
      usedThisMonth: used,
      subscribers,
      template: best ? { status: best.status, reason: best.rejectedReason ?? null } : null,
      number: ctx?.channel.displayPhone ?? null,
      joinLink: digits ? `https://wa.me/${digits}?text=${encodeURIComponent(tenant.defaultLanguage === "ar" ? "عروض" : "OFFERS")}` : null,
      timezone: tz,
      flyers: flyers.map((f) => this.view(f, stats.get(f.id), tz)),
    };
  }

  /** The instant a flyer is due, from the day and time on the shop's clock. */
  private readWhen(input: Pick<FlyerInput, "date" | "time">, tz: string, now: Date): Date {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new PromoError("bad_request", "choose a day and a time");
    const at = zonedToUtc(input.date, input.time, tz);
    if (Number.isNaN(at.getTime())) throw new PromoError("bad_request", "choose a day and a time");
    if (at.getTime() < now.getTime() - 60_000) throw new PromoError("bad_request", "that time has already passed");
    if (at.getTime() > now.getTime() + MAX_AHEAD_MS) throw new PromoError("bad_request", "a flyer can be scheduled up to 90 days ahead");
    return at;
  }

  /** Only pictures uploaded to this platform: WhatsApp fetches the link, and it must stay there. */
  private readImage(url: string): string {
    const base = `${this.config.PUBLIC_BASE_URL.replace(/\/$/, "")}/v1/media/`;
    if (!url.startsWith(base) || url.length > base.length + 80) throw new PromoError("bad_request", "upload the flyer picture first");
    return url;
  }

  private readHeadline(raw: string): string {
    // One line: Meta refuses a message value with a line break, a tab or a run of spaces in it.
    const headline = raw.replace(/\s+/g, " ").trim();
    if (!headline) throw new PromoError("bad_request", "write a line about this week's offers");
    if (headline.length > HEADLINE_MAX) throw new PromoError("bad_request", `keep the line under ${HEADLINE_MAX} characters`);
    return headline;
  }

  async createFlyer(tenantId: string, who: { name: string }, input: FlyerInput, now = new Date()): Promise<FlyerView> {
    const tenant = await this.tenant(tenantId);
    if (promoSettings(tenant.settings).monthlyLimit <= 0) throw new PromoError("off", "the offers flyer is not switched on for this shop");
    const tz = tenant.timezone || "Asia/Dubai";
    const waiting = (await this.repo.listFlyers(tenantId, HISTORY)).filter((f) => f.status === "scheduled").length;
    if (waiting >= MAX_WAITING) throw new PromoError("conflict", "too many flyers are waiting; cancel one first");
    const flyer = await this.repo.createFlyer({ tenantId, headline: this.readHeadline(input.headline), imageUrl: this.readImage(input.imageUrl), sendAt: this.readWhen(input, tz, now), repeatWeekly: input.repeatWeekly, createdByName: who.name });
    // The offers message goes to Meta for review as soon as a shop first needs it.
    void this.templates.ensure(tenantId).catch(() => undefined);
    return this.view(flyer, undefined, tz);
  }

  async editFlyer(tenantId: string, id: string, input: Partial<FlyerInput>, now = new Date()): Promise<FlyerView> {
    const tenant = await this.tenant(tenantId);
    const tz = tenant.timezone || "Asia/Dubai";
    const current = await this.repo.getFlyer(tenantId, id);
    if (!current) throw new PromoError("not_found", "flyer not found");
    const patch: Parameters<PromoRepository["editScheduled"]>[2] = {};
    if (input.headline !== undefined) patch.headline = this.readHeadline(input.headline);
    if (input.imageUrl !== undefined) patch.imageUrl = this.readImage(input.imageUrl);
    if (input.repeatWeekly !== undefined) patch.repeatWeekly = input.repeatWeekly;
    if (input.date !== undefined || input.time !== undefined) patch.sendAt = this.readWhen({ date: input.date ?? localDateKey(current.sendAt, tz), time: input.time ?? localTime(current.sendAt, tz) }, tz, now);
    const saved = await this.repo.editScheduled(tenantId, id, patch);
    if (!saved) throw new PromoError("conflict", "this flyer has already started and can no longer be changed");
    return this.view(saved, undefined, tz);
  }

  /** Takes a waiting flyer off the schedule. One that repeats stops repeating with it. */
  async cancelFlyer(tenantId: string, id: string): Promise<FlyerView> {
    const tenant = await this.tenant(tenantId);
    const saved = await this.repo.editScheduled(tenantId, id, { status: "cancelled", note: null });
    if (!saved) throw new PromoError((await this.repo.getFlyer(tenantId, id)) ? "conflict" : "not_found", "only a waiting flyer can be cancelled");
    return this.view(saved, undefined, tenant.timezone || "Asia/Dubai");
  }

  private async message(tenant: Tenant, flyer: Pick<PromoFlyer, "headline" | "imageUrl">): Promise<OutboundMessage | null> {
    const other = tenant.defaultLanguage === "ar" ? "en" : "ar";
    const tpl = await this.templates.approved(tenant.id, WEEKLY_OFFERS_PURPOSE, tenant.defaultLanguage, [other]);
    return tpl ? this.templates.render(tpl, { tenant: tenant.name, headline: flyer.headline }, [STOP_PAYLOAD], flyer.imageUrl) : null;
  }

  /** Sends one flyer to one number now, so the owner sees it as a customer will. Meta charges for it like any other. */
  async sendTest(tenantId: string, id: string, phone: string): Promise<{ to: string }> {
    const tenant = await this.tenant(tenantId);
    const flyer = await this.repo.getFlyer(tenantId, id);
    if (!flyer) throw new PromoError("not_found", "flyer not found");
    const to = promoPhone(phone);
    if (!to) throw new PromoError("bad_request", "that is not a phone number");
    const ctx = await this.tenants.findContextById(tenantId);
    if (!ctx) throw new PromoError("conflict", "no WhatsApp number is connected yet");
    const message = await this.message(tenant, flyer);
    if (!message) throw new PromoError("conflict", "WhatsApp has not approved the offers message yet");
    try {
      await this.sender.send({ phoneNumberId: ctx.channel.phoneNumberId, accessToken: ctx.channel.accessToken, to }, message);
    } catch (err) {
      throw new PromoError("conflict", `WhatsApp refused it: ${err instanceof Error ? err.message : String(err)}`);
    }
    return { to };
  }

  async subscribers(tenantId: string, q?: string): Promise<{ total: number; subscribers: SubscriberView[] }> {
    const [total, rows] = await Promise.all([this.repo.countSubscribers(tenantId), this.repo.listSubscribers(tenantId, { q, limit: 100 })]);
    return { total, subscribers: rows.map(subscriberView) };
  }

  /** The shop adds a customer who asked for offers, in the shop or on the phone. */
  async addSubscriber(tenantId: string, who: { name: string }, input: { phone: string; name?: string }, now = new Date()): Promise<{ added: boolean; waId: string }> {
    const waId = promoPhone(input.phone);
    if (!waId) throw new PromoError("bad_request", "that is not a phone number");
    const added = await this.repo.subscribe(tenantId, { waId, name: input.name?.trim() || null, source: "staff", sourceNote: who.name }, now);
    return { added, waId };
  }

  async removeSubscriber(tenantId: string, waId: string, now = new Date()): Promise<void> {
    if (!(await this.repo.unsubscribe(tenantId, waId.replace(/\D/g, ""), now))) throw new PromoError("not_found", "that customer is not on the list");
  }

  /** A customer ticked "send me offers" at the online checkout. Does nothing for a shop without the add-on. */
  async websiteOptIn(tenant: Tenant, phone: string, name?: string | null, now = new Date()): Promise<boolean> {
    const waId = promoPhone(phone);
    if (!waId || promoSettings(tenant.settings).monthlyLimit <= 0) return false;
    return this.repo.subscribe(tenant.id, { waId, name: name?.trim() || null, source: "website" }, now);
  }

  /**
   * A customer's message, read for offers: the word OFFERS joins, the word STOP or the button under
   * a flyer stops. Resolves to the reply, or null when the message is ordinary chat. Stopping always
   * works, also for a shop that has since lost the add-on.
   */
  async handleInbound(input: { tenant: Tenant; from: string; name?: string | null; content: { kind: string; text?: string; id?: string } }, now = new Date()): Promise<OutboundMessage[] | null> {
    const { tenant, from, content } = input;
    const tapped = content.kind === "button" && content.id === STOP_PAYLOAD;
    const word = tapped ? "stop" : content.kind === "text" && content.text ? readOfferWord(content.text) : null;
    if (!word) return null;
    const lang = isArabic(content.text ?? "") ? "ar" : tapped || !content.text ? (tenant.defaultLanguage === "ar" ? "ar" : "en") : "en";
    if (word === "stop") {
      const was = await this.repo.unsubscribe(tenant.id, from, now);
      // "stop" from someone who never asked for offers is ordinary chat; the button is always answered.
      if (!was && !tapped) return null;
      return [text(COPY.stopped[lang](tenant.name))];
    }
    if (promoSettings(tenant.settings).monthlyLimit <= 0) return null;
    const fresh = await this.repo.subscribe(tenant.id, { waId: from, name: input.name ?? null, source: "whatsapp" }, now);
    return [text((fresh ? COPY.joined : COPY.already)[lang](tenant.name))];
  }

  /** A delivery report from Meta for a message; ones that are not flyers match nothing. */
  async noteStatus(providerMessageId: string, status: string): Promise<void> {
    if (status !== "delivered" && status !== "read" && status !== "failed") return;
    await this.repo.noteStatus(providerMessageId, status as SendStatus);
  }

  /** Sends every flyer that is due. Never runs twice at once: a long send is picked up where it stands by the next round. */
  async tick(now = new Date()): Promise<{ flyers: number; sent: number }> {
    const out = { flyers: 0, sent: 0 };
    if (this.busy) return out;
    this.busy = true;
    const until = Date.now() + ROUND_MS;
    try {
      for (const flyer of await this.repo.due(now)) {
        if (Date.now() >= until) break;
        try {
          const sent = await this.run(flyer, now, until);
          if (sent > 0) out.flyers += 1;
          out.sent += sent;
        } catch (err) {
          this.logger.error(`offers flyer ${flyer.id} failed: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    } finally {
      this.busy = false;
    }
    return out;
  }

  private async end(flyer: PromoFlyer, status: "sent" | "failed", note: string | null, skipped: number, now: Date): Promise<void> {
    await this.repo.finish(flyer.id, { status, note, skipped, finishedAt: now });
    this.refused.delete(flyer.id);
    // Next week's copy, at the same hour. The shop swaps the picture and the line before then.
    if (flyer.repeatWeekly) {
      let next = flyer.sendAt.getTime() + WEEK_MS;
      while (next <= now.getTime()) next += WEEK_MS;
      await this.repo.createFlyer({ tenantId: flyer.tenantId, headline: flyer.headline, imageUrl: flyer.imageUrl, sendAt: new Date(next), repeatWeekly: true, createdByName: flyer.createdByName });
    }
  }

  private async run(flyer: PromoFlyer, now: Date, until: number): Promise<number> {
    const tenant = await this.tenants.findById(flyer.tenantId);
    if (!tenant) {
      await this.repo.finish(flyer.id, { status: "failed", note: "The shop no longer exists.", skipped: 0, finishedAt: now });
      return 0;
    }
    const limit = promoSettings(tenant.settings).monthlyLimit;
    const late = now.getTime() - flyer.sendAt.getTime() > GIVE_UP_MS;
    const ctx = await this.tenants.findContextById(tenant.id);
    const message = ctx ? await this.message(tenant, flyer) : null;
    if (flyer.status === "scheduled") {
      if (limit <= 0) return this.end(flyer, "failed", "The offers flyer is not switched on for this shop.", 0, now).then(() => 0);
      const waitingFor = !ctx ? "No WhatsApp number is connected." : !message ? "WhatsApp has not approved the offers message yet." : null;
      if (waitingFor) {
        if (late) await this.end(flyer, "failed", `Not sent. ${waitingFor}`, 0, now);
        else if (flyer.note !== waitingFor) await this.repo.setNote(flyer.id, waitingFor);
        return 0;
      }
      if (late) return this.end(flyer, "failed", "Not sent: its time passed more than a day ago.", 0, now).then(() => 0);
      if (!(await this.repo.claim(flyer.id, now, await this.repo.countPending(tenant.id, flyer.id)))) return 0;
    } else if (!ctx || !message) {
      // Half sent, then the number or the approval went away.
      if (late) await this.end(flyer, "sent", "Stopped part way: WhatsApp no longer accepts the offers message.", await this.repo.countPending(tenant.id, flyer.id), now);
      return 0;
    }

    const target = { phoneNumberId: ctx!.channel.phoneNumberId, accessToken: ctx!.channel.accessToken };
    let sent = 0;
    for (;;) {
      const left = limit - (await this.usedSince(tenant, now));
      if (left <= 0) {
        const skipped = await this.repo.countPending(tenant.id, flyer.id);
        await this.end(flyer, "sent", skipped ? `This month's allowance ran out, so ${skipped} customer${skipped === 1 ? "" : "s"} did not get it.` : null, skipped, now);
        return sent;
      }
      const batch = await this.repo.pending(tenant.id, flyer.id, Math.min(SIDE_BY_SIDE, left));
      if (batch.length === 0) {
        await this.end(flyer, "sent", null, 0, now);
        return sent;
      }
      const results = await Promise.all(
        batch.map(async (s) => {
          try {
            return { s, id: (await this.sender.send({ ...target, to: s.waId }, message!)).providerMessageId };
          } catch (err) {
            return { s, error: err instanceof Error ? err.message : String(err) };
          }
        }),
      );
      if (results.every((r) => "error" in r)) {
        // Nothing went: more likely the number, the token or the message than these customers. They stay on the list for the next round.
        const rounds = (this.refused.get(flyer.id) ?? 0) + 1;
        this.refused.set(flyer.id, rounds);
        const why = (results[0] as { error: string }).error;
        this.logger.warn(`offers flyer ${flyer.id}: WhatsApp refused a whole round (${rounds}): ${why}`);
        if (rounds >= MAX_REFUSED_ROUNDS) await this.end(flyer, sent || (await this.repo.stats(tenant.id, [flyer.id])).get(flyer.id)?.sent ? "sent" : "failed", `Stopped: WhatsApp refused it (${why.slice(0, 160)}).`, await this.repo.countPending(tenant.id, flyer.id), now);
        else await this.repo.setNote(flyer.id, `WhatsApp refused the last messages (${why.slice(0, 160)}). Trying again.`);
        return sent;
      }
      this.refused.delete(flyer.id);
      for (const r of results) {
        if ("error" in r) await this.repo.recordSend({ tenantId: tenant.id, flyerId: flyer.id, waId: r.s.waId, status: "failed", error: r.error, at: now });
        else {
          await this.repo.recordSend({ tenantId: tenant.id, flyerId: flyer.id, waId: r.s.waId, status: "sent", providerMessageId: r.id, at: now });
          sent += 1;
        }
      }
      if (Date.now() >= until) return sent;
    }
  }
}

/**
 * The offers flyer: a shop schedules a picture and a line of text, and it goes out on WhatsApp to
 * the customers who agreed to receive that shop's offers. Meta charges for every such message, so
 * each shop has a monthly allowance (its slab), set by the platform.
 */
import { cardPhone } from "../loyalty/types";

export const WEEKLY_OFFERS_PURPOSE = "weekly_offers";
/** What the "Stop offers" button under a flyer sends back when tapped. */
export const STOP_PAYLOAD = "promo:stop";
export const HEADLINE_MAX = 200;
/** The slabs on the rate sheet, in flyers a month. Admin may also set another number. */
export const PROMO_SLABS = [1000, 2000, 4000, 10000] as const;
export const PROMO_LIMIT_MAX = 100_000;

export type FlyerStatus = "scheduled" | "sending" | "sent" | "cancelled" | "failed";
export type SendStatus = "sent" | "delivered" | "read" | "failed";
export type SubscriberSource = "whatsapp" | "website" | "staff";

export interface PromoFlyer {
  id: string;
  tenantId: string;
  headline: string;
  imageUrl: string;
  sendAt: Date;
  repeatWeekly: boolean;
  status: FlyerStatus;
  note: string | null;
  audience: number;
  skipped: number;
  createdByName: string | null;
  startedAt: Date | null;
  finishedAt: Date | null;
  createdAt: Date;
}

export interface PromoSubscriber {
  tenantId: string;
  waId: string;
  name: string | null;
  status: "subscribed" | "stopped";
  source: SubscriberSource;
  sourceNote: string | null;
  subscribedAt: Date;
  stoppedAt: Date | null;
}

export interface FlyerStats {
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}

export interface NewFlyer {
  tenantId: string;
  headline: string;
  imageUrl: string;
  sendAt: Date;
  repeatWeekly: boolean;
  createdByName: string | null;
}

export interface PromoRepository {
  listFlyers(tenantId: string, limit: number): Promise<PromoFlyer[]>;
  getFlyer(tenantId: string, id: string): Promise<PromoFlyer | null>;
  createFlyer(input: NewFlyer): Promise<PromoFlyer>;
  /** Changes a flyer that has not started; null when it has, or is not this shop's. */
  editScheduled(tenantId: string, id: string, patch: Partial<Pick<PromoFlyer, "headline" | "imageUrl" | "sendAt" | "repeatWeekly" | "status" | "note">>): Promise<PromoFlyer | null>;
  /** Flyers whose time has come, and ones a restart left half sent; oldest first. */
  due(now: Date): Promise<PromoFlyer[]>;
  /** scheduled → sending, for one caller only. */
  claim(id: string, now: Date, audience: number): Promise<boolean>;
  finish(id: string, patch: { status: FlyerStatus; note: string | null; skipped: number; finishedAt: Date }): Promise<void>;
  setNote(id: string, note: string | null): Promise<void>;

  subscriber(tenantId: string, waId: string): Promise<PromoSubscriber | null>;
  /** Adds or brings back a customer. Resolves to true when they were not subscribed before. */
  subscribe(tenantId: string, input: { waId: string; name?: string | null; source: SubscriberSource; sourceNote?: string | null }, now: Date): Promise<boolean>;
  /** Resolves to true when they were subscribed until now. */
  unsubscribe(tenantId: string, waId: string, now: Date): Promise<boolean>;
  countSubscribers(tenantId: string): Promise<number>;
  listSubscribers(tenantId: string, opts: { q?: string; limit: number }): Promise<PromoSubscriber[]>;
  /** Subscribed customers this flyer has not gone to, longest subscribed first. */
  pending(tenantId: string, flyerId: string, limit: number): Promise<PromoSubscriber[]>;
  countPending(tenantId: string, flyerId: string): Promise<number>;

  recordSend(input: { tenantId: string; flyerId: string; waId: string; status: SendStatus; providerMessageId?: string; error?: string; at: Date }): Promise<void>;
  /** Flyers that count against the allowance from `from` on: every one Meta did not refuse. */
  countSends(tenantId: string, from: Date): Promise<number>;
  /** A delivery report from Meta. Never moves a message backwards (read stays read). */
  noteStatus(providerMessageId: string, status: SendStatus, error?: string): Promise<void>;
  stats(tenantId: string, flyerIds: string[]): Promise<Map<string, FlyerStats>>;
}

export interface PromoSettings {
  /** Flyers a month the shop may send; 0 means the add-on is off. */
  monthlyLimit: number;
}

/** `tenant.settings.promo`, cleaned. */
export function promoSettings(settings: Record<string, unknown>): PromoSettings {
  const raw = (settings.promo && typeof settings.promo === "object" ? settings.promo : {}) as Record<string, unknown>;
  const n = Number(raw.monthlyLimit);
  return { monthlyLimit: Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), PROMO_LIMIT_MAX) : 0 };
}

const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/[.!؟?]+$/u, "").replace(/\s+/g, " ");
const JOIN_WORDS = new Set(["offers", "offer", "send offers", "send me offers", "subscribe", "عروض", "العروض", "اشتراك"]);
const STOP_WORDS = new Set(["stop", "stop offers", "unsubscribe", "ايقاف", "إيقاف", "إيقاف العروض", "ايقاف العروض", "الغاء الاشتراك", "إلغاء الاشتراك"]);

/**
 * What a customer's message means for offers: joining, stopping, or nothing. Only the whole
 * message counts ("stop", not "please stop sending the wrong mangoes"), so ordinary chat is never
 * taken for either.
 */
export function readOfferWord(text: string): "join" | "stop" | null {
  const t = norm(text);
  if (!t || t.length > 30) return null;
  if (JOIN_WORDS.has(t)) return "join";
  if (STOP_WORDS.has(t)) return "stop";
  return null;
}

/** A phone as WhatsApp addresses it (digits, country code first), or null when it is not one. */
export const promoPhone = cardPhone;

/** The first instant of the calendar month `now` falls in, on the shop's clock. */
export function monthStart(now: Date, localDateKey: (at: Date, tz: string) => string, zonedToUtc: (date: string, time: string, tz: string) => Date, tz: string): Date {
  return zonedToUtc(`${localDateKey(now, tz).slice(0, 7)}-01`, "00:00", tz);
}

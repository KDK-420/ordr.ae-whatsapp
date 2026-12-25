/**
 * The stamp card: a customer collects a stamp per visit or order, and with enough of them gets a
 * reward the owner chooses (at the 420 shop, a free kilo of fruit). The shop's workers find the
 * customer by card number, name or phone, stamp the card, and hand over the reward.
 */

export type LoyaltyEventKind = "stamp" | "redeem";
/** counter: given by hand by someone signed in; order: earned by an order (phase 2). */
export type LoyaltySource = "counter" | "order";

export interface LoyaltyCard {
  id: string;
  tenantId: string;
  number: string;
  name: string;
  phone: string | null;
  stamps: number;
  rewardsUsed: number;
  lastStampAt: Date | null;
  createdAt: Date;
}

export interface LoyaltyEvent {
  id: string;
  tenantId: string;
  cardId: string;
  kind: LoyaltyEventKind;
  source: LoyaltySource;
  note: string | null;
  byUserId: string | null;
  byName: string | null;
  stampsAfter: number;
  orderId: string | null;
  createdAt: Date;
}

/** What a stamp or a reward is written with. */
export interface LoyaltyActor {
  byUserId: string | null;
  byName: string | null;
  note: string | null;
}

/**
 * A search, already read. Digits look for a card number starting with them, or a phone containing
 * any of the `phone` forms; anything else looks in the name. All empty: the newest cards.
 */
export interface LoyaltySearch {
  number: string | null;
  phone: string[];
  text: string | null;
}

export type StampResult = { ok: true; card: LoyaltyCard } | { ok: false; reason: "not_found" | "too_soon" | "already_stamped_for_order" };
export type RedeemResult = { ok: true; card: LoyaltyCard } | { ok: false; reason: "not_found" | "not_enough" };

/** A second card for a phone the shop already has a card for. */
export class DuplicateLoyaltyPhoneError extends Error {
  constructor(readonly existing: LoyaltyCard) {
    super("this phone already has a card");
    this.name = "DuplicateLoyaltyPhoneError";
  }
}

export interface LoyaltyRepository {
  getCard(tenantId: string, id: string): Promise<LoyaltyCard | null>;
  findByPhone(tenantId: string, phone: string): Promise<LoyaltyCard | null>;
  /** At most `limit` cards; with neither digits nor text, the newest. */
  search(tenantId: string, query: LoyaltySearch, limit: number): Promise<LoyaltyCard[]>;
  /** Gives the card the shop's next number. Throws DuplicateLoyaltyPhoneError for a phone already on a card. */
  createCard(tenantId: string, input: { name: string; phone: string | null }): Promise<LoyaltyCard>;
  /** Throws DuplicateLoyaltyPhoneError when the new phone is on another card. */
  updateCard(tenantId: string, id: string, patch: { name?: string; phone?: string | null }): Promise<LoyaltyCard | null>;
  /**
   * One stamp, in one atomic step with its event. Refused when the card had a stamp less than
   * `minGapMs` ago (a double tap), or — for an order — when that order already gave one.
   */
  addStamp(tenantId: string, id: string, input: LoyaltyActor & { source: LoyaltySource; orderId?: string | null; minGapMs: number; now: Date }): Promise<StampResult>;
  /** Takes `needed` stamps off and counts a reward, in one atomic step; refused below `needed`. */
  redeem(tenantId: string, id: string, input: LoyaltyActor & { needed: number; now: Date }): Promise<RedeemResult>;
  /** Newest first. */
  history(tenantId: string, cardId: string, limit: number): Promise<LoyaltyEvent[]>;
}

/** The owner's rules for the card, kept in the tenant's settings under `loyalty`. */
export interface LoyaltySettings {
  enabled: boolean;
  stampsNeeded: number;
  reward: { en: string; ar: string };
  /** The smallest order that earns a stamp by itself (phase 2), in fils. */
  minOrderMinor: number;
}

export const DEFAULT_LOYALTY: LoyaltySettings = {
  enabled: false,
  stampsNeeded: 10,
  reward: { en: "1 kg of fruit of your choice", ar: "1 كغ فاكهة من اختيارك" },
  minOrderMinor: 3000,
};

export const STAMPS_MIN = 2;
export const STAMPS_MAX = 50;
export const REWARD_MAX = 80;

/** Reads `settings.loyalty`, falling back field by field: a half-written setting never breaks the card. */
export function loyaltySettings(settings: Record<string, unknown>): LoyaltySettings {
  const raw = settings.loyalty;
  const s = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const reward = s.reward && typeof s.reward === "object" ? (s.reward as Record<string, unknown>) : {};
  const text = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() && v.trim().length <= REWARD_MAX ? v.trim() : fallback);
  const stamps = typeof s.stampsNeeded === "number" && Number.isInteger(s.stampsNeeded) && s.stampsNeeded >= STAMPS_MIN && s.stampsNeeded <= STAMPS_MAX ? s.stampsNeeded : DEFAULT_LOYALTY.stampsNeeded;
  const min = typeof s.minOrderMinor === "number" && Number.isInteger(s.minOrderMinor) && s.minOrderMinor >= 0 ? s.minOrderMinor : DEFAULT_LOYALTY.minOrderMinor;
  return {
    enabled: s.enabled === true,
    stampsNeeded: stamps,
    reward: { en: text(reward.en, DEFAULT_LOYALTY.reward.en), ar: text(reward.ar, DEFAULT_LOYALTY.reward.ar) },
    minOrderMinor: min,
  };
}

/** Arabic-Indic and Persian digits, as a phone keyboard may type them, read as 0-9. */
export function westernDigits(value: string): string {
  return value.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/**
 * A phone as the card keeps it: digits only, an international 00 prefix dropped, and a UAE local
 * mobile (05X XXX XXXX) written as 9715X XXX XXXX — the form WhatsApp and the orders use, so the
 * same customer is the same phone wherever they came from. Null when it is not a phone at all.
 */
export function cardPhone(raw: string | null | undefined): string | null {
  if (raw === null || raw === undefined) return null;
  let d = westernDigits(raw).replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 && d.startsWith("05")) d = `971${d.slice(1)}`;
  return d.length >= 7 && d.length <= 15 ? d : null;
}

/** What a worker typed into the search box, read. */
export function readSearch(q: string | undefined): LoyaltySearch {
  const value = westernDigits((q ?? "").trim()).slice(0, 60);
  if (!value) return { number: null, phone: [], text: null };
  const digits = value.replace(/[\s+\-()]/g, "");
  if (/^\d+$/.test(digits)) {
    // The card stores a UAE mobile as 9715…, so a local number typed as 05… — in full or only its
    // first digits — is also looked for in that form.
    const phone = [digits];
    if (digits.startsWith("00") && digits.length > 2) phone.push(digits.slice(2));
    else if (digits.startsWith("0") && digits.length > 1) phone.push(`971${digits.slice(1)}`);
    return { number: digits, phone, text: null };
  }
  return { number: null, phone: [], text: value.toLowerCase() };
}

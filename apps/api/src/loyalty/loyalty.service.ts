import { Inject, Injectable } from "@nestjs/common";
import type { ConversationRepository, OrderRepository, TenantRepository } from "../ports";
import { TOKENS } from "../tokens";
import { cardPhone, DuplicateLoyaltyPhoneError, type LoyaltyCard, type LoyaltyEvent, type LoyaltyRepository, type LoyaltySettings, loyaltySettings, readSearch } from "./types";

/** A second hand stamp on one card inside this window is a double tap, not a second visit. */
export const DOUBLE_TAP_MS = 60_000;
const SEARCH_LIMIT = 20;
const HISTORY_LIMIT = 200;

export class LoyaltyError extends Error {
  constructor(
    readonly code: "not_found" | "conflict" | "bad_request",
    message: string,
    /** For a conflict over a phone: the card that already has it, so the screen can open it. */
    readonly card?: CardView,
  ) {
    super(message);
    this.name = "LoyaltyError";
  }
}

/** A card as the app shows it: the count, how many it needs, and whether the reward is due. */
export interface CardView {
  id: string;
  number: string;
  name: string;
  phone: string | null;
  stamps: number;
  stampsNeeded: number;
  rewardReady: boolean;
  rewardsUsed: number;
  lastStampAt: string | null;
  createdAt: string;
}

export interface EventView {
  id: string;
  kind: LoyaltyEvent["kind"];
  source: LoyaltyEvent["source"];
  note: string | null;
  byName: string | null;
  stampsAfter: number;
  orderId: string | null;
  createdAt: string;
}

/** What the customer's own app may see of their card: the progress and the reward, nothing else. */
export interface CustomerCardView {
  number: string;
  stamps: number;
  stampsNeeded: number;
  rewardReady: boolean;
  reward: { en: string; ar: string };
}

/** Who is at the counter, as the sign-in knows them. */
export interface LoyaltyWho {
  userId: string;
  name: string;
}

const eventView = (e: LoyaltyEvent): EventView => ({ id: e.id, kind: e.kind, source: e.source, note: e.note, byName: e.byName, stampsAfter: e.stampsAfter, orderId: e.orderId, createdAt: e.createdAt.toISOString() });

@Injectable()
export class LoyaltyService {
  constructor(
    @Inject(TOKENS.LoyaltyRepository) private readonly cards: LoyaltyRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.ConversationRepository) private readonly customers: ConversationRepository,
  ) {}

  /**
   * The customer's own card, as their app shows it ("3 of 10"). Proven by the tracking token of an
   * order they placed at this shop — a long random token only they hold — and never by a phone
   * number alone, which anyone could type to read a stranger's card.
   *
   * Every way of not finding it (no such shop, a token from elsewhere, no phone on the order, no
   * card, the card switched off) answers the same, so the answer says nothing about whether a
   * given phone has a card.
   */
  async customerCard(slug: string, token: string): Promise<CustomerCardView> {
    const missing = new LoyaltyError("not_found", "no stamp card");
    const tenant = await this.tenants.findBySlug(slug.toLowerCase());
    if (!tenant) throw missing;
    const rules = loyaltySettings(tenant.settings);
    if (!rules.enabled) throw missing;
    const order = token.length >= 16 ? await this.orders.findByPublicToken(token) : null;
    if (!order || order.tenantId !== tenant.id) throw missing;
    const customer = order.contactPhone ? null : await this.customers.findCustomerById(order.customerId);
    const phone = cardPhone(order.contactPhone ?? customer?.waId ?? null);
    const card = phone ? await this.cards.findByPhone(tenant.id, phone) : null;
    if (!card) throw missing;
    return { number: card.number, stamps: card.stamps, stampsNeeded: rules.stampsNeeded, rewardReady: card.stamps >= rules.stampsNeeded, reward: rules.reward };
  }

  async settings(tenantId: string): Promise<LoyaltySettings> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new LoyaltyError("not_found", "shop not found");
    return loyaltySettings(tenant.settings);
  }

  /** The owner's change, merged over what is there: changing the reward leaves the count rule alone. */
  async updateSettings(tenantId: string, patch: { enabled?: boolean; stampsNeeded?: number; reward?: { en?: string; ar?: string }; minOrderMinor?: number }): Promise<LoyaltySettings> {
    const now = await this.settings(tenantId);
    const next: LoyaltySettings = {
      enabled: patch.enabled ?? now.enabled,
      stampsNeeded: patch.stampsNeeded ?? now.stampsNeeded,
      reward: { en: patch.reward?.en?.trim() || now.reward.en, ar: patch.reward?.ar?.trim() || now.reward.ar },
      minOrderMinor: patch.minOrderMinor ?? now.minOrderMinor,
    };
    await this.tenants.updateSettings(tenantId, { loyalty: next });
    return next;
  }

  async search(tenantId: string, q: string | undefined): Promise<CardView[]> {
    const rules = await this.settings(tenantId);
    return (await this.cards.search(tenantId, readSearch(q), SEARCH_LIMIT)).map((c) => this.view(c, rules));
  }

  async get(tenantId: string, id: string): Promise<CardView> {
    const rules = await this.settings(tenantId);
    return this.view(await this.must(tenantId, id), rules);
  }

  async create(tenantId: string, input: { name: string; phone?: string | null }): Promise<CardView> {
    const rules = await this.settings(tenantId);
    const phone = this.phone(input.phone);
    try {
      return this.view(await this.cards.createCard(tenantId, { name: input.name.trim(), phone }), rules);
    } catch (err) {
      if (err instanceof DuplicateLoyaltyPhoneError) throw new LoyaltyError("conflict", "This phone already has a card.", this.view(err.existing, rules));
      throw err;
    }
  }

  async update(tenantId: string, id: string, patch: { name?: string; phone?: string | null }): Promise<CardView> {
    const rules = await this.settings(tenantId);
    const change: { name?: string; phone?: string | null } = {};
    if (patch.name !== undefined) change.name = patch.name.trim();
    if (patch.phone !== undefined) change.phone = patch.phone === null || patch.phone.trim() === "" ? null : this.phone(patch.phone);
    try {
      const card = await this.cards.updateCard(tenantId, id, change);
      if (!card) throw new LoyaltyError("not_found", "card not found");
      return this.view(card, rules);
    } catch (err) {
      if (err instanceof DuplicateLoyaltyPhoneError) throw new LoyaltyError("conflict", "This phone already has a card.", this.view(err.existing, rules));
      throw err;
    }
  }

  /** A stamp given by hand at the counter. */
  async stamp(tenantId: string, id: string, who: LoyaltyWho, note: string | null, now = new Date()): Promise<CardView> {
    const rules = await this.switchedOn(tenantId);
    const result = await this.cards.addStamp(tenantId, id, { source: "counter", byUserId: who.userId, byName: who.name, note, minGapMs: DOUBLE_TAP_MS, now });
    if (!result.ok) {
      if (result.reason === "not_found") throw new LoyaltyError("not_found", "card not found");
      throw new LoyaltyError("conflict", "This card was stamped a moment ago.");
    }
    return this.view(result.card, rules);
  }

  /** The reward handed over: takes the stamps it costs and keeps any beyond that. */
  async redeem(tenantId: string, id: string, who: LoyaltyWho, note: string | null, now = new Date()): Promise<CardView> {
    const rules = await this.switchedOn(tenantId);
    const result = await this.cards.redeem(tenantId, id, { needed: rules.stampsNeeded, byUserId: who.userId, byName: who.name, note, now });
    if (!result.ok) {
      if (result.reason === "not_found") throw new LoyaltyError("not_found", "card not found");
      throw new LoyaltyError("bad_request", `This card needs ${rules.stampsNeeded} stamps for the reward.`);
    }
    return this.view(result.card, rules);
  }

  async history(tenantId: string, id: string): Promise<EventView[]> {
    await this.must(tenantId, id);
    return (await this.cards.history(tenantId, id, HISTORY_LIMIT)).map(eventView);
  }

  private async switchedOn(tenantId: string): Promise<LoyaltySettings> {
    const rules = await this.settings(tenantId);
    if (!rules.enabled) throw new LoyaltyError("bad_request", "The stamp card is switched off for this shop. The owner can switch it on.");
    return rules;
  }

  private async must(tenantId: string, id: string): Promise<LoyaltyCard> {
    const card = await this.cards.getCard(tenantId, id);
    if (!card) throw new LoyaltyError("not_found", "card not found");
    return card;
  }

  /** A phone given is one the card can keep, or it is refused: a typo must not make a card nobody can find. */
  private phone(raw: string | null | undefined): string | null {
    if (raw === null || raw === undefined || raw.trim() === "") return null;
    const phone = cardPhone(raw);
    if (!phone) throw new LoyaltyError("bad_request", "That does not look like a phone number.");
    return phone;
  }

  private view(card: LoyaltyCard, rules: LoyaltySettings): CardView {
    return {
      id: card.id,
      number: card.number,
      name: card.name,
      phone: card.phone,
      stamps: card.stamps,
      stampsNeeded: rules.stampsNeeded,
      rewardReady: card.stamps >= rules.stampsNeeded,
      rewardsUsed: card.rewardsUsed,
      lastStampAt: card.lastStampAt ? card.lastStampAt.toISOString() : null,
      createdAt: card.createdAt.toISOString(),
    };
  }
}

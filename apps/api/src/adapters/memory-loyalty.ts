import { randomUUID } from "node:crypto";
import {
  DuplicateLoyaltyPhoneError,
  type LoyaltyActor,
  type LoyaltyCard,
  type LoyaltyEvent,
  type LoyaltyRepository,
  type LoyaltySearch,
  type LoyaltySource,
  type RedeemResult,
  type StampResult,
} from "../loyalty/types";

/** The first card number a shop gives out is FIRST_NUMBER + 1, so "1001". */
const FIRST_NUMBER = 1000;

/** Stamp cards in process memory, for tests and the dev servers. Same rules as the database. */
export class InMemoryLoyaltyRepository implements LoyaltyRepository {
  private readonly cards = new Map<string, LoyaltyCard>();
  private readonly events: LoyaltyEvent[] = [];
  private readonly counters = new Map<string, number>();

  private copy(card: LoyaltyCard): LoyaltyCard {
    return { ...card };
  }

  private own(tenantId: string, id: string): LoyaltyCard | undefined {
    const card = this.cards.get(id);
    return card && card.tenantId === tenantId ? card : undefined;
  }

  async getCard(tenantId: string, id: string): Promise<LoyaltyCard | null> {
    const card = this.own(tenantId, id);
    return card ? this.copy(card) : null;
  }

  async findByPhone(tenantId: string, phone: string): Promise<LoyaltyCard | null> {
    const card = [...this.cards.values()].find((c) => c.tenantId === tenantId && c.phone === phone);
    return card ? this.copy(card) : null;
  }

  async search(tenantId: string, query: LoyaltySearch, limit: number): Promise<LoyaltyCard[]> {
    const mine = [...this.cards.values()].filter((c) => c.tenantId === tenantId);
    const hit = (c: LoyaltyCard): boolean => {
      if (query.number !== null || query.phone.length > 0) {
        return (query.number !== null && c.number.startsWith(query.number)) || query.phone.some((p) => c.phone?.includes(p) ?? false);
      }
      if (query.text !== null) return c.name.toLowerCase().includes(query.text);
      return true;
    };
    return mine
      .filter(hit)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.number.localeCompare(a.number))
      .slice(0, limit)
      .map((c) => this.copy(c));
  }

  async createCard(tenantId: string, input: { name: string; phone: string | null }): Promise<LoyaltyCard> {
    if (input.phone) {
      const existing = await this.findByPhone(tenantId, input.phone);
      if (existing) throw new DuplicateLoyaltyPhoneError(existing);
    }
    const next = (this.counters.get(tenantId) ?? FIRST_NUMBER) + 1;
    this.counters.set(tenantId, next);
    const card: LoyaltyCard = { id: `lc_${randomUUID()}`, tenantId, number: String(next), name: input.name, phone: input.phone, stamps: 0, rewardsUsed: 0, lastStampAt: null, createdAt: new Date() };
    this.cards.set(card.id, card);
    return this.copy(card);
  }

  async updateCard(tenantId: string, id: string, patch: { name?: string; phone?: string | null }): Promise<LoyaltyCard | null> {
    const card = this.own(tenantId, id);
    if (!card) return null;
    if (patch.phone) {
      const other = await this.findByPhone(tenantId, patch.phone);
      if (other && other.id !== id) throw new DuplicateLoyaltyPhoneError(other);
    }
    if (patch.name !== undefined) card.name = patch.name;
    if (patch.phone !== undefined) card.phone = patch.phone;
    return this.copy(card);
  }

  async addStamp(tenantId: string, id: string, input: LoyaltyActor & { source: LoyaltySource; orderId?: string | null; minGapMs: number; now: Date }): Promise<StampResult> {
    const card = this.own(tenantId, id);
    if (!card) return { ok: false, reason: "not_found" };
    if (input.orderId && this.events.some((e) => e.tenantId === tenantId && e.orderId === input.orderId)) return { ok: false, reason: "already_stamped_for_order" };
    if (card.lastStampAt && input.now.getTime() - card.lastStampAt.getTime() < input.minGapMs) return { ok: false, reason: "too_soon" };
    card.stamps += 1;
    card.lastStampAt = input.now;
    this.record(card, "stamp", input.source, input, input.orderId ?? null, input.now);
    return { ok: true, card: this.copy(card) };
  }

  async redeem(tenantId: string, id: string, input: LoyaltyActor & { needed: number; now: Date }): Promise<RedeemResult> {
    const card = this.own(tenantId, id);
    if (!card) return { ok: false, reason: "not_found" };
    if (card.stamps < input.needed) return { ok: false, reason: "not_enough" };
    card.stamps -= input.needed;
    card.rewardsUsed += 1;
    this.record(card, "redeem", "counter", input, null, input.now);
    return { ok: true, card: this.copy(card) };
  }

  async history(tenantId: string, cardId: string, limit: number): Promise<LoyaltyEvent[]> {
    // Newest first; the order written breaks a tie inside one millisecond.
    return this.events
      .map((e, i) => ({ e, i }))
      .filter(({ e }) => e.tenantId === tenantId && e.cardId === cardId)
      .sort((a, b) => b.e.createdAt.getTime() - a.e.createdAt.getTime() || b.i - a.i)
      .slice(0, limit)
      .map(({ e }) => ({ ...e }));
  }

  private record(card: LoyaltyCard, kind: LoyaltyEvent["kind"], source: LoyaltySource, actor: LoyaltyActor, orderId: string | null, at: Date): void {
    this.events.push({ id: `le_${randomUUID()}`, tenantId: card.tenantId, cardId: card.id, kind, source, note: actor.note, byUserId: actor.byUserId, byName: actor.byName, stampsAfter: card.stamps, orderId, createdAt: at });
  }
}

import { Prisma, type PrismaClient } from "@prisma/client";
import {
  DuplicateLoyaltyPhoneError,
  type LoyaltyActor,
  type LoyaltyCard,
  type LoyaltyEvent,
  type LoyaltyEventKind,
  type LoyaltyRepository,
  type LoyaltySearch,
  type LoyaltySource,
  type RedeemResult,
  type StampResult,
} from "../loyalty/types";

type CardRow = Prisma.LoyaltyCardGetPayload<object>;
type EventRow = Prisma.LoyaltyEventGetPayload<object>;

const toCard = (r: CardRow): LoyaltyCard => ({
  id: r.id,
  tenantId: r.tenantId,
  number: r.number,
  name: r.name,
  phone: r.phone,
  stamps: r.stamps,
  rewardsUsed: r.rewardsUsed,
  lastStampAt: r.lastStampAt,
  createdAt: r.createdAt,
});

const toEvent = (r: EventRow): LoyaltyEvent => ({
  id: r.id,
  tenantId: r.tenantId,
  cardId: r.cardId,
  kind: r.kind as LoyaltyEventKind,
  source: r.source as LoyaltySource,
  note: r.note,
  byUserId: r.byUserId,
  byName: r.byName,
  stampsAfter: r.stampsAfter,
  orderId: r.orderId,
  createdAt: r.createdAt,
});

const isUniqueViolation = (err: unknown): boolean => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/**
 * Stamp cards in Postgres. A stamp and a reward are each one conditional UPDATE: the condition
 * (no stamp in the last minute; enough stamps to redeem) is checked by the row write itself, so two
 * taps that arrive together cannot both pass it — the second waits on the row lock, then finds the
 * condition no longer holds.
 */
export class PrismaLoyaltyRepository implements LoyaltyRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getCard(tenantId: string, id: string): Promise<LoyaltyCard | null> {
    const r = await this.prisma.loyaltyCard.findFirst({ where: { tenantId, id } });
    return r ? toCard(r) : null;
  }

  async findByPhone(tenantId: string, phone: string): Promise<LoyaltyCard | null> {
    const r = await this.prisma.loyaltyCard.findUnique({ where: { tenantId_phone: { tenantId, phone } } });
    return r ? toCard(r) : null;
  }

  async search(tenantId: string, query: LoyaltySearch, limit: number): Promise<LoyaltyCard[]> {
    const or: Prisma.LoyaltyCardWhereInput[] = [];
    if (query.number !== null) or.push({ number: { startsWith: query.number } });
    for (const p of query.phone) or.push({ phone: { contains: p } });
    if (query.text !== null) or.push({ name: { contains: query.text, mode: "insensitive" } });
    const rows = await this.prisma.loyaltyCard.findMany({
      where: { tenantId, ...(or.length ? { OR: or } : {}) },
      orderBy: [{ createdAt: "desc" }, { number: "desc" }],
      take: limit,
    });
    return rows.map(toCard);
  }

  async createCard(tenantId: string, input: { name: string; phone: string | null }): Promise<LoyaltyCard> {
    if (input.phone) {
      const existing = await this.findByPhone(tenantId, input.phone);
      if (existing) throw new DuplicateLoyaltyPhoneError(existing);
    }
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        // Taken in the same transaction as the card, so a card that fails gives its number back.
        const counter = await tx.loyaltyCounter.upsert({ where: { tenantId }, create: { tenantId, value: 1001 }, update: { value: { increment: 1 } } });
        return tx.loyaltyCard.create({ data: { tenantId, number: String(counter.value), name: input.name, phone: input.phone } });
      });
      return toCard(row);
    } catch (err) {
      // Two workers adding the same phone at the same moment: the second one gets the first's card.
      if (isUniqueViolation(err) && input.phone) {
        const existing = await this.findByPhone(tenantId, input.phone);
        if (existing) throw new DuplicateLoyaltyPhoneError(existing);
      }
      throw err;
    }
  }

  async updateCard(tenantId: string, id: string, patch: { name?: string; phone?: string | null }): Promise<LoyaltyCard | null> {
    if (patch.phone) {
      const other = await this.findByPhone(tenantId, patch.phone);
      if (other && other.id !== id) throw new DuplicateLoyaltyPhoneError(other);
    }
    try {
      const { count } = await this.prisma.loyaltyCard.updateMany({ where: { tenantId, id }, data: { ...(patch.name !== undefined ? { name: patch.name } : {}), ...(patch.phone !== undefined ? { phone: patch.phone } : {}) } });
      return count ? this.getCard(tenantId, id) : null;
    } catch (err) {
      if (isUniqueViolation(err) && patch.phone) {
        const other = await this.findByPhone(tenantId, patch.phone);
        if (other) throw new DuplicateLoyaltyPhoneError(other);
      }
      throw err;
    }
  }

  async addStamp(tenantId: string, id: string, input: LoyaltyActor & { source: LoyaltySource; orderId?: string | null; minGapMs: number; now: Date }): Promise<StampResult> {
    const orderId = input.orderId ?? null;
    try {
      return await this.prisma.$transaction(async (tx): Promise<StampResult> => {
        if (orderId && (await tx.loyaltyEvent.findUnique({ where: { tenantId_orderId: { tenantId, orderId } } }))) return { ok: false, reason: "already_stamped_for_order" };
        const gap = input.minGapMs > 0 ? { OR: [{ lastStampAt: null }, { lastStampAt: { lt: new Date(input.now.getTime() - input.minGapMs) } }] } : {};
        const { count } = await tx.loyaltyCard.updateMany({ where: { tenantId, id, ...gap }, data: { stamps: { increment: 1 }, lastStampAt: input.now } });
        if (!count) return (await tx.loyaltyCard.findFirst({ where: { tenantId, id }, select: { id: true } })) ? { ok: false, reason: "too_soon" } : { ok: false, reason: "not_found" };
        const card = await tx.loyaltyCard.findFirstOrThrow({ where: { tenantId, id } });
        await tx.loyaltyEvent.create({ data: { tenantId, cardId: id, kind: "stamp", source: input.source, note: input.note, byUserId: input.byUserId, byName: input.byName, stampsAfter: card.stamps, orderId, createdAt: input.now } });
        return { ok: true, card: toCard(card) };
      });
    } catch (err) {
      // The same order stamped from two places at once: the unique index keeps it to one.
      if (orderId && isUniqueViolation(err)) return { ok: false, reason: "already_stamped_for_order" };
      throw err;
    }
  }

  async redeem(tenantId: string, id: string, input: LoyaltyActor & { needed: number; now: Date }): Promise<RedeemResult> {
    return this.prisma.$transaction(async (tx): Promise<RedeemResult> => {
      const { count } = await tx.loyaltyCard.updateMany({ where: { tenantId, id, stamps: { gte: input.needed } }, data: { stamps: { decrement: input.needed }, rewardsUsed: { increment: 1 } } });
      if (!count) return (await tx.loyaltyCard.findFirst({ where: { tenantId, id }, select: { id: true } })) ? { ok: false, reason: "not_enough" } : { ok: false, reason: "not_found" };
      const card = await tx.loyaltyCard.findFirstOrThrow({ where: { tenantId, id } });
      await tx.loyaltyEvent.create({ data: { tenantId, cardId: id, kind: "redeem", source: "counter", note: input.note, byUserId: input.byUserId, byName: input.byName, stampsAfter: card.stamps, createdAt: input.now } });
      return { ok: true, card: toCard(card) };
    });
  }

  async history(tenantId: string, cardId: string, limit: number): Promise<LoyaltyEvent[]> {
    const rows = await this.prisma.loyaltyEvent.findMany({ where: { tenantId, cardId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit });
    return rows.map(toEvent);
  }
}

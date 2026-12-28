import { Prisma, type PrismaClient } from "@prisma/client";
import type { FlyerStats, FlyerStatus, NewFlyer, PromoFlyer, PromoRepository, PromoSubscriber, SendStatus, SubscriberSource } from "../promo/types";

type FlyerRow = Prisma.PromoFlyerGetPayload<object>;
type SubscriberRow = Prisma.PromoSubscriberGetPayload<object>;

const toFlyer = (r: FlyerRow): PromoFlyer => ({
  id: r.id,
  tenantId: r.tenantId,
  headline: r.headline,
  imageUrl: r.imageUrl,
  sendAt: r.sendAt,
  repeatWeekly: r.repeatWeekly,
  status: r.status as FlyerStatus,
  note: r.note,
  audience: r.audience,
  skipped: r.skipped,
  createdByName: r.createdByName,
  startedAt: r.startedAt,
  finishedAt: r.finishedAt,
  createdAt: r.createdAt,
});

const toSubscriber = (r: SubscriberRow): PromoSubscriber => ({
  tenantId: r.tenantId,
  waId: r.waId,
  name: r.name,
  status: r.status === "subscribed" ? "subscribed" : "stopped",
  source: r.source as SubscriberSource,
  sourceNote: r.sourceNote,
  subscribedAt: r.subscribedAt,
  stoppedAt: r.stoppedAt,
});

/** Statuses a delivery report may replace: a message only moves forward, and a refusal is final. */
const BEFORE: Record<SendStatus, SendStatus[]> = { sent: [], delivered: ["sent"], read: ["sent", "delivered"], failed: ["sent", "delivered", "read"] };

/** Offers flyers in Postgres. Starting a flyer is one conditional UPDATE, so two workers cannot both send it. */
export class PrismaPromoRepository implements PromoRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listFlyers(tenantId: string, limit: number): Promise<PromoFlyer[]> {
    return (await this.prisma.promoFlyer.findMany({ where: { tenantId }, orderBy: { sendAt: "desc" }, take: limit })).map(toFlyer);
  }

  async getFlyer(tenantId: string, id: string): Promise<PromoFlyer | null> {
    const r = await this.prisma.promoFlyer.findFirst({ where: { tenantId, id } });
    return r ? toFlyer(r) : null;
  }

  async createFlyer(input: NewFlyer): Promise<PromoFlyer> {
    return toFlyer(await this.prisma.promoFlyer.create({ data: input }));
  }

  async editScheduled(tenantId: string, id: string, patch: Partial<Pick<PromoFlyer, "headline" | "imageUrl" | "sendAt" | "repeatWeekly" | "status" | "note">>): Promise<PromoFlyer | null> {
    const { count } = await this.prisma.promoFlyer.updateMany({ where: { tenantId, id, status: "scheduled" }, data: patch });
    return count ? this.getFlyer(tenantId, id) : null;
  }

  async due(now: Date): Promise<PromoFlyer[]> {
    return (await this.prisma.promoFlyer.findMany({ where: { OR: [{ status: "sending" }, { status: "scheduled", sendAt: { lte: now } }] }, orderBy: { sendAt: "asc" }, take: 50 })).map(toFlyer);
  }

  async claim(id: string, now: Date, audience: number): Promise<boolean> {
    const { count } = await this.prisma.promoFlyer.updateMany({ where: { id, status: "scheduled" }, data: { status: "sending", startedAt: now, audience, note: null } });
    return count === 1;
  }

  async finish(id: string, patch: { status: FlyerStatus; note: string | null; skipped: number; finishedAt: Date }): Promise<void> {
    await this.prisma.promoFlyer.updateMany({ where: { id }, data: patch });
  }

  async setNote(id: string, note: string | null): Promise<void> {
    await this.prisma.promoFlyer.updateMany({ where: { id }, data: { note } });
  }

  async subscriber(tenantId: string, waId: string): Promise<PromoSubscriber | null> {
    const r = await this.prisma.promoSubscriber.findUnique({ where: { tenantId_waId: { tenantId, waId } } });
    return r ? toSubscriber(r) : null;
  }

  async subscribe(tenantId: string, input: { waId: string; name?: string | null; source: SubscriberSource; sourceNote?: string | null }, now: Date): Promise<boolean> {
    const before = await this.prisma.promoSubscriber.findUnique({ where: { tenantId_waId: { tenantId, waId: input.waId } } });
    if (before?.status === "subscribed") {
      if (input.name && input.name !== before.name) await this.prisma.promoSubscriber.update({ where: { tenantId_waId: { tenantId, waId: input.waId } }, data: { name: input.name } });
      return false;
    }
    const fresh = { status: "subscribed", source: input.source, sourceNote: input.sourceNote ?? null, subscribedAt: now, stoppedAt: null };
    await this.prisma.promoSubscriber.upsert({
      where: { tenantId_waId: { tenantId, waId: input.waId } },
      update: { ...fresh, ...(input.name ? { name: input.name } : {}) },
      create: { tenantId, waId: input.waId, name: input.name ?? null, ...fresh },
    });
    return true;
  }

  async unsubscribe(tenantId: string, waId: string, now: Date): Promise<boolean> {
    const { count } = await this.prisma.promoSubscriber.updateMany({ where: { tenantId, waId, status: "subscribed" }, data: { status: "stopped", stoppedAt: now } });
    return count === 1;
  }

  countSubscribers(tenantId: string): Promise<number> {
    return this.prisma.promoSubscriber.count({ where: { tenantId, status: "subscribed" } });
  }

  async listSubscribers(tenantId: string, opts: { q?: string; limit: number }): Promise<PromoSubscriber[]> {
    const q = (opts.q ?? "").trim();
    const digits = q.replace(/\D/g, "");
    const where: Prisma.PromoSubscriberWhereInput = { tenantId, status: "subscribed" };
    if (q) where.OR = [...(digits ? [{ waId: { contains: digits } }] : []), { name: { contains: q, mode: "insensitive" as const } }];
    return (await this.prisma.promoSubscriber.findMany({ where, orderBy: { subscribedAt: "desc" }, take: opts.limit })).map(toSubscriber);
  }

  private pendingWhere(tenantId: string, flyerId: string, gone: string[]): Prisma.PromoSubscriberWhereInput {
    return { tenantId, status: "subscribed", ...(gone.length ? { waId: { notIn: gone } } : {}) };
  }

  private async gone(flyerId: string): Promise<string[]> {
    return (await this.prisma.promoSend.findMany({ where: { flyerId }, select: { waId: true } })).map((s) => s.waId);
  }

  async pending(tenantId: string, flyerId: string, limit: number): Promise<PromoSubscriber[]> {
    const rows = await this.prisma.promoSubscriber.findMany({ where: this.pendingWhere(tenantId, flyerId, await this.gone(flyerId)), orderBy: [{ subscribedAt: "asc" }, { waId: "asc" }], take: limit });
    return rows.map(toSubscriber);
  }

  async countPending(tenantId: string, flyerId: string): Promise<number> {
    return this.prisma.promoSubscriber.count({ where: this.pendingWhere(tenantId, flyerId, await this.gone(flyerId)) });
  }

  async recordSend(input: { tenantId: string; flyerId: string; waId: string; status: SendStatus; providerMessageId?: string; error?: string; at: Date }): Promise<void> {
    await this.prisma.promoSend.createMany({ data: [{ tenantId: input.tenantId, flyerId: input.flyerId, waId: input.waId, status: input.status, providerMessageId: input.providerMessageId ?? null, error: input.error?.slice(0, 500) ?? null, createdAt: input.at }], skipDuplicates: true });
  }

  countSends(tenantId: string, from: Date): Promise<number> {
    return this.prisma.promoSend.count({ where: { tenantId, createdAt: { gte: from }, status: { not: "failed" } } });
  }

  async noteStatus(providerMessageId: string, status: SendStatus, error?: string): Promise<void> {
    if (BEFORE[status].length === 0) return;
    await this.prisma.promoSend.updateMany({ where: { providerMessageId, status: { in: BEFORE[status] } }, data: { status, ...(error ? { error: error.slice(0, 500) } : {}) } });
  }

  async stats(tenantId: string, flyerIds: string[]): Promise<Map<string, FlyerStats>> {
    const out = new Map<string, FlyerStats>();
    for (const id of flyerIds) out.set(id, { sent: 0, delivered: 0, read: 0, failed: 0 });
    if (flyerIds.length === 0) return out;
    const rows = await this.prisma.promoSend.groupBy({ by: ["flyerId", "status"], where: { tenantId, flyerId: { in: flyerIds } }, _count: { _all: true } });
    for (const r of rows) {
      const row = out.get(r.flyerId);
      if (!row) continue;
      const n = r._count._all;
      if (r.status === "failed") row.failed += n;
      else {
        row.sent += n;
        if (r.status === "delivered" || r.status === "read") row.delivered += n;
        if (r.status === "read") row.read += n;
      }
    }
    return out;
  }
}

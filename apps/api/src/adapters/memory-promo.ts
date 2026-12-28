import { randomUUID } from "node:crypto";
import type { FlyerStats, FlyerStatus, NewFlyer, PromoFlyer, PromoRepository, PromoSubscriber, SendStatus, SubscriberSource } from "../promo/types";

interface Send {
  tenantId: string;
  flyerId: string;
  waId: string;
  status: SendStatus;
  providerMessageId?: string;
  error?: string;
  createdAt: Date;
}

const RANK: Record<SendStatus, number> = { sent: 0, delivered: 1, read: 2, failed: 3 };

/** Offers flyers in process memory, for tests and the dev servers. Same rules as the database. */
export class InMemoryPromoRepository implements PromoRepository {
  readonly flyers: PromoFlyer[] = [];
  readonly sends: Send[] = [];
  readonly subscribers: PromoSubscriber[] = [];

  async listFlyers(tenantId: string, limit: number): Promise<PromoFlyer[]> {
    return this.flyers.filter((f) => f.tenantId === tenantId).sort((a, b) => b.sendAt.getTime() - a.sendAt.getTime()).slice(0, limit).map((f) => ({ ...f }));
  }

  async getFlyer(tenantId: string, id: string): Promise<PromoFlyer | null> {
    const f = this.flyers.find((x) => x.id === id && x.tenantId === tenantId);
    return f ? { ...f } : null;
  }

  async createFlyer(input: NewFlyer): Promise<PromoFlyer> {
    const f: PromoFlyer = { id: randomUUID(), ...input, status: "scheduled", note: null, audience: 0, skipped: 0, startedAt: null, finishedAt: null, createdAt: new Date() };
    this.flyers.push(f);
    return { ...f };
  }

  async editScheduled(tenantId: string, id: string, patch: Partial<Pick<PromoFlyer, "headline" | "imageUrl" | "sendAt" | "repeatWeekly" | "status" | "note">>): Promise<PromoFlyer | null> {
    const f = this.flyers.find((x) => x.id === id && x.tenantId === tenantId && x.status === "scheduled");
    if (!f) return null;
    Object.assign(f, patch);
    return { ...f };
  }

  async due(now: Date): Promise<PromoFlyer[]> {
    return this.flyers.filter((f) => f.status === "sending" || (f.status === "scheduled" && f.sendAt.getTime() <= now.getTime())).sort((a, b) => a.sendAt.getTime() - b.sendAt.getTime()).map((f) => ({ ...f }));
  }

  async claim(id: string, now: Date, audience: number): Promise<boolean> {
    const f = this.flyers.find((x) => x.id === id && x.status === "scheduled");
    if (!f) return false;
    Object.assign(f, { status: "sending" as FlyerStatus, startedAt: now, audience, note: null });
    return true;
  }

  async finish(id: string, patch: { status: FlyerStatus; note: string | null; skipped: number; finishedAt: Date }): Promise<void> {
    const f = this.flyers.find((x) => x.id === id);
    if (f) Object.assign(f, patch);
  }

  async setNote(id: string, note: string | null): Promise<void> {
    const f = this.flyers.find((x) => x.id === id);
    if (f) f.note = note;
  }

  async subscriber(tenantId: string, waId: string): Promise<PromoSubscriber | null> {
    const s = this.subscribers.find((x) => x.tenantId === tenantId && x.waId === waId);
    return s ? { ...s } : null;
  }

  async subscribe(tenantId: string, input: { waId: string; name?: string | null; source: SubscriberSource; sourceNote?: string | null }, now: Date): Promise<boolean> {
    const s = this.subscribers.find((x) => x.tenantId === tenantId && x.waId === input.waId);
    if (s) {
      if (input.name) s.name = input.name;
      if (s.status === "subscribed") return false;
      Object.assign(s, { status: "subscribed", source: input.source, sourceNote: input.sourceNote ?? null, subscribedAt: now, stoppedAt: null });
      return true;
    }
    this.subscribers.push({ tenantId, waId: input.waId, name: input.name ?? null, status: "subscribed", source: input.source, sourceNote: input.sourceNote ?? null, subscribedAt: now, stoppedAt: null });
    return true;
  }

  async unsubscribe(tenantId: string, waId: string, now: Date): Promise<boolean> {
    const s = this.subscribers.find((x) => x.tenantId === tenantId && x.waId === waId && x.status === "subscribed");
    if (!s) return false;
    Object.assign(s, { status: "stopped", stoppedAt: now });
    return true;
  }

  private active(tenantId: string): PromoSubscriber[] {
    return this.subscribers.filter((x) => x.tenantId === tenantId && x.status === "subscribed").sort((a, b) => a.subscribedAt.getTime() - b.subscribedAt.getTime() || a.waId.localeCompare(b.waId));
  }

  async countSubscribers(tenantId: string): Promise<number> {
    return this.active(tenantId).length;
  }

  async listSubscribers(tenantId: string, opts: { q?: string; limit: number }): Promise<PromoSubscriber[]> {
    const q = (opts.q ?? "").trim().toLowerCase();
    return this.active(tenantId).reverse().filter((s) => !q || s.waId.includes(q.replace(/\D/g, "") || "\u0000") || (s.name ?? "").toLowerCase().includes(q)).slice(0, opts.limit).map((s) => ({ ...s }));
  }

  async pending(tenantId: string, flyerId: string, limit: number): Promise<PromoSubscriber[]> {
    const gone = new Set(this.sends.filter((s) => s.flyerId === flyerId).map((s) => s.waId));
    return this.active(tenantId).filter((s) => !gone.has(s.waId)).slice(0, limit).map((s) => ({ ...s }));
  }

  async countPending(tenantId: string, flyerId: string): Promise<number> {
    return (await this.pending(tenantId, flyerId, Number.MAX_SAFE_INTEGER)).length;
  }

  async recordSend(input: { tenantId: string; flyerId: string; waId: string; status: SendStatus; providerMessageId?: string; error?: string; at: Date }): Promise<void> {
    if (this.sends.some((s) => s.flyerId === input.flyerId && s.waId === input.waId)) return;
    const { at, ...rest } = input;
    this.sends.push({ ...rest, createdAt: at });
  }

  async countSends(tenantId: string, from: Date): Promise<number> {
    return this.sends.filter((s) => s.tenantId === tenantId && s.status !== "failed" && s.createdAt.getTime() >= from.getTime()).length;
  }

  async noteStatus(providerMessageId: string, status: SendStatus, error?: string): Promise<void> {
    const s = this.sends.find((x) => x.providerMessageId === providerMessageId);
    if (!s || s.status === "failed" || (status !== "failed" && RANK[status] <= RANK[s.status])) return;
    s.status = status;
    if (error) s.error = error;
  }

  async stats(tenantId: string, flyerIds: string[]): Promise<Map<string, FlyerStats>> {
    const out = new Map<string, FlyerStats>();
    for (const id of flyerIds) out.set(id, { sent: 0, delivered: 0, read: 0, failed: 0 });
    for (const s of this.sends) {
      const row = s.tenantId === tenantId ? out.get(s.flyerId) : undefined;
      if (!row) continue;
      if (s.status === "failed") row.failed += 1;
      else {
        row.sent += 1;
        if (s.status === "delivered" || s.status === "read") row.delivered += 1;
        if (s.status === "read") row.read += 1;
      }
    }
    return out;
  }
}

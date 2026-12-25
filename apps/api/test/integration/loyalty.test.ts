import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaLoyaltyRepository } from "../../src/adapters/prisma-loyalty";
import { DuplicateLoyaltyPhoneError } from "../../src/loyalty/types";

const prisma = new PrismaClient();
const repo = new PrismaLoyaltyRepository(prisma);
const suffix = Date.now().toString(36);
const shop = `loyalty-it-${suffix}`;
const other = `loyalty-it-other-${suffix}`;
const who = { byUserId: "u_salem", byName: "Salem", note: null };
const MINUTE = 60_000;

afterAll(async () => {
  await prisma.loyaltyEvent.deleteMany({ where: { tenantId: { in: [shop, other] } } });
  await prisma.loyaltyCard.deleteMany({ where: { tenantId: { in: [shop, other] } } });
  await prisma.loyaltyCounter.deleteMany({ where: { tenantId: { in: [shop, other] } } });
  await prisma.$disconnect();
});

/**
 * The stamp card on Postgres. The in-memory store runs one request at a time; the database does
 * not, so what matters here is what two taps or two workers arriving together actually do.
 */
describe("Stamp card, on Postgres", () => {
  it("numbers each shop's cards from 1001, and keeps one card per phone", async () => {
    const a = await repo.createCard(shop, { name: "Fatima", phone: "971501234567" });
    const b = await repo.createCard(shop, { name: "Ali", phone: null });
    const c = await repo.createCard(shop, { name: "No phone either", phone: null });
    expect([a.number, b.number, c.number]).toEqual(["1001", "1002", "1003"]);
    await expect(repo.createCard(shop, { name: "Fatima again", phone: "971501234567" })).rejects.toBeInstanceOf(DuplicateLoyaltyPhoneError);
    // Another shop's numbering is its own.
    expect((await repo.createCard(other, { name: "Elsewhere", phone: "971501234567" })).number).toBe("1001");
  });

  it("makes one card when two workers add the same phone at the same moment", async () => {
    const results = await Promise.allSettled(Array.from({ length: 4 }, (_, i) => repo.createCard(shop, { name: `Same ${i}`, phone: "971559990000" })));
    const made = results.filter((r) => r.status === "fulfilled");
    const refused = results.filter((r) => r.status === "rejected");
    expect(made).toHaveLength(1);
    expect(refused.every((r) => (r as PromiseRejectedResult).reason instanceof DuplicateLoyaltyPhoneError)).toBe(true);
    expect(await prisma.loyaltyCard.count({ where: { tenantId: shop, phone: "971559990000" } })).toBe(1);
  });

  it("gives one stamp when a worker taps five times at once", async () => {
    const card = await repo.createCard(shop, { name: "Tapper", phone: null });
    const now = new Date();
    const results = await Promise.all(Array.from({ length: 5 }, () => repo.addStamp(shop, card.id, { ...who, source: "counter", minGapMs: MINUTE, now })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok).every((r) => !r.ok && r.reason === "too_soon")).toBe(true);
    expect((await repo.getCard(shop, card.id))!.stamps).toBe(1);
    expect(await repo.history(shop, card.id, 50)).toHaveLength(1);
  });

  it("stamps again on a later visit, and keeps who did it", async () => {
    const card = await repo.createCard(shop, { name: "Regular", phone: null });
    const first = new Date("2026-12-01T09:00:00Z");
    expect((await repo.addStamp(shop, card.id, { ...who, source: "counter", minGapMs: MINUTE, now: first })).ok).toBe(true);
    expect(await repo.addStamp(shop, card.id, { ...who, source: "counter", minGapMs: MINUTE, now: new Date(first.getTime() + 30_000) })).toEqual({ ok: false, reason: "too_soon" });
    const later = await repo.addStamp(shop, card.id, { ...who, note: "next day", source: "counter", minGapMs: MINUTE, now: new Date(first.getTime() + 86_400_000) });
    expect(later).toMatchObject({ ok: true, card: { stamps: 2 } });
    const history = await repo.history(shop, card.id, 50);
    expect(history.map((e) => [e.kind, e.stampsAfter, e.byName, e.note])).toEqual([
      ["stamp", 2, "Salem", "next day"],
      ["stamp", 1, "Salem", null],
    ]);
  });

  it("gives an order one stamp at most, even from two places at once", async () => {
    const card = await repo.createCard(shop, { name: "Online", phone: null });
    const orderId = `order_${suffix}`;
    const now = new Date();
    const both = await Promise.all([
      repo.addStamp(shop, card.id, { ...who, source: "order", orderId, minGapMs: 0, now }),
      repo.addStamp(shop, card.id, { ...who, source: "order", orderId, minGapMs: 0, now }),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(await repo.addStamp(shop, card.id, { ...who, source: "order", orderId, minGapMs: 0, now })).toEqual({ ok: false, reason: "already_stamped_for_order" });
    expect((await repo.getCard(shop, card.id))!.stamps).toBe(1);
  });

  it("hands over one reward when two workers press it together on a full card", async () => {
    const card = await repo.createCard(shop, { name: "Full card", phone: null });
    for (let i = 0; i < 10; i += 1) await repo.addStamp(shop, card.id, { ...who, source: "counter", minGapMs: MINUTE, now: new Date(Date.UTC(2026, 10, 1 + i)) });
    const now = new Date();
    const both = await Promise.all([repo.redeem(shop, card.id, { ...who, needed: 10, now }), repo.redeem(shop, card.id, { ...who, needed: 10, now })]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.find((r) => !r.ok)).toEqual({ ok: false, reason: "not_enough" });
    expect(await repo.getCard(shop, card.id)).toMatchObject({ stamps: 0, rewardsUsed: 1 });
  });

  it("finds by number, phone and name, and only in its own shop", async () => {
    const card = await repo.createCard(shop, { name: "محمد الكعبي", phone: "971508887777" });
    expect((await repo.search(shop, { number: card.number, phone: [], text: null }, 20)).map((c) => c.id)).toContain(card.id);
    expect((await repo.search(shop, { number: null, phone: ["8887"], text: null }, 20)).map((c) => c.id)).toEqual([card.id]);
    expect((await repo.search(shop, { number: null, phone: [], text: "الكعبي" }, 20)).map((c) => c.id)).toEqual([card.id]);
    expect((await repo.search(other, { number: null, phone: ["8887"], text: null }, 20))).toEqual([]);
    expect(await repo.getCard(other, card.id)).toBeNull();
    expect(await repo.addStamp(other, card.id, { ...who, source: "counter", minGapMs: MINUTE, now: new Date() })).toEqual({ ok: false, reason: "not_found" });
  });

  it("refuses to move a phone onto a second card", async () => {
    const a = await repo.createCard(shop, { name: "A", phone: "971501110000" });
    const b = await repo.createCard(shop, { name: "B", phone: null });
    await expect(repo.updateCard(shop, b.id, { phone: a.phone })).rejects.toBeInstanceOf(DuplicateLoyaltyPhoneError);
    expect(await repo.updateCard(shop, b.id, { name: "B renamed", phone: "971501110001" })).toMatchObject({ name: "B renamed", phone: "971501110001" });
  });
});

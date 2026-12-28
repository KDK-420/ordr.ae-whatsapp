import { FakeSender } from "@ordr/whatsapp";
import { describe, expect, it } from "vitest";
import { InMemoryTenantRepository } from "../adapters/memory";
import { InMemoryPromoRepository } from "../adapters/memory-promo";
import { FakeNumberSetupApi } from "../adapters/number-setup";
import { FakeTemplateApi, InMemoryTemplateRepository } from "../adapters/templates";
import { seedTenantFromConfig } from "../app.module";
import { loadConfig } from "../config";
import { TemplateService } from "../templates/template.service";
import { PromoError, PromoService } from "./promo.service";
import { promoSettings, readOfferWord, STOP_PAYLOAD } from "./types";

const NOW = new Date("2027-01-14T10:00:00Z"); // Thursday 14:00 in Dubai
const IMAGE = "http://localhost:3001/v1/media/abc123";

async function setup(opts: { limit?: number; approve?: boolean } = {}) {
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory" });
  const seed = seedTenantFromConfig(config);
  const tenants = new InMemoryTenantRepository([seed]);
  const tenantId = seed.tenant.id;
  if (opts.limit !== 0) await tenants.updateSettings(tenantId, { promo: { monthlyLimit: opts.limit ?? 1000 } });
  const api = new FakeTemplateApi();
  const uploads = new FakeNumberSetupApi();
  const templates = new TemplateService(new InMemoryTemplateRepository(), api, tenants, undefined, uploads);
  if (opts.approve !== false) await templates.submitDefaults(tenantId, ["en", "ar"]);
  const repo = new InMemoryPromoRepository();
  const sender = new FakeSender();
  const promo = new PromoService(repo, tenants, sender, templates, config);
  const tenant = (await tenants.findById(tenantId))!;
  return { promo, repo, sender, tenants, templates, api, uploads, tenantId, tenant };
}

const flyer = (over: Partial<{ headline: string; imageUrl: string; date: string; time: string; repeatWeekly: boolean }> = {}) => ({ headline: "Mango box AED 25, bananas AED 4 a kilo", imageUrl: IMAGE, date: "2027-01-14", time: "18:00", repeatWeekly: false, ...over });
const AT_SIX = new Date("2027-01-14T14:01:00Z");

describe("the words a customer sends about offers", () => {
  it("reads only a whole message, in English or Arabic", () => {
    expect(readOfferWord("OFFERS")).toBe("join");
    expect(readOfferWord(" offers. ")).toBe("join");
    expect(readOfferWord("عروض")).toBe("join");
    expect(readOfferWord("Stop")).toBe("stop");
    expect(readOfferWord("إيقاف")).toBe("stop");
    expect(readOfferWord("stop sending me the wrong mangoes")).toBeNull();
    expect(readOfferWord("do you have offers on rice?")).toBeNull();
    expect(readOfferWord("")).toBeNull();
  });

  it("keeps the add-on off until the platform gives an allowance", () => {
    expect(promoSettings({})).toEqual({ monthlyLimit: 0 });
    expect(promoSettings({ promo: { monthlyLimit: "2000" } })).toEqual({ monthlyLimit: 2000 });
    expect(promoSettings({ promo: { monthlyLimit: -5 } })).toEqual({ monthlyLimit: 0 });
  });
});

describe("the offers message at Meta", () => {
  it("is sent for review only for a shop with the add-on, with an example picture and a stop button", async () => {
    const off = await setup({ limit: 0 });
    expect(off.api.created.some((c) => c.definition.name === "ordr_weekly_offers")).toBe(false);

    const on = await setup();
    const made = on.api.created.filter((c) => c.definition.name === "ordr_weekly_offers");
    expect(made.map((c) => c.definition.language)).toEqual(["en", "ar"]);
    expect(made[0]!.definition).toMatchObject({ category: "MARKETING", buttons: ["Stop offers"] });
    expect(made[0]!.definition.headerImageHandle).toBeTruthy();
    expect(on.uploads.uploads).toHaveLength(2);
  });
});

describe("joining and stopping", () => {
  it("adds a customer who sends OFFERS, answers in their language, and stops on STOP", async () => {
    const { promo, repo, tenant, tenantId } = await setup();
    const joined = await promo.handleInbound({ tenant, from: "971501111111", name: "Sara", content: { kind: "text", text: "عروض" } }, NOW);
    expect(JSON.stringify(joined)).toContain("ستصلك عروض");
    expect(await repo.countSubscribers(tenantId)).toBe(1);
    expect(JSON.stringify(await promo.handleInbound({ tenant, from: "971501111111", content: { kind: "text", text: "offers" } }, NOW))).toContain("already receiving");

    const stopped = await promo.handleInbound({ tenant, from: "971501111111", content: { kind: "text", text: "STOP" } }, NOW);
    expect(JSON.stringify(stopped)).toContain("will not receive offers");
    expect(await repo.countSubscribers(tenantId)).toBe(0);
  });

  it("leaves ordinary chat alone, and a 'stop' from someone who never joined", async () => {
    const { promo, tenant } = await setup();
    expect(await promo.handleInbound({ tenant, from: "971502222222", content: { kind: "text", text: "2 kg tomatoes please" } }, NOW)).toBeNull();
    expect(await promo.handleInbound({ tenant, from: "971502222222", content: { kind: "text", text: "stop" } }, NOW)).toBeNull();
  });

  it("always answers the stop button under a flyer", async () => {
    const { promo, repo, tenant, tenantId } = await setup();
    await repo.subscribe(tenantId, { waId: "971503333333", source: "website" }, NOW);
    expect(await promo.handleInbound({ tenant, from: "971503333333", content: { kind: "button", id: STOP_PAYLOAD, text: "Stop offers" } }, NOW)).toHaveLength(1);
    expect(await repo.countSubscribers(tenantId)).toBe(0);
  });

  it("does not sign anybody up for a shop without the add-on", async () => {
    const { promo, repo, tenant, tenantId } = await setup({ limit: 0 });
    expect(await promo.handleInbound({ tenant, from: "971504444444", content: { kind: "text", text: "offers" } }, NOW)).toBeNull();
    expect(await promo.websiteOptIn(tenant, "0504444444", "Omar", NOW)).toBe(false);
    expect(await repo.countSubscribers(tenantId)).toBe(0);
  });

  it("takes the tick at the online checkout, and a number the shop adds, in WhatsApp's form", async () => {
    const { promo, repo, tenant, tenantId } = await setup();
    expect(await promo.websiteOptIn(tenant, "050 444 4444", "Omar", NOW)).toBe(true);
    expect(await promo.addSubscriber(tenantId, { name: "Owner" }, { phone: "+971 50 555 5555", name: "Lina" }, NOW)).toEqual({ added: true, waId: "971505555555" });
    expect((await promo.subscribers(tenantId)).subscribers.map((s) => [s.waId, s.source, s.sourceNote])).toEqual(expect.arrayContaining([["971504444444", "website", null], ["971505555555", "staff", "Owner"]]));
    await promo.removeSubscriber(tenantId, "971505555555", NOW);
    expect(await repo.countSubscribers(tenantId)).toBe(1);
    await expect(promo.addSubscriber(tenantId, { name: "Owner" }, { phone: "12" }, NOW)).rejects.toBeInstanceOf(PromoError);
  });
});

describe("scheduling a flyer", () => {
  it("reads the day and time on the shop's clock and refuses the past, a foreign picture and an empty line", async () => {
    const { promo, tenantId } = await setup();
    const made = await promo.createFlyer(tenantId, { name: "Owner" }, flyer({ headline: "  Mango box\nAED 25  " }), NOW);
    expect(made).toMatchObject({ sendAt: "2027-01-14T14:00:00.000Z", date: "2027-01-14", time: "18:00", status: "scheduled", headline: "Mango box AED 25" });
    await expect(promo.createFlyer(tenantId, { name: "Owner" }, flyer({ time: "09:00" }), NOW)).rejects.toThrow(/already passed/);
    await expect(promo.createFlyer(tenantId, { name: "Owner" }, flyer({ imageUrl: "https://example.com/x.jpg" }), NOW)).rejects.toThrow(/upload/);
    await expect(promo.createFlyer(tenantId, { name: "Owner" }, flyer({ headline: "   " }), NOW)).rejects.toThrow(/write a line/);
  });

  it("refuses a shop without the add-on", async () => {
    const { promo, tenantId } = await setup({ limit: 0 });
    await expect(promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW)).rejects.toMatchObject({ code: "off" });
  });

  it("lets a waiting flyer be changed or cancelled, and not one that has gone", async () => {
    const { promo, repo, tenantId } = await setup();
    await repo.subscribe(tenantId, { waId: "971501111111", source: "whatsapp" }, NOW);
    const made = await promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW);
    expect(await promo.editFlyer(tenantId, made.id, { time: "19:30" }, NOW)).toMatchObject({ time: "19:30", sendAt: "2027-01-14T15:30:00.000Z" });
    await promo.tick(new Date("2027-01-14T15:31:00Z"));
    await expect(promo.editFlyer(tenantId, made.id, { headline: "Too late" }, NOW)).rejects.toMatchObject({ code: "conflict" });
    await expect(promo.cancelFlyer(tenantId, made.id)).rejects.toMatchObject({ code: "conflict" });

    const second = await promo.createFlyer(tenantId, { name: "Owner" }, flyer({ date: "2027-01-21" }), NOW);
    expect(await promo.cancelFlyer(tenantId, second.id)).toMatchObject({ status: "cancelled" });
  });
});

describe("sending", () => {
  it("sends nothing before the time, then once to each customer who agreed, with the picture and the stop button", async () => {
    const { promo, repo, sender, tenantId } = await setup();
    for (const n of ["971501111111", "971502222222", "971503333333"]) await repo.subscribe(tenantId, { waId: n, source: "whatsapp" }, NOW);
    await repo.unsubscribe(tenantId, "971503333333", NOW);
    await promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW);

    expect(await promo.tick(NOW)).toEqual({ flyers: 0, sent: 0 });
    expect(await promo.tick(AT_SIX)).toEqual({ flyers: 1, sent: 2 });
    expect(sender.sent.map((s) => s.target.to).sort()).toEqual(["971501111111", "971502222222"]);
    const message = sender.sent[0]!.message as { type: string; template: { name: string; components: Array<Record<string, unknown>> } };
    expect(message.template.name).toBe("ordr_weekly_offers");
    expect(message.template.components[0]).toEqual({ type: "header", parameters: [{ type: "image", image: { link: IMAGE } }] });
    expect(JSON.stringify(message.template.components)).toContain("Mango box AED 25");
    expect(JSON.stringify(message.template.components)).toContain(STOP_PAYLOAD);

    // Another round sends nothing more.
    expect(await promo.tick(new Date(AT_SIX.getTime() + 60_000))).toEqual({ flyers: 0, sent: 0 });
    const o = await promo.overview(tenantId, AT_SIX);
    expect(o.flyers[0]).toMatchObject({ status: "sent", audience: 2, sent: 2, skipped: 0 });
    expect(o).toMatchObject({ usedThisMonth: 2, monthlyLimit: 1000, subscribers: 2 });
  });

  it("stops at the month's allowance and says how many were left out", async () => {
    const { promo, repo, sender, tenantId } = await setup({ limit: 3 });
    for (let i = 0; i < 5; i++) await repo.subscribe(tenantId, { waId: `97150000000${i}`, source: "whatsapp" }, new Date(NOW.getTime() + i));
    await promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW);
    expect(await promo.tick(AT_SIX)).toEqual({ flyers: 1, sent: 3 });
    expect(sender.sent).toHaveLength(3);
    const o = await promo.overview(tenantId, AT_SIX);
    expect(o.flyers[0]).toMatchObject({ status: "sent", sent: 3, skipped: 2 });
    expect(o.flyers[0]!.note).toContain("2 customers did not get it");
    // The allowance is the calendar month's: February starts again from nothing.
    expect((await promo.overview(tenantId, new Date("2027-02-01T10:00:00Z"))).usedThisMonth).toBe(0);
  });

  it("waits for Meta's approval, and gives up a day after the time", async () => {
    const { promo, repo, sender, templates, api, tenantId } = await setup({ approve: false });
    api.statusForNew = "PENDING";
    await templates.submitDefaults(tenantId, ["en"]);
    await repo.subscribe(tenantId, { waId: "971501111111", source: "whatsapp" }, NOW);
    await promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW);
    await promo.tick(AT_SIX);
    expect(sender.sent).toHaveLength(0);
    expect((await promo.overview(tenantId, AT_SIX)).flyers[0]).toMatchObject({ status: "scheduled", note: "WhatsApp has not approved the offers message yet." });
    expect((await promo.overview(tenantId, AT_SIX)).template).toMatchObject({ status: "pending" });

    await promo.tick(new Date("2027-01-15T14:02:00Z"));
    expect((await promo.overview(tenantId, AT_SIX)).flyers[0]).toMatchObject({ status: "failed" });
    expect(sender.sent).toHaveLength(0);
  });

  it("makes next week's copy of a flyer that repeats, and none of one that was cancelled", async () => {
    const { promo, repo, tenantId } = await setup();
    await repo.subscribe(tenantId, { waId: "971501111111", source: "whatsapp" }, NOW);
    await promo.createFlyer(tenantId, { name: "Owner" }, flyer({ repeatWeekly: true }), NOW);
    await promo.tick(AT_SIX);
    const flyers = (await promo.overview(tenantId, AT_SIX)).flyers;
    expect(flyers.map((f) => [f.status, f.sendAt])).toEqual([["scheduled", "2027-01-21T14:00:00.000Z"], ["sent", "2027-01-14T14:00:00.000Z"]]);
    await promo.cancelFlyer(tenantId, flyers[0]!.id);
    await promo.tick(new Date("2027-01-21T14:01:00Z"));
    expect((await promo.overview(tenantId, AT_SIX)).flyers).toHaveLength(2);
  });

  it("keeps the customers on the list when WhatsApp refuses everything, and gives up after three rounds", async () => {
    const { promo, repo, sender, tenantId } = await setup();
    await repo.subscribe(tenantId, { waId: "971501111111", source: "whatsapp" }, NOW);
    await promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW);
    sender.send = async () => {
      throw new Error("(#190) token expired");
    };
    await promo.tick(AT_SIX);
    expect(await repo.countPending(tenantId, (await promo.overview(tenantId, AT_SIX)).flyers[0]!.id)).toBe(1);
    expect((await promo.overview(tenantId, AT_SIX)).flyers[0]).toMatchObject({ status: "sending" });
    await promo.tick(AT_SIX);
    await promo.tick(AT_SIX);
    const f = (await promo.overview(tenantId, AT_SIX)).flyers[0]!;
    expect(f).toMatchObject({ status: "failed", sent: 0, skipped: 1 });
    expect(f.note).toContain("token expired");
  });

  it("frees the allowance for a flyer Meta later reports as not delivered", async () => {
    const { promo, repo, sender, tenantId } = await setup();
    await repo.subscribe(tenantId, { waId: "971501111111", source: "whatsapp" }, NOW);
    await repo.subscribe(tenantId, { waId: "971502222222", source: "whatsapp" }, NOW);
    await promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW);
    await promo.tick(AT_SIX);
    await promo.noteStatus(sender.sent[0]!.providerMessageId, "read");
    await promo.noteStatus(sender.sent[0]!.providerMessageId, "delivered");
    await promo.noteStatus(sender.sent[1]!.providerMessageId, "failed");
    const o = await promo.overview(tenantId, AT_SIX);
    expect(o.flyers[0]).toMatchObject({ sent: 1, delivered: 1, read: 1, failed: 1 });
    expect(o.usedThisMonth).toBe(1);
  });

  it("sends the owner a test only once the message is approved", async () => {
    const { promo, sender, tenantId } = await setup();
    const made = await promo.createFlyer(tenantId, { name: "Owner" }, flyer(), NOW);
    expect(await promo.sendTest(tenantId, made.id, "050 111 1111")).toEqual({ to: "971501111111" });
    expect(sender.sent).toHaveLength(1);
  });
});

import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { ClassService } from "../src/classes/class.service";
import { loadConfig } from "../src/config";
import { SchedulingService } from "../src/scheduling/scheduling.service";
import { AvailabilityService, type PublicAvailability } from "../src/site/availability.service";

/** Monday 7 December 2026, 08:00 in Dubai. */
const NOW = new Date("2026-12-07T04:00:00.000Z");
const TENANT = "tenant_seed";

describe("public availability for a business's own website", () => {
  let app: INestApplication;
  let tenants: InMemoryTenantRepository;
  let classes: ClassService;
  const boot = async (blueprint: string, name: string) => {
    const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_DISPLAY_PHONE: "+971 50 123 4567", SEED_BLUEPRINT_ID: blueprint, SEED_TENANT_NAME: name, SEED_TENANT_SLUG: name.toLowerCase().replace(/ /g, "-") });
    tenants = new InMemoryTenantRepository([seedTenantFromConfig(config)]);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { sender: new FakeSender(), tenants, conversations: new InMemoryConversationRepository(), sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    classes = app.get(ClassService);
    classes.now = () => NOW;
    app.get(SchedulingService).now = () => NOW;
    const availability = app.get(AvailabilityService);
    availability.now = () => NOW;
    // The clock stands still in these tests, so a kept answer would never go stale.
    availability.cacheMs = 0;
  };
  const publish = () => tenants.updateSettings(TENANT, { site: { published: true } });
  const get = (path: string) => request(app.getHttpServer()).get(path);

  beforeEach(() => boot("academy", "Demo Academy"));
  afterEach(async () => {
    await app.close();
  });

  it("does not exist until the business publishes its page", async () => {
    await get("/v1/sites/demo-academy/availability").expect(404);
    await publish();
    await get("/v1/sites/demo-academy/availability").expect(200);
    await get("/v1/sites/nobody-here/availability").expect(404);
  });

  it("lists the class sessions of the week with places left and a WhatsApp link, readable from any website", async () => {
    await publish();
    const res = await get("/v1/sites/demo-academy/availability").expect(200);
    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.headers["cache-control"]).toBe("public, max-age=30");
    const body = res.body as PublicAvailability;
    expect(body).toMatchObject({ slug: "demo-academy", name: "Demo Academy", vertical: "academy", language: "en", timezone: "Asia/Dubai", from: "2026-12-07", to: "2026-12-13", whatsapp: "971501234567" });
    expect(body.classes.map((c) => [c.id, c.time, c.seatsLeft])).toEqual([
      ["cls_kids_mon@2026-12-07", "17:00", 12],
      ["cls_adult_mon@2026-12-07", "19:30", 14],
      ["cls_junior_tue@2026-12-08", "18:00", 10],
      ["cls_kids_wed@2026-12-09", "17:00", 12],
      ["cls_adult_wed@2026-12-09", "19:30", 14],
      ["cls_junior_thu@2026-12-10", "18:00", 10],
      ["cls_kids_sat@2026-12-12", "10:00", 12],
    ]);
    expect(body.classes[0]).toMatchObject({ classId: "cls_kids_foil", name: "Kids Foil Beginners", date: "2026-12-07", startAt: "2026-12-07T13:00:00.000Z", endAt: "2026-12-07T14:00:00.000Z", durationMinutes: 60, coach: "Coach Omar", price: "AED 90.00", priceMinor: 9000, currency: "AED", status: "available", waitlist: false, minAge: 7, maxAge: 11, level: "Beginner" });
    expect(decodeURIComponent(body.classes[0]!.bookUrl!)).toBe("https://wa.me/971501234567?text=Hi, I would like to book Kids Foil Beginners on Mon 7 Dec, 17:00.");
    // Nothing about who booked: no names, no numbers, no capacity or waiting-list length.
    expect(Object.keys(body.classes[0]!).sort()).toEqual(["bookUrl", "classId", "coach", "currency", "date", "description", "durationMinutes", "endAt", "id", "level", "maxAge", "minAge", "name", "price", "priceMinor", "seatsLeft", "startAt", "status", "time", "waitlist"]);
  });

  it("counts a place down when someone books, and marks a full session with its waiting list", async () => {
    await publish();
    const child = await classes.addParticipantByPhone(TENANT, { name: "Lina", birthYear: 2017, phone: "0501110002" });
    await classes.book({ tenantId: TENANT, scheduleId: "cls_kids_mon", date: "2026-12-07", participantId: child.id, customerId: child.customerId, source: "whatsapp" });
    const monday = async () => ((await get("/v1/sites/demo-academy/availability?days=1").expect(200)).body as PublicAvailability).classes.find((c) => c.id === "cls_kids_mon@2026-12-07")!;
    expect(await monday()).toMatchObject({ seatsLeft: 11, status: "available", waitlist: false });
    await classes.updateSchedule(TENANT, "cls_kids_mon", { capacity: 1 });
    expect(await monday()).toMatchObject({ seatsLeft: 0, status: "full", waitlist: true });
    // A session staff called off is not offered at all.
    await classes.cancelSession(TENANT, "cls_adult_mon", "2026-12-07");
    expect(((await get("/v1/sites/demo-academy/availability?days=1")).body as PublicAvailability).classes.map((c) => c.id)).toEqual(["cls_kids_mon@2026-12-07"]);
  });

  it("gives the free times of each lesson, without the hours the coaches are teaching a class", async () => {
    await publish();
    const body = (await get("/v1/sites/demo-academy/availability?days=2&service=svc_private_60").expect(200)).body as PublicAvailability;
    expect(body.services.map((s) => s.id)).toEqual(["svc_private_60"]);
    const lesson = body.services[0]!;
    expect(lesson).toMatchObject({ name: "Private lesson 60 min", durationMinutes: 60, price: "AED 320.00" });
    expect(lesson.days.map((d) => d.date)).toEqual(["2026-12-07", "2026-12-08"]);
    const monday = lesson.days[0]!.slots.map((s) => s.time);
    // Coaches work 14:00 to 21:00. Omar teaches 17:00 to 18:00 and Elena 19:30 to 20:45; one of them is free at every other hour.
    expect(monday[0]).toBe("14:00");
    expect(monday).toContain("17:00");
    expect(monday).toContain("20:00");
    expect(lesson.days[0]!.slots[0]).toEqual({ time: "14:00", startAt: "2026-12-07T10:00:00.000Z" });
    // All three lessons come back when none is named, the trial as "Free".
    const all = (await get("/v1/sites/demo-academy/availability?days=1").expect(200)).body as PublicAvailability;
    expect(all.services.map((s) => [s.name, s.price])).toEqual([["Trial session", "Free"], ["Private lesson 30 min", "AED 180.00"], ["Private lesson 60 min", "AED 320.00"]]);
    expect(decodeURIComponent(all.services[0]!.bookUrl!)).toBe("https://wa.me/971501234567?text=Hi, I would like to book Trial session.");
  });

  it("answers in Arabic, starts no earlier than today, and refuses a malformed question", async () => {
    await publish();
    const ar = (await get("/v1/sites/demo-academy/availability?lang=ar&days=1").expect(200)).body as PublicAvailability;
    expect(ar.language).toBe("ar");
    expect(ar.classes[0]).toMatchObject({ name: "الشيش للأطفال المبتدئين", coach: "المدرب عمر", time: "17:00" });
    expect(ar.services[0]!.price).toBe("مجاناً");
    const past = (await get("/v1/sites/demo-academy/availability?from=2026-01-01&days=3").expect(200)).body as PublicAvailability;
    expect(past).toMatchObject({ from: "2026-12-07", to: "2026-12-09" });
    const later = (await get("/v1/sites/demo-academy/availability?from=2026-12-14&days=7").expect(200)).body as PublicAvailability;
    expect(later.classes.map((c) => c.date)).toEqual(["2026-12-14", "2026-12-14", "2026-12-15", "2026-12-16", "2026-12-16", "2026-12-17", "2026-12-19"]);
    await get("/v1/sites/demo-academy/availability?from=tomorrow").expect(400);
    await get("/v1/sites/demo-academy/availability?days=0").expect(400);
    await get("/v1/sites/demo-academy/availability?days=15").expect(400);
  });

  it("keeps an answer for a moment, and slows a visitor who asks too often", async () => {
    await publish();
    const availability = app.get(AvailabilityService);
    let clock = NOW.getTime();
    availability.now = () => new Date(clock);
    availability.cacheMs = 20_000;
    const first = (await get("/v1/sites/demo-academy/availability?days=1")).body as PublicAvailability;
    const child = await classes.addParticipantByPhone(TENANT, { name: "Lina", birthYear: 2017, phone: "0501110002" });
    await classes.book({ tenantId: TENANT, scheduleId: "cls_kids_mon", date: "2026-12-07", participantId: child.id, customerId: child.customerId, source: "whatsapp" });
    clock += 10_000;
    expect(((await get("/v1/sites/demo-academy/availability?days=1")).body as PublicAvailability).classes[0]!.seatsLeft).toBe(first.classes[0]!.seatsLeft);
    clock += 15_000;
    expect(((await get("/v1/sites/demo-academy/availability?days=1")).body as PublicAvailability).classes[0]!.seatsLeft).toBe(11);
    const codes: number[] = [];
    for (let i = 0; i < 125; i++) codes.push((await get("/v1/sites/demo-academy/availability?days=1")).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThan(0);
    expect(codes[0]).toBe(200);
  });
});

describe("public availability for other business types", () => {
  let app: INestApplication;
  const boot = async (blueprint: string, name: string) => {
    const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "000000000000000", SEED_BLUEPRINT_ID: blueprint, SEED_TENANT_NAME: name, SEED_TENANT_SLUG: name.toLowerCase().replace(/ /g, "-") });
    const seed = seedTenantFromConfig(config);
    seed.tenant.settings = { ...seed.tenant.settings, site: { published: true } };
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { sender: new FakeSender(), tenants: new InMemoryTenantRepository([seed]), conversations: new InMemoryConversationRepository(), sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    app.get(SchedulingService).now = () => NOW;
    app.get(AvailabilityService).now = () => NOW;
  };
  afterEach(async () => {
    await app.close();
  });

  it("gives a salon its free appointment times and no classes", async () => {
    await boot("salon", "Glow Salon");
    const body = (await request(app.getHttpServer()).get("/v1/sites/glow-salon/availability?days=1").expect(200)).body as PublicAvailability;
    expect(body.classes).toEqual([]);
    expect(body.services.length).toBeGreaterThan(0);
    expect(body.services.every((s) => s.days.length === 1 && s.days[0]!.date === "2026-12-07")).toBe(true);
    expect(body.services.some((s) => s.days[0]!.slots.length > 0)).toBe(true);
    // This salon still has the placeholder number, so there is no chat link to offer.
    expect(body.whatsapp).toBeUndefined();
    expect(body.services[0]!.bookUrl).toBeUndefined();
  });

  it("gives a restaurant nothing to book by the hour", async () => {
    await boot("restaurant", "Demo Restaurant");
    const body = (await request(app.getHttpServer()).get("/v1/sites/demo-restaurant/availability").expect(200)).body as PublicAvailability;
    expect(body).toMatchObject({ classes: [], services: [] });
  });
});

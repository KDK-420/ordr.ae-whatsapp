import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository, InMemoryUserRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { hashPassword } from "../src/auth/password";
import { loadConfig } from "../src/config";
import { OrderService } from "../src/orders/order.service";

const OWNER = { email: "owner@academy.test", password: "very-secret-password" };
const COACH = { email: "coach@academy.test", password: "coach-password-123" };
const TENANT = "tenant_seed";

describe("the academy's home page", () => {
  let app: INestApplication;
  let conversations: InMemoryConversationRepository;
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: "academy", SEED_TENANT_NAME: "Demo Academy", SEED_TENANT_SLUG: "demo-academy", SEED_ADMIN_EMAIL: OWNER.email, SEED_ADMIN_PASSWORD: OWNER.password });
  const server = () => app.getHttpServer();
  const login = async (who: { email: string; password: string }) => ({ authorization: `Bearer ${((await request(server()).post("/merchant/auth/login").send(who).expect(200)).body.token as string)}` });
  const get = async (auth: { authorization: string }, path = "/merchant/home") => (await request(server()).get(path).set(auth).expect(200)).body;
  const post = (auth: { authorization: string }, path: string, body: unknown = {}) => request(server()).post(path).set(auth).send(body as object);
  const addChild = async (auth: { authorization: string }, name: string, phone: string): Promise<{ id: string; customerId: string }> => (await post(auth, "/merchant/classes/participants", { name, phone, birthYear: 2017 }).expect(201)).body;

  beforeEach(async () => {
    conversations = new InMemoryConversationRepository();
    const seed = seedTenantFromConfig(config);
    const users = new InMemoryUserRepository([
      { tenantId: TENANT, email: OWNER.email, name: "Owner", role: "owner", passwordHash: hashPassword(OWNER.password) },
      { tenantId: TENANT, email: COACH.email, name: "Coach", role: "staff", passwordHash: hashPassword(COACH.password) },
    ]);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { users, tenants: new InMemoryTenantRepository([seed]), conversations, sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });

  it("shows the owner the money, the next classes and what needs attention, in one call", async () => {
    const auth = await login(OWNER);
    const empty = await get(auth);
    expect(empty).toMatchObject({ currency: "AED", chatsWaiting: 0, passes: [], lessons: [], week: { attended: 0, noShows: 0, activePasses: 0, lessonsAhead: 0 } });
    expect(empty.money.months).toHaveLength(6);
    expect(empty.money.months.at(-1).month).toBe(empty.today.slice(0, 7));
    expect(empty.money.now).toEqual({ inMinor: 0, outMinor: 0, leftMinor: 0 });
    // A week of the academy's timetable: sessions are listed soonest first, none called off.
    expect(empty.classes.sessions.length).toBeGreaterThan(0);
    const starts = empty.classes.sessions.map((s: { startAt: string }) => s.startAt);
    expect([...starts].sort()).toEqual(starts);

    // Money out is what was paid, VAT included; money in is what came in. The same day counts in the day, week and month.
    await post(auth, "/merchant/money/expenses", { date: empty.today, category: "Rent", amountMinor: 10500, vatMinor: 500, vendor: "Landlord" }).expect(201);
    const child = await addChild(auth, "Adam", "0501110001");
    const sold = (await post(auth, "/merchant/classes/passes", { participantId: child.id, planId: "plan_10" }).expect(201)).body;
    const paid = (await post(auth, `/merchant/money/passes/${sold.id}/payments`, { method: "cash" }).expect(201)).body.paidMinor as number;
    expect(paid).toBeGreaterThan(0);
    for (const period of ["day", "week", "month"]) {
      const body = await get(auth, `/merchant/home?period=${period}`);
      expect(body.money.period).toBe(period);
      expect(body.money.now).toEqual({ inMinor: paid, outMinor: 10500, leftMinor: paid - 10500 });
      expect(body.money.months.at(-1)).toMatchObject({ month: empty.today.slice(0, 7), inMinor: paid, outMinor: 10500 });
    }
    const pass = (await post(auth, "/merchant/classes/passes", { participantId: child.id, sessions: 2, validDays: 30, name: "Trial pack" }).expect(201)).body;
    expect(pass.sessionsLeft).toBe(2);
    await request(server()).get("/merchant/home?period=year").set(auth).expect(400);

    // A pass with one session left needs the parent's attention; so does a child waiting for a place.
    const first = empty.classes.sessions[0] as { scheduleId: string; date: string };
    await request(server()).patch(`/merchant/classes/schedules/${first.scheduleId}`).set(auth).send({ capacity: 1 }).expect(200);
    await post(auth, "/merchant/classes/bookings", { scheduleId: first.scheduleId, date: first.date, participantId: child.id }).expect(201);
    const lina = await addChild(auth, "Lina", "0501110002");
    await post(auth, "/merchant/classes/bookings", { scheduleId: first.scheduleId, date: first.date, participantId: lina.id, joinWaitlist: true }).expect(201);
    const busy = await get(auth);
    expect(busy.passes).toEqual([expect.objectContaining({ name: "Trial pack", participantName: "Adam", reason: "last_session", sessionsLeft: 1 })]);
    expect(busy.week.activePasses).toBe(2);
    expect(busy.classes.waiting).toEqual([expect.objectContaining({ waiting: 1, seatsLeft: 0 })]);
    expect(busy.classes.sessions.find((s: { scheduleId: string; date: string }) => s.scheduleId === first.scheduleId && s.date === first.date)).toMatchObject({ booked: 1, waitlisted: 1 });
  });

  it("lists the trials and lessons coming up, and what customers still owe", async () => {
    const auth = await login(OWNER);
    const customer = await conversations.upsertCustomer(TENANT, "971501119999", "Noor");
    const offering = { id: "svc_trial", tenantId: TENANT, type: "service" as const, name: { en: "Trial session" }, priceMinor: 0, currency: "AED", sortOrder: 1, isActive: true, modifierGroups: [] };
    const startAt = new Date(Date.now() + 2 * 24 * 60 * 60_000);
    const order = await app.get(OrderService).placeBooking({ tenantId: TENANT, customerId: customer.id, offering, title: "Trial session", resourceId: "res_coach", startAt, durationMinutes: 45, fulfillmentType: "in_store", blockingStatuses: ["requested", "confirmed"] });
    const body = await get(auth);
    expect(body.lessons).toEqual([expect.objectContaining({ id: order.id, title: "Trial session", status: "confirmed", customerName: "Noor", scheduledAt: startAt.toISOString() })]);
    expect(body.week.lessonsAhead).toBe(1);

    // A pass that is sold but not paid for is owed.
    const child = await addChild(auth, "Adam", "0501110001");
    await post(auth, "/merchant/classes/passes", { participantId: child.id, planId: "plan_10" }).expect(201);
    const owed = (await get(auth)).money.owed;
    expect(owed.count).toBeGreaterThan(0);
    expect(owed.totalMinor).toBeGreaterThan(0);
    expect(owed.items[0]).toMatchObject({ customerName: expect.any(String) });
  });

  it("gives staff who are not owners the classes and the attention list, never the money", async () => {
    const owner = await login(OWNER);
    const child = await addChild(owner, "Adam", "0501110001");
    await post(owner, "/merchant/classes/passes", { participantId: child.id, planId: "plan_10" }).expect(201);
    const body = await get(await login(COACH));
    expect(body.money).toBeUndefined();
    expect(JSON.stringify(body)).not.toMatch(/owed|inMinor|outMinor/);
    expect(body.classes.sessions.length).toBeGreaterThan(0);
    await request(server()).get("/merchant/home").expect(401);
  });
});

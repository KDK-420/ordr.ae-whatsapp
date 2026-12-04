import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { ClassService, toWaId } from "../src/classes/class.service";
import { loadConfig } from "../src/config";
import type { CatalogRepository } from "../src/ports";
import { TOKENS } from "../src/tokens";

const EMAIL = "owner@academy.test";
const PASSWORD = "very-secret-password";
/** Monday 7 December 2026, 08:00 in Dubai. */
const NOW = new Date("2026-12-07T04:00:00.000Z");
const MONDAY = "2026-12-07";
const WEDNESDAY = "2026-12-09";
const TENANT = "tenant_seed";

/** The rules that only show under awkward timing: two things at once, a hidden class, a late promotion. */
describe("group classes: rules that hold when things overlap", () => {
  let app: INestApplication;
  let classes: ClassService;
  let auth: { authorization: string };
  let clock = NOW;
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: "academy", SEED_TENANT_NAME: "Demo Academy", SEED_TENANT_SLUG: "demo-academy", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
  const server = () => app.getHttpServer();
  const post = (path: string, body: unknown = {}) => request(server()).post(path).set(auth).send(body as object);
  const patch = (path: string, body: unknown) => request(server()).patch(path).set(auth).send(body as object).expect(200);
  const addChild = async (name: string, phone: string, birthYear = 2017): Promise<{ id: string; customerId: string }> => (await post("/merchant/classes/participants", { name, phone, birthYear }).expect(201)).body;
  const givePass = (participantId: string, sessions: number) => post("/merchant/classes/passes", { participantId, name: `${sessions} sessions`, sessions, validDays: 90 }).expect(201);
  const left = async (child: { id: string; customerId: string }) => (await classes.participantsOf(TENANT, child.customerId)).find((p) => p.id === child.id)!.passes[0]!.sessionsLeft;
  const book = (child: { id: string; customerId: string }, scheduleId: string, date: string, joinWaitlist = false) => classes.book({ tenantId: TENANT, scheduleId, date, participantId: child.id, customerId: child.customerId, source: "whatsapp", joinWaitlist });
  const seats = async (scheduleId: string, date = MONDAY) => (await classes.roster(TENANT, scheduleId, date)).seats.map((s) => [s.participant!.name, s.booking.status]);

  beforeEach(async () => {
    clock = NOW;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { sender: new FakeSender(), tenants: new InMemoryTenantRepository([seedTenantFromConfig(config)]), conversations: new InMemoryConversationRepository(), sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    classes = app.get(ClassService);
    classes.now = () => clock;
    const token = (await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string;
    auth = { authorization: `Bearer ${token}` };
  });
  afterEach(async () => {
    await app.close();
  });

  it("gives a session back once, however many cancellations arrive together", async () => {
    const adam = await addChild("Adam", "0501110001");
    await givePass(adam.id, 10);
    const monday = await book(adam, "cls_kids_mon", MONDAY);
    await book(adam, "cls_kids_wed", WEDNESDAY);
    expect(await left(adam)).toBe(8);

    // The parent taps cancel twice while staff call the whole session off.
    const results = await Promise.allSettled([
      classes.cancel({ tenantId: TENANT, bookingId: monday.booking.id, customerId: adam.customerId }),
      classes.cancel({ tenantId: TENANT, bookingId: monday.booking.id, customerId: adam.customerId }),
      classes.cancelSession(TENANT, "cls_kids_mon", MONDAY, "Hall closed"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled" && "sessionReturned" in r.value && r.value.sessionReturned).length + (results[2]!.status === "fulfilled" ? (results[2]!.value as { affected: number }).affected : 0)).toBe(1);
    expect(await left(adam)).toBe(9);
    // Calling the session off again finds nothing left to release.
    expect(await classes.cancelSession(TENANT, "cls_kids_mon", MONDAY)).toEqual({ affected: 0 });
    expect(await left(adam)).toBe(9);
  });

  it("keeps 'a pass is needed' true on the waiting list and when two bookings race for the last session", async () => {
    await patch("/merchant/classes/policy", { requirePass: true });
    await patch("/merchant/classes/schedules/cls_kids_mon", { capacity: 1 });
    const [adam, lina, yusuf] = [await addChild("Adam", "0501110001"), await addChild("Lina", "0501110002"), await addChild("Yusuf", "0501110003")];
    await givePass(adam.id, 5);
    await givePass(lina.id, 1);
    await givePass(yusuf.id, 5);
    const adamSeat = await book(adam, "cls_kids_mon", MONDAY);
    await book(lina, "cls_kids_mon", MONDAY, true);
    await book(yusuf, "cls_kids_mon", MONDAY, true);
    // Lina spends her only session on Wednesday while she waits for Monday.
    await book(lina, "cls_kids_wed", WEDNESDAY);
    expect(await left(lina)).toBe(0);

    const { promoted } = await classes.cancel({ tenantId: TENANT, bookingId: adamSeat.booking.id, customerId: adam.customerId });
    // Yusuf has a pass, so the place is his; Lina keeps her spot in the queue instead of sitting in class unpaid.
    expect(promoted).toMatchObject({ participantId: yusuf.id, status: "booked" });
    expect(await seats("cls_kids_mon")).toEqual([["Lina", "waitlisted"], ["Yusuf", "booked"]]);
    expect(await left(yusuf)).toBe(4);

    // One session left, two classes asked for in the same breath: one booking stands.
    const sara = await addChild("Sara", "0501110004");
    await givePass(sara.id, 1);
    const both = await Promise.allSettled([book(sara, "cls_kids_wed", WEDNESDAY), book(sara, "cls_kids_sat", "2026-12-12")]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((both.find((r) => r.status === "rejected") as PromiseRejectedResult).reason).toMatchObject({ code: "needs_pass" });
    expect(await left(sara)).toBe(0);
    expect((await classes.upcomingFor(TENANT, sara.customerId)).map((x) => x.booking.status)).toEqual(["booked"]);
  });

  it("lets someone who got a place from the waiting list at the last minute give it up without losing the session", async () => {
    await patch("/merchant/classes/schedules/cls_kids_mon", { capacity: 1 });
    const [adam, lina] = [await addChild("Adam", "0501110001"), await addChild("Lina", "0501110002")];
    await givePass(adam.id, 5);
    await givePass(lina.id, 5);
    const adamSeat = await book(adam, "cls_kids_mon", MONDAY);
    const linaSpot = await book(lina, "cls_kids_mon", MONDAY, true);

    // 16:30, half an hour before class and well inside the two hour cut-off.
    clock = new Date("2026-12-07T12:30:00.000Z");
    const late = await classes.cancel({ tenantId: TENANT, bookingId: adamSeat.booking.id, customerId: adam.customerId });
    expect(late).toMatchObject({ late: true, sessionReturned: false, promoted: { id: linaSpot.booking.id } });
    expect(await left(adam)).toBe(4);
    expect(await left(lina)).toBe(4);
    // Lina did not choose this timing: she can still say no and keep her session.
    clock = new Date("2026-12-07T12:40:00.000Z");
    expect(await classes.cancel({ tenantId: TENANT, bookingId: linaSpot.booking.id, customerId: lina.customerId })).toMatchObject({ late: false, sessionReturned: true });
    expect(await left(lina)).toBe(5);
  });

  it("keeps a class hidden from customers visible to staff, with its people, and closed to new customer bookings", async () => {
    const [adam, lina] = [await addChild("Adam", "0501110001"), await addChild("Lina", "0501110002")];
    await book(adam, "cls_kids_mon", MONDAY);
    await app.get<CatalogRepository>(TOKENS.CatalogRepository).updateOffering(TENANT, "cls_kids_foil", { isActive: false });

    expect((await classes.bookable(TENANT)).some((s) => s.program.id === "cls_kids_foil")).toBe(false);
    await expect(book(lina, "cls_kids_mon", MONDAY)).rejects.toMatchObject({ code: "unavailable", message: "that class is not open for booking" });
    // Staff still see the session and its roster, mark attendance and add a child.
    const week = (await request(server()).get(`/merchant/classes/sessions?from=${MONDAY}&to=${MONDAY}`).set(auth).expect(200)).body.sessions as Array<{ scheduleId: string; hidden: boolean; booked: number }>;
    expect(week.find((s) => s.scheduleId === "cls_kids_mon")).toMatchObject({ hidden: true, booked: 1 });
    await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: lina.id }).expect(201);
    expect(await seats("cls_kids_mon")).toEqual([["Adam", "booked"], ["Lina", "booked"]]);
  });

  it("offers only sessions that can then be booked", async () => {
    const adam = await addChild("Adam", "0501110001", 1990);
    const offered = await classes.bookable(TENANT);
    // Booking opens 14 days ahead to the minute: Monday 21st at 19:30 is still 11 hours too far at 08:00.
    expect(offered.map((s) => s.key)).not.toContain("cls_adult_mon@2026-12-21");
    expect(offered.map((s) => s.key)).toContain("cls_adult_wed@2026-12-16");
    for (const s of offered.filter((x) => x.program.id === "cls_adult_sabre")) await expect(book(adam, s.scheduleId, s.date)).resolves.toMatchObject({ booking: { status: "booked" } });
  });

  it("reads a parent's number the same way however staff type it", async () => {
    expect(["+971 50 111 0001", "00971501110001", "0501110001", "501110001", "971501110001", "+971 (0)50 111 0001"].map(toWaId)).toEqual(Array(6).fill("971501110001"));
    expect(toWaId("+44 7700 900123")).toBe("447700900123");
    const first = await addChild("Adam", "+971 50 111 0001");
    const second = await addChild("Lina", "501110001");
    expect(second.customerId).toBe(first.customerId);
  });

  it("shows a pass on the roster only when a session came off it", async () => {
    const adam = await addChild("Adam", "0501110001");
    await book(adam, "cls_kids_mon", MONDAY);
    await givePass(adam.id, 10);
    // Bought after booking: this place is still to be paid at the academy.
    expect((await classes.roster(TENANT, "cls_kids_mon", MONDAY)).seats[0]).toMatchObject({ pass: null });
    expect(await left(adam)).toBe(10);
  });
});

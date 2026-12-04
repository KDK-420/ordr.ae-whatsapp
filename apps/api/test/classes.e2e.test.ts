import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { ClassError, ClassService } from "../src/classes/class.service";
import { loadConfig } from "../src/config";
import { SchedulingService } from "../src/scheduling/scheduling.service";

const EMAIL = "owner@academy.test";
const PASSWORD = "very-secret-password";
/** Monday 7 December 2026, 08:00 in Dubai. */
const NOW = new Date("2026-12-07T04:00:00.000Z");
const MONDAY = "2026-12-07";
const TENANT = "tenant_seed";

describe("group classes", () => {
  let app: INestApplication;
  let sender: FakeSender;
  let conversations: InMemoryConversationRepository;
  let tenants: InMemoryTenantRepository;
  let classes: ClassService;
  let auth: { authorization: string };
  let clock = NOW;
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: "academy", SEED_TENANT_NAME: "Demo Academy", SEED_TENANT_SLUG: "demo-academy", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
  const server = () => app.getHttpServer();
  const post = (path: string, body: unknown = {}) => request(server()).post(path).set(auth).send(body as object);
  const addChild = async (name: string, phone: string, birthYear?: number): Promise<{ id: string; customerId: string }> => (await post("/merchant/classes/participants", { name, phone, birthYear }).expect(201)).body;
  const session = async (scheduleId: string, date = MONDAY) => (await request(server()).get(`/merchant/classes/sessions/${scheduleId}/${date}`).set(auth).expect(200)).body;

  beforeEach(async () => {
    clock = NOW;
    sender = new FakeSender();
    conversations = new InMemoryConversationRepository();
    tenants = new InMemoryTenantRepository([seedTenantFromConfig(config)]);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { sender, tenants, conversations, sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    classes = app.get(ClassService);
    classes.now = () => clock;
    app.get(SchedulingService).now = () => clock;
    const token = (await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string;
    auth = { authorization: `Bearer ${token}` };
  });
  afterEach(async () => {
    await app.close();
  });

  it("shows the timetable, and keeps class programs out of appointment booking", async () => {
    const t = (await request(server()).get("/merchant/classes").set(auth).expect(200)).body;
    expect(t.programs.map((p: { name: { en: string } }) => p.name.en)).toEqual(["Kids Foil Beginners", "Junior Épée", "Adult Sabre"]);
    expect(t.schedules).toHaveLength(7);
    expect(t.plans.map((p: { name: { en: string }; sessions: number | null }) => [p.name.en, p.sessions])).toEqual([["10 sessions", 10], ["Monthly unlimited", null], ["Term, twice a week", 24]]);
    expect(t.policy).toMatchObject({ requirePass: false, cancelCutoffMinutes: 120, waitlist: true, bookAheadDays: 14 });
    // Trials and private lessons are appointments; the three class programs are not.
    expect((await app.get(SchedulingService).services(TENANT)).map((s) => s.id)).toEqual(["svc_trial", "svc_private_30", "svc_private_60"]);

    const week = (await request(server()).get("/merchant/classes/sessions?from=2026-12-07&to=2026-12-13").set(auth).expect(200)).body.sessions;
    expect(week.map((s: { key: string }) => s.key)).toEqual(["cls_kids_mon@2026-12-07", "cls_adult_mon@2026-12-07", "cls_junior_tue@2026-12-08", "cls_kids_wed@2026-12-09", "cls_adult_wed@2026-12-09", "cls_junior_thu@2026-12-10", "cls_kids_sat@2026-12-12"]);
    expect(week[0]).toMatchObject({ startAt: "2026-12-07T13:00:00.000Z", capacity: 12, booked: 0, seatsLeft: 12, cancelled: false, coach: { name: { en: "Coach Omar" } }, minAge: 7, maxAge: 11 });
    await request(server()).get("/merchant/classes/sessions?from=2026-12-13&to=2026-12-07").set(auth).expect(400);
  });

  it("fills a class, puts the next child on the waiting list, and moves them up when a place frees", async () => {
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ capacity: 2 }).expect(200);
    const [adam, lina, yusuf] = [await addChild("Adam", "0501110001", 2017), await addChild("Lina", "0501110002", 2018), await addChild("Yusuf", "0501110003", 2016)];
    const seatA = (await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(201)).body;
    expect(seatA).toMatchObject({ booking: { status: "booked", source: "dashboard" }, session: { booked: 1, seatsLeft: 1 }, pass: null });
    await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: lina.id }).expect(201);
    // The same child twice is refused, and a full class says so.
    expect((await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(409)).body.message).toMatch(/already has a place/);
    expect((await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: yusuf.id }).expect(409)).body.message).toMatch(/full; the participant can join the waiting list/);
    const waiting = (await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: yusuf.id, joinWaitlist: true }).expect(201)).body;
    expect(waiting).toMatchObject({ booking: { status: "waitlisted" }, session: { booked: 2, waitlisted: 1, seatsLeft: 0 } });

    const cancelled = (await post(`/merchant/classes/bookings/${seatA.booking.id}/cancel`).expect(200)).body;
    expect(cancelled).toMatchObject({ booking: { status: "cancelled" }, promoted: { id: waiting.booking.id, status: "booked" } });
    const roster = await session("cls_kids_mon");
    expect(roster.session).toMatchObject({ booked: 2, waitlisted: 0 });
    expect(roster.seats.map((s: { participant: { name: string }; booking: { status: string }; customer: { phone: string } }) => [s.participant.name, s.booking.status, s.customer.phone])).toEqual([["Lina", "booked", "971501110002"], ["Yusuf", "booked", "971501110003"]]);
  });

  it("takes sessions from a pass, gives one back on an early cancel and keeps it on a late one", async () => {
    const adam = await addChild("Adam", "0501110001", 2017);
    const pass = (await post("/merchant/classes/passes", { participantId: adam.id, sessions: 2, validDays: 30, name: "Trial pack" }).expect(201)).body;
    expect(pass).toMatchObject({ name: "Trial pack", sessionsTotal: 2, sessionsLeft: 2, usable: true, validFrom: "2026-12-07", validUntil: "2027-01-05" });
    const book = (scheduleId: string, date: string) => classes.book({ tenantId: TENANT, customerId: adam.customerId, participantId: adam.id, scheduleId, date, source: "whatsapp" });

    const mon = await book("cls_kids_mon", MONDAY);
    expect(mon).toMatchObject({ booking: { status: "booked", passId: pass.id }, pass: { sessionsLeft: 1 } });
    const wed = await book("cls_kids_wed", "2026-12-09");
    expect(wed.pass).toMatchObject({ sessionsLeft: 0, usable: false });
    // The pass is used up: the next place is paid at the venue, because this academy does not insist on a pass.
    const sat = await book("cls_kids_sat", "2026-12-12");
    expect(sat).toMatchObject({ booking: { status: "booked" }, pass: null });
    expect(sat.booking.passId).toBeUndefined();

    // Wednesday is days away: the session goes back on the pass.
    expect(await classes.cancel({ tenantId: TENANT, bookingId: wed.booking.id, customerId: adam.customerId })).toMatchObject({ sessionReturned: true, late: false });
    // Monday 16:00, one hour before class: the place is released but the session is spent.
    clock = new Date("2026-12-07T12:00:00.000Z");
    expect(await classes.cancel({ tenantId: TENANT, bookingId: mon.booking.id, customerId: adam.customerId })).toMatchObject({ sessionReturned: false, late: true, booking: { status: "cancelled" } });
    const mine = await classes.participantsOf(TENANT, adam.customerId);
    expect(mine[0]!.passes[0]).toMatchObject({ sessionsUsed: 1, sessionsLeft: 1 });
    // Someone else's place cannot be cancelled.
    await expect(classes.cancel({ tenantId: TENANT, bookingId: sat.booking.id, customerId: "someone-else" })).rejects.toMatchObject({ code: "not_found" });
  });

  it("holds customers to the age limits, the booking window and the pass rule; staff may waive the first two", async () => {
    const teen = await addChild("Omar", "0501110004", 2012);
    const asCustomer = (scheduleId: string, date: string, participantId = teen.id, customerId = teen.customerId) => classes.book({ tenantId: TENANT, customerId, participantId, scheduleId, date, source: "whatsapp" });
    await expect(asCustomer("cls_kids_mon", MONDAY)).rejects.toMatchObject({ code: "not_eligible", message: "this class is for ages up to 11" });
    await expect(asCustomer("cls_adult_mon", MONDAY)).rejects.toMatchObject({ code: "not_eligible", message: "this class is for ages 18 and up" });
    await expect(asCustomer("cls_junior_tue", "2026-12-29")).rejects.toMatchObject({ code: "not_allowed" });
    await expect(asCustomer("cls_junior_tue", MONDAY)).rejects.toMatchObject({ code: "unavailable" });
    await expect(asCustomer("cls_junior_tue", "2026-12-08", teen.id, "another-parent")).rejects.toBeInstanceOf(ClassError);
    expect((await asCustomer("cls_junior_tue", "2026-12-08")).booking.status).toBe("booked");
    // Staff place the same teenager in the adult class, three weeks out.
    await post("/merchant/classes/bookings", { scheduleId: "cls_adult_mon", date: "2026-12-28", participantId: teen.id }).expect(201);

    // An academy that sells by pass only: a customer without one is told, staff can still place them.
    await tenants.updateSettings(TENANT, { classes: { requirePass: true, bookAheadDays: 30 } });
    await expect(asCustomer("cls_junior_thu", "2026-12-10")).rejects.toMatchObject({ code: "needs_pass" });
    await post("/merchant/classes/passes", { participantId: teen.id, planId: "plan_month" }).expect(201);
    expect(await asCustomer("cls_junior_thu", "2026-12-10")).toMatchObject({ booking: { status: "booked" }, pass: { name: "Monthly unlimited", sessionsLeft: null, usable: true } });
    // The longer booking window now lets them book the 29th.
    expect((await asCustomer("cls_junior_tue", "2026-12-29")).booking.status).toBe("booked");
  });

  it("calls a session off: places are released, sessions go back, parents in the 24 hour window are told", async () => {
    const adam = await addChild("Adam", "0501110001", 2017);
    const lina = await addChild("Lina", "0501110002", 2018);
    const pass = (await post("/merchant/classes/passes", { participantId: adam.id, planId: "plan_10" }).expect(201)).body;
    expect(pass).toMatchObject({ name: "10 sessions", sessionsTotal: 10, pricePaidMinor: 80000 });
    // Adam's parent wrote an hour ago, so a plain message may be sent; Lina's parent never wrote.
    const parent = await conversations.upsertCustomer(TENANT, "971501110001", "Sara");
    const thread = await conversations.getOrCreateOpenConversation(TENANT, parent.id, (await tenants.findContextById(TENANT))!.channel.id);
    await conversations.touchInbound(thread.id, new Date(Date.now() - 60 * 60_000));
    await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(201);
    await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: lina.id }).expect(201);
    expect((await classes.participantsOf(TENANT, adam.customerId))[0]!.passes[0]!.sessionsLeft).toBe(9);

    expect((await post(`/merchant/classes/sessions/cls_kids_mon/${MONDAY}/cancel`, { note: "Coach is unwell" }).expect(200)).body).toEqual({ affected: 2 });
    expect((await classes.participantsOf(TENANT, adam.customerId))[0]!.passes[0]!.sessionsLeft).toBe(10);
    const week = (await request(server()).get(`/merchant/classes/sessions?from=${MONDAY}&to=${MONDAY}`).set(auth).expect(200)).body.sessions;
    expect(week.find((s: { scheduleId: string }) => s.scheduleId === "cls_kids_mon")).toMatchObject({ cancelled: true, note: "Coach is unwell", booked: 0 });
    expect((await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(409)).body.message).toMatch(/cancelled/);
    expect(sender.sent.map((m) => [m.target.to, m.message.type === "text" ? m.message.text.body : m.message.type])).toEqual([["971501110001", "Kids Foil Beginners on Mon 7 Dec, 17:00 is cancelled, so Adam's place is released. Reason: Coach is unwell"]]);
    await post(`/merchant/classes/sessions/cls_kids_mon/2026-12-08/cancel`).expect(404);
  });

  it("marks attendance, and frees a coach's private-lesson times only when their class is off", async () => {
    const adam = await addChild("Adam", "0501110001", 2017);
    const seat = (await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(201)).body.booking;
    expect((await post(`/merchant/classes/bookings/${seat.id}/attendance`, { status: "attended" }).expect(200)).body.status).toBe("attended");
    expect((await session("cls_kids_mon")).session.booked).toBe(1);
    await post(`/merchant/classes/bookings/${seat.id}/attendance`, { status: "late" }).expect(400);

    const times = async () => (await app.get(SchedulingService).slots(TENANT, "svc_private_60", "res_coach_omar", MONDAY)).map((s) => s.startAt.toISOString().slice(11, 16));
    // Coach Omar teaches Kids Foil 17:00 to 18:00 Dubai (13:00 to 14:00 UTC): no hour-long lesson may overlap it.
    expect(await times()).toEqual(["10:00", "10:30", "11:00", "11:30", "12:00", "14:00", "14:30", "15:00", "15:30", "16:00"]);
    await post(`/merchant/classes/sessions/cls_kids_mon/${MONDAY}/cancel`).expect(200);
    expect(await times()).toContain("13:00");
  });

  it("is not there for other kinds of business, and timetable changes are for owners", async () => {
    const staff = (await post("/merchant/users", { email: "coach@academy.test", name: "Coach", role: "staff" }).expect(201)).body;
    const token = (await request(server()).post("/merchant/auth/login").send({ email: "coach@academy.test", password: staff.temporaryPassword }).expect(200)).body.token as string;
    const coach = { authorization: `Bearer ${token}` };
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(coach).send({ capacity: 3 }).expect(403);
    await request(server()).get("/merchant/classes").set(coach).expect(200);
    await request(server()).post("/merchant/classes/schedules").set(auth).send({ offeringId: "svc_trial", weekday: 0, startTime: "10:00", durationMinutes: 60, capacity: 5 }).expect(400);
    const made = (await request(server()).post("/merchant/classes/schedules").set(auth).send({ offeringId: "cls_adult_sabre", resourceId: "res_coach_omar", weekday: 0, startTime: "10:00", durationMinutes: 60, capacity: 8, minAge: 18 }).expect(201)).body;
    expect(made).toMatchObject({ weekday: 0, capacity: 8, isActive: true });
  });
});

import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender, fixtures, parseWebhook } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { ClassError, ClassService } from "../src/classes/class.service";
import { loadConfig } from "../src/config";
import { ConversationService } from "../src/conversation/conversation.service";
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

    // Clearing a detail: no coach and no upper age on Saturday's class; the rest is untouched.
    const cleared = (await request(server()).patch("/merchant/classes/schedules/cls_kids_sat").set(auth).send({ resourceId: null, maxAge: null, capacity: 16 }).expect(200)).body;
    expect(cleared).toMatchObject({ capacity: 16, minAge: 7, level: "Beginner" });
    expect(cleared.resourceId ?? null).toBeNull();
    expect(cleared.maxAge ?? null).toBeNull();
    await request(server()).patch("/merchant/classes/schedules/cls_kids_sat").set(auth).send({ minAge: 12, maxAge: 9 }).expect(400);

    // The owner changes the booking rules; what was not sent stays as it was.
    const policy = (await request(server()).patch("/merchant/classes/policy").set(auth).send({ requirePass: true, cancelCutoffMinutes: 240 }).expect(200)).body;
    expect(policy).toMatchObject({ requirePass: true, cancelCutoffMinutes: 240, waitlist: true, bookAheadDays: 14 });
    await request(server()).patch("/merchant/classes/policy").set(auth).send({ bookAheadDays: 0 }).expect(400);
    expect((await request(server()).get("/merchant/classes").set(auth)).body.policy.cancelCutoffMinutes).toBe(240);
  });

  it("moves the waiting list up, first come first, when the class is made bigger", async () => {
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ capacity: 1 }).expect(200);
    const [adam, lina, yusuf, sara] = [await addChild("Adam", "0501110001", 2017), await addChild("Lina", "0501110002", 2018), await addChild("Yusuf", "0501110003", 2016), await addChild("Sara", "0501110004", 2017)];
    await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(201);
    for (const child of [lina, yusuf, sara]) await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: child.id, joinWaitlist: true }).expect(201);
    expect((await session("cls_kids_mon")).session).toMatchObject({ booked: 1, waitlisted: 3 });

    // Two more places: Lina and Yusuf, who asked first, get them. Sara keeps waiting.
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ capacity: 3 }).expect(200);
    const roster = await session("cls_kids_mon");
    expect(roster.session).toMatchObject({ booked: 3, waitlisted: 1, seatsLeft: 0 });
    expect(roster.seats.map((s: { participant: { name: string }; booking: { status: string } }) => [s.participant.name, s.booking.status])).toEqual([["Adam", "booked"], ["Lina", "booked"], ["Yusuf", "booked"], ["Sara", "waitlisted"]]);
    // A smaller class never throws anyone out.
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ capacity: 2 }).expect(200);
    expect((await session("cls_kids_mon")).session).toMatchObject({ booked: 3, waitlisted: 1, seatsLeft: 0 });
  });

  it("pausing a class time releases its booked places and gives the session back; moving it is refused while places are booked", async () => {
    const adam = await addChild("Adam", "0501110001", 2017);
    // Adam's parent wrote an hour ago, so a plain message may be sent.
    const parent = await conversations.upsertCustomer(TENANT, "971501110001", "Sara");
    const thread = await conversations.getOrCreateOpenConversation(TENANT, parent.id, (await tenants.findContextById(TENANT))!.channel.id);
    await conversations.touchInbound(thread.id, new Date(Date.now() - 60 * 60_000));
    const pass = (await post("/merchant/classes/passes", { participantId: adam.id, name: "10 sessions", sessions: 10, validDays: 90 }).expect(201)).body;
    const seat = (await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(201)).body;
    expect(seat.pass).toMatchObject({ id: pass.id, sessionsLeft: 9 });

    // Another day or hour would leave Adam's parent with the old time.
    const refused = (await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ startTime: "18:00" }).expect(409)).body;
    expect(refused.message).toMatch(/^1 upcoming place is booked on this class time\./);
    // Details that do not move the class are fine.
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ level: "Improvers", startTime: "17:00" }).expect(200);

    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ isActive: false }).expect(200);
    const people = (await request(server()).get("/merchant/classes/participants").set(auth).expect(200)).body.participants as Array<{ id: string; passes: Array<{ sessionsLeft: number }> }>;
    expect(people.find((p) => p.id === adam.id)!.passes[0]!.sessionsLeft).toBe(10);
    expect(sender.sent.map((m) => [m.target.to, m.message.type === "text" ? m.message.text.body : m.message.type])).toEqual([["971501110001", "Kids Foil Beginners on Mon 7 Dec, 17:00 is cancelled, so Adam's place is released."]]);
    // Nothing is left behind once the time is switched back on.
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ isActive: true }).expect(200);
    expect((await session("cls_kids_mon")).session).toMatchObject({ booked: 0, waitlisted: 0 });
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
  it("books a class step by step from the guided menu: class, session, a new participant, then the waiting list for a second child", async () => {
    await request(server()).patch("/merchant/classes/schedules/cls_kids_mon").set(auth).send({ capacity: 1 }).expect(200);
    const base = { phoneNumberId: "200000000000000", from: "971500000042", profileName: "Huda" };
    const service = app.get(ConversationService);
    const send = async (payload: Parameters<typeof parseWebhook>[0]) => {
      for (const ev of parseWebhook(payload)) await service.handleEvent(ev);
      return sender.to(base.from).at(-1)!;
    };
    const rows = (m: unknown) => ((m as { interactive: { action: { sections: Array<{ rows: Array<{ id: string; title: string; description?: string }> }> } } }).interactive.action.sections.flatMap((x) => x.rows));
    const body = (m: unknown) => (m as { interactive?: { body: { text: string } }; text?: { body: string } }).interactive?.body.text ?? (m as { text: { body: string } }).text.body;

    const menu = await send(fixtures.textMessageWebhook("hi", base));
    expect((menu as { interactive: { action: { buttons: Array<{ reply: { title: string } }> } } }).interactive.action.buttons.map((b) => b.reply.title)).toEqual(["Book a class", "Trial or private", "My bookings"]);
    const programs = rows(await send(fixtures.buttonReplyWebhook("class", "Book a class", base)));
    expect(programs[0]).toEqual({ id: "cls_kids_foil", title: "Kids Foil Beginners", description: "AED 90.00 per session · Mon, Wed, Sat · ages 7-11" });
    const sessions = rows(await send(fixtures.listReplyWebhook("cls_kids_foil", "Kids Foil Beginners", base)));
    expect(sessions[0]).toEqual({ id: "cls_kids_mon@2026-12-07", title: "Mon 7 Dec, 17:00", description: "Coach Omar · 1 place left · ages 7-11" });
    // Nobody is on file for this number yet, so the only choice is someone new.
    const people = rows(await send(fixtures.listReplyWebhook("cls_kids_mon@2026-12-07", "Mon 7 Dec, 17:00", base)));
    expect(people).toEqual([{ id: "new", title: "Someone new", description: "Add a participant" }]);
    expect(body(await send(fixtures.listReplyWebhook("new", "Someone new", base)))).toBe("What is the participant's full name?");
    expect(body(await send(fixtures.textMessageWebhook("Lina Haddad", base)))).toContain("What year were they born?");
    await send(fixtures.textMessageWebhook("nine", base));
    expect(sender.to(base.from).slice(-2).map(body).join(" ")).toContain("four digits");
    // A slip of the fingers (2071 for 2017) is answered as what it is, not as "the session is gone".
    expect(body(await send(fixtures.textMessageWebhook("2071", base)))).toBe('That name or birth year does not look right. Send "classes" to start again.');
    await send(fixtures.textMessageWebhook("classes", base));
    await send(fixtures.listReplyWebhook("cls_kids_foil", "Kids Foil Beginners", base));
    await send(fixtures.listReplyWebhook("cls_kids_mon@2026-12-07", "Mon 7 Dec, 17:00", base));
    await send(fixtures.listReplyWebhook("new", "Someone new", base));
    await send(fixtures.textMessageWebhook("Lina Haddad", base));
    const booked = body(await send(fixtures.textMessageWebhook("2017", base)));
    expect(booked).toBe("Booked! Lina Haddad has a place in Kids Foil Beginners on *Mon 7 Dec, 17:00* with Coach Omar. AED 90.00 for the session, paid at the academy. We will remind you before the class.\n📍 Sports Hall, Level 1, Example Sports Centre, Dubai");
    expect((await session("cls_kids_mon")).session).toMatchObject({ booked: 1, seatsLeft: 0 });

    // Her brother: the class is now full, the menu offers the waiting list, and Lina is on file.
    await send(fixtures.textMessageWebhook("classes", base));
    const again = rows(await send(fixtures.listReplyWebhook("cls_kids_foil", "Kids Foil Beginners", base)));
    expect(again[0]!.description).toBe("Coach Omar · Full · waiting list open · ages 7-11");
    expect(rows(await send(fixtures.listReplyWebhook("cls_kids_mon@2026-12-07", "Mon 7 Dec, 17:00", base))).map((r) => [r.title, r.description])).toEqual([["Lina Haddad", "Born 2017"], ["Someone new", "Add a participant"]]);
    await send(fixtures.listReplyWebhook("new", "Someone new", base));
    await send(fixtures.textMessageWebhook("Adam Haddad", base));
    const offer = await send(fixtures.textMessageWebhook("2016", base));
    expect(body(offer)).toBe("Kids Foil Beginners on Mon 7 Dec, 17:00 is full. Would you like to join the waiting list?");
    expect(body(await send(fixtures.buttonReplyWebhook("wait", "Join waiting list", base)))).toBe("Adam Haddad is on the waiting list for Kids Foil Beginners on *Mon 7 Dec, 17:00*. We will message you here as soon as a place frees up.");
    expect((await session("cls_kids_mon")).session).toMatchObject({ booked: 1, waitlisted: 1 });

    // "My bookings" lists both; cancelling Lina's place moves Adam up and tells the parent.
    const mine = rows(await send(fixtures.textMessageWebhook("bookings", base)));
    expect(mine.map((r) => r.description)).toEqual(["Lina Haddad · Kids Foil Beginners", "Adam Haddad · Kids Foil Beginners · Waiting list"]);
    await send(fixtures.listReplyWebhook(mine[0]!.id, mine[0]!.title, base));
    const before = sender.to(base.from).length;
    await send(fixtures.buttonReplyWebhook("cancel", "Cancel booking", base));
    const after = sender.to(base.from).slice(before).map(body);
    expect(after).toContain("The place on Mon 7 Dec, 17:00 has been cancelled.");
    expect(after.some((m) => m.includes("Adam Haddad") && m.includes("place"))).toBe(true);
    expect((await session("cls_kids_mon")).seats.map((x: { participant: { name: string }; booking: { status: string } }) => [x.participant.name, x.booking.status])).toEqual([["Adam Haddad", "booked"]]);
  });
});

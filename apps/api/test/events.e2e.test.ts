import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender, fixtures, parseWebhook } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { loadConfig } from "../src/config";
import { ConversationService } from "../src/conversation/conversation.service";
import { BOOKING_REMINDER_EVENT, BookingReminderNotifier } from "../src/orders/booking-reminder";
import { SchedulingService } from "../src/scheduling/scheduling.service";
import { EventService } from "../src/staffing/event.service";
import { StaffingService } from "../src/staffing/staffing.service";

const EMAIL = "owner@events.test";
const PASSWORD = "very-secret-password";
/** Monday 7 December 2026, 08:00 in Dubai. */
const NOW = new Date("2026-12-07T04:00:00.000Z");
const TENANT = "tenant_seed";
const OFFICE = "971500000900";
const [KHALID, MARYAM, JOSEPH, AISHA, RAVI, HASSAN, LINA, IMRAN] = ["0005550101", "0005550102", "0005550103", "0005550104", "0005550105", "0005550106", "0005550107", "0005550108"] as [string, string, string, string, string, string, string, string];

type Sent = { text?: { body: string }; interactive?: { body: { text: string }; action: { buttons?: Array<{ reply: { id: string; title: string } }>; sections?: Array<{ rows: Array<{ id: string; title: string; description?: string }> }> } }; template?: { name: string } };
const body = (m: unknown) => (m as Sent).interactive?.body.text ?? (m as Sent).text?.body ?? "";
const rows = (m: unknown) => (m as Sent).interactive!.action.sections!.flatMap((x) => x.rows);
const buttons = (m: unknown) => (m as Sent).interactive?.action.buttons?.map((b) => b.reply) ?? [];

describe("events: requests, the team and the advance payment", () => {
  let app: INestApplication;
  let sender: FakeSender;
  let tenants: InMemoryTenantRepository;
  let events: EventService;
  let staffing: StaffingService;
  let auth: { authorization: string };
  let clock = NOW;
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: "events", SEED_TENANT_NAME: "Demo Coffee Events", SEED_TENANT_SLUG: "demo-events", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
  const customer = { phoneNumberId: "200000000000000", from: "971500000077", profileName: "Noura" };
  const server = () => app.getHttpServer();
  const get = async (path: string) => (await request(server()).get(path).set(auth).expect(200)).body;
  const post = (path: string, payload: unknown = {}) => request(server()).post(path).set(auth).send(payload as object);
  const patch = (path: string, payload: unknown = {}) => request(server()).patch(path).set(auth).send(payload as object);

  const inbound = async (payload: Parameters<typeof parseWebhook>[0]) => {
    for (const ev of parseWebhook(payload)) await app.get(ConversationService).handleEvent(ev);
  };
  const say = async (payload: Parameters<typeof parseWebhook>[0]) => {
    await inbound(payload);
    return sender.to(customer.from).at(-1)!;
  };
  const from = (phone: string, name = "Team") => ({ phoneNumberId: "200000000000000", from: phone, profileName: name });
  const last = (phone: string) => sender.to(phone).at(-1);
  /** A request made the way the assistant makes it, for a customer who has written in. */
  const ask = async (offeringId: string, date: string, time: string, extra: { waId?: string; venue?: string } = {}) => {
    const waId = extra.waId ?? customer.from;
    await inbound(fixtures.textMessageWebhook("hello", { ...customer, from: waId }));
    const conversations = app.get(ConversationService)["conversations"] as InMemoryConversationRepository;
    const person = await conversations.upsertCustomer(TENANT, waId);
    const channel = (await tenants.findContextById(TENANT))!.channel;
    const conversation = await conversations.getOrCreateOpenConversation(TENANT, person.id, channel.id);
    const { order } = await events.request({ tenantId: TENANT, customerId: person.id, conversationId: conversation.id, offeringId, startAt: new Date(`${date}T${time}:00+04:00`), eventType: "Wedding", emirate: "Dubai", venue: extra.venue ?? "Example Ballroom, Dubai Marina", language: "en", source: "whatsapp" });
    return order;
  };
  const view = async (orderId: string) => (await get(`/merchant/events/orders/${orderId}`)) as { event: { depositMinor: number; depositPaid: boolean; receivedMinor: number; venue: string; requirements: Array<{ role: string; count: number }>; staffing: { status: string; roles: Array<{ role: string; count: number; accepted: number; invited: number }>; assignments: Array<{ id: string; staffName: string; staffPhone: string; role: string; status: string; sendError?: string; sentAt?: string }> } }; candidates: Array<{ staff: { id: string; name: string }; roles: string[]; available: boolean; reason?: string }> };
  const statusOf = async (orderId: string, phone: string) => (await view(orderId)).event.staffing.assignments.find((a) => a.staffPhone === phone)?.status;

  beforeEach(async () => {
    clock = NOW;
    sender = new FakeSender();
    const seed = seedTenantFromConfig(config);
    seed.tenant.settings = { ...seed.tenant.settings, handoffNumbers: [OFFICE], events: { ...(seed.tenant.settings.events as object), assign: "invite" } };
    tenants = new InMemoryTenantRepository([seed]);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { sender, tenants, conversations: new InMemoryConversationRepository(), sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    events = app.get(EventService);
    staffing = app.get(StaffingService);
    staffing.now = () => clock;
    app.get(SchedulingService).now = () => clock;
    const token = (await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string;
    auth = { authorization: `Bearer ${token}` };
  });
  afterEach(async () => {
    await app.close();
  });

  it("takes a request from the guided chat, with the price, the advance and no promise of a confirmed booking", async () => {
    const menu = await say(fixtures.textMessageWebhook("hi", customer));
    expect(body(menu)).toBe("Welcome to Demo Coffee Events! How can we help with your event?");
    expect(buttons(menu).map((b) => b.title)).toEqual(["Book an event", "Packages and prices", "Talk to us"]);

    await inbound(fixtures.buttonReplyWebhook("packages", "Packages and prices", customer));
    const prices = sender.to(customer.from).map(body).join("\n");
    expect(prices).toContain("100 cups, 5 hours: AED 1,600.00");
    expect(prices).toContain("An advance payment of 50% confirms a booking.");

    await inbound(fixtures.textMessageWebhook("menu", customer));
    const packages = await say(fixtures.buttonReplyWebhook("book", "Book an event", customer));
    expect(rows(packages).map((r) => [r.title, r.description])).toEqual([
      ["30 cups", "AED 750.00 · 3 hours"],
      ["50 cups", "AED 900.00 · 4 hours"],
      ["70 cups", "AED 1,200.00 · 5 hours"],
      ["100 cups", "AED 1,600.00 · 5 hours"],
      ["150 cups", "AED 2,300.00 · 5 hours"],
      ["200 cups", "AED 3,000.00 · 5 hours"],
    ]);
    expect(body(await say(fixtures.listReplyWebhook("pkg_100", "100 cups", customer)))).toBe("What is the date of your event? Send it like 20/12/2026.");
    // Tomorrow morning is inside the day's notice the business needs; a date that is not one is asked again.
    expect(body(await say(fixtures.textMessageWebhook("next friday maybe", customer)))).toContain("What is the date of your event?");
    const period = await say(fixtures.textMessageWebhook("20/12/2026", customer));
    expect(body(period)).toBe("Sun 20 Dec: when should service start?");
    const times = await say(fixtures.buttonReplyWebhook("evening", "Evening", customer));
    const six = rows(times).find((r) => r.title === "18:00")!;
    expect(six).toBeDefined();
    const emirates = await say(fixtures.listReplyWebhook(six.id, six.title, customer));
    expect(rows(emirates).map((r) => r.title)).toEqual(["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Ras Al Khaimah", "Fujairah", "Umm Al Quwain"]);
    const dubai = rows(emirates).find((r) => r.title === "Dubai")!;
    expect(body(await say(fixtures.listReplyWebhook(dubai.id, dubai.title, customer)))).toBe("Where exactly? Send the venue name and area.");
    const kinds = await say(fixtures.textMessageWebhook("Example Ballroom, Dubai Marina", customer));
    const wedding = rows(kinds).find((r) => r.title === "Wedding")!;
    const quote = await say(fixtures.listReplyWebhook(wedding.id, wedding.title, customer));
    expect(body(quote)).toBe("*100 cups*\nSun 20 Dec, 18:00 to 23:00\nExample Ballroom, Dubai Marina, Dubai · Wedding\nTotal *AED 1,600.00*, advance payment AED 800.00 to confirm.\n\nShall we send your request?");
    const done = body(await say(fixtures.buttonReplyWebhook(buttons(quote)[0]!.id, buttons(quote)[0]!.title, customer)));
    expect(done).toMatch(/^Thank you! Your request \*#\d+\* is with our team: 100 cups, Sun 20 Dec, 18:00 to 23:00, Example Ballroom, Dubai Marina, Dubai\.\nTotal AED 1,600\.00\. The booking is confirmed once the advance payment of \*AED 800\.00\* is received; we will send you the payment details here\.$/);
    // Received is not confirmed: the message says what confirms it.
    expect(done).not.toMatch(/(is|are) confirmed[.!]|booked!/i);

    const { orders } = await get("/merchant/orders");
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ status: "requested", fulfillmentType: "at_venue", totalMinor: 160000, scheduledAt: "2026-12-20T14:00:00.000Z", durationMinutes: 300 });
    expect(orders[0].event).toMatchObject({ eventType: "Wedding", emirate: "Dubai", venue: "Example Ballroom, Dubai Marina", depositMinor: 80000, depositPaid: false, requirements: [{ role: "barista", count: 2 }, { role: "assistant", count: 1 }] });
    expect(orders[0].event.staffing).toMatchObject({ status: "allocating", reportAt: "2026-12-20T13:00:00.000Z", endAt: "2026-12-20T19:30:00.000Z" });
  });

  it("asks everyone who can do the job, takes the first yeses and closes the rest", async () => {
    const order = await ask("pkg_100", "2026-12-20", "18:00");
    // Two baristas and one assistant are needed: every barista and assistant is asked, the driver is not.
    for (const phone of [KHALID, MARYAM, JOSEPH, AISHA, RAVI, HASSAN, LINA]) expect(sender.to(phone)).toHaveLength(1);
    expect(sender.to(IMRAN)).toHaveLength(0);
    const invite = last(RAVI)!;
    expect(body(invite)).toBe(`New event #${order.number}\nSun 20 Dec · Example Ballroom, Dubai Marina, Dubai\nReport 17:00 · Service 18:00 to 23:00\n100 cups · Assistant\n\nCan you work it? Tap a button, or reply "YES ${order.number}" or "NO ${order.number}".`);
    expect(buttons(invite).map((b) => b.title)).toEqual(["Yes, accept", "No, decline"]);
    // Arabic for the people who read Arabic.
    expect(body(last(KHALID))).toContain("باريستا");

    // A tap, and a typed answer.
    await inbound(fixtures.buttonReplyWebhook(buttons(last(KHALID)!)[0]!.id, "نعم", from(KHALID)));
    expect(await statusOf(order.id, KHALID)).toBe("accepted");
    await inbound(fixtures.textMessageWebhook("Yes", from(MARYAM)));
    expect(await statusOf(order.id, MARYAM)).toBe("accepted");
    let v = await view(order.id);
    expect(v.event.staffing.status).toBe("partially_staffed");
    expect(v.event.staffing.roles).toEqual([{ role: "barista", count: 2, accepted: 2, invited: 0 }, { role: "assistant", count: 1, accepted: 0, invited: 3 }]);
    // Both barista places are taken: the other baristas' invitations are closed and a late yes is turned down politely.
    expect(await statusOf(order.id, JOSEPH)).toBe("closed");
    await inbound(fixtures.buttonReplyWebhook(buttons(sender.to(JOSEPH)[0]!)[0]!.id, "Yes, I can", from(JOSEPH)));
    expect(body(last(JOSEPH))).toMatch(/filled by someone else|no longer open/);
    expect(await statusOf(order.id, JOSEPH)).toBe("closed");

    await inbound(fixtures.textMessageWebhook("no", from(RAVI)));
    expect(await statusOf(order.id, RAVI)).toBe("declined");
    await inbound(fixtures.textMessageWebhook(`YES ${order.number}`, from(LINA)));
    v = await view(order.id);
    expect(v.event.staffing.status).toBe("fully_staffed");
    expect(v.event.staffing.assignments.filter((a) => a.status === "accepted").map((a) => a.staffName).sort()).toEqual(["Khalid Rahman", "Lina Farouk", "Maryam Yusuf"]);
    expect(await statusOf(order.id, HASSAN)).toBe("closed");
    expect(body(last(LINA))).toContain(`#${order.number}`);
    // Nobody was told to come to an office: the place is the customer's venue.
    expect(sender.to(LINA).map(body).join("\n")).toContain("Example Ballroom, Dubai Marina");

    // Fully staffed is not confirmed: the booking still waits for the advance.
    const { orders } = await get("/merchant/orders");
    expect(orders[0]).toMatchObject({ status: "requested" });
    expect(orders[0].event).toMatchObject({ depositPaid: false });
  });

  it("never puts one person on two events at the same time", async () => {
    const first = await ask("pkg_30", "2026-12-20", "18:00");
    const second = await ask("pkg_30", "2026-12-20", "19:00", { waId: "971500000078", venue: "Example Hall, Jumeirah" });
    // Invitations do not reserve anyone: all four baristas are asked for both.
    expect(sender.to(KHALID)).toHaveLength(2);
    // With two open invitations a bare yes is not enough.
    await inbound(fixtures.textMessageWebhook("yes", from(KHALID)));
    expect(body(last(KHALID))).toContain(String(first.number));
    expect(body(last(KHALID))).toContain(String(second.number));
    expect(await statusOf(first.id, KHALID)).toBe("invited");

    await inbound(fixtures.textMessageWebhook(`نعم ${first.number}`, from(KHALID)));
    expect(await statusOf(first.id, KHALID)).toBe("accepted");
    await inbound(fixtures.textMessageWebhook(`yes ${second.number}`, from(KHALID)));
    expect(await statusOf(second.id, KHALID)).not.toBe("accepted");
    expect((await view(second.id)).event.staffing.roles[0]).toMatchObject({ role: "barista", accepted: 0 });

    // The office cannot do it either: the same check guards a manual assignment.
    await post(`/merchant/events/orders/${second.id}/assign`, { staffId: "stf_1", role: "barista" }).expect(409);
    const candidates = (await view(second.id)).candidates;
    expect(candidates.find((c) => c.staff.id === "stf_1")).toMatchObject({ available: false, reason: "busy" });
    expect(candidates.find((c) => c.staff.id === "stf_2")).toMatchObject({ available: true });
    // A third event the same evening has no station left at all.
    const conversations = app.get(ConversationService)["conversations"] as InMemoryConversationRepository;
    const other = await conversations.upsertCustomer(TENANT, "971500000079");
    await expect(events.request({ tenantId: TENANT, customerId: other.id, offeringId: "pkg_30", startAt: new Date("2026-12-20T18:30:00+04:00"), eventType: "Birthday", emirate: "Dubai", venue: "Example Villa", language: "en" })).rejects.toThrow();
  });

  it("lets the office add people, mark days off, assign by hand and take someone off", async () => {
    const team = await get("/merchant/events/team");
    expect(team.staff).toHaveLength(8);
    expect(team.roles).toEqual(["barista", "assistant", "driver", "supervisor"]);

    const created = (await post("/merchant/events/team", { name: "Sami Aziz", phone: "+971 50 111 2233", roles: ["barista"] }).expect(201)).body;
    expect(created).toMatchObject({ name: "Sami Aziz", phone: "971501112233", roles: ["barista"], isActive: true });
    await post("/merchant/events/team", { name: "Twin", phone: "971501112233", roles: ["barista"] }).expect(409);
    await post("/merchant/events/team", { name: "No role", phone: "971501112244", roles: [] }).expect(400);
    // Someone added by mistake can be removed; someone who was ever asked to an event stays on record.
    const mistake = (await post("/merchant/events/team", { name: "Wrong Person", phone: "971501112255", roles: ["driver"] }).expect(201)).body;
    await request(server()).delete(`/merchant/events/team/${mistake.id}`).set(auth).expect(204);
    expect((await get("/merchant/events/team")).staff).toHaveLength(9);
    await post(`/merchant/events/team/stf_2/leave`, { fromDate: "2026-12-19", toDate: "2026-12-21", note: "Family trip" }).expect(201);

    const order = await ask("pkg_30", "2026-12-20", "18:00");
    // Maryam is away, so she is not asked. Sami has a real number and has never written in: with no approved template the invitation cannot go out, and the office sees why.
    expect(sender.to(MARYAM)).toHaveLength(0);
    let v = await view(order.id);
    expect(v.candidates.find((c) => c.staff.id === "stf_2")).toMatchObject({ available: false, reason: "on_leave" });
    const sami = v.event.staffing.assignments.find((a) => a.staffName === "Sami Aziz")!;
    expect(sami.status).toBe("invited");
    expect(sami.sendError).toBeTruthy();
    expect(sender.to("971501112233")).toHaveLength(0);

    // Away means away for a manual assignment too.
    await post(`/merchant/events/orders/${order.id}/assign`, { staffId: "stf_2", role: "barista" }).expect(409);
    // A driver is not a barista.
    await post(`/merchant/events/orders/${order.id}/assign`, { staffId: "stf_8", role: "barista" }).expect(400);
    await post(`/merchant/events/orders/${order.id}/assign`, { staffId: "stf_3", role: "barista" }).expect(200);
    v = await view(order.id);
    expect(v.event.staffing.status).toBe("fully_staffed");
    expect(body(last(JOSEPH))).toContain(`You are confirmed for #${order.number}`);
    // The office answers for someone who phoned instead: too late here, the place is taken.
    const khalid = v.event.staffing.assignments.find((a) => a.staffPhone === KHALID)!;
    expect(khalid.status).toBe("closed");

    // Joseph drops out: the place opens again, the office is told, and the others are asked again.
    const joseph = v.event.staffing.assignments.find((a) => a.staffPhone === JOSEPH)!;
    await post(`/merchant/events/assignments/${joseph.id}/release`, { orderId: order.id }).expect(200);
    v = await view(order.id);
    expect(v.event.staffing.assignments.find((a) => a.staffPhone === JOSEPH)!.status).toBe("released");
    expect(v.event.staffing.status).not.toBe("fully_staffed");
    await post(`/merchant/events/orders/${order.id}/invite`).expect(200);
    v = await view(order.id);
    expect(v.event.staffing.assignments.find((a) => a.staffPhone === KHALID)!.status).toBe("invited");
    await post(`/merchant/events/assignments/${v.event.staffing.assignments.find((a) => a.staffPhone === KHALID)!.id}/respond`, { accept: true, orderId: order.id }).expect(200);
    expect((await view(order.id)).event.staffing.status).toBe("fully_staffed");

    await request(server()).delete("/merchant/events/team/stf_3").set(auth).expect(409);
    // The place and the head count can be corrected; a bigger team reopens the search.
    const changed = (await patch(`/merchant/events/orders/${order.id}`, { venue: "Example Garden, Al Barsha", requirements: [{ role: "barista", count: 1 }, { role: "driver", count: 1 }] }).expect(200)).body;
    expect(changed.event).toMatchObject({ venue: "Example Garden, Al Barsha" });
    expect(sender.to(IMRAN)).toHaveLength(1);
    expect(body(last(IMRAN))).toContain("Driver");
  });

  it("asks someone who has not written in with a template that has Yes and No buttons, and takes the tap as the answer", async () => {
    const SAMI = "971501112233";
    await post("/merchant/events/team", { name: "Sami Aziz", phone: SAMI, roles: ["barista"] }).expect(201);
    // Asked before Meta approved the template: the message cannot go out, and the office sees why.
    const early = await ask("pkg_30", "2026-12-22", "18:00");
    expect((await view(early.id)).event.staffing.assignments.find((a) => a.staffPhone === SAMI)!.sendError).toContain("template is not approved yet");
    expect(sender.to(SAMI)).toHaveLength(0);
    // The page that lists the templates shows the invitation's buttons with it.
    const shown = (await post("/merchant/templates/submit").expect(200)).body.templates as Array<{ name: string; language: string; buttons: string[] }>;
    expect(shown.find((t) => t.name === "ordr_staff_invite" && t.language === "en")!.buttons).toEqual(["Yes, accept", "No, decline"]);
    expect(shown.find((t) => t.name === "ordr_staff_invite" && t.language === "ar")!.buttons).toEqual(["نعم، أقبل", "لا، أعتذر"]);
    expect(shown.find((t) => t.name === "ordr_staff_update")!.buttons).toEqual([]);

    const order = await ask("pkg_30", "2026-12-20", "18:00");
    const invite = last(SAMI) as unknown as { type: string; template: { name: string; components: Array<{ type: string; index?: string; parameters: Array<{ payload?: string }> }> } };
    expect(invite).toMatchObject({ type: "template", template: { name: "ordr_staff_invite" } });
    const sami = (await view(order.id)).event.staffing.assignments.find((a) => a.staffPhone === SAMI)!;
    expect(sami.sendError).toBeFalsy();
    const taps = invite.template.components.filter((c) => c.type === "button").map((c) => c.parameters[0]!.payload);
    expect(taps).toEqual([`staff:yes:${sami.id}`, `staff:no:${sami.id}`]);

    // Once the template is approved, "Ask the team again" sends the message that never left.
    expect((await post(`/merchant/events/orders/${early.id}/invite`).expect(200)).body.invited).toBe(1);
    expect(sender.to(SAMI)).toHaveLength(2);
    expect((await view(early.id)).event.staffing.assignments.find((a) => a.staffPhone === SAMI)!.sendError).toBeFalsy();
    // Asking again does not send it twice.
    expect((await post(`/merchant/events/orders/${early.id}/invite`).expect(200)).body.invited).toBe(0);
    expect(sender.to(SAMI)).toHaveLength(2);

    await inbound(fixtures.templateButtonWebhook(taps[0]!, "Yes, accept", from(SAMI, "Sami")));
    expect(await statusOf(order.id, SAMI)).toBe("accepted");
    expect(body(last(SAMI))).toContain(`You are confirmed for #${order.number}`);
  });

  it("tells the team when an event is confirmed late, moved or called off", async () => {
    const order = await ask("pkg_30", "2026-12-20", "18:00");
    await inbound(fixtures.textMessageWebhook("yes", from(KHALID)));
    expect((await view(order.id)).event.staffing.status).toBe("fully_staffed");

    // The advance is written down by the office; only then does "deposit paid" show.
    await post(`/merchant/money/orders/${order.id}/payments`, { method: "transfer", amountMinor: 37500 }).expect(201);
    let v = await view(order.id);
    expect(v.event).toMatchObject({ depositMinor: 37500, receivedMinor: 37500, depositPaid: true });
    await post(`/merchant/orders/${order.id}/transition`, { event: "confirm" }).expect(200);
    expect(body(sender.to(customer.from).at(-1))).toBe("Your booking on *Sun 20 Dec, 18:00* is *confirmed*.");

    // Moved by two days: Khalid is free then, keeps the job and is told the new time.
    const moved = await events.move(TENANT, order.customerId, order.id, new Date("2026-12-22T19:00:00+04:00"));
    expect(moved.scheduledAt).toBe("2026-12-22T15:00:00.000Z");
    v = await view(order.id);
    expect(v.event.staffing.assignments.find((a) => a.staffPhone === KHALID)).toMatchObject({ status: "accepted" });
    expect(body(last(KHALID))).toContain("22");

    // The office moves it for the customer (they phoned): same checks, and the history says who did it.
    await post(`/merchant/events/orders/${order.id}/move`, { startAt: "22 Dec 7pm" }).expect(400);
    await post(`/merchant/events/orders/nope/move`, { startAt: "2026-12-23T19:00:00+04:00" }).expect(404);
    // 03:00 is not a time the business offers.
    await post(`/merchant/events/orders/${order.id}/move`, { startAt: "2026-12-23T03:00:00+04:00" }).expect(409);
    const byOffice = (await post(`/merchant/events/orders/${order.id}/move`, { startAt: "2026-12-23T18:00:00+04:00" }).expect(200)).body;
    expect(byOffice.event.staffing.assignments.find((a: { staffPhone: string }) => a.staffPhone === KHALID)).toMatchObject({ status: "accepted" });
    expect((await get(`/merchant/orders/${order.id}`)).scheduledAt).toBe("2026-12-23T14:00:00.000Z");
    expect(body(last(KHALID))).toContain("23");
    // And back, so the rest of the story keeps its dates.
    await post(`/merchant/events/orders/${order.id}/move`, { startAt: "2026-12-22T19:00:00+04:00" }).expect(200);

    // A day before, the people on it are reminded once.
    clock = new Date("2026-12-21T19:00:00+04:00");
    expect(await staffing.tick()).toMatchObject({ reminded: 1 });
    expect(await staffing.tick()).toMatchObject({ reminded: 0 });
    // The customer's reminder names the event and gives no address to come to: the event is at their own venue.
    // It runs on the story's clock, the day before: on the real clock these dates pass, and a reminder for a booking that has started is skipped.
    await app.get(BookingReminderNotifier).onReminder({ id: "r1", type: BOOKING_REMINDER_EVENT, tenantId: TENANT, occurredAt: clock.toISOString(), subject: { kind: "order", id: order.id }, payload: { leadMinutes: 1440, scheduledAt: moved.scheduledAt } }, clock);
    expect(body(sender.to(customer.from).at(-1))).toBe("Reminder: your event with Demo Coffee Events is on *Tue 22 Dec, 19:00*. Reply here if anything changes.");

    await post(`/merchant/orders/${order.id}/transition`, { event: "cancel" }).expect(200);
    expect(body(last(KHALID))).toMatch(/has been cancelled|تم إلغاء المناسبة/);
    expect((await view(order.id)).event.staffing.assignments.every((a) => a.status !== "accepted" && a.status !== "invited")).toBe(true);
  });

  it("lets invitations run out and tells the office when a place cannot be filled", async () => {
    // The office number has written to the business today, so a plain message can reach it; otherwise it needs the approved template.
    await inbound(fixtures.textMessageWebhook("hello", from(OFFICE, "Office")));
    const before = sender.to(OFFICE).length;
    const order = await ask("pkg_30", "2026-12-20", "18:00");
    for (const phone of [KHALID, MARYAM, JOSEPH]) await inbound(fixtures.textMessageWebhook("no", from(phone)));
    expect((await view(order.id)).event.staffing.status).toBe("allocating");
    expect(sender.to(OFFICE)).toHaveLength(before);
    // Three hours later the last invitation has run out: nobody is left to ask.
    clock = new Date(NOW.getTime() + 181 * 60_000);
    expect(await staffing.tick()).toMatchObject({ expired: 1 });
    const v = await view(order.id);
    expect(v.event.staffing.status).toBe("shortage");
    expect(v.event.staffing.assignments.find((a) => a.staffPhone === AISHA)!.status).toBe("expired");
    expect(sender.to(OFFICE)).toHaveLength(before + 1);
    expect(body(last(OFFICE))).toBe(`Event #${order.number} on Sun 20 Dec still needs 1 barista and nobody else is free to ask. Assign someone here: ${config.PUBLIC_BASE_URL.replace(/\/$/, "")}/orders`);
    // Told once, not on every pass.
    await staffing.tick();
    expect(sender.to(OFFICE)).toHaveLength(before + 1);
  });

  it("keeps the rules per business and leaves other chats alone", async () => {
    const { rules, packages } = await get("/merchant/events/rules");
    expect(packages).toHaveLength(6);
    expect(rules).toMatchObject({ depositPercent: 50, setupMinutes: 60, dismantleMinutes: 30, inviteExpiryMinutes: 180, allocateOn: "request", roles: ["barista", "assistant", "driver", "supervisor"] });
    expect(rules.staffing.pkg_200).toEqual({ barista: 3, assistant: 2 });

    const saved = (await patch("/merchant/events/rules", { depositPercent: 30, allocateOn: "confirmed", staffing: { ...rules.staffing, pkg_30: { barista: 1, driver: 1 } } }).expect(200)).body.rules;
    expect(saved).toMatchObject({ depositPercent: 30, allocateOn: "confirmed" });
    await patch("/merchant/events/rules", { depositPercent: 130 }).expect(400);

    const order = await ask("pkg_30", "2026-12-20", "18:00");
    let v = await view(order.id);
    // 30% of AED 750, rounded down to a whole dirham; nobody is asked before the booking is confirmed.
    expect(v.event.depositMinor).toBe(22500);
    expect(v.event.requirements).toEqual([{ role: "barista", count: 1 }, { role: "driver", count: 1 }]);
    expect(v.event.staffing.status).toBe("not_started");
    expect(sender.to(KHALID)).toHaveLength(0);
    await post(`/merchant/orders/${order.id}/transition`, { event: "confirm" }).expect(200);
    v = await view(order.id);
    expect(v.event.staffing.status).toBe("allocating");
    expect(sender.to(KHALID)).toHaveLength(1);
    expect(sender.to(IMRAN)).toHaveLength(1);

    // A team member who writes anything else gets the normal chat, and a customer saying "yes" is never read as a staff answer.
    await inbound(fixtures.textMessageWebhook("hello", from(RAVI, "Ravi")));
    expect(buttons(last(RAVI)!).map((b) => b.title)).toEqual(["Book an event", "Packages and prices", "Talk to us"]);
  });
});

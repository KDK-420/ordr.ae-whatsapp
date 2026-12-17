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

describe("events: the owner assigns the team, the team sees a roster", () => {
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
    seed.tenant.settings = { ...seed.tenant.settings, handoffNumbers: [OFFICE], };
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

  it("asks nobody when a request comes in, and tells a person the moment the owner puts them on it", async () => {
    const order = await ask("pkg_30", "2026-12-20", "18:00");
    // Nothing was sent to the team and nobody is invited.
    for (const phone of [KHALID, MARYAM, JOSEPH, AISHA]) expect(sender.to(phone)).toHaveLength(0);
    expect((await view(order.id)).event.staffing.assignments).toEqual([]);

    await post(`/merchant/events/orders/${order.id}/assign`, { staffId: "stf_1", role: "barista" }).expect(200);
    const told = sender.to(KHALID);
    expect(told).toHaveLength(1);
    expect(body(told[0])).toMatch(/You have been put on event|تمت إضافتك/);
    expect(body(told[0])).toContain(`#${order.number}`);
    expect(buttons(told[0])).toEqual([]);
    expect(await statusOf(order.id, KHALID)).toBe("accepted");
    // Still no one else is asked.
    expect(sender.to(MARYAM)).toHaveLength(0);
  });

  it("sends each person working today one message with their events, once, from the digest hour", async () => {
    clock = new Date("2026-12-03T10:00:00+04:00");
    const first = await ask("pkg_30", "2026-12-07", "18:00");
    const second = await ask("pkg_30", "2026-12-07", "22:00", { venue: "Dubai Marina Walk" });
    await post(`/merchant/events/orders/${first.id}/assign`, { staffId: "stf_1", role: "barista" }).expect(200);
    await post(`/merchant/events/orders/${second.id}/assign`, { staffId: "stf_1", role: "barista" }).expect(409);
    await post(`/merchant/money/orders/${first.id}/payments`, { method: "transfer", amountMinor: 37500 }).expect(201);
    await post(`/merchant/orders/${first.id}/transition`, { event: "confirm" }).expect(200);
    const before = sender.to(KHALID).length;

    // Before 07:00 nothing goes out; at 07:00 Dubai time the person gets today's events.
    clock = new Date("2026-12-07T06:30:00+04:00");
    await staffing.tick();
    expect(sender.to(KHALID)).toHaveLength(before);
    clock = new Date("2026-12-07T07:00:00+04:00");
    expect(await staffing.tick()).toMatchObject({ reminded: 1 });
    const digest = body(last(KHALID));
    expect(digest).toMatch(/Good morning Khalid|صباح الخير Khalid/);
    expect(digest).toContain(`#${first.number}`);
    expect(digest).not.toContain(`#${second.number}`);
    // Once only.
    expect(await staffing.tick()).toMatchObject({ reminded: 0 });
    // Nobody who is not working today is written to.
    expect(sender.to(MARYAM)).toHaveLength(0);
  });

  it("gives a team member a login that opens a roster and nothing else", async () => {
    const order = await ask("pkg_100", "2026-12-20", "18:00");
    await post(`/merchant/events/orders/${order.id}/assign`, { staffId: "stf_1", role: "barista" }).expect(200);
    await post(`/merchant/events/orders/${order.id}/assign`, { staffId: "stf_2", role: "barista" }).expect(200);

    const login = (await post("/merchant/events/team/stf_1/login", { email: "Khalid@Team.test" }).expect(201)).body as { email: string; temporaryPassword: string };
    expect(login.email).toBe("khalid@team.test");
    await post("/merchant/events/team/stf_1/login", { email: "other@team.test" }).expect(409);
    const team = (await get("/merchant/events/team")) as { staff: Array<{ id: string; loginEmail?: string }> };
    expect(team.staff.find((s) => s.id === "stf_1")?.loginEmail).toBe("khalid@team.test");

    const crew = (await request(server()).post("/merchant/auth/login").send({ email: login.email, password: login.temporaryPassword }).expect(200)).body.token as string;
    const as = { authorization: `Bearer ${crew}` };
    const roster = (await request(server()).get("/merchant/events/roster").set(as).expect(200)).body as { person: { name: string }; events: Array<{ number: number; role: string; venue: string; team: Array<{ name: string; role: string }> }> };
    expect(roster.person.name).toBe("Khalid Rahman");
    expect(roster.events).toHaveLength(1);
    expect(roster.events[0]).toMatchObject({ number: order.number, role: "barista" });
    expect(roster.events[0]!.team.map((t) => t.name)).toEqual(["Maryam Yusuf"]);
    expect(JSON.stringify(roster)).not.toMatch(/priceMinor|totalMinor|phone/i);

    // Everything else is closed to this login.
    await request(server()).get("/merchant/orders").set(as).expect(403);
    await request(server()).get("/merchant/events/team").set(as).expect(403);
    await request(server()).get("/merchant/me").set(as).expect(200);

    // Taking the login away shuts the door.
    await request(server()).delete("/merchant/events/team/stf_1/login").set(auth).expect(204);
    await request(server()).get("/merchant/events/roster").set(as).expect(401);
  });
});

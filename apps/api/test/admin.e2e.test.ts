import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender, fixtures, parseWebhook } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemoryNumberPoolRepository, InMemorySessionStore, InMemoryTenantRepository, InMemoryUserRepository } from "../src/adapters/memory";
import { InMemoryCatalogRepository, InMemoryEventBus, InMemoryOrderRepository, InMemoryResourceRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { hashPassword } from "../src/auth/password";
import { loadConfig } from "../src/config";
import { ConversationService } from "../src/conversation/conversation.service";
import { operatorAuth } from "./helpers/operator";

const STAFF = { email: "staff@demo.test", password: "staff-password-123" };

describe("platform admin: tenants and the number pool", () => {
  let app: INestApplication;
  let sender: FakeSender;

  beforeEach(async () => {
    const config = loadConfig({ META_APP_SECRET: "test-app-secret", META_VERIFY_TOKEN: "test-verify-token", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000" });
    const seed = seedTenantFromConfig(config);
    sender = new FakeSender();
    const users = new InMemoryUserRepository([
      { tenantId: seed.tenant.id, email: STAFF.email, name: "Staff", role: "owner", passwordHash: hashPassword(STAFF.password) },
    ]);
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.register({
          config,
          overrides: {
            sender,
            users,
            tenants: new InMemoryTenantRepository([seed]),
            catalog: new InMemoryCatalogRepository(),
            resources: new InMemoryResourceRepository(),
            orders: new InMemoryOrderRepository(),
            conversations: new InMemoryConversationRepository(),
            sessions: new InMemorySessionStore(),
            dedupe: new InMemoryDedupeStore(),
            eventBus: new InMemoryEventBus(),
            numbers: new InMemoryNumberPoolRepository(),
          },
        }),
      ],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });

  const server = () => app.getHttpServer();
  const login = async (email: string, password: string) => {
    const res = await request(server()).post("/merchant/auth/login").send({ email, password });
    expect(res.status).toBe(200);
    return { auth: `Bearer ${res.body.token as string}`, user: res.body.user as { platformAdmin: boolean; tenantId: string } };
  };

  it("lets a platform admin add numbers, create a salon with an owner and a number, and route its messages", async () => {
    const staff = await login(STAFF.email, STAFF.password);
    expect(staff.user.platformAdmin).toBe(false);
    // A shop login, even an owner's, is not an operator: the admin area does not know it.
    expect((await request(server()).get("/merchant/admin/overview").set("authorization", staff.auth)).status).toBe(401);

    const { auth } = await operatorAuth(app);
    const before = await request(server()).get("/merchant/admin/overview").set("authorization", auth);
    expect(before.status).toBe(200);
    expect(before.body.tenants.map((t: { tenant: { slug: string } }) => t.tenant.slug)).toEqual(["seed"]);
    expect(before.body.verticals.filter((v: { group: string }) => v.group === "enterprise").map((v: { id: string; label: string }) => `${v.id}: ${v.label}`).sort()).toEqual(["distributor: Distributors", "sales: Sales Desk"]);
    expect(before.body.verticals.map((v: { id: string }) => v.id).sort()).toEqual(["academy", "distributor", "events", "grocery", "resort", "restaurant", "retail", "sales", "salon", "sports", "travel"]);

    const added = await request(server())
      .post("/merchant/admin/numbers")
      .set("authorization", auth)
      .send({ phoneNumberId: "300000000000001", wabaId: "400000000000001", displayPhone: "+971 50 111 1111", accessToken: "EAAB-a-long-enough-system-user-token", label: "SIM 1" });
    expect(added.status).toBe(201);
    expect(added.body).toMatchObject({ phoneNumberId: "300000000000001", tenantId: null, label: "SIM 1" });
    expect(added.body.accessToken).toBeUndefined();
    expect((await request(server()).post("/merchant/admin/numbers").set("authorization", auth).send({ ...added.body, accessToken: "EAAB-a-long-enough-system-user-token" })).status).toBe(409);

    // A number pasted from WhatsApp or Meta comes with hidden marks, dashes and brackets: it is tidied, not refused.
    const pasted = await request(server()).post("/merchant/admin/numbers").set("authorization", auth).send({ phoneNumberId: "300000000000002", wabaId: "400000000000001", displayPhone: "\u202a00971 (50) 222-2222\u202c", accessToken: "EAAB-a-long-enough-system-user-token" });
    expect(pasted.status).toBe(201);
    expect(pasted.body.displayPhone).toBe("+971 50 222 2222");
    const wrong = await request(server()).post("/merchant/admin/numbers").set("authorization", auth).send({ phoneNumberId: "300000000000003", wabaId: "400000000000001", displayPhone: "050 call me", accessToken: "EAAB-a-long-enough-system-user-token" });
    expect(wrong.status).toBe(400);
    expect(wrong.body.message).toBe("displayPhone: enter the number with its country code, like +971 50 123 4567");

    // Getting the number ready on WhatsApp from Admin: verify the SIM, register, name, profile, picture.
    const setup = (path: string, body: unknown = {}) => request(server()).post(`/merchant/admin/numbers/${added.body.id}/whatsapp/${path}`).set("authorization", auth).send(body as object);
    const fresh = await request(server()).get(`/merchant/admin/numbers/${added.body.id}/whatsapp`).set("authorization", auth);
    expect(fresh.status).toBe(200);
    expect(fresh.body.number).toMatchObject({ status: "PENDING", codeVerificationStatus: "NOT_VERIFIED" });
    expect(JSON.stringify(fresh.body)).not.toContain("EAAB");
    const early = await setup("register", { pin: "212834" });
    expect(early.status).toBe(400);
    expect(early.body.message).toBe("Meta said: verify the number before registering it (code 100)");
    expect((await setup("request-code", { method: "SMS" })).status).toBe(204);
    expect((await setup("request-code", { method: "PIGEON" })).status).toBe(400);
    expect((await setup("verify-code", { code: "000000" })).status).toBe(400);
    expect((await setup("verify-code", { code: "123 456" })).body.number.codeVerificationStatus).toBe("VERIFIED");
    expect((await setup("register", { pin: "12345" })).body.message).toBe("pin: must be 6 digits");
    expect((await setup("register", { pin: "212834" })).body.number.status).toBe("CONNECTED");
    expect((await setup("display-name", { name: "RAZAT Cafe" })).body.number).toMatchObject({ newDisplayName: "RAZAT Cafe", newNameStatus: "APPROVED" });
    expect((await setup("register", { pin: "212834" })).body.number).toMatchObject({ verifiedName: "RAZAT Cafe" });
    expect((await setup("profile", { about: "" })).status).toBe(400);
    expect((await setup("profile", { websites: ["razat.example"] })).status).toBe(400);
    expect((await setup("profile", { about: "Coffee for your event", websites: ["https://razat.example/"], email: "" })).body.profile).toMatchObject({ about: "Coffee for your event", websites: ["https://razat.example/"] });
    expect((await setup("picture", { dataUrl: "data:image/gif;base64,R0lGODlhAQABAAAAACw=" + "A".repeat(20) })).status).toBe(400);
    const pictured = await setup("picture", { dataUrl: `data:image/png;base64,${Buffer.from("not really a png, but bytes").toString("base64")}` });
    expect(pictured.status).toBe(200);
    expect(pictured.body.profile.pictureUrl).toContain("picture_1");
    expect((await request(server()).get("/merchant/admin/numbers/nope/whatsapp").set("authorization", auth)).status).toBe(404);

    const created = await request(server())
      .post("/merchant/admin/tenants")
      .set("authorization", auth)
      .send({ name: "Glow Salon", blueprintId: "salon", ownerEmail: "Owner@Glow.test", ownerName: "Lina", numberId: added.body.id });
    expect(created.status).toBe(201);
    expect(created.body.tenant).toMatchObject({ name: "Glow Salon", slug: "glow-salon", blueprintId: "salon" });
    expect(created.body.owner).toMatchObject({ email: "owner@glow.test" });
    expect(created.body.channel).toMatchObject({ phoneNumberId: "300000000000001", displayPhone: "+971 50 111 1111" });
    const tempPassword = created.body.owner.temporaryPassword as string;
    expect(tempPassword).toHaveLength(14);
    expect((await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Glow Salon", blueprintId: "salon", ownerEmail: "owner@glow.test", ownerName: "Lina" })).status).toBe(409);
    expect((await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "X", blueprintId: "salon", ownerEmail: "x@x.test", ownerName: "X" })).status).toBe(400);

    const after = await request(server()).get("/merchant/admin/overview").set("authorization", auth);
    expect(after.body.tenants[0]).toMatchObject({ tenant: { slug: "glow-salon" }, channel: { displayPhone: "+971 50 111 1111" }, owners: [{ email: "owner@glow.test" }] });
    expect(after.body.numbers[0].tenantId).toBe(created.body.tenant.id);

    // The new owner signs in and sees the salon demo catalog and staff, with fresh ids.
    const owner = await login("owner@glow.test", tempPassword);
    expect(owner.user.tenantId).toBe(created.body.tenant.id);
    const catalog = await request(server()).get("/merchant/catalog").set("authorization", owner.auth);
    expect(catalog.body.offerings.map((o: { name: { en: string } }) => o.name.en)).toEqual(["Haircut", "Blow dry", "Colour", "Manicure", "Pedicure"]);
    expect(catalog.body.offerings[0].id).not.toBe("svc_haircut");
    const team = await request(server()).get("/merchant/resources").set("authorization", owner.auth);
    expect(team.body.resources.map((r: { name: { en: string }; skills: string[] }) => [r.name.en, r.skills.length])).toEqual([["Sara", 0], ["Mona", 3]]);
    expect(team.body.resources[1].skills).toEqual(catalog.body.offerings.slice(0, 3).map((o: { id: string }) => o.id));

    // Messages to the new number reach the new tenant's bot.
    const conversations = app.get(ConversationService);
    for (const ev of parseWebhook(fixtures.textMessageWebhook("hi", { phoneNumberId: "300000000000001", from: "971500009999", profileName: "Noor" }))) await conversations.handleEvent(ev);
    const welcome = sender.to("971500009999").at(-1);
    expect(welcome && welcome.type === "interactive" && "body" in welcome.interactive ? welcome.interactive.body.text : welcome).toBe("Welcome to Glow Salon! What would you like to do?");

    // Releasing the number stops routing; assigning it to another tenant moves it.
    expect((await request(server()).post(`/merchant/admin/numbers/${added.body.id}/release`).set("authorization", auth)).body.tenantId).toBeNull();
    for (const ev of parseWebhook(fixtures.textMessageWebhook("hi again", { phoneNumberId: "300000000000001", from: "971500009999", profileName: "Noor" }))) await conversations.handleEvent(ev);
    expect(sender.to("971500009999")).toHaveLength(1);
    const moved = await request(server()).post(`/merchant/admin/numbers/${added.body.id}/assign`).set("authorization", auth).send({ tenantId: "tenant_seed" });
    expect(moved.body.tenantId).toBe("tenant_seed");
    expect((await request(server()).post("/merchant/admin/numbers/nope/assign").set("authorization", auth).send({ tenantId: "tenant_seed" })).status).toBe(404);

    // A business that gets a number has its WhatsApp templates sent to Meta at once; nobody has to press anything.
    const tpl = (tenantId: string) => request(server()).get(`/merchant/admin/tenants/${tenantId}/templates`).set("authorization", auth);
    const seeded = await tpl("tenant_seed");
    expect(seeded.status).toBe(200);
    expect(seeded.body.connected).toBe(true);
    expect(seeded.body.templates.map((t: { name: string }) => t.name)).toEqual(expect.arrayContaining(["ordr_order_status", "ordr_handoff_alert", "ordr_daily_summary"]));
    expect(seeded.body.templates.every((t: { status: string }) => t.status === "approved")).toBe(true);
    expect(JSON.stringify(seeded.body)).not.toContain("EAAB");
    const counted = (await request(server()).get("/merchant/admin/overview").set("authorization", auth)).body.tenants.find((t: { tenant: { id: string } }) => t.tenant.id === "tenant_seed");
    expect(counted.templates).toEqual({ approved: seeded.body.templates.length, waiting: 0, refused: 0 });
    // The salon lost its number: its templates stay as they were, and nothing new can be sent for it.
    const salon = await request(server()).post(`/merchant/admin/tenants/${created.body.tenant.id}/templates`).set("authorization", auth);
    expect(salon.status).toBe(200);
    expect(salon.body).toMatchObject({ connected: false, error: "This merchant has no WhatsApp number yet. Assign one first." });
    expect(salon.body.templates.length).toBeGreaterThan(0);
    // Sending again changes nothing that is already approved.
    const again = await request(server()).post("/merchant/admin/tenants/tenant_seed/templates").set("authorization", auth);
    expect(again.body.templates).toHaveLength(seeded.body.templates.length);
    expect(again.body.error).toBeUndefined();
    expect((await tpl("nope")).status).toBe(404);
    expect((await request(server()).get("/merchant/admin/tenants/tenant_seed/templates").set("authorization", staff.auth)).status).toBe(401);
    expect((await request(server()).post("/merchant/admin/tenants/tenant_seed/templates").set("authorization", staff.auth)).status).toBe(401);

    const reset = await request(server()).post(`/merchant/admin/tenants/${created.body.tenant.id}/owners/${created.body.owner.id}/reset-password`).set("authorization", auth);
    expect(reset.body).toMatchObject({ email: "owner@glow.test" });
    await login("owner@glow.test", reset.body.temporaryPassword);
    // A business called "API" must not take api.ordr.ae.
    const api = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "API", blueprintId: "salon", ownerEmail: "owner@api.test", ownerName: "Sam" });
    expect(api.status).toBe(201);
    expect(api.body.tenant.slug).toBe("api-2");

    // A distributor is created like any other merchant and starts with an empty order desk, and its marketing site's name stays free.
    const distributor = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Gulf Supplies Trading", blueprintId: "distributor", ownerEmail: "owner@gulf.test", ownerName: "Layla" });
    expect(distributor.status).toBe(201);
    expect(distributor.body.tenant).toMatchObject({ slug: "gulf-supplies-trading", blueprintId: "distributor" });
    const deskToken = (await request(server()).post("/merchant/auth/login").send({ email: "owner@gulf.test", password: distributor.body.owner.temporaryPassword }).expect(200)).body.token as string;
    const desk = await request(server()).get("/merchant/desk/overview").set("authorization", `Bearer ${deskToken}`);
    expect(desk.status).toBe(200);
    expect(desk.body).toMatchObject({ products: 0, orders: [] });
    expect((await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Distributors", blueprintId: "distributor", ownerEmail: "o@d.test", ownerName: "D" })).body.tenant.slug).not.toBe("distributors");
  });
  it("creates a grocery with the supermarket's own catalogue and delivery terms, and keeps that catalogue to groceries", async () => {
    const { auth } = await operatorAuth(app);
    const wrong = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Not A Grocery", blueprintId: "salon", ownerEmail: "x@salon.test", ownerName: "X", demoSet: "asas" });
    expect(wrong.status).toBe(400);

    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "ASAS Al Madina Supermarket", blueprintId: "grocery", ownerEmail: "owner@asas.test", ownerName: "Owner", demoSet: "asas" });
    expect(created.status).toBe(201);
    expect(created.body.tenant).toMatchObject({ slug: "asas-al-madina-supermarket", blueprintId: "grocery" });
    expect(created.body.tenant.settings).toMatchObject({ deliveryFeeMinor: 0 });
    expect(created.body.tenant.settings.facts).toContain("Payment is cash on delivery.");

    const owner = await login("owner@asas.test", created.body.owner.temporaryPassword);
    const catalog = await request(server()).get("/merchant/catalog").set("authorization", owner.auth);
    expect(catalog.body.categories).toHaveLength(26);
    expect(catalog.body.categories[0].name).toEqual({ en: "Fresh fruits", ar: "فواكه طازجة" });
    expect(catalog.body.offerings).toHaveLength(518);
    const apples = catalog.body.offerings.find((o: { name: { en: string } }) => o.name.en === "Royal Gala apples, 1 kg");
    expect(apples).toMatchObject({ type: "product", priceMinor: 850, currency: "AED", description: { en: "On offer, was AED 10.50" } });
    expect(apples.imageUrl).toMatch(/^https:\/\/asasalmadinasupermarket\.shop\/media\//);
    // Every product has a name and a price; nothing from the website's own test rows came along.
    expect(catalog.body.offerings.every((o: { name: { en: string }; priceMinor: number }) => o.name.en.length > 2 && o.priceMinor > 0)).toBe(true);
    expect(catalog.body.offerings.some((o: { name: { en: string } }) => /^demo /i.test(o.name.en))).toBe(false);

    // The plain grocery demo is a small made-up shop with a delivery fee.
    const example = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Corner Grocery", blueprintId: "grocery", ownerEmail: "owner@corner.test", ownerName: "Owner" });
    expect(example.status).toBe(201);
    expect(example.body.tenant.settings).toMatchObject({ deliveryFeeMinor: 1000 });
    const corner = await login("owner@corner.test", example.body.owner.temporaryPassword);
    expect((await request(server()).get("/merchant/catalog").set("authorization", corner.auth)).body.offerings).toHaveLength(41);
  });

  it("creates an academy with its timetable, coaches and passes under fresh ids", async () => {
    const { auth } = await operatorAuth(app);
    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Blade Academy", blueprintId: "academy", ownerEmail: "owner@blade.test", ownerName: "Sami" });
    expect(created.status).toBe(201);
    expect(created.body.tenant).toMatchObject({ slug: "blade-academy", blueprintId: "academy" });
    expect(created.body.tenant.settings.facts).toBeTruthy();

    const owner = await login("owner@blade.test", created.body.owner.temporaryPassword);
    const classes = await request(server()).get("/merchant/classes").set("authorization", owner.auth);
    expect(classes.status).toBe(200);
    const { programs, schedules, coaches, plans } = classes.body as { programs: Array<{ id: string; name: { en: string } }>; schedules: Array<{ id: string; offeringId: string; resourceId?: string }>; coaches: Array<{ id: string }>; plans: Array<{ name: { en: string } }> };
    expect(programs.map((p) => p.name.en)).toEqual(["Kids Foil Beginners", "Junior Épée", "Adult Sabre"]);
    expect(schedules).toHaveLength(7);
    // Every class time points at this academy's own program and coach, not at the demo's ids.
    expect(schedules.every((s) => programs.some((p) => p.id === s.offeringId) && coaches.some((c) => c.id === s.resourceId))).toBe(true);
    expect(schedules.some((s) => s.id === "cls_kids_mon" || s.offeringId === "cls_kids_foil" || s.resourceId === "res_coach_omar")).toBe(false);
    expect(plans.map((p) => p.name.en)).toEqual(["10 sessions", "Monthly unlimited", "Term, twice a week"]);

    // Without the tick there are no made-up people: a real academy starts with its own.
    expect((await request(server()).get("/merchant/classes/participants").set("authorization", owner.auth)).body.participants).toEqual([]);

    // A demo academy can come with sample families, passes and a lived-in fortnight of classes.
    const demo = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Demo Fencing", blueprintId: "academy", ownerEmail: "owner@demofencing.test", ownerName: "Demo", sampleBookings: true });
    expect(demo.status).toBe(201);
    const demoOwner = await login("owner@demofencing.test", demo.body.owner.temporaryPassword);
    const people = (await request(server()).get("/merchant/classes/participants").set("authorization", demoOwner.auth)).body.participants as Array<{ name: string; customer?: { name?: string; phone?: string }; passes: Array<{ sessionsUsed: number }> }>;
    expect(people).toHaveLength(17);
    // The sample parents have a name and no phone number: nothing can be sent to them.
    expect(people.every((p) => p.customer?.name && p.customer.phone === undefined)).toBe(true);
    expect(people.find((p) => p.name === "Lina Haddad")!.passes[0]!.sessionsUsed).toBeGreaterThan(0);
    // The academy's own day (Dubai, four hours ahead): late in the UTC evening it is already tomorrow there.
    const today = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
    const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
    const sessions = (await request(server()).get(`/merchant/classes/sessions?from=${day(-7)}&to=${day(13)}`).set("authorization", demoOwner.auth)).body.sessions as Array<{ scheduleId: string; startAt: string; capacity: number; booked: number; waitlisted: number }>;
    expect(sessions.every((s) => s.booked <= s.capacity)).toBe(true);
    const saturdays = sessions.filter((s) => s.capacity === 7);
    // The small Saturday class is full; the ones still to come have people waiting, the ones gone by do not.
    expect(saturdays.length).toBeGreaterThanOrEqual(2);
    for (const s of saturdays) expect(s).toMatchObject({ booked: 7, waitlisted: new Date(s.startAt) > new Date() ? 3 : 0 });

    // A salon has no classes: the same address refuses.
    const salon = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Glow Salon", blueprintId: "salon", ownerEmail: "owner@glow.test", ownerName: "Lina" });
    const salonOwner = await login("owner@glow.test", salon.body.owner.temporaryPassword);
    expect((await request(server()).get("/merchant/classes").set("authorization", salonOwner.auth)).status).toBe(403);
    // And only an academy is offered the class message template.
    const defaults = async (a: string) => ((await request(server()).get("/merchant/templates").set("authorization", a)).body.defaults as Array<{ name: string }>).map((d) => d.name);
    expect(await defaults(owner.auth)).toContain("ordr_class_update");
    expect(await defaults(salonOwner.auth)).not.toContain("ordr_class_update");
  });
  it("creates an events business with its packages, stations, team and head counts, and a busy fortnight when asked", async () => {
    const { auth } = await operatorAuth(app);
    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Bean Cart", blueprintId: "events", ownerEmail: "owner@beancart.test", ownerName: "Sami" });
    expect(created.status).toBe(201);
    expect(created.body.tenant).toMatchObject({ slug: "bean-cart", blueprintId: "events" });
    // The public page is ready from the first minute.
    expect(created.body.tenant.settings.site).toMatchObject({ published: true });
    const site = await request(server()).get("/v1/sites/bean-cart");
    expect(site.status).toBe(200);
    expect(site.body).toMatchObject({ name: "Bean Cart", vertical: "events", headline: "Brewed fresh, Served your way." });
    expect(site.body.categories[0].items.map((i: { name: string; price: string }) => [i.name, i.price])[3]).toEqual(["100 cups", "AED 1,600.00"]);

    const owner = await login("owner@beancart.test", created.body.owner.temporaryPassword);
    const { rules, packages } = (await request(server()).get("/merchant/events/rules").set("authorization", owner.auth)).body as { rules: { staffing: Record<string, Record<string, number>> }; packages: Array<{ id: string; name: string; priceMinor: number }> };
    expect(packages.map((p) => [p.name, p.priceMinor])).toEqual([["30 cups", 75000], ["50 cups", 90000], ["70 cups", 120000], ["100 cups", 160000], ["150 cups", 230000], ["200 cups", 300000]]);
    // The head counts follow this business's own package ids, not the demo's.
    expect(Object.keys(rules.staffing).sort()).toEqual(packages.map((p) => p.id).sort());
    expect(Object.keys(rules.staffing).some((id) => id.startsWith("pkg_"))).toBe(false);
    expect(rules.staffing[packages.find((p) => p.name === "200 cups")!.id]).toEqual({ barista: 3, assistant: 2 });
    const team = (await request(server()).get("/merchant/events/team").set("authorization", owner.auth)).body as { staff: Array<{ name: string; phone: string }> };
    // Without the tick there are no made-up people or requests: a real business starts with its own.
    expect(team.staff).toEqual([]);
    expect((await request(server()).get("/merchant/orders?scope=all").set("authorization", owner.auth)).body.orders).toEqual([]);

    const demo = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Demo Coffee Cart", blueprintId: "events", ownerEmail: "owner@democart.test", ownerName: "Demo", sampleBookings: true });
    expect(demo.status).toBe(201);
    const demoOwner = await login("owner@democart.test", demo.body.owner.temporaryPassword);
    const demoTeam = (await request(server()).get("/merchant/events/team").set("authorization", demoOwner.auth)).body as { staff: Array<{ name: string; phone: string }> };
    expect(demoTeam.staff).toHaveLength(8);
    // Demo numbers only: nothing can reach a real phone.
    expect(demoTeam.staff.every((p) => p.phone.startsWith("000"))).toBe(true);
    type Row = { status: string; customer: { name: string; waId: string }; event: { depositPaid: boolean; venue: string; staffing: { status: string; assignments: Array<{ sendError?: string }> } } };
    const orders = (await request(server()).get("/merchant/orders?scope=all").set("authorization", demoOwner.auth)).body.orders as Row[];
    expect(orders).toHaveLength(5);
    expect(orders.every((o) => o.customer.waId.startsWith("000") && o.event.venue)).toBe(true);
    // No WhatsApp number is connected yet, but the example people have nobody to reach: the demo shows no failed messages.
    expect(orders.flatMap((o) => o.event.staffing.assignments).some((a) => a.sendError)).toBe(false);
    expect(orders.flatMap((o) => o.event.staffing.assignments).length).toBeGreaterThan(5);
    const by = (name: string) => orders.find((o) => o.customer.name === name)!;
    expect(by("Noura Al Suwaidi")).toMatchObject({ status: "confirmed", event: { depositPaid: true, staffing: { status: "fully_staffed" } } });
    expect(by("Faisal Al Hammadi")).toMatchObject({ status: "requested", event: { depositPaid: true, staffing: { status: "fully_staffed" } } });
    expect(by("Hessa Al Mazrouei")).toMatchObject({ status: "requested", event: { depositPaid: false } });
    expect(by("Hessa Al Mazrouei").event.staffing.status).not.toBe("fully_staffed");
    expect(by("Omar Darwish")).toMatchObject({ status: "requested", event: { depositPaid: false } });
    expect(by("Latifa Bin Rashid")).toMatchObject({ status: "requested", event: { depositPaid: true } });

    // A salon has no event team: the same address refuses, and it is not offered the team's message templates.
    const salon = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Glow Salon", blueprintId: "salon", ownerEmail: "owner@glow.test", ownerName: "Lina" });
    const salonOwner = await login("owner@glow.test", salon.body.owner.temporaryPassword);
    expect((await request(server()).get("/merchant/events/team").set("authorization", salonOwner.auth)).status).toBe(400);
    const defaults = async (a: string) => ((await request(server()).get("/merchant/templates").set("authorization", a)).body.defaults as Array<{ name: string }>).map((d) => d.name);
    expect(await defaults(owner.auth)).toEqual(expect.arrayContaining(["ordr_staff_invite", "ordr_staff_update"]));
    expect(await defaults(salonOwner.auth)).not.toContain("ordr_staff_invite");
    expect(await defaults(owner.auth)).not.toContain("ordr_class_update");
  });

  it("creates a sales company with its price list, and with the sample a team and a month of leads at different stages", async () => {
    const { auth } = await operatorAuth(app);
    const plain = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Plain Materials", blueprintId: "sales", ownerEmail: "owner@plain.test", ownerName: "Owner" });
    expect(plain.status).toBe(201);
    const plainOwner = await login("owner@plain.test", plain.body.owner.temporaryPassword);
    // Without the tick there is a price list and nothing made up: no team, no customers.
    expect((await request(server()).get("/merchant/sales/products").set("authorization", plainOwner.auth)).body.products).toHaveLength(14);
    expect((await request(server()).get("/merchant/sales/team").set("authorization", plainOwner.auth)).body.team).toEqual([]);
    expect((await request(server()).get("/merchant/sales/accounts").set("authorization", plainOwner.auth)).body.accounts).toEqual([]);
    // "sales" is a name ordr.ae keeps for itself.
    expect((await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Sales", slug: "sales", blueprintId: "sales", ownerEmail: "x@sales.test", ownerName: "X" })).body.tenant?.slug).not.toBe("sales");

    const demo = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Demo Building Materials", blueprintId: "sales", ownerEmail: "owner@demomaterials.test", ownerName: "Demo", sampleBookings: true });
    expect(demo.status).toBe(201);
    const owner = await login("owner@demomaterials.test", demo.body.owner.temporaryPassword);
    const get = async (path: string) => (await request(server()).get(path).set("authorization", owner.auth)).body;
    const team = (await get("/merchant/sales/team")).team as Array<{ name: string; role: string; phone: string }>;
    expect(team.map((m) => m.role).sort()).toEqual(["agent", "agent", "agent", "coordinator", "manager"]);
    // The example people have numbers no phone can have.
    expect(team.every((m) => m.phone.startsWith("000"))).toBe(true);
    expect((await get("/merchant/sales/accounts")).accounts).toHaveLength(9);
    const enquiries = (await get("/merchant/sales/enquiries")).enquiries as Array<{ status: string; stage: string }>;
    expect(enquiries).toHaveLength(8);
    expect(enquiries.filter((e) => e.status === "won")).toHaveLength(1);
    expect(enquiries.filter((e) => e.status === "lost")).toHaveLength(1);
    const quotations = (await get("/merchant/sales/quotations")).quotations as Array<{ number: string; status: string; maxDiscountPercent: number; approval?: { reasons: string[]; decidedByName?: string } }>;
    expect(quotations.map((q) => q.status).sort()).toEqual(["approved", "awaiting_approval", "draft", "lost", "sent", "sent", "won"]);
    // The 8% one waits for the manager; the 4% ones went through on their own.
    expect(quotations.find((q) => q.status === "awaiting_approval")).toMatchObject({ maxDiscountPercent: 8, approval: { reasons: [expect.stringContaining("8%")] } });
    expect(quotations.find((q) => q.status === "approved")!.approval).toBeUndefined();
    // Nothing left the platform: every message went to a demo number or nowhere.
    expect(sender.sent.every((m) => m.target.to.startsWith("000"))).toBe(true);
    expect(await get("/merchant/sales/overview")).toMatchObject({ teamSize: 5, awaitingApproval: 1, wonThisMonth: 1, lostThisMonth: 1 });
    // The sales company is offered the sales messages and not the event team's.
    const defaults = ((await get("/merchant/templates")).defaults as Array<{ name: string }>).map((d) => d.name);
    expect(defaults).toEqual(expect.arrayContaining(["ordr_sales_approval", "ordr_sales_update", "ordr_sales_daily"]));
    expect(defaults).not.toContain("ordr_staff_invite");
  });
});

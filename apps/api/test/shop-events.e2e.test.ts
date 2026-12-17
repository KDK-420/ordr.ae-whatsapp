import "reflect-metadata";
import { existsSync } from "node:fs";
import { join } from "node:path";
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

const ADMIN = { email: "ops@ordr.test", password: "platform-password-1" };
const STAFF = { email: "staff@demo.test", password: "staff-password-123" };

describe("an events business with a shop", () => {
  let app: INestApplication;
  let sender: FakeSender;

  beforeEach(async () => {
    const config = loadConfig({ META_APP_SECRET: "test-app-secret", META_VERIFY_TOKEN: "test-verify-token", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000" });
    const seed = seedTenantFromConfig(config);
    sender = new FakeSender();
    const users = new InMemoryUserRepository([
      { tenantId: seed.tenant.id, email: ADMIN.email, name: "Ops", role: "owner", isPlatformAdmin: true, passwordHash: hashPassword(ADMIN.password) },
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


  it("runs a coffee shop beside the events: packages stay off the menu, shop orders have their own flow, events keep theirs", async () => {
    const { auth } = await login(ADMIN.email, ADMIN.password);
    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Razat Cafe", blueprintId: "events", ownerEmail: "owner@razat.test", ownerName: "Sami", demoSet: "coffee", sampleBookings: true });
    expect(created.status).toBe(201);
    expect(created.body.tenant.settings.modules).toEqual(["storefront", "pos", "kds", "inventory", "whatsapp"]);
    const owner = await login("owner@razat.test", created.body.owner.temporaryPassword);
    const a = { authorization: owner.auth };

    // The public store sells the coffee menu only; the event packages are not on it.
    const store = (await request(server()).get("/v1/store/razat-cafe").expect(200)).body;
    const names = store.categories.flatMap((c: { items: Array<{ name: string }> }) => c.items.map((i) => i.name));
    expect(names).toContain("Latte");
    expect(names).not.toContain("100 cups");
    expect(store.fulfillmentTypes).toEqual(expect.arrayContaining(["pickup", "delivery"]));
    const latte = store.categories.flatMap((c: { items: Array<{ id: string; name: string }> }) => c.items).find((i: { name: string }) => i.name === "Latte");
    const size = latte.modifierGroups.find((g: { minSelect: number }) => g.minSelect > 0);

    // A package cannot be sold as a shop item.
    const packages = (await request(server()).get("/merchant/events/rules").set(a)).body.packages as Array<{ id: string }>;
    await request(server()).post("/v1/store/razat-cafe/quote").send({ lines: [{ offeringId: packages[0]!.id, quantity: 1 }], fulfillmentType: "pickup" }).expect(400);

    // A web order starts as a shop order (placed), not as an event request.
    const lines = [{ offeringId: latte.id, quantity: 2, optionIds: size ? [size.options[0].id] : [] }];
    const placed = (await request(server()).post("/v1/store/razat-cafe/orders").send({ clientRef: "browser-1", fulfillmentType: "pickup", lines, name: "Noor", phone: "050 123 4567" }).expect(201)).body;
    expect(placed.order).toMatchObject({ status: "placed", fulfillmentType: "pickup" });

    // The kitchen board sees it and moves it along the shop flow.
    const ticket = (await request(server()).get("/merchant/kds/board").set(a).expect(200)).body.tickets[0];
    expect(ticket).toMatchObject({ source: "web", column: "new" });
    await request(server()).post(`/merchant/kds/orders/${ticket.orderId}/advance`).set(a).send({ action: "start" }).expect(200);
    expect((await request(server()).get(`/v1/store/razat-cafe/orders/${placed.token}`).expect(200)).body).toMatchObject({ status: "preparing" });

    // Stock before the till sale: the web order already took its share.
    const onHand = async () => ((await request(server()).get("/merchant/inventory/overview").set(a).expect(200)).body.items as Array<{ onHand: number }>).reduce((n, i) => n + i.onHand, 0);
    const before = await onHand();
    expect(before).toBeGreaterThan(0);
    // A till sale works too, and the stock follows it.
    const sale = await request(server()).post("/merchant/pos/orders").set(a).send({ clientRef: "till-1-0001", fulfillmentType: "pickup", lines, payment: { method: "cash", tenderedMinor: 10000 } });
    expect(sale.status, JSON.stringify(sale.body)).toBe(201);
    expect(await onHand()).toBeLessThan(before);

    // Two boards: the events keep their own flow, the shop has its own.
    type Board = { orders: Array<{ id: string; kind: string; status: string; allowedEvents: string[] }>; states?: { states: string[] } };
    const events = (await request(server()).get("/merchant/orders?scope=all&kind=events").set(a).expect(200)).body as Board;
    const shop = (await request(server()).get("/merchant/orders?scope=all&kind=shop").set(a).expect(200)).body as Board;
    expect(events.orders.length).toBe(5);
    expect(events.orders.every((o) => o.kind === "booking")).toBe(true);
    expect(shop.orders).toHaveLength(2);
    expect(shop.orders.every((o) => o.kind === "order")).toBe(true);
    expect(shop.orders.find((o) => o.id === ticket.orderId)).toMatchObject({ status: "preparing" });
    // The shop flow offers kitchen steps; the event flow does not.
    expect(shop.orders.find((o) => o.id === ticket.orderId)!.allowedEvents).toContain("ready");
    expect(events.orders.flatMap((o) => o.allowedEvents)).not.toContain("ready");
  });

  it("takes an event request from the public site: packages, free days and times, then a request the office confirms", async () => {
    const { auth } = await login(ADMIN.email, ADMIN.password);
    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Razat Cafe", blueprintId: "events", ownerEmail: "owner@razat.test", ownerName: "Sami", demoSet: "coffee" });
    const owner = await login("owner@razat.test", created.body.owner.temporaryPassword);
    const info = (await request(server()).get("/v1/store/razat-cafe/events").expect(200)).body;
    expect(info.packages.map((p: { name: string; total: string }) => [p.name, p.total])[0]).toEqual(["30 cups", "AED 787.50"]);
    expect(info.depositPercent).toBeGreaterThan(0);
    expect(info.packages[0].deposit).toMatch(/^AED/);
    const pkg = info.packages[1].id as string;
    const { dates } = (await request(server()).get(`/v1/store/razat-cafe/events/dates?package=${pkg}&days=14`).expect(200)).body as { dates: string[] };
    expect(dates.length).toBeGreaterThan(3);
    const { times } = (await request(server()).get(`/v1/store/razat-cafe/events/times?package=${pkg}&date=${dates[2]}`).expect(200)).body as { times: Array<{ startAt: string; label: string }> };
    expect(times.length).toBeGreaterThan(0);
    const body = { packageId: pkg, startAt: times[0]!.startAt, eventType: "Birthday", emirate: "Dubai", venue: "Example Villa, Al Barsha", guests: 40, name: "Layla", phone: "050 765 4321" };
    // Details are checked before anything is held.
    await request(server()).post("/v1/store/razat-cafe/events/requests").send({ ...body, emirate: "Mars" }).expect(400);
    await request(server()).post("/v1/store/razat-cafe/events/requests").send({ ...body, phone: "12" }).expect(400);
    const made = (await request(server()).post("/v1/store/razat-cafe/events/requests").send(body).expect(201)).body;
    expect(made).toMatchObject({ status: "requested", total: "AED 945.00" });
    expect(made.depositMinor).toBeGreaterThan(0);
    // The office sees it on the events board, with the customer's details; the shop board does not.
    const board = (await request(server()).get("/merchant/orders?scope=all&kind=events").set("authorization", owner.auth).expect(200)).body.orders as Array<{ number: number; status: string; customer: { name: string }; event: { venue: string } }>;
    expect(board.find((o) => o.number === made.number)).toMatchObject({ status: "requested", customer: { name: "Layla" }, event: { venue: "Example Villa, Al Barsha" } });
    expect((await request(server()).get("/merchant/orders?scope=all&kind=shop").set("authorization", owner.auth).expect(200)).body.orders).toEqual([]);
    // A business without events has nothing on this address.
    await request(server()).get("/v1/store/nobody/events").expect(404);
  });
  it("Admin can add the coffee shop to an events business that already exists, once, without touching its page or colours", async () => {
    const { auth } = await login(ADMIN.email, ADMIN.password);
    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Old Razat", blueprintId: "events", ownerEmail: "owner@old.test", ownerName: "Sami" });
    expect(created.body.tenant.settings.modules).toBeUndefined();
    const before = created.body.tenant.settings as Record<string, unknown>;
    const owner = await login("owner@old.test", created.body.owner.temporaryPassword);
    expect((await request(server()).get("/merchant/suite").set("authorization", owner.auth).expect(200)).body.modules).toEqual(["whatsapp"]);
    const id = created.body.tenant.id as string;
    await request(server()).post(`/merchant/admin/tenants/${id}/shop`).set("authorization", owner.auth).send({}).expect(403);
    const added = (await request(server()).post(`/merchant/admin/tenants/${id}/shop`).set("authorization", auth).send({}).expect(200)).body;
    expect(added.modules).toEqual(["storefront", "pos", "kds", "inventory", "whatsapp"]);
    const menu = (await request(server()).get("/merchant/catalog").set("authorization", owner.auth).expect(200)).body.offerings as Array<{ type: string }>;
    expect(menu.filter((o) => o.type === "product").length).toBeGreaterThan(10);
    expect(menu.filter((o) => o.type === "service")).toHaveLength(6);
    expect((await request(server()).get("/merchant/kds/board").set("authorization", owner.auth).expect(200)).body).toHaveProperty("tickets");
    // The page, address and colours it had are still its own.
    const after = (await request(server()).get("/merchant/admin/overview").set("authorization", auth).expect(200)).body.tenants.find((t: { tenant: { id: string } }) => t.tenant.id === id).tenant.settings as Record<string, unknown>;
    expect(after.site).toEqual(before.site);
    expect(after.theme).toEqual(before.theme);
    // A second time would double the menu: refused.
    await request(server()).post(`/merchant/admin/tenants/${id}/shop`).set("authorization", auth).send({}).expect(409);
  });
  it("Admin loads RAZAT's own menu: the example items are switched off, the new menu is on the store and the kitchen stations, a second time is refused", async () => {
    const { auth } = await login(ADMIN.email, ADMIN.password);
    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "RAZAT Cafe", blueprintId: "events", ownerEmail: "owner@razat.test", ownerName: "Sami", demoSet: "coffee" });
    const id = created.body.tenant.id as string;
    const owner = await login("owner@razat.test", created.body.owner.temporaryPassword);
    await request(server()).post(`/merchant/admin/tenants/${id}/menu`).set("authorization", owner.auth).send({ menu: "razat" }).expect(403);
    const loaded = (await request(server()).post(`/merchant/admin/tenants/${id}/menu`).set("authorization", auth).send({ menu: "razat" }).expect(200)).body;
    expect(loaded).toEqual({ categories: 5, items: 52 });
    const store = (await request(server()).get("/v1/store/razat-cafe").expect(200)).body as { categories: Array<{ name: string; items: Array<{ name: string; price: string }> }> };
    expect(store.categories.map((c) => c.name)).toEqual(["Hot Coffee", "Cold Coffee", "Sweets", "Drinks", "Soft Drinks"]);
    const hot = store.categories[0]!.items;
    expect(hot).toHaveLength(18);
    expect(hot.find((i) => i.name === "Espresso")?.price).toBe("AED 15.00");
    expect(store.categories.flatMap((c) => c.items).some((i) => i.name === "Latte" && i.price === "AED 18.00")).toBe(false);
    // Every item has its photo, and the file is really there.
    const all = (await request(server()).get("/merchant/catalog").set("authorization", owner.auth).expect(200)).body.offerings as Array<{ name: { en: string }; type: string; isActive: boolean; imageUrl?: string | null }>;
    const razat = all.filter((o) => o.type === "product" && o.isActive && o.imageUrl?.startsWith("/art/razat/"));
    expect(razat).toHaveLength(52);
    for (const o of razat) expect(existsSync(join(__dirname, "../../dashboard/public", o.imageUrl!)), o.name.en).toBe(true);
    expect(existsSync(join(__dirname, "../../dashboard/public/art/razat/logo.jpg"))).toBe(true);
    // Every new category is served by a station, so tickets reach the display.
    const branch = (await request(server()).get("/merchant/suite").set("authorization", owner.auth).expect(200)).body.branches[0] as { stations: Array<{ name: string; categoryIds: string[] }> };
    expect(branch.stations.find((st) => st.name === "Bar")?.categoryIds).toHaveLength(4);
    expect(branch.stations.find((st) => st.name === "Bakery")?.categoryIds).toHaveLength(1);
    await request(server()).post(`/merchant/admin/tenants/${id}/menu`).set("authorization", auth).send({ menu: "razat" }).expect(409);
  });
  it("a guest scans the code on a table: a dine-in order for that table reaches the kitchen", async () => {
    const { auth } = await login(ADMIN.email, ADMIN.password);
    const created = await request(server()).post("/merchant/admin/tenants").set("authorization", auth).send({ name: "Razat Cafe", blueprintId: "events", ownerEmail: "owner@razat.test", ownerName: "Sami", demoSet: "coffee" });
    const owner = await login("owner@razat.test", created.body.owner.temporaryPassword);
    const store = (await request(server()).get("/v1/store/razat-cafe").expect(200)).body;
    expect(store.dineIn).toBe(true);
    const espresso = store.categories.flatMap((c: { items: Array<{ id: string; name: string; modifierGroups: unknown[] }> }) => c.items).find((i: { modifierGroups: unknown[] }) => i.modifierGroups.length === 0);
    const lines = [{ offeringId: espresso.id, quantity: 1 }];
    const quote = (await request(server()).post("/v1/store/razat-cafe/quote").send({ lines, fulfillmentType: "dine_in" }).expect(200)).body;
    expect(quote.deliveryFeeMinor).toBe(0);
    const body = { clientRef: "table-scan-1", fulfillmentType: "dine_in", lines, name: "Noor", phone: "050 123 4567" };
    await request(server()).post("/v1/store/razat-cafe/orders").send(body).expect(400);
    await request(server()).post("/v1/store/razat-cafe/orders").send({ ...body, tableLabel: "<script>" }).expect(400);
    const placed = (await request(server()).post("/v1/store/razat-cafe/orders").send({ ...body, tableLabel: "T4" }).expect(201)).body;
    expect(placed.order).toMatchObject({ fulfillmentType: "dine_in", table: "T4", steps: ["placed", "preparing", "ready", "completed"] });
    const ticket = (await request(server()).get("/merchant/kds/board").set("authorization", owner.auth).expect(200)).body.tickets[0];
    expect(ticket).toMatchObject({ fulfillmentType: "dine_in", tableLabel: "T4" });
  });
});


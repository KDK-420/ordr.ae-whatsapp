import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { addItem, emptyCart, localDateKey } from "@ordr/domain";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { ClassService } from "../src/classes/class.service";
import { loadConfig } from "../src/config";
import { OrderService } from "../src/orders/order.service";
import { DailySummaryService } from "../src/reports/daily-summary.service";
import { SchedulingService } from "../src/scheduling/scheduling.service";
import { operatorAuth } from "./helpers/operator";

const EMAIL = "owner@academy.test";
const PASSWORD = "very-secret-password";
/** Monday 7 December 2026, 08:00 in Dubai: the class timetable's clock. Sales are stamped with the real time. */
const NOW = new Date("2026-12-07T04:00:00.000Z");
const MONDAY = "2026-12-07";
const TENANT = "tenant_seed";

describe("money records and financial reports", () => {
  let app: INestApplication;
  let sender: FakeSender;
  let conversations: InMemoryConversationRepository;
  let tenants: InMemoryTenantRepository;
  let auth: { authorization: string };
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: "academy", SEED_TENANT_NAME: "Demo Academy", SEED_TENANT_SLUG: "demo-academy", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
  const server = () => app.getHttpServer();
  const post = (path: string, body: unknown = {}) => request(server()).post(path).set(auth).send(body as object);
  const get = (path: string) => request(server()).get(path).set(auth);
  const addChild = async (name: string, phone: string): Promise<{ id: string; customerId: string }> => (await post("/merchant/classes/participants", { name, phone, birthYear: 2017 }).expect(201)).body;
  /** A private lesson ordered on WhatsApp: AED 200. */
  const lesson = async (waId: string) => {
    const customer = await conversations.upsertCustomer(TENANT, waId, "Huda");
    const cart = addItem(emptyCart("AED"), { offeringId: "svc_private_60", title: "Private lesson", quantity: 1, unitPriceMinor: 20000, modifiers: [] });
    return app.get(OrderService).place({ tenantId: TENANT, customerId: customer.id, cart, fulfillmentType: "in_store" });
  };

  beforeEach(async () => {
    sender = new FakeSender();
    conversations = new InMemoryConversationRepository();
    tenants = new InMemoryTenantRepository([seedTenantFromConfig(config)]);
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { sender, tenants, conversations, sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    app.get(ClassService).now = () => NOW;
    app.get(SchedulingService).now = () => NOW;
    const token = (await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string;
    auth = { authorization: `Bearer ${token}` };
  });
  afterEach(async () => {
    await app.close();
  });

  it("records payments and refunds on an order, and never more than is owed or was received", async () => {
    const order = await lesson("971500000001");
    expect((await get(`/merchant/money/orders/${order.id}`).expect(200)).body).toMatchObject({ totalMinor: 20000, paidMinor: 0, dueMinor: 20000, refundableMinor: 0, entries: [] });
    await post(`/merchant/money/orders/${order.id}/payments`, { method: "bitcoin" }).expect(400);
    await post(`/merchant/money/orders/${order.id}/payments`, { method: "cash", amountMinor: 25000 }).expect(400);
    await post(`/merchant/money/orders/${order.id}/refunds`, { method: "cash" }).expect(400);

    const part = (await post(`/merchant/money/orders/${order.id}/payments`, { method: "cash", amountMinor: 5000, note: "deposit" }).expect(201)).body;
    expect(part.order.paymentStatus).toBe("pending");
    expect(part.money).toMatchObject({ paidMinor: 5000, dueMinor: 15000 });
    // No amount: the rest.
    const rest = (await post(`/merchant/money/orders/${order.id}/payments`, { method: "card", reference: "POS 4411" }).expect(201)).body;
    expect(rest.order.paymentStatus).toBe("paid");
    expect(rest.money).toMatchObject({ paidMinor: 20000, dueMinor: 0, refundableMinor: 20000 });
    expect(rest.money.entries.map((e: { method: string; amountMinor: number; createdBy: string }) => [e.method, e.amountMinor, e.createdBy])).toEqual([["cash", 5000, `user:${EMAIL}`], ["card", 15000, `user:${EMAIL}`]]);
    await post(`/merchant/money/orders/${order.id}/payments`, { method: "cash" }).expect(400);

    await post(`/merchant/money/orders/${order.id}/refunds`, { method: "cash", amountMinor: 20001 }).expect(400);
    const some = (await post(`/merchant/money/orders/${order.id}/refunds`, { method: "cash", amountMinor: 5000, note: "left early" }).expect(201)).body;
    expect(some.order.paymentStatus).toBe("paid");
    // Money given back is not owed again, though it could be taken again.
    expect(some.money).toMatchObject({ paidMinor: 20000, refundedMinor: 5000, refundableMinor: 15000, dueMinor: 0, payableMinor: 5000 });
    const all = (await post(`/merchant/money/orders/${order.id}/refunds`, { method: "card" }).expect(201)).body;
    expect(all.order.paymentStatus).toBe("refunded");
    expect(all.money).toMatchObject({ refundedMinor: 20000, refundableMinor: 0 });

    // A cancelled order takes no payment.
    const second = await lesson("971500000002");
    await post(`/merchant/orders/${second.id}/transition`, { event: "cancel" }).expect(200);
    await post(`/merchant/money/orders/${second.id}/payments`, { method: "cash" }).expect(400);
    await get("/merchant/money/orders/nope").expect(404);
  });

  it("records what a pass and a single class were paid, and shows it on the roster", async () => {
    const adam = await addChild("Adam", "0501110001");
    const lina = await addChild("Lina", "0501110002");
    const pass = (await post("/merchant/classes/passes", { participantId: adam.id, name: "10 sessions", sessions: 10, validDays: 90, pricePaidMinor: 80000 }).expect(201)).body;
    expect((await get(`/merchant/money/passes/${pass.id}`).expect(200)).body).toMatchObject({ totalMinor: 80000, dueMinor: 80000 });
    expect((await post(`/merchant/money/passes/${pass.id}/payments`, { method: "transfer", amountMinor: 50000 }).expect(201)).body).toMatchObject({ paidMinor: 50000, dueMinor: 30000 });
    expect((await get(`/merchant/money/passes?ids=${pass.id},nope`).expect(200)).body).toEqual({ [pass.id]: { totalMinor: 80000, paidMinor: 50000, refundedMinor: 0, dueMinor: 30000 } });

    // Adam's place comes off his pass; Lina has no pass and pays for the one class at the venue.
    const adamSeat = (await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(201)).body;
    const linaSeat = (await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: lina.id }).expect(201)).body;
    const fee = (await get(`/merchant/money/places/${linaSeat.booking.id}`).expect(200)).body.totalMinor as number;
    expect(fee).toBeGreaterThan(0);
    expect((await get(`/merchant/money/sessions?scheduleId=cls_kids_mon&date=${MONDAY}`).expect(200)).body).toEqual({ [linaSeat.booking.id]: { feeMinor: fee, paidMinor: 0, refundedMinor: 0, dueMinor: fee } });
    await post(`/merchant/money/places/${adamSeat.booking.id}/payments`, { method: "cash" }).expect(400);
    expect((await post(`/merchant/money/places/${linaSeat.booking.id}/payments`, { method: "cash" }).expect(201)).body).toMatchObject({ paidMinor: fee, dueMinor: 0 });
    await post(`/merchant/money/places/${linaSeat.booking.id}/payments`, { method: "cash" }).expect(400);
    expect((await post(`/merchant/money/places/${linaSeat.booking.id}/refunds`, { method: "cash" }).expect(201)).body).toMatchObject({ refundedMinor: fee, dueMinor: 0, payableMinor: fee });
    await get("/merchant/money/sessions?scheduleId=cls_kids_mon").expect(400);
  });

  it("reports the period: sales of every kind, money in and out, what is owed, expenses and profit", async () => {
    const adam = await addChild("Adam", "0501110001");
    const lina = await addChild("Lina", "0501110002");
    const pass = (await post("/merchant/classes/passes", { participantId: adam.id, name: "10 sessions", sessions: 10, validDays: 90, pricePaidMinor: 80000 }).expect(201)).body;
    await post(`/merchant/money/passes/${pass.id}/payments`, { method: "transfer", amountMinor: 50000 }).expect(201);
    await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: adam.id }).expect(201);
    const linaSeat = (await post("/merchant/classes/bookings", { scheduleId: "cls_kids_mon", date: MONDAY, participantId: lina.id }).expect(201)).body;
    const fee = (await get(`/merchant/money/places/${linaSeat.booking.id}`)).body.totalMinor as number;
    const paid = await lesson("971500000001");
    await post(`/merchant/money/orders/${paid.id}/payments`, { method: "card" }).expect(201);
    await lesson("971500000002");
    const dropped = await lesson("971500000003");
    await post(`/merchant/orders/${dropped.id}/transition`, { event: "cancel" }).expect(200);

    // The business's own date: sales are counted by the day in Dubai, not in UTC.
    const today = localDateKey(new Date(), "Asia/Dubai");
    await post("/merchant/money/expenses", { date: today, category: "Rent", amountMinor: 10500, vatMinor: 500, vendor: "Landlord" }).expect(201);
    await post("/merchant/money/expenses", { date: today, category: "Rent", amountMinor: 100, vatMinor: 100 }).expect(400);
    const salary = (await post("/merchant/money/expenses", { date: today, category: "Salaries", amountMinor: 30000 }).expect(201)).body;
    expect((await request(server()).put(`/merchant/money/expenses/${salary.id}`).set(auth).send({ date: today, category: "Salaries", amountMinor: 20000 }).expect(200)).body).toMatchObject({ amountMinor: 20000, vatMinor: 0 });
    const from = `${today.slice(0, 8)}01`;
    const to = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0)).toISOString().slice(0, 10);
    expect((await get(`/merchant/money/expenses?from=${from}&to=${to}`).expect(200)).body.map((e: { category: string }) => e.category).sort()).toEqual(["Rent", "Salaries"]);

    const r = (await get(`/merchant/reports/financial?from=${from}&to=${to}`).expect(200)).body;
    const sales = 80000 + fee + 20000 + 20000;
    expect(r).toMatchObject({ from, to, currency: "AED", blueprintId: "academy", timezone: "Asia/Dubai" });
    expect(r.totals).toMatchObject({ salesMinor: sales, count: 4, cancelled: 1, collectedMinor: 70000, refundedMinor: 0, unpaidMinor: 30000 + fee + 20000, expensesMinor: 30000 });
    expect(r.totals.profitMinor).toBe(r.totals.netMinor - 30000);
    expect(r.previous.totals.salesMinor).toBe(0);
    expect(r.byMethod.map((m: { method: string; amountMinor: number }) => [m.method, m.amountMinor])).toEqual([["transfer", 50000], ["card", 20000]]);
    expect(r.byType.map((g: { label: string; count: number }) => [g.label, g.count])).toEqual([["Class passes", 1], ["Orders", 2], ["Single classes", 1]]);
    expect(r.classes).toMatchObject({ passMinor: 80000, passCount: 1, singleMinor: fee, singleCount: 1 });
    expect(r.classes.byProgram[0].label).toBe("Kids Foil Beginners");
    expect(r.byResource.map((g: { label: string }) => g.label)).toEqual(["Coach Omar"]);
    expect(r.unpaid.map((u: { ref: string; dueMinor: number; customerName?: string }) => [u.ref, u.dueMinor])).toEqual([["Pass", 30000], ["#2", 20000], ["Class", fee]].sort((a, b) => (b[1] as number) - (a[1] as number)));
    expect(r.unpaid.find((u: { ref: string }) => u.ref === "#2").customerName).toBe("Huda");
    expect(r.vat).toMatchObject({ onExpensesMinor: 500, dueMinor: r.totals.vatMinor - 500 });
    expect(r.expensesByCategory.map((g: { label: string; salesMinor: number }) => [g.label, g.salesMinor])).toEqual([["Salaries", 20000], ["Rent", 10500]]);

    // No dates: this month so far.
    expect((await get("/merchant/reports/financial").expect(200)).body.totals.salesMinor).toBe(sales);
    await get("/merchant/reports/financial?from=2026-12-31&to=2026-12-01").expect(400);
    await get("/merchant/reports/financial?from=2025-01-01&to=2026-12-31").expect(400);
    await get("/merchant/reports/financial?from=yesterday").expect(400);

    // Spreadsheets for the accountant.
    const salesCsv = await get(`/merchant/reports/export?kind=sales&from=${from}&to=${to}`).expect(200);
    expect(salesCsv.headers["content-type"]).toContain("text/csv");
    expect(salesCsv.headers["content-disposition"]).toBe(`attachment; filename="demo-academy-sales-${from}-to-${to}.csv"`);
    const lines = salesCsv.text.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Date,Time,Reference,Type,Status,Customer,From,Items,Total (AED),VAT in the total,Total without VAT,Discount,Delivery fee,Paid,Still owed");
    expect(lines).toHaveLength(5);
    expect(lines.find((l) => l.includes("Pass: 10 sessions"))).toContain("800.00,38.10,761.90,0.00,0.00,500.00,300.00");
    const payments = (await get(`/merchant/reports/export?kind=payments&from=${from}&to=${to}`).expect(200)).text.trim().split("\r\n");
    expect(payments).toHaveLength(3);
    expect(payments[1]).toContain("Payment,Pass,Bank transfer,500.00");
    expect((await get(`/merchant/reports/export?kind=expenses&from=${from}&to=${to}`).expect(200)).text).toContain("Rent,Landlord,,105.00,5.00,100.00");
    await get("/merchant/reports/export?kind=everything").expect(400);

    // The Payments screen: the same money, newest first, with who it was from.
    const view = (await get(`/merchant/reports/payments?from=${from}&to=${to}`).expect(200)).body;
    expect(view).toMatchObject({ from, to, currency: "AED", receivedMinor: 70000, refundedMinor: 0, count: 2, refundCount: 0 });
    expect(view.payments.map((p: { kind: string; ref: string; method: string; amountMinor: number }) => [p.kind, p.ref, p.method, p.amountMinor])).toEqual([["payment", "#1", "card", 20000], ["payment", "Pass", "transfer", 50000]]);
    expect(view.payments[0].customerName).toBeTruthy();
    await get("/merchant/reports/payments?from=yesterday").expect(400);

    await request(server()).delete(`/merchant/money/expenses/${salary.id}`).set(auth).expect(204);
    await request(server()).delete(`/merchant/money/expenses/${salary.id}`).set(auth).expect(404);
  });

  it("keeps reports, refunds and expenses to owners, and the all-merchants view to platform admins", async () => {
    const staff = (await post("/merchant/users", { email: "desk@academy.test", name: "Desk", role: "staff" }).expect(201)).body;
    const token = (await request(server()).post("/merchant/auth/login").send({ email: "desk@academy.test", password: staff.temporaryPassword }).expect(200)).body.token as string;
    const desk = { authorization: `Bearer ${token}` };
    const order = await lesson("971500000001");
    // Staff take money at the desk...
    await request(server()).post(`/merchant/money/orders/${order.id}/payments`).set(desk).send({ method: "cash" }).expect(201);
    // ...but do not give it back, see the takings or the expenses.
    await request(server()).post(`/merchant/money/orders/${order.id}/refunds`).set(desk).send({ method: "cash" }).expect(403);
    await request(server()).get("/merchant/reports/financial").set(desk).expect(403);
    await request(server()).get("/merchant/reports/export?kind=sales").set(desk).expect(403);
    await request(server()).get("/merchant/money/expenses?from=2026-12-01&to=2026-12-31").set(desk).expect(403);
    // The all-merchants report belongs to the admin area now; a shop login cannot reach it, owner or not.
    await request(server()).get("/merchant/admin/reports/merchants").set(desk).expect(401);
    await request(server()).get("/merchant/admin/reports/merchants").set(auth).expect(401);
    await request(server()).get("/merchant/reports/financial").expect(401);

    const all = (await request(server()).get("/merchant/admin/reports/merchants").set("authorization", (await operatorAuth(app, "finance")).auth).expect(200)).body;
    await request(server()).get("/merchant/admin/reports/merchants").set("authorization", (await operatorAuth(app, "support")).auth).expect(403);
    expect(all.tenants).toHaveLength(1);
    expect(all.tenants[0]).toMatchObject({ slug: "demo-academy", blueprintId: "academy", currency: "AED", totals: { salesMinor: 20000, collectedMinor: 20000, unpaidMinor: 0 } });
  });

  it("lets the owner brand the dashboard and store with an uploaded logo or a text", async () => {
    const patch = (body: unknown) => request(server()).patch("/merchant/settings").set(auth).send(body as object);
    const brand = async () => (await get("/merchant/me").expect(200)).body.tenant.branding;
    expect((await get("/merchant/settings").expect(200)).body.branding).toEqual({ mode: "text", logoUrl: "", text: "" });
    expect((await brand()).logoUrl).toBeNull();

    // A logo needs an image first; then it shows everywhere, and the store theme carries it.
    await patch({ branding: { mode: "logo" } }).expect(400);
    const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
    const { url } = (await post("/merchant/media", { dataUrl: png }).expect(201)).body as { url: string };
    await patch({ branding: { mode: "logo", logoUrl: "javascript:alert(1)" } }).expect(400);
    await patch({ branding: { mode: "logo", logoUrl: url } }).expect(200);
    expect(await brand()).toMatchObject({ mode: "logo", logoUrl: url });
    expect((await tenants.findById(TENANT))!.settings.theme).toMatchObject({ logoUrl: url });

    // Text instead: no logo is drawn, the text is shown, and the upload is remembered for later.
    const saved = (await patch({ branding: { mode: "text", text: "  Fencing Club  " } }).expect(200)).body;
    expect(saved.branding).toEqual({ mode: "text", logoUrl: url, text: "Fencing Club" });
    expect(await brand()).toEqual({ mode: "text", logoUrl: null, text: "Fencing Club", chosen: true });
    expect(((await tenants.findById(TENANT))!.settings.theme as Record<string, unknown>).logoUrl).toBeUndefined();
    await patch({ branding: { mode: "logo" } }).expect(200);
    expect((await brand()).logoUrl).toBe(url);
  });

  it("sends the owner the day's numbers once, at the time they chose", async () => {
    const order = await lesson("971500000001");
    await post(`/merchant/money/orders/${order.id}/payments`, { method: "cash", amountMinor: 5000 }).expect(201);
    const summaries = app.get(DailySummaryService);
    expect(await summaries.tick()).toBe(0);

    const saved = (await request(server()).patch("/merchant/settings").set(auth).send({ dailySummary: { enabled: true, time: "00:00", numbers: ["+971 50 999 0001"] } }).expect(200)).body;
    expect(saved.dailySummary).toEqual({ enabled: true, time: "00:00", numbers: ["971509990001"] });
    await request(server()).patch("/merchant/settings").set(auth).send({ dailySummary: { enabled: true, time: "25:00", numbers: [] } }).expect(400);

    // The owner has not written in the last 24 hours and no template is approved: nothing can be sent, and it is not retried all day.
    expect(await summaries.tick()).toBe(0);
    expect(sender.to("971509990001")).toHaveLength(0);

    // The next day the owner is inside the window: a plain message.
    const owner = await conversations.upsertCustomer(TENANT, "971509990001", "Owner");
    const thread = await conversations.getOrCreateOpenConversation(TENANT, owner.id, (await tenants.findContextById(TENANT))!.channel.id);
    await conversations.touchInbound(thread.id, new Date());
    await tenants.updateSettings(TENANT, { dailySummary: { enabled: true, time: "00:00", numbers: ["971509990001"], lastSent: "2000-01-01" } });
    expect(await summaries.tick()).toBe(1);
    const sent = sender.to("971509990001");
    expect(sent).toHaveLength(1);
    expect(JSON.stringify(sent[0])).toContain("Sales: AED 200.00 (1 sale)");
    expect(JSON.stringify(sent[0])).toContain("Collected: AED 50.00");
    expect(JSON.stringify(sent[0])).toContain("Still unpaid: AED 150.00");
    // Once a day.
    expect(await summaries.tick()).toBe(0);
    expect(sender.to("971509990001")).toHaveLength(1);

    // Outside the window, the approved template carries the same numbers.
    await post("/merchant/templates/submit").expect(200);
    await conversations.touchInbound(thread.id, new Date(Date.now() - 30 * 60 * 60_000));
    await tenants.updateSettings(TENANT, { dailySummary: { enabled: true, time: "00:00", numbers: ["971509990001"], lastSent: "2000-01-01" } });
    expect(await summaries.tick()).toBe(1);
    expect(JSON.stringify(sender.to("971509990001")[1])).toContain("ordr_daily_summary");
  });
});

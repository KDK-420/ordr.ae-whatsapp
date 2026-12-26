import { FakeSender } from "@ordr/whatsapp";
import { describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryTenantRepository } from "../adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../adapters/memory-catalog";
import { FakeTemplateApi, InMemoryTemplateRepository } from "../adapters/templates";
import { seedTenantFromConfig } from "../app.module";
import { loadConfig } from "../config";
import type { CreateOrderInput } from "../ports";
import { TemplateService } from "../templates/template.service";
import { type ChatStartedPayload, StaffAlertNotifier, staffAlerts, startsChat } from "./staff-alerts";

const HOUR = 60 * 60_000;
const STAFF_IN_WINDOW = "971501111111";
const STAFF_COLD = "971502222222";

async function setup(alerts: unknown = { newOrders: true, newChats: true }) {
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", SEED_BLUEPRINT_ID: "grocery", SEED_TENANT_NAME: "Corner Grocery", SEED_PHONE_NUMBER_ID: "000000000000000", SEED_ACCESS_TOKEN: "replace-me", PUBLIC_BASE_URL: "https://app.ordr.ae/" });
  const seed = seedTenantFromConfig(config);
  seed.tenant.settings.handoffNumbers = [`+${STAFF_IN_WINDOW}`, STAFF_COLD];
  seed.tenant.settings.staffAlerts = alerts;
  const tenants = new InMemoryTenantRepository([seed]);
  const real = { ...seed.channel, id: "ch_real", phoneNumberId: "1601717959681512", accessToken: "EAA-system-user-token" };
  tenants.add({ tenant: seed.tenant, channel: real });
  const bus = new InMemoryEventBus();
  const conversations = new InMemoryConversationRepository();
  const orders = new InMemoryOrderRepository();
  const sender = new FakeSender();
  const templateApi = new FakeTemplateApi();
  const templates = new TemplateService(new InMemoryTemplateRepository(), templateApi, tenants);
  new StaffAlertNotifier(config, bus, tenants, conversations, orders, sender, templates).onModuleInit();

  // One team member wrote to the shop an hour ago; the other never did.
  const staff = await conversations.upsertCustomer(seed.tenant.id, STAFF_IN_WINDOW, "Sara");
  const staffThread = await conversations.getOrCreateOpenConversation(seed.tenant.id, staff.id, real.id);
  await conversations.touchInbound(staffThread.id, new Date(Date.now() - HOUR));

  const customer = await conversations.upsertCustomer(seed.tenant.id, "971585884950", "Fatima");
  const thread = await conversations.getOrCreateOpenConversation(seed.tenant.id, customer.id, real.id);
  const publish = (type: string, subject: { kind: string; id: string }, payload: unknown) =>
    bus.publish({ id: `evt_${Math.random()}`, type, tenantId: seed.tenant.id, occurredAt: new Date().toISOString(), subject, payload } as never);
  const chatStarted = (waId = "971585884950") => publish("conversation.started", { kind: "conversation", id: thread.id }, { conversationId: thread.id, customerName: "Fatima", waId, channelId: real.id, preview: "Do you have mangoes today?" } satisfies ChatStartedPayload);
  const place = async (input: Partial<CreateOrderInput> = {}) => {
    const order = await orders.create({
      tenantId: seed.tenant.id,
      customerId: customer.id,
      conversationId: thread.id,
      kind: "order",
      initialStatus: "new",
      fulfillmentType: "delivery",
      source: "web",
      items: [
        { offeringId: "o1", title: "Bananas, 1 kg", quantity: 2, unitPriceMinor: 650, modifiers: [], lineTotalMinor: 1300 },
        { offeringId: "o2", title: "Mango box", variantTitle: "Large", quantity: 1, unitPriceMinor: 8500, modifiers: [], lineTotalMinor: 8500 },
      ],
      currency: "AED",
      subtotalMinor: 9800,
      deliveryFeeMinor: 0,
      vatMinor: 0,
      totalMinor: 9800,
      paymentStatus: "unpaid",
      paymentMethod: "cash",
      deliveryLocation: { latitude: 24.52, longitude: 54.43, address: "Villa 12, New Shahama" },
      contactName: "Fatima",
      contactPhone: "+971 50 123 4567",
      ...input,
    });
    await publish("order.placed", { kind: "order", id: order.id }, { orderNumber: order.number });
    return order;
  };
  return { seed, sender, templates, templateApi, chatStarted, place, publish, tenants };
}

const bodyOf = (m: { message: { type: string } }) => (m.message.type === "text" ? (m.message as unknown as { text: { body: string } }).text.body : "");

describe("staff alerts", () => {
  it("reads the switches: off unless set, and only true counts", () => {
    expect(staffAlerts({})).toEqual({ newOrders: false, newChats: false });
    expect(staffAlerts({ staffAlerts: { newOrders: true, newChats: "yes" } })).toEqual({ newOrders: true, newChats: false });
  });

  it("a chat starts on a first message, or the first after a day", () => {
    const now = new Date();
    expect(startsChat(undefined, now)).toBe(true);
    expect(startsChat(new Date(now.getTime() - 23 * HOUR), now)).toBe(false);
    expect(startsChat(new Date(now.getTime() - 25 * HOUR), now)).toBe(true);
  });

  it("sends a new order with everything to pack it: text inside the window, the template outside", async () => {
    const h = await setup();
    h.templateApi.statusForNew = "APPROVED";
    await h.templates.submitDefaults(h.seed.tenant.id, ["en", "ar"]);
    await h.place();
    expect(h.sender.sent.map((s) => s.target.to)).toEqual([STAFF_IN_WINDOW, STAFF_COLD]);
    const [warm, cold] = h.sender.sent;
    expect(warm?.target.phoneNumberId).toBe("1601717959681512");
    expect(bodyOf(warm!)).toBe(
      [
        "🛒 New order #1 (online shop)",
        "Customer: Fatima (+971501234567)",
        "• 2 × Bananas, 1 kg = AED 13.00",
        "• 1 × Mango box (Large) = AED 85.00",
        "Total: AED 98.00 · cash on delivery",
        "Delivery: Villa 12, New Shahama",
        "Map: https://maps.google.com/?q=24.52,54.43",
        "Open the order: https://app.ordr.ae/orders",
      ].join("\n"),
    );
    expect(cold?.message).toMatchObject({
      type: "template",
      template: {
        name: "ordr_new_order_alert",
        language: { code: "en" },
        components: [
          {
            type: "body",
            parameters: [
              { text: "1" },
              { text: "Fatima (+971501234567)" },
              { text: "2 × Bananas, 1 kg, 1 × Mango box (Large)" },
              { text: "AED 98.00" },
              { text: "Delivery: Villa 12, New Shahama https://maps.google.com/?q=24.52,54.43, cash on delivery" },
              { text: "https://app.ordr.ae/orders" },
            ],
          },
        ],
      },
    });
  });

  it("writes to an Arabic shop's team in Arabic", async () => {
    const h = await setup();
    h.seed.tenant.defaultLanguage = "ar";
    await h.place({ fulfillmentType: "pickup", deliveryLocation: undefined, source: "whatsapp" });
    expect(bodyOf(h.sender.sent[0]!)).toContain("🛒 طلب جديد #1 (واتساب)");
    expect(bodyOf(h.sender.sent[0]!)).toContain("الإجمالي: AED 98.00 · الدفع عند الاستلام");
    expect(bodyOf(h.sender.sent[0]!)).toContain("استلام من المحل");
  });

  it("does not send till sales, bookings, or anything when the shop has not turned it on", async () => {
    const h = await setup();
    await h.place({ source: "pos" });
    await h.place({ kind: "booking" });
    expect(h.sender.sent).toHaveLength(0);
    const off = await setup({ newOrders: false, newChats: false });
    await off.place();
    await off.chatStarted();
    expect(off.sender.sent).toHaveLength(0);
  });

  it("sends a card order once it is paid, not while it waits on the payment page", async () => {
    const h = await setup();
    const order = await h.place({ paymentStatus: "paid", paymentMethod: "stripe" });
    h.sender.sent.length = 0;
    await h.publish("order.status_changed", { kind: "order", id: order.id }, { from: "new", to: "accepted" });
    expect(h.sender.sent).toHaveLength(0);
    await h.publish("order.status_changed", { kind: "order", id: order.id }, { from: "pending_payment", to: "paid" });
    expect(bodyOf(h.sender.sent[0]!)).toContain("Total: AED 98.00 · paid by card");
  });

  it("tells the team about a new chat, but not when a team member writes in", async () => {
    const h = await setup();
    await h.chatStarted();
    expect(bodyOf(h.sender.sent[0]!)).toBe('💬 New WhatsApp chat: Fatima (+971585884950) wrote: "Do you have mangoes today?"\nOpen the chat: https://app.ordr.ae/inbox');
    // The cold number has no approved template yet: skipped, the warm one still told.
    expect(h.sender.sent.map((s) => s.target.to)).toEqual([STAFF_IN_WINDOW]);
    h.sender.sent.length = 0;
    await h.chatStarted(STAFF_COLD);
    expect(h.sender.sent).toHaveLength(0);
  });
  it("names the shop's own app instead of dashboard links when the shop set one", async () => {
    const h = await setup();
    h.seed.tenant.defaultLanguage = "ar";
    h.seed.tenant.settings.alertOpenIn = { chats: "تطبيق 420 للخضار والفواكه ← واتساب", orders: "تطبيق 420 للخضار والفواكه ← الطلبات" };
    h.templateApi.statusForNew = "APPROVED";
    await h.templates.submitDefaults(h.seed.tenant.id, ["en", "ar"]);
    await h.place();
    await h.chatStarted();
    const [order, orderCold, chat, chatCold] = h.sender.sent;
    expect(bodyOf(order!).split("\n").at(-1)).toBe("افتح تطبيق 420 للخضار والفواكه ← الطلبات");
    expect(bodyOf(order!)).not.toContain("app.ordr.ae");
    expect(orderCold?.message).toMatchObject({ template: { name: "ordr_new_order_alert", language: { code: "ar" } } });
    expect(JSON.stringify(orderCold?.message)).not.toContain("app.ordr.ae");
    expect(bodyOf(chat!).split("\n").at(-1)).toBe("افتح تطبيق 420 للخضار والفواكه ← واتساب");
    expect(JSON.stringify(chatCold?.message)).toContain("تطبيق 420 للخضار والفواكه ← واتساب");
  });
  it("sends new orders and chats in Arabic then English when the shop chose both", async () => {
    const h = await setup();
    h.seed.tenant.settings.alertLanguages = ["ar", "en"];
    h.templateApi.statusForNew = "APPROVED";
    await h.templates.submitDefaults(h.seed.tenant.id, ["en", "ar"]);
    await h.place({ fulfillmentType: "pickup", deliveryLocation: undefined });
    const [warm, coldAr, coldEn] = h.sender.sent;
    expect(h.sender.sent.map((s) => s.target.to)).toEqual([STAFF_IN_WINDOW, STAFF_COLD, STAFF_COLD]);
    const [ar, en] = bodyOf(warm!).split("\n\n");
    expect(ar).toContain("🛒 طلب جديد #1 (المتجر الإلكتروني)");
    expect(ar).toContain("استلام من المحل");
    expect(en).toContain("🛒 New order #1 (online shop)");
    expect(en).toContain("Pickup at the shop");
    expect(coldAr?.message).toMatchObject({ template: { name: "ordr_new_order_alert", language: { code: "ar" } } });
    expect(coldEn?.message).toMatchObject({ template: { name: "ordr_new_order_alert", language: { code: "en" } } });
    h.sender.sent.length = 0;
    await h.chatStarted();
    const chat = bodyOf(h.sender.sent[0]!);
    expect(chat.indexOf("محادثة واتساب جديدة")).toBeLessThan(chat.indexOf("New WhatsApp chat"));
  });
});

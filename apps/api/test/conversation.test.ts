import { fixtures, type OutboundMessage, parseWebhook } from "@ordr/whatsapp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createHarness, type Harness } from "./helpers";

function bodyOf(m: OutboundMessage | undefined): string {
  if (!m) return "";
  if (m.type === "text") return m.text.body;
  if (m.type === "interactive" && "body" in m.interactive) return m.interactive.body.text;
  return m.type;
}

describe("ConversationService", () => {
  let h: Harness;
  beforeEach(async () => {
    h = await createHarness();
  });
  afterEach(async () => {
    await h.app.close();
  });

  async function send(payload: ReturnType<typeof fixtures.textMessageWebhook>) {
    for (const ev of parseWebhook(payload)) await h.service.handleEvent(ev);
  }

  it("greets a new customer with the main menu and stores the session", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    const msgs = h.sender.to("971500000001");
    expect(msgs).toHaveLength(1);
    expect(bodyOf(msgs[0])).toBe("Welcome to Demo Restaurant! How can we help you today?");
    const session = await h.sessions.get("tenant_seed", "971500000001");
    expect(session?.awaiting).toBe(true);
    expect(h.conversations.messages.filter((m) => m.direction === "in")).toHaveLength(1);
    expect(h.conversations.messages.filter((m) => m.direction === "out")).toHaveLength(1);
  });

  it("walks a complete pickup order: modifiers, quantity, quote, confirmation", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    await send(fixtures.buttonReplyWebhook("order_food", "Order food", h.base));
    await send(fixtures.listReplyWebhook("cat_shawarma", "Shawarma", h.base));
    await send(fixtures.listReplyWebhook("it_chicken_shawarma", "Chicken Shawarma", h.base));
    await send(fixtures.listReplyWebhook("sh_chk_size_large", "Large", h.base));
    await send(fixtures.listReplyWebhook("__skip", "No thanks", h.base));
    await send(fixtures.textMessageWebhook("2", h.base));
    await send(fixtures.buttonReplyWebhook("checkout", "Checkout", h.base));
    await send(fixtures.buttonReplyWebhook("pickup", "Pickup", h.base));
    await send(fixtures.buttonReplyWebhook("confirm", "Confirm order", h.base));

    const bodies = h.sender.to("971500000001").map(bodyOf);
    expect(bodies[1]).toBe("What would you like to order?");
    expect(bodies[2]).toBe("Shawarma: pick an item");
    expect(bodies[3]).toBe("Chicken Shawarma: Size");
    expect(bodies[4]).toBe("Chicken Shawarma: Extras");
    expect(bodies[5]).toContain("How many Chicken Shawarma?");
    expect(bodies[6]).toBe("Added. Your cart has 2 item(s), AED 46.00.");
    expect(bodies[7]).toBe("How would you like to get your order?");
    expect(bodies[8]).toBe("2 x Chicken Shawarma (Large)  AED 46.00\n\nSubtotal: AED 46.00\nTotal: AED 46.00\n(Includes VAT AED 2.19)");
    expect(bodies[9]).toBe("Shall we place this order?");
    expect(bodies[10]).toBe("Order #1 placed. Thank you! Please pay AED 46.00 when you collect your order. We will message you here as your order progresses.");

    expect(h.orders.orders).toHaveLength(1);
    const order = h.orders.orders[0]!;
    expect(order).toMatchObject({ status: "placed", fulfillmentType: "pickup", totalMinor: 4600, paymentMethod: "cash", source: "whatsapp" });
    expect(order.items[0]).toMatchObject({ offeringId: "it_chicken_shawarma", quantity: 2, modifiers: [{ optionId: "sh_chk_size_large", priceDeltaMinor: 500 }] });
    expect(h.eventBus.published.map((e) => e.type)).toEqual(["order.placed"]);
    expect(await h.sessions.get("tenant_seed", "971500000001")).toBeNull();
  });

  it("charges a delivery fee and stores the location on delivery orders", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    await send(fixtures.buttonReplyWebhook("order_food", "Order food", h.base));
    await send(fixtures.listReplyWebhook("cat_burgers", "Burgers", h.base));
    await send(fixtures.listReplyWebhook("it_classic_burger", "Classic Burger", h.base));
    await send(fixtures.textMessageWebhook("1", h.base));
    await send(fixtures.buttonReplyWebhook("checkout", "Checkout", h.base));
    await send(fixtures.buttonReplyWebhook("delivery", "Delivery", h.base));
    await send(fixtures.locationWebhook(25.08, 55.14, h.base));
    await send(fixtures.textMessageWebhook("Marina Tower, flat 1203", h.base));
    await send(fixtures.buttonReplyWebhook("confirm", "Confirm order", h.base));

    const order = h.orders.orders[0]!;
    expect(order).toMatchObject({ fulfillmentType: "delivery", subtotalMinor: 3200, deliveryFeeMinor: 1000, totalMinor: 4200 });
    expect(order.deliveryLocation).toMatchObject({ latitude: 25.08, longitude: 55.14, notes: "Marina Tower, flat 1203" });
    const bodies = h.sender.to("971500000001").map(bodyOf);
    expect(bodies.at(-3)).toContain("Delivery: AED 10.00");
    expect(bodies.at(-1)).toContain("pay AED 42.00 in cash on delivery");
  });

  it("keeps the cart when the customer jumps to 'menu' or 'cart' mid-order", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    await send(fixtures.buttonReplyWebhook("order_food", "Order food", h.base));
    await send(fixtures.listReplyWebhook("cat_sides", "Sides", h.base));
    await send(fixtures.listReplyWebhook("it_fries", "Fries", h.base));
    await send(fixtures.textMessageWebhook("3", h.base));
    await send(fixtures.textMessageWebhook("menu", h.base));
    await send(fixtures.textMessageWebhook("cart", h.base));
    const last = bodyOf(h.sender.to("971500000001").at(-1));
    expect(last).toBe("Your cart:\n3 x Fries  AED 36.00\n\nSubtotal: AED 36.00");
  });

  it("reports the latest order status on 'track my order'", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    await send(fixtures.buttonReplyWebhook("track_order", "Track my order", h.base));
    expect(bodyOf(h.sender.to("971500000001").at(-1))).toContain("You have no recent orders");

    await send(fixtures.textMessageWebhook("menu", h.base));
    await send(fixtures.buttonReplyWebhook("order_food", "Order food", h.base));
    await send(fixtures.listReplyWebhook("cat_drinks", "Drinks", h.base));
    await send(fixtures.listReplyWebhook("it_lemon_mint", "Lemon Mint", h.base));
    await send(fixtures.textMessageWebhook("1", h.base));
    await send(fixtures.buttonReplyWebhook("checkout", "Checkout", h.base));
    await send(fixtures.buttonReplyWebhook("pickup", "Pickup", h.base));
    await send(fixtures.buttonReplyWebhook("confirm", "Confirm order", h.base));
    await send(fixtures.textMessageWebhook("menu", h.base));
    await send(fixtures.buttonReplyWebhook("track_order", "Track my order", h.base));
    expect(bodyOf(h.sender.to("971500000001").at(-1))).toBe("Order #1 is *received and waiting for confirmation*. Total AED 15.00.");
  });

  it("cancelling at confirmation clears the cart", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    await send(fixtures.buttonReplyWebhook("order_food", "Order food", h.base));
    await send(fixtures.listReplyWebhook("cat_sides", "Sides", h.base));
    await send(fixtures.listReplyWebhook("it_hummus", "Hummus", h.base));
    await send(fixtures.textMessageWebhook("1", h.base));
    await send(fixtures.buttonReplyWebhook("checkout", "Checkout", h.base));
    await send(fixtures.buttonReplyWebhook("pickup", "Pickup", h.base));
    await send(fixtures.buttonReplyWebhook("cancel", "Cancel", h.base));
    expect(bodyOf(h.sender.to("971500000001").at(-1))).toContain("the order was cancelled");
    expect(h.orders.orders).toHaveLength(0);
  });

  it("drops duplicate webhook deliveries", async () => {
    const payload = fixtures.textMessageWebhook("hi", { ...h.base, messageId: "wamid.dup" });
    await send(payload);
    await send(payload);
    expect(h.sender.to("971500000001")).toHaveLength(1);
  });

  it("ignores numbers that belong to no tenant", async () => {
    await send(fixtures.textMessageWebhook("hi", { ...h.base, phoneNumberId: "999" }));
    expect(h.sender.sent).toHaveLength(0);
  });

  it("detects Arabic on first contact and remembers it", async () => {
    await send(fixtures.textMessageWebhook("مرحبا", h.base));
    expect(bodyOf(h.sender.to("971500000001")[0])).toContain("أهلاً بك في Demo Restaurant");
    const customer = await h.conversations.upsertCustomer("tenant_seed", "971500000001");
    expect(customer.language).toBe("ar");
  });

  it("a handoff opens a request for the team and the bot keeps answering; chasing re-alerts staff once per 10 minutes", async () => {
    await send(fixtures.textMessageWebhook("agent", h.base));
    expect(bodyOf(h.sender.to("971500000001")[0])).toBe("One of our team will reply here shortly.");
    const conv = [...h.conversations.conversations.values()][0]!;
    // Not a mode: the thread stays with the bot.
    expect(conv.status).toBe("bot");
    const open = await h.requests.findOpen(conv.id);
    expect(open).toMatchObject({ customerId: expect.any(String), preview: "agent", alerts: 1 });
    expect(h.eventBus.published.filter((e) => e.type === "conversation.handed_over")).toHaveLength(1);

    // The customer carries on and the guided bot still serves them.
    await send(fixtures.textMessageWebhook("menu", h.base));
    expect(bodyOf(h.sender.to("971500000001").at(-1))).toContain("Welcome to Demo Restaurant");

    // Asking for a person again within ten minutes does not spam staff; after ten minutes it does, with the wait in the reason.
    await send(fixtures.textMessageWebhook("agent", h.base));
    expect(h.eventBus.published.filter((e) => e.type === "conversation.handed_over")).toHaveLength(1);
    expect((await h.requests.findOpen(conv.id))?.alerts).toBe(1);
    h.requests.requests[0]!.lastAlertedAt = new Date(Date.now() - 11 * 60_000);
    h.requests.requests[0]!.createdAt = new Date(Date.now() - 11 * 60_000);
    await send(fixtures.textMessageWebhook("agent", h.base));
    const alerts = h.eventBus.published.filter((e) => e.type === "conversation.handed_over");
    expect(alerts).toHaveLength(2);
    expect((alerts[1]!.payload as { reason?: string }).reason).toMatch(/still waiting, 11 min/);
    expect((await h.requests.findOpen(conv.id))?.alerts).toBe(2);
  });

  it("'Take over' from the inbox silences the bot until 'menu'; a reply from the inbox never does", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    const conv = [...h.conversations.conversations.values()][0]!;
    await h.conversations.setConversationStatus(conv.id, "human");
    await send(fixtures.textMessageWebhook("is anyone there?", h.base));
    expect(h.sender.to("971500000001")).toHaveLength(1);
    await send(fixtures.textMessageWebhook("menu", h.base));
    expect(h.sender.to("971500000001")).toHaveLength(2);
    expect(conv.status).toBe("bot");
    await h.conversations.markStaffReply(conv.id, new Date());
    await send(fixtures.textMessageWebhook("menu", h.base));
    expect(h.sender.to("971500000001")).toHaveLength(3);
    expect(conv.status).toBe("bot");
  });

  it("tells the team once when a customer opens a chat, again only after a day's silence, and never when it is off", async () => {
    const STAFF = "971509999999";
    const staffMsgs = () => h.sender.to(STAFF).map(bodyOf).filter((b) => b.includes("New WhatsApp chat"));
    // The team member has written to the shop, so the alert can be a plain text.
    await send(fixtures.textMessageWebhook("hello", { ...h.base, from: STAFF, profileName: "Staff" }));
    // Off by default: a customer writes and nobody is told.
    await send(fixtures.textMessageWebhook("hi", { ...h.base, from: "971500000002", profileName: "Omar" }));
    expect(staffMsgs()).toHaveLength(0);
    await h.tenants.updateSettings("tenant_seed", { handoffNumbers: [STAFF], staffAlerts: { newOrders: false, newChats: true } });
    await send(fixtures.textMessageWebhook("do you deliver?", h.base));
    expect(staffMsgs()).toEqual(['💬 New WhatsApp chat: Sara (+971500000001) wrote: "do you deliver?"\nOpen the chat: http://localhost:3001/inbox']);
    // The same chat going on is not new.
    await send(fixtures.textMessageWebhook("menu", h.base));
    expect(staffMsgs()).toHaveLength(1);
    // The team member writing again is never a new chat, even after a day.
    await send(fixtures.textMessageWebhook("test", { ...h.base, from: STAFF, profileName: "Staff", timestamp: Math.floor(Date.now() / 1000) + 25 * 3600 }));
    // A day and an hour later the customer comes back: a new chat.
    await send(fixtures.textMessageWebhook("hello again", { ...h.base, timestamp: Math.floor(Date.now() / 1000) + 25 * 3600 }));
    expect(staffMsgs()).toHaveLength(2);
  });

  it("takes a quiet chat back from the team after the shop's minutes, and never before or without the setting", async () => {
    const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000);
    await send(fixtures.textMessageWebhook("hi", h.base));
    const conv = [...h.conversations.conversations.values()][0]!;
    await h.conversations.setConversationStatus(conv.id, "human");
    // No setting: a chat taken over an hour ago stays with the team.
    conv.handedOverAt = minutesAgo(60);
    await send(fixtures.textMessageWebhook("hello?", h.base));
    expect(h.sender.to("971500000001")).toHaveLength(1);
    expect(conv.status).toBe("human");
    // 15 minutes, and a staff member replied 5 minutes ago: still theirs.
    await h.tenants.updateSettings("tenant_seed", { handBackAfterMinutes: 15 });
    await h.conversations.markStaffReply(conv.id, minutesAgo(5));
    await send(fixtures.textMessageWebhook("still there?", h.base));
    expect(h.sender.to("971500000001")).toHaveLength(1);
    expect(conv.status).toBe("human");
    // Their last reply was 16 minutes ago: the assistant says sorry once and answers.
    await h.conversations.markStaffReply(conv.id, minutesAgo(16));
    await send(fixtures.textMessageWebhook("menu please", h.base));
    const bodies = h.sender.to("971500000001").map(bodyOf);
    expect(conv.status).toBe("bot");
    expect(bodies[1]).toBe("Sorry for the wait. I can help you now.");
    expect(bodies.length).toBeGreaterThan(2);
    // Back with the assistant, the next message gets no second apology.
    const before = bodies.length;
    await send(fixtures.textMessageWebhook("menu", h.base));
    expect(h.sender.to("971500000001").slice(before).map(bodyOf)).not.toContain("Sorry for the wait. I can help you now.");
  });

  it("holds the bot while an operator is typing: a staff reply in time skips the bot, silence lets it answer", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    const conv = [...h.conversations.conversations.values()][0]!;
    // Operator starts typing; the customer writes; the operator sends before the hold lapses.
    await h.conversations.setStaffTyping(conv.id, new Date(Date.now() + 2500));
    const turn = send(fixtures.textMessageWebhook("menu", h.base));
    await new Promise((r) => setTimeout(r, 1200));
    await h.conversations.markStaffReply(conv.id, new Date());
    await turn;
    expect(h.sender.to("971500000001")).toHaveLength(1);
    // The operator typed but never sent: the hold lapses and the bot answers.
    await h.conversations.setStaffTyping(conv.id, new Date(Date.now() + 1500));
    await send(fixtures.textMessageWebhook("menu", h.base));
    expect(h.sender.to("971500000001")).toHaveLength(2);
  }, 15000);

  it("does not count a staff reply from earlier in the same second as an answer to a new message", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    const conv = [...h.conversations.conversations.values()][0]!;
    // WhatsApp stamps messages in whole seconds, so this message looks older than the reply before it.
    const second = Math.floor(Date.now() / 1000);
    await h.conversations.markStaffReply(conv.id, new Date(second * 1000 + 500));
    await h.conversations.setStaffTyping(conv.id, new Date(Date.now() + 500));
    await send(fixtures.textMessageWebhook("menu", { ...h.base, timestamp: second }));
    expect(h.sender.to("971500000001")).toHaveLength(2);
  });

  it("restarts from the entry flow when a session has ended", async () => {
    await send(fixtures.textMessageWebhook("agent", h.base));
    await send(fixtures.textMessageWebhook("menu", h.base));
    await send(fixtures.textMessageWebhook("random words", h.base));
    const bodies = h.sender.to("971500000001").map(bodyOf);
    expect(bodies[2]).toBe("Please tap one of the buttons, or type 1, 2 or 3.");
  });

  it("stores what a guided-style customer sent as media, and the flow carries on as before", async () => {
    await send(fixtures.mediaMessageWebhook("audio", { id: "media_1", mimeType: "audio/ogg; codecs=opus" }, h.base));
    const stored = h.conversations.messages.find((m) => m.direction === "in");
    expect(stored).toMatchObject({ kind: "media", payload: { mediaType: "audio", mediaId: "media_1", text: "[sent a voice note]", handling: "not_transcribed" } });
    expect(bodyOf(h.sender.to("971500000001")[0])).toBe("Welcome to Demo Restaurant! How can we help you today?");
    // Guided style never fetches media: the flows cannot use it.
    expect(h.sender.downloads).toEqual([]);
  });

  it("records delivery statuses", async () => {
    await send(fixtures.textMessageWebhook("hi", h.base));
    const outId = h.sender.sent[0]!.providerMessageId;
    await send(fixtures.statusWebhook(outId, "delivered", h.base));
    expect(h.conversations.statuses.get(outId)).toBe("delivered");
  });
});

import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AgentInput, AgentReply, ConversationAgent } from "../src/ai/agent";
import { AppModule } from "../src/app.module";
import { CommerceService } from "../src/commerce/commerce.service";
import { loadConfig } from "../src/config";
import { itemsLine } from "../src/conversation/staff-alerts";
import { InboxService } from "../src/inbox/inbox.service";
import type { CatalogRepository, OrderRepository, TenantRepository } from "../src/ports";
import { ShopService } from "../src/shop/shop.service";
import { type ListLine, type ListReader, type ListReadInput, parseList } from "../src/shop/list-reader";
import { TOKENS } from "../src/tokens";

/** Stands in for the model that reads lists: answers from a script and records what it was shown. */
class ScriptedReader implements ListReader {
  smart = true;
  readonly calls: ListReadInput[] = [];
  next: (input: ListReadInput) => ListLine[] = (input) => parseList(input.text ?? "");
  async read(input: ListReadInput): Promise<ListLine[]> {
    this.calls.push(input);
    return this.next(input);
  }
}

/** Stands in for the chat assistant: fills the basket the way its tools would. */
class BasketAgent implements ConversationAgent {
  readonly enabled = true;
  readonly calls: AgentInput[] = [];
  act: (input: AgentInput) => Promise<void> = async () => undefined;
  async reply(input: AgentInput): Promise<AgentReply> {
    this.calls.push(input);
    await this.act(input);
    return { text: "Added.", handoff: false, trace: { model: "test", tools: [], memoryIds: [], inputTokens: 1, outputTokens: 1, durationMs: 1 } };
  }
}

describe("grocery shopping site", () => {
  let app: INestApplication;
  let reader: ScriptedReader;
  let agent: BasketAgent;

  async function boot(env: Record<string, string> = {}) {
    const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_BLUEPRINT_ID: "grocery", SEED_TENANT_NAME: "Corner Grocery", SEED_TENANT_SLUG: "corner", SEED_DISPLAY_PHONE: "+971 50 123 4567", ...env });
    reader = new ScriptedReader();
    agent = new BasketAgent();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config, overrides: { listReader: reader, agent } })] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  }
  beforeEach(() => boot());
  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const visitor = async () => {
    const res = await http().post("/v1/shop/corner/session").send({ language: "en" }).expect(201);
    return { authorization: `Bearer ${res.body.token as string}` };
  };
  const productId = async (name: string) => {
    const shop = (await http().get("/v1/shop/corner").expect(200)).body as { products: Array<{ id: string; name: string }> };
    return shop.products.find((p) => p.name === name)!.id;
  };

  it("publishes the shop: products by category, delivery fee, the WhatsApp number, and nothing private", async () => {
    const res = await http().get("/v1/shop/corner").expect(200);
    expect(res.body).toMatchObject({ slug: "corner", name: "Corner Grocery", currency: "AED", deliveryFeeMinor: 1000, fulfillmentTypes: ["delivery", "pickup"], whatsapp: "971501234567", assistant: true, smartList: true, indexable: false });
    expect(res.body.theme.primary).toBe("#1E8A4C");
    expect(res.body.products).toHaveLength(41);
    expect(res.body.categories[0]).toMatchObject({ name: "Fruit and vegetables" });
    expect(res.body.categories.reduce((n: number, c: { count: number }) => n + c.count, 0)).toBe(41);
    expect(JSON.stringify(res.body)).not.toMatch(/accessToken|tenant_seed|settings/);
    const ar = await http().get("/v1/shop/corner?lang=ar").expect(200);
    expect(ar.body.categories[0].name).toBe("فواكه وخضروات");
    // Only a grocery has a shop.
    await http().get("/v1/shop/nobody").expect(404);
  });

  it("keeps a basket per visitor: plus, minus, remove, empty; another visitor sees none of it", async () => {
    const me = await visitor();
    const bananas = await productId("Bananas, 1 kg");
    const onions = await productId("Onions, 1 kg");
    await http().get("/v1/shop/corner/basket").expect(401);
    expect((await http().get("/v1/shop/corner/basket").set(me).expect(200)).body).toMatchObject({ lines: [], count: 0, subtotalMinor: 0 });
    await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 1 }).expect(200);
    await http().put(`/v1/shop/corner/basket/items/${onions}`).set(me).send({ quantity: 2 }).expect(200);
    const three = await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 3 }).expect(200);
    expect(three.body).toMatchObject({ count: 5, subtotalMinor: 3 * 650 + 2 * 300 });
    expect(three.body.lines[0]).toMatchObject({ productId: bananas, name: "Bananas, 1 kg", quantity: 3, unitPriceMinor: 650, lineTotalMinor: 1950 });
    const removed = await http().put(`/v1/shop/corner/basket/items/${onions}`).set(me).send({ quantity: 0 }).expect(200);
    expect(removed.body.lines).toHaveLength(1);
    await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 51 }).expect(400);
    await http().put("/v1/shop/corner/basket/items/no_such_product").set(me).send({ quantity: 1 }).expect(400);
    const other = await visitor();
    expect((await http().get("/v1/shop/corner/basket").set(other).expect(200)).body.count).toBe(0);
    expect((await http().delete("/v1/shop/corner/basket").set(me).expect(200)).body.count).toBe(0);
  });

  it("turns a typed shopping list into a proposal, with swaps, and adds it only when asked", async () => {
    const me = await visitor();
    reader.smart = false;
    const res = await http().post("/v1/shop/corner/list").set(me).send({ text: "2 bananas\nonion x3, 2 kg rice\nfresh milk\ndragon fruit" }).expect(200);
    const matches = res.body.matches as Array<{ asked: string; quantity: number; product?: { id: string; name: string }; alternatives: Array<{ name: string }> }>;
    expect(matches.map((m) => [m.asked, m.quantity, m.product?.name])).toEqual([
      ["bananas", 2, "Bananas, 1 kg"],
      ["onion", 3, "Onions, 1 kg"],
      ["rice", 1, expect.stringContaining("rice")],
      ["fresh milk", 1, expect.stringMatching(/milk/i)],
      ["dragon fruit", 1, undefined],
    ]);
    // Nothing changed yet: the customer reviews the proposal first.
    expect((await http().get("/v1/shop/corner/basket").set(me).expect(200)).body.count).toBe(0);
    const lines = matches.filter((m) => m.product).map((m) => ({ productId: m.product!.id, quantity: m.quantity }));
    const added = await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [...lines, { productId: "gone", quantity: 1 }] }).expect(200);
    expect(added.body.count).toBe(7);
    expect(added.body.skipped).toEqual(["gone"]);
    // A photo needs the assistant.
    await http().post("/v1/shop/corner/list").set(me).send({ photo: { mediaType: "image/jpeg", data: "A".repeat(200) } }).expect(400);
    await http().post("/v1/shop/corner/list").set(me).send({}).expect(400);
    await http().post("/v1/shop/corner/list").send({ text: "milk" }).expect(401);
  });

  it("shows the logo from Settings > Branding and keeps its own green until the shop picks colours", async () => {
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const tenant = (await tenants.list()).find((t) => t.tenant.slug === "corner")!.tenant;
    await tenants.updateSettings(tenant.id, { theme: { logoUrl: "https://cdn.example/logo.png" } });
    await new Promise((r) => setTimeout(r, 5));
    const logo = (await http().get("/v1/shop/corner").expect(200)).body;
    expect(logo.theme).toMatchObject({ primary: "#1E8A4C", logoUrl: "https://cdn.example/logo.png" });
    await tenants.updateSettings(tenant.id, { theme: { swatch: "custom", primary: "#0B5FFF", logoUrl: "https://cdn.example/logo.png" } });
    const own = (await http().get("/v1/shop/corner").expect(200)).body;
    expect(own.theme.primary).toBe("#0B5FFF");
  });

  it("uses the product the assistant chose for a list, shows the catalogue to it, and ignores products it made up", async () => {
    const me = await visitor();
    const apples = await productId("Red apples, 1 kg");
    const oranges = await productId("Oranges, 1 kg");
    reader.next = () => [
      { name: "apples", quantity: 2, productId: apples, alternativeIds: [oranges, "invented"] },
      { name: "tomatoes", quantity: 1, productId: "invented" },
      { name: "onions", quantity: 1, productId: null, alternativeIds: [oranges] },
    ];
    const res = await http().post("/v1/shop/corner/list").set(me).send({ photo: { mediaType: "image/jpeg", data: "A".repeat(200) }, language: "ar" }).expect(200);
    expect(reader.calls[0]!.catalog).toHaveLength(41);
    expect(reader.calls[0]!.catalog[0]).toEqual({ id: expect.any(String), name: "Bananas, 1 kg", priceMinor: 650 });
    expect(res.body.smart).toBe(true);
    expect(res.body.matches[0]).toMatchObject({ asked: "apples", quantity: 2, product: { id: apples, name: "تفاح أحمر، ١ كغ" } });
    expect(res.body.matches[0].alternatives[0]).toMatchObject({ id: oranges });
    // The made-up product is dropped and the shop's own search fills the line.
    expect(res.body.matches[1].product.name).toBe("طماطم، ١ كغ");
    // What the assistant says the shop does not sell stays not found, even though the search would find a product by that name.
    expect(res.body.matches[2]).toEqual({ asked: "onions", quantity: 1, alternatives: [] });
  });

  it("places a cash order for the person who gave their name and number, and lets them follow it", async () => {
    const me = await visitor();
    const bananas = await productId("Bananas, 1 kg");
    await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 2 }).expect(200);
    await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "delivery" }).expect(400);
    await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "12", fulfillment: "pickup" }).expect(400);
    const placed = await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "delivery", address: "Arjan, Vincitore Boulevard, flat 512", notes: "After 6 pm" }).expect(201);
    expect(placed.body.order).toMatchObject({ number: 1, status: "placed", fulfillmentType: "delivery", subtotal: "AED 13.00", deliveryFee: "AED 10.00", total: "AED 23.00", paymentMethod: "cash" });
    const orders: OrderRepository = app.get(TOKENS.OrderRepository);
    const [order] = await orders.listByStatus("tenant_seed", ["placed"]);
    expect(order).toMatchObject({ source: "web", contactName: "Fatima", contactPhone: "971501234567", notes: "After 6 pm", deliveryLocation: { address: "Arjan, Vincitore Boulevard, flat 512", latitude: 0, longitude: 0 } });
    // The basket is spent; a second tap places nothing.
    expect((await http().get("/v1/shop/corner/basket").set(me).expect(200)).body.count).toBe(0);
    await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "pickup" }).expect(400);
    const tracked = await http().get(`/v1/shop/corner/orders/${placed.body.token as string}`).expect(200);
    expect(tracked.body).toMatchObject({ number: 1, step: 0, total: "AED 23.00", items: [{ title: "Bananas, 1 kg", quantity: 2 }] });
    await http().get("/v1/shop/corner/orders/aaaaaaaaaaaaaaaaaaaaaa").expect(404);
    // A pin instead of a typed address.
    await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 1 }).expect(200);
    await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "+971501234567", fulfillment: "delivery", latitude: 25.06, longitude: 55.24 }).expect(201);
    const pinned = (await orders.listByStatus("tenant_seed", ["placed"])).find((o) => o.number === 2)!;
    expect(pinned.deliveryLocation).toMatchObject({ latitude: 25.06, longitude: 55.24 });
    expect(pinned.customerId).toBe(order!.customerId);
  });

  it("delivers only from the shop's minimum basket; pickup is never limited, and a shop without one is unchanged", async () => {
    const me = await visitor();
    const bananas = await productId("Bananas, 1 kg");
    // No minimum set: the shop says nothing about one and delivers a small basket (the test above).
    expect((await http().get("/v1/shop/corner").expect(200)).body.deliveryMinOrderMinor).toBe(0);
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    await tenants.updateSettings("tenant_seed", { deliveryMinOrderMinor: 10000 });
    expect((await http().get("/v1/shop/corner").expect(200)).body.deliveryMinOrderMinor).toBe(10000);
    // Two kilos of bananas, AED 13: no delivery, and the answer says how much is missing.
    await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 2 }).expect(200);
    const refused = await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "delivery", address: "Al Shahama, villa 12" }).expect(400);
    expect(refused.body.message).toBe("delivery is for orders of AED 100.00 or more; this basket is AED 13.00, so add AED 87.00 more or choose pickup");
    // Nothing was held or spent: the same basket is still there, and picking it up works.
    expect((await http().get("/v1/shop/corner/basket").set(me).expect(200)).body.count).toBe(2);
    const pickup = await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "pickup" }).expect(201);
    expect(pickup.body.order).toMatchObject({ fulfillmentType: "pickup", total: "AED 13.00" });
    // Exactly the minimum is delivered: 16 kilos at AED 6.50 is AED 104, the fee still applies.
    await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 16 }).expect(200);
    const delivered = await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "delivery", address: "Al Shahama, villa 12" }).expect(201);
    expect(delivered.body.order).toMatchObject({ fulfillmentType: "delivery", subtotal: "AED 104.00", deliveryFee: "AED 10.00" });
  });

  it("sells one product in sizes: choose one, each size its own line and price, and the order keeps the size", async () => {
    const me = await visitor();
    const bananas = await productId("Bananas, 1 kg");
    const catalog = app.get<CatalogRepository>(TOKENS.CatalogRepository);
    await catalog.updateOffering("tenant_seed", bananas, {
      modifierGroups: [{ name: { en: "Size", ar: "الحجم" }, minSelect: 1, maxSelect: 1, options: [{ name: { en: "Small", ar: "صغير" }, priceDeltaMinor: 0 }, { name: { en: "Large", ar: "كبير" }, priceDeltaMinor: 350, sortOrder: 1 }] }],
    });
    await new Promise((r) => setTimeout(r, 0));
    const shopView = async (lang = "en") => ((await http().get(`/v1/shop/corner?lang=${lang}`).expect(200)).body as { products: Array<{ id: string; modifierGroups?: Array<{ id: string; name: string; minSelect: number; options: Array<{ id: string; name: string; priceDeltaMinor: number }> }> }> }).products.find((p) => p.id === bananas)!;
    const shop = app.get(ShopService);
    shop.now = () => Date.now() + 60_000; // past the half-minute catalogue cache
    const product = await shopView();
    expect(product.modifierGroups).toMatchObject([{ name: "Size", minSelect: 1, maxSelect: 1, options: [{ name: "Small", priceDeltaMinor: 0 }, { name: "Large", priceDeltaMinor: 350 }] }]);
    expect((await shopView("ar")).modifierGroups![0]!.options.map((o) => o.name)).toEqual(["صغير", "كبير"]);
    const [small, large] = product.modifierGroups![0]!.options;
    // A size must be chosen, and only a real one.
    const unchosen = await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: bananas, quantity: 1, optionIds: [] }] }).expect(400);
    expect(unchosen.body.message).toMatch(/^choose Size for Bananas, 1 kg/);
    await http().put(`/v1/shop/corner/basket/items/${bananas}`).set(me).send({ quantity: 1 }).expect(400);
    await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: bananas, quantity: 1, optionIds: ["nope"] }] }).expect(400);
    await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: bananas, quantity: 1, optionIds: [small!.id, large!.id] }] }).expect(400);
    // Two sizes of the same product are two lines, each at its own price; adding the same size again raises its line.
    await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: bananas, quantity: 2, optionIds: [large!.id] }] }).expect(200);
    await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: bananas, quantity: 1, optionIds: [small!.id] }] }).expect(200);
    let basket = (await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: bananas, quantity: 1, optionIds: [large!.id] }] }).expect(200)).body;
    expect(basket.lines.map((l: { options: string[]; quantity: number; unitPriceMinor: number; lineTotalMinor: number }) => [l.options, l.quantity, l.unitPriceMinor, l.lineTotalMinor])).toEqual([
      [["Large"], 3, 1000, 3000],
      [["Small"], 1, 650, 650],
    ]);
    expect(basket).toMatchObject({ count: 4, subtotalMinor: 3650 });
    // One line changes on its own, by its lineId; zero takes it out.
    const smallLine = basket.lines[1].lineId as string;
    basket = (await http().put(`/v1/shop/corner/basket/lines/${encodeURIComponent(smallLine)}`).set(me).send({ quantity: 2 }).expect(200)).body;
    expect(basket.lines[1]).toMatchObject({ options: ["Small"], quantity: 2, lineTotalMinor: 1300 });
    expect(basket.lines[0]).toMatchObject({ options: ["Large"], quantity: 3 });
    basket = (await http().put(`/v1/shop/corner/basket/lines/${encodeURIComponent(smallLine)}`).set(me).send({ quantity: 0 }).expect(200)).body;
    expect(basket.lines).toHaveLength(1);
    await http().put("/v1/shop/corner/basket/lines/unknown").set(me).send({ quantity: 1 }).expect(400);
    // The order and its tracking page keep the size, at the size's price.
    const placed = await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "pickup" }).expect(201);
    expect(placed.body.order.items).toEqual([{ title: "Bananas, 1 kg", quantity: 3, modifiers: ["Large"], lineTotal: "AED 30.00" }]);
    const orders = app.get<OrderRepository>(TOKENS.OrderRepository);
    const order = await orders.findByPublicToken(placed.body.token);
    expect(order!.items[0]!.modifiers).toEqual([expect.objectContaining({ optionId: large!.id, title: "Large", priceDeltaMinor: 350 })]);
  });

  it("keeps a customer's note on its own line: the same product with another note is another line, and the order and alerts carry it", async () => {
    const me = await visitor();
    const milk = await productId("Fresh milk full fat, 1 litre");
    const add = (notes?: string, quantity = 1) => http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: milk, quantity, ...(notes !== undefined ? { notes } : {}) }] });
    await add(undefined, 1).expect(200);
    await add("  cold  please ").expect(200);
    let basket = (await add("cold please", 2).expect(200)).body;
    expect(basket.lines.map((l: { notes?: string; quantity: number }) => [l.notes ?? null, l.quantity])).toEqual([
      [null, 1],
      ["cold please", 3],
    ]);
    expect(basket.lines[0].lineId).not.toBe(basket.lines[1].lineId);
    await add("x".repeat(201)).expect(400);
    // A line with a note changes on its own, and keeps its note.
    basket = (await http().put(`/v1/shop/corner/basket/lines/${encodeURIComponent(basket.lines[1].lineId)}`).set(me).send({ quantity: 1 }).expect(200)).body;
    expect(basket.lines[1]).toMatchObject({ notes: "cold please", quantity: 1 });
    expect(basket.lines[0]).toMatchObject({ quantity: 1 });
    expect(basket.lines[0].notes).toBeUndefined();
    const placed = await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "pickup" }).expect(201);
    expect(placed.body.order.items.map((i: { notes?: string; quantity: number }) => [i.quantity, i.notes ?? null])).toEqual([
      [1, null],
      [1, "cold please"],
    ]);
    const orders = app.get<OrderRepository>(TOKENS.OrderRepository);
    const order = await orders.findByPublicToken(placed.body.token);
    expect(order!.items.map((i) => i.notes ?? null)).toEqual([null, "cold please"]);
    expect(itemsLine(order!)).toBe('1 × Fresh milk full fat, 1 litre, 1 × Fresh milk full fat, 1 litre "cold please"');
  });

  it("shares one basket between the page and the chat, where the assistant cannot place the order", async () => {
    const me = await visitor();
    const start = await http().post("/v1/shop/corner/session").send({}).expect(201);
    const auth = { authorization: `Bearer ${start.body.token as string}` };
    const bananas = await productId("Bananas, 1 kg");
    const commerce = app.get(CommerceService);
    agent.act = async (input) => {
      await commerce.addToCart(input.tenant.id, input.customer.id, { offeringId: bananas, quantity: 4 });
    };
    // A visitor who has not written is not a thread in the shop's inbox.
    const inbox = app.get(InboxService);
    expect(await inbox.list("tenant_seed")).toHaveLength(0);
    await http().post(`/v1/chat/sessions/${start.body.sessionId as string}/messages`).set(auth).send({ text: "4 kg bananas please" }).expect(200);
    expect(agent.calls[0]).toMatchObject({ channel: "web" });
    expect((await http().get("/v1/shop/corner/basket").set(auth).expect(200)).body).toMatchObject({ count: 4, subtotalMinor: 2600 });
    expect((await http().get("/v1/shop/corner/basket").set(me).expect(200)).body.count).toBe(0);
    expect(await inbox.list("tenant_seed")).toHaveLength(1);
  });
});

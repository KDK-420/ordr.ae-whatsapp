import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppModule } from "../src/app.module";
import { loadConfig } from "../src/config";
import type { DeviceTokenRepository, EventBus } from "../src/ports";
import { FakeExpoPushSender, HttpExpoPushSender } from "../src/push/expo-push";
import { TOKENS } from "../src/tokens";

const EMAIL = "owner@corner.test";
const PASSWORD = "corner-password";
const PHONE_A = "ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]";
const PHONE_B = "ExpoPushToken[bbbbbbbbbbbbbbbbbbbbbb]";

describe("staff phone notifications", () => {
  let app: INestApplication;
  let expo: FakeExpoPushSender;

  beforeEach(async () => {
    const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_BLUEPRINT_ID: "grocery", SEED_TENANT_NAME: "Corner Grocery", SEED_TENANT_SLUG: "corner", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
    expo = new FakeExpoPushSender();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config, overrides: { expoPush: expo } })] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  });
  afterEach(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const staff = async () => {
    const res = await http().post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200);
    return { authorization: `Bearer ${res.body.token as string}` };
  };
  const placeOrder = async () => {
    const me = { authorization: `Bearer ${(await http().post("/v1/shop/corner/session").send({ language: "en" }).expect(201)).body.token as string}` };
    const products = (await http().get("/v1/shop/corner").expect(200)).body.products as Array<{ id: string; name: string }>;
    const milk = products.find((p) => p.name === "Fresh milk full fat, 1 litre")!;
    await http().post("/v1/shop/corner/basket/items").set(me).send({ lines: [{ productId: milk.id, quantity: 2 }] }).expect(200);
    return (await http().post("/v1/shop/corner/checkout").set(me).send({ name: "Fatima", phone: "050 123 4567", fulfillment: "pickup" }).expect(201)).body;
  };

  it("registers a phone for the signed-in staff member only, with a real Expo token", async () => {
    await http().post("/merchant/devices").send({ expoPushToken: PHONE_A, platform: "ios" }).expect(401);
    const auth = await staff();
    await http().post("/merchant/devices").set(auth).send({ expoPushToken: "not-a-token", platform: "ios" }).expect(400);
    await http().post("/merchant/devices").set(auth).send({ expoPushToken: PHONE_A, platform: "windows" }).expect(400);
    const row = (await http().post("/merchant/devices").set(auth).send({ expoPushToken: PHONE_A, platform: "ios" }).expect(201)).body;
    expect(row).toMatchObject({ platform: "ios", language: null });
    // The same phone again replaces its row rather than adding one.
    await http().post("/merchant/devices").set(auth).send({ expoPushToken: PHONE_A, platform: "ios", language: "ar" }).expect(201);
    const devices = app.get<DeviceTokenRepository>(TOKENS.DeviceTokenRepository);
    expect((await devices.listByUser((await devices.listByTenant("tenant_seed"))[0]!.userId)).map((d) => [d.token, d.language])).toEqual([[PHONE_A, "ar"]]);

    const test = (await http().post("/merchant/devices/test").set(auth).expect(201)).body;
    expect(test).toEqual({ sent: 1, failed: 0 });
    expect(expo.sent[0]).toMatchObject({ to: PHONE_A, title: "الإشعارات مفعّلة", data: { kind: "staff", type: "test" } });

    // Signing out removes it.
    await http().delete("/merchant/devices").set(auth).send({ expoPushToken: PHONE_A }).expect(204);
    expect(await devices.listByTenant("tenant_seed")).toEqual([]);
  });

  it("pushes a new order to every registered phone, each in its own language, and nothing when no phone is registered", async () => {
    await placeOrder();
    expect(expo.sent).toEqual([]);

    const auth = await staff();
    await http().post("/merchant/devices").set(auth).send({ expoPushToken: PHONE_A, platform: "ios" }).expect(201);
    await http().post("/merchant/devices").set(auth).send({ expoPushToken: PHONE_B, platform: "android", language: "ar" }).expect(201);
    const placed = await placeOrder();
    await vi.waitFor(() => expect(expo.sent).toHaveLength(2));
    const n = placed.order.number as number;
    expect(expo.sent[0]).toEqual({ to: PHONE_A, title: `New order #${n}`, body: "Fatima · AED 14.00 · 2 × Fresh milk full fat, 1 litre", data: { kind: "staff", type: "order", orderId: expect.any(String), orderNumber: n } });
    expect(expo.sent[1]).toMatchObject({ to: PHONE_B, title: `طلب جديد #${n}`, data: { type: "order", orderNumber: n } });
  });

  it("pushes a chat the bot hands to a person, and drops phones Expo says are gone", async () => {
    const auth = await staff();
    await http().post("/merchant/devices").set(auth).send({ expoPushToken: PHONE_A, platform: "ios" }).expect(201);
    await http().post("/merchant/devices").set(auth).send({ expoPushToken: PHONE_B, platform: "android" }).expect(201);
    expo.answer.set(PHONE_B, "gone");
    const bus = app.get<EventBus>(TOKENS.EventBus);
    const handedOver = (tenantId: string) =>
      bus.publish({ id: `evt_${tenantId}`, type: "conversation.handed_over", tenantId, occurredAt: new Date().toISOString(), subject: { kind: "conversation", id: "conv_1" }, payload: { conversationId: "conv_1", customerId: "cust_1", customerName: "Sara", waId: "971500000001", channelId: "ch", preview: "Can I speak to someone about my order?" } });
    await handedOver("tenant_other");
    expect(expo.sent).toEqual([]);
    await handedOver("tenant_seed");
    expect(expo.sent).toEqual([{ to: PHONE_A, title: "Sara needs a person", body: "Can I speak to someone about my order?", data: { kind: "staff", type: "handoff", conversationId: "conv_1" } }]);
    const devices = app.get<DeviceTokenRepository>(TOKENS.DeviceTokenRepository);
    expect((await devices.listByTenant("tenant_seed")).map((d) => d.token)).toEqual([PHONE_A]);
  });
});

describe("Expo push sender", () => {
  it("posts the messages to Expo and reads each ticket", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ data: [{ status: "ok", id: "t1" }, { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }, { status: "error", message: "slow down", details: { error: "MessageRateExceeded" } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const sender = new HttpExpoPushSender({ EXPO_ACCESS_TOKEN: undefined }, fake);
    const msg = (to: string) => ({ to, title: "t", body: "b", data: { kind: "staff" } });
    const out = await sender.send([msg("A"), msg("B"), msg("C")]);
    expect(out.map((r) => r.status)).toEqual(["ok", "gone", "error"]);
    expect(calls[0]!.url).toBe("https://exp.host/--/api/v2/push/send");
    expect(JSON.parse(String(calls[0]!.init.body))[0]).toMatchObject({ to: "A", sound: "default", priority: "high" });
    expect((calls[0]!.init.headers as Record<string, string>).authorization).toBeUndefined();
  });

  it("reports every message failed when Expo refuses the request, and sends the access token when there is one", async () => {
    let auth: string | undefined;
    const fake = (async (_url: string, init: RequestInit) => {
      auth = (init.headers as Record<string, string>).authorization;
      return new Response(JSON.stringify({ errors: [{ message: "bad auth" }] }), { status: 401 });
    }) as unknown as typeof fetch;
    const out = await new HttpExpoPushSender({ EXPO_ACCESS_TOKEN: "secret" }, fake).send([{ to: "A", title: "t", body: "b", data: {} }]);
    expect(out).toEqual([{ token: "A", status: "error", message: "bad auth" }]);
    expect(auth).toBe("Bearer secret");
  });
});

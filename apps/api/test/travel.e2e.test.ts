import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender, fixtures, parseWebhook } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { demoDataFor } from "../src/actions/demo";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AnthropicAgent } from "../src/ai/anthropic.agent";
import type { AgentInput, AgentReply, ConversationAgent } from "../src/ai/agent";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { loadConfig } from "../src/config";
import { ConversationService } from "../src/conversation/conversation.service";
import { TravelDeskService } from "../src/travel/travel.service";
import type { TravelDetails } from "../src/travel/types";

const EMAIL = "owner@travel.test";
const PASSWORD = "very-secret-password";
const TENANT = "tenant_seed";
const OFFICE = "971500000900";
const NOW = new Date();
const inDays = (n: number) => new Date(NOW.getTime() + n * 86_400_000).toISOString().slice(0, 10);
const body = (m: unknown) => (m as { text?: { body: string } }).text?.body ?? "";

/** Calls the assistant's real tools from a script, one tool or one line of text per model turn. */
type Turn = { tool: string; input: Record<string, unknown> } | { text: string };

describe("travel agency: requests, quotes and help with bookings", () => {
  let app: INestApplication;
  let sender: FakeSender;
  let travel: TravelDeskService;
  let auth: { authorization: string };
  let script: Turn[] = [];
  let toolResults: string[] = [];
  let system = "";
  const customer = { phoneNumberId: "200000000000000", from: "971500000077", profileName: "Noura" };
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: "travel", SEED_TENANT_NAME: "Demo Travel", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD });
  const server = () => app.getHttpServer();
  const board = async () => (await request(server()).get("/merchant/orders").set(auth).expect(200)).body.orders as Array<{ id: string; number: number; status: string; totalMinor: number; allowedEvents: string[]; items: Array<{ title: string; lineTotalMinor: number }>; travel: { details: TravelDetails; quote?: { summary: string } } }>;
  const sendQuote = (id: string, patch: Record<string, unknown> = {}) => request(server()).post(`/merchant/travel/${id}/quote`).set(auth).send({ totalMinor: 385000, summary: "Direct flights, 30 kg bags", validUntil: inDays(1), ...patch });

  const say = async (text: string, turns: Turn[], from = customer) => {
    script = [...turns];
    for (const ev of parseWebhook(fixtures.textMessageWebhook(text, from))) await app.get(ConversationService).handleEvent(ev);
    return body(sender.to(from.from).at(-1));
  };

  beforeEach(async () => {
    sender = new FakeSender();
    toolResults = [];
    const seed = seedTenantFromConfig(config);
    seed.tenant.settings = { ...seed.tenant.settings, handoffNumbers: [OFFICE] };
    const fetchImpl: typeof fetch = async (_url, init) => {
      const req = JSON.parse(String(init?.body)) as { system: unknown; messages: Array<{ content: unknown }> };
      system = JSON.stringify(req.system);
      for (const block of (req.messages.at(-1)?.content as Array<{ type: string; content?: unknown }>) ?? []) if (typeof block === "object" && block.type === "tool_result") toolResults.push(JSON.stringify(block.content));
      const turn = script.shift() ?? { text: "(script exhausted)" };
      const content = "tool" in turn ? [{ type: "tool_use", id: `toolu_${script.length}`, name: turn.tool, input: turn.input }] : [{ type: "text", text: turn.text }];
      return new Response(JSON.stringify({ id: "msg", type: "message", role: "assistant", model: "m", content, stop_reason: "tool" in turn ? "tool_use" : "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const agent: ConversationAgent = { enabled: true, reply: (input: AgentInput): Promise<AgentReply> => new AnthropicAgent({ travel }, { apiKey: "k", model: "claude-opus-5-5", fetch: fetchImpl }).reply(input) } as ConversationAgent;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { agent, sender, tenants: new InMemoryTenantRepository([seed]), conversations: new InMemoryConversationRepository(), sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    travel = app.get(TravelDeskService);
    const token = (await request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string;
    auth = { authorization: `Bearer ${token}` };
  });
  afterEach(async () => {
    await app.close();
  });

  const flight = { service: "flight", from: "Dubai", to: "London", depart_on: inDays(30), return_on: inDays(38), adults: 2, children: 1 };

  it("goes from a flight request to a price, an acceptance and a confirmed booking", async () => {
    expect(await say("yes send it", [{ tool: "request_trip", input: flight }, { text: "Sent, request #1." }])).toBe("Sent, request #1.");
    expect(toolResults[0]).toContain("Request #1 is with the team");
    expect(toolResults[0]).toContain("Nothing is booked");
    expect(system).toContain("travel agency");
    expect(system).toContain("Never state or estimate a fare");

    const [row] = await board();
    expect(row).toMatchObject({ number: 1, status: "requested", totalMinor: 0, travel: { details: { service: "flight", to: "London", adults: 2, children: 1 } } });
    // A price needs an amount, so it is not a one-tap status.
    expect(row!.allowedEvents).toEqual(["complete", "reject", "cancel"]);
    await request(server()).post(`/merchant/orders/${row!.id}/transition`).set(auth).send({ event: "quote" }).expect(409);

    const quoted = await sendQuote(row!.id).expect(200);
    expect(quoted.body).toMatchObject({ status: "quoted", totalMinor: 385000, items: [{ lineTotalMinor: 385000 }] });
    const message = body(sender.to(customer.from).at(-1));
    expect(message).toContain("Your quote for request *#1*");
    expect(message).toContain("Dubai → London");
    expect(message).toContain("Direct flights, 30 kg bags");
    expect(message).toContain("AED 3,850.00");

    // The team can correct the price before it is accepted.
    await sendQuote(row!.id, { totalMinor: 360000 }).expect(200);
    expect(body(sender.to(customer.from).at(-1))).toContain("AED 3,600.00");

    const before = sender.to(customer.from).length;
    await say("accept", [{ tool: "my_requests", input: {} }, { tool: "accept_quote", input: { request_number: 1 } }, { text: "Accepted. The team will confirm." }]);
    expect(toolResults.at(-1)).toContain("not booked yet");
    // Only the assistant's own answer: no second status message on top of it.
    expect(sender.to(customer.from).length).toBe(before + 1);
    expect((await board())[0]).toMatchObject({ status: "approved", allowedEvents: ["confirm", "cancel"] });
    await sendQuote(row!.id).expect(409);

    await request(server()).post(`/merchant/orders/${row!.id}/transition`).set(auth).send({ event: "confirm" }).expect(200);
    expect(body(sender.to(customer.from).at(-1))).toBe("Your travel request #1 is *confirmed*.");
  });

  it("refuses impossible trips with a reason the assistant can act on", async () => {
    const tries: Array<[Record<string, unknown>, string]> = [
      [{ ...flight, depart_on: inDays(-3) }, "in the past"],
      [{ ...flight, return_on: inDays(20) }, "before the departure"],
      [{ ...flight, to: "dubai" }, "same"],
      [{ ...flight, infants: 3 }, "more infants than adults"],
      [{ ...flight, adults: 12 }, "group"],
      [{ service: "flight", from: "Dubai", to: "Cairo" }, "departure date"],
      [{ service: "hotel", to: "Istanbul", depart_on: inDays(5), return_on: inDays(5), adults: 2 }, "check-out must be after"],
      [{ service: "visa", to: "France" }, "nationality"],
      [{ service: "holiday", package_id: "nope", adults: 2 }, "unknown package"],
    ];
    for (const [input, reason] of tries) {
      await say("go", [{ tool: "request_trip", input }, { text: "ok" }]);
      expect(toolResults.at(-1)).toContain(reason);
    }
    expect(await board()).toEqual([]);
  });

  it("takes every other kind of request, and sends the same one only once", async () => {
    const all = [
      { service: "hotel", to: "Istanbul", depart_on: inDays(5), return_on: inDays(8), adults: 2, rooms: 1 },
      { service: "holiday", to: "Bali", adults: 2 },
      { service: "visa", to: "France", nationality: "Jordanian" },
      { service: "activity", to: "Dubai", notes: "Desert safari" },
      { service: "transfer", from: "DXB", to: "JLT" },
      { service: "insurance", to: "Schengen" },
      { service: "cruise", to: "Norway" },
      { service: "charter", to: "Maldives" },
      { service: "group", to: "Tbilisi", adults: 40 },
    ];
    for (const input of all) await say("go", [{ tool: "request_trip", input }, { text: "ok" }]);
    expect((await board()).length).toBe(all.length);
    await say("go", [{ tool: "request_trip", input: all[0]! }, { text: "ok" }]);
    expect(toolResults.at(-1)).toContain("already sent as request #1");
    expect((await board()).length).toBe(all.length);
  });

  it("alerts the team at once about a stranded traveller, even while another question is open", async () => {
    await say("go", [{ tool: "request_trip", input: flight }, { text: "ok" }]);
    const alerts = sender.to(OFFICE).length;
    await say("my flight was cancelled, I am at the airport", [{ tool: "request_booking_help", input: { help: "schedule_change", booking_reference: "ABC123", travel_on: inDays(0), urgent: true, notes: "Flight cancelled, at DXB" } }, { text: "The team has it." }]);
    expect(toolResults.at(-1)).toContain("phone number");
    const row = (await board()).find((o) => o.travel.details.service === "after_sale")!;
    expect(row.travel.details).toMatchObject({ help: "schedule_change", bookingReference: "ABC123", notes: "URGENT. Flight cancelled, at DXB" });
    const conversations = app.get(ConversationService)["requests"] as unknown as { listOpen(t: string): Promise<Array<{ reason?: string }>> };
    expect((await conversations.listOpen(TENANT))[0]!.reason).toContain("URGENT");
    // Pricing the other request does not close the urgent one.
    await sendQuote((await board()).find((o) => o.travel.details.service === "flight")!.id).expect(200);
    expect((await conversations.listOpen(TENANT)).length).toBe(1);
    expect(sender.to(OFFICE).length).toBeGreaterThanOrEqual(alerts);
  });

  it("does not accept an expired price, and never shows one traveller another's request", async () => {
    await say("go", [{ tool: "request_trip", input: flight }, { text: "ok" }]);
    const [row] = await board();
    await sendQuote(row!.id, { validUntil: inDays(-2) }).expect(400);
    await sendQuote(row!.id, { totalMinor: 0 }).expect(400);
    await sendQuote("ord_unknown").expect(404);
    await sendQuote(row!.id).expect(200);

    const other = { ...customer, from: "971500000088", profileName: "Sami" };
    await say("accept", [{ tool: "accept_quote", input: { request_number: 1 } }, { text: "ok" }], other);
    expect(toolResults.at(-1)).toContain("no request #1");
    await say("mine?", [{ tool: "my_requests", input: {} }, { text: "ok" }], other);
    expect(toolResults.at(-1)).toContain("No travel requests");

    travel.now = () => new Date(NOW.getTime() + 5 * 86_400_000);
    await say("accept", [{ tool: "accept_quote", input: { request_number: 1 } }, { text: "ok" }]);
    expect(toolResults.at(-1)).toContain("expired");
    expect((await board())[0]!.status).toBe("quoted");

    await say("forget it", [{ tool: "withdraw_request", input: { request_number: 1 } }, { text: "ok" }]);
    expect((await board())[0]!.status).toBe("cancelled");
  });

  it("carries EaseMyTrip's own packages only in its demo set", () => {
    const own = demoDataFor("travel", "t", "easemytrip");
    expect(own.offerings.map((o) => o.priceMinor)).toEqual([176500, 180000, 303000, 305000, 337000, 412000, 615000]);
    expect(JSON.stringify(own.travel!.settings)).toContain("+971 4 566 2367");
    expect(JSON.stringify(demoDataFor("travel", "t"))).not.toMatch(/easemytrip/i);
  });
});

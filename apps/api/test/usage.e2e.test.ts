import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { localDateKey, zonedToUtc } from "@ordr/domain";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemoryNumberPoolRepository, InMemorySessionStore, InMemoryTenantRepository, InMemoryUserRepository } from "../src/adapters/memory";
import { InMemoryCatalogRepository, InMemoryEventBus, InMemoryOrderRepository, InMemoryResourceRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { hashPassword } from "../src/auth/password";
import { loadConfig } from "../src/config";
import type { AgentRunRepository } from "../src/ports";
import { TOKENS } from "../src/tokens";
import { webChannelId } from "../src/webchat/webchat.service";

const ADMIN = { email: "ops@ordr.test", password: "platform-password-1" };
const STAFF = { email: "staff@demo.test", password: "staff-password-123" };
const HOUR = 60 * 60 * 1000;

describe("platform admin: monthly usage report", () => {
  let app: INestApplication;
  let conversations: InMemoryConversationRepository;
  let tenants: InMemoryTenantRepository;
  let tenantId: string;
  let timezone: string;

  beforeEach(async () => {
    // One free message per number, so the test can see messages beyond the allowance being charged.
    const config = loadConfig({ META_APP_SECRET: "test-app-secret", META_VERIFY_TOKEN: "test-verify-token", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", META_FREE_SERVICE_MESSAGES: "1" });
    const seed = seedTenantFromConfig(config);
    tenantId = seed.tenant.id;
    timezone = seed.tenant.timezone;
    conversations = new InMemoryConversationRepository();
    tenants = new InMemoryTenantRepository([seed]);
    const users = new InMemoryUserRepository([
      { tenantId, email: ADMIN.email, name: "Ops", role: "owner", isPlatformAdmin: true, passwordHash: hashPassword(ADMIN.password) },
      { tenantId, email: STAFF.email, name: "Staff", role: "owner", passwordHash: hashPassword(STAFF.password) },
    ]);
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.register({
          config,
          overrides: { sender: new FakeSender(), users, tenants, catalog: new InMemoryCatalogRepository(), resources: new InMemoryResourceRepository(), orders: new InMemoryOrderRepository(), conversations, sessions: new InMemorySessionStore(), dedupe: new InMemoryDedupeStore(), eventBus: new InMemoryEventBus(), numbers: new InMemoryNumberPoolRepository() },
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
  const login = async (who: { email: string; password: string }) => `Bearer ${(await request(server()).post("/merchant/auth/login").send(who)).body.token as string}`;

  it("counts chats, WhatsApp messages and the assistant's tokens, and turns them into a cost per chat", async () => {
    const month = localDateKey(new Date(), timezone).slice(0, 7);
    const from = zonedToUtc(`${month}-01`, "00:00", timezone).getTime();
    let n = 0;
    const say = async (conversationId: string, direction: "in" | "out", hoursIn: number, kind = "text") => {
      const providerMessageId = `wamid.${++n}`;
      await conversations.recordMessage({ tenantId, conversationId, direction, providerMessageId, kind, payload: { kind, text: "x" }, createdAt: new Date(from + hoursIn * HOUR) });
      return providerMessageId;
    };
    const thread = async (waId: string, channelId: string) => (await conversations.getOrCreateOpenConversation(tenantId, (await conversations.upsertCustomer(tenantId, waId)).id, channelId)).id;

    // Sara: two chats this month (the second one more than a day after the first), with replies, one of which Meta refused, and a reminder template.
    const sara = await thread("971500000001", "channel_seed");
    await say(sara, "in", 1);
    await say(sara, "out", 1.1);
    await say(sara, "in", 2);
    await say(sara, "out", 2.1);
    await conversations.updateMessageStatus(await say(sara, "out", 2.2), "failed");
    await say(sara, "out", 20, "template");
    await say(sara, "in", 30);
    // Omar: his chat opened two hours before the month began, so only his message a day later is a chat of this month.
    const omar = await thread("971500000002", "channel_seed");
    await say(omar, "in", -2);
    await say(omar, "out", -1.9);
    await say(omar, "in", 3);
    await say(omar, "in", 23);
    // A visitor on the website chat: a chat with an AI cost and no Meta fee.
    await tenants.attachChannel(tenantId, { provider: "web", phoneNumberId: webChannelId(tenantId), wabaId: "web", displayPhone: "web chat", accessToken: "" });
    const web = await thread("web-visitor-1", (await tenants.findByPhoneNumberId(webChannelId(tenantId)))!.channel!.id);
    await say(web, "in", 5);
    await say(web, "out", 5.1);
    await say(web, "out", 5.2);

    const runs = app.get<AgentRunRepository>(TOKENS.AgentRunRepository);
    const run = { tenantId, conversationId: sara, channel: "whatsapp", tools: [], memoryIds: [], durationMs: 1, outcome: "replied" as const };
    await runs.record({ ...run, model: "claude-opus-5-5", inputTokens: 1_000_000, outputTokens: 100_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 100_000 });
    await runs.record({ ...run, model: "claude-sonnet-5-5", inputTokens: 500_000, outputTokens: 0 });
    await runs.record({ ...run, model: "mystery-1", inputTokens: 10, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });
    await runs.record({ ...run, model: "unknown", inputTokens: 0, outputTokens: 0, outcome: "error" });
    await runs.record({ ...run, tenantId: "another-tenant", model: "claude-opus-5-5", inputTokens: 9_000_000, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0 });

    const staff = await login(STAFF);
    expect((await request(server()).get("/merchant/admin/usage").set("authorization", staff)).status).toBe(403);
    const auth = await login(ADMIN);
    expect((await request(server()).get("/merchant/admin/usage?month=2026-13").set("authorization", auth)).status).toBe(400);
    expect((await request(server()).get("/merchant/admin/usage?month=december").set("authorization", auth)).status).toBe(400);

    const res = await request(server()).get(`/merchant/admin/usage?month=${month}`).set("authorization", auth);
    expect(res.status).toBe(200);
    expect(res.body.month).toBe(month);
    expect(res.body.rates).toEqual({ usdToAed: 3.6725, serviceRateAed: 0.0576, templateRateAed: 0.0576, freeServiceMessages: 1 });
    expect(res.body.tenants).toHaveLength(1);
    const t = res.body.tenants[0];
    expect(t).toMatchObject({ tenantId, slug: "seed" });
    expect(t.chats).toEqual({ whatsapp: 3, web: 1, total: 4 });
    // Two free-form WhatsApp messages were delivered (the refused one and last month's are left out); one is beyond the free allowance.
    expect(t.messages).toEqual({ inbound: 6, service: 2, serviceBilled: 1, template: 1, web: 2 });
    expect(t.ai).toEqual({ replies: 4, inputTokens: 1_500_010, outputTokens: 100_000, cacheReadTokens: 1_000_000, cacheWriteTokens: 100_000, models: ["claude-opus-5-5", "claude-sonnet-5-5", "mystery-1"], repliesWithoutCacheCount: 2, repliesNotPriced: 1 });
    // Opus: 4 + 2 + 0.2 + 0.5 = 6.70 USD; Sonnet: 1.00 USD; 7.70 USD is AED 28.28. Meta: one message and one template at 0.0576.
    expect(t.cost).toEqual({ ai: 28.28, meta: 0.12, total: 28.39, perChat: 7.1 });
    expect(res.body.totals).toEqual({ chats: { whatsapp: 3, web: 1, total: 4 }, replies: 4, cost: { ai: 28.28, meta: 0.12, total: 28.39, perChat: 7.1 } });

    // Another month is empty, and with no month given the report is for this one.
    const empty = (await request(server()).get("/merchant/admin/usage?month=2020-01").set("authorization", auth)).body.tenants[0];
    expect(empty.chats.total).toBe(0);
    expect(empty.cost).toEqual({ ai: 0, meta: 0, total: 0, perChat: null });
    expect((await request(server()).get("/merchant/admin/usage").set("authorization", auth)).body.month).toBe(localDateKey(new Date(), "Asia/Dubai").slice(0, 7));
  });
});

import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender, fixtures, parseWebhook } from "@ordr/whatsapp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { ClassService } from "../src/classes/class.service";
import { loadConfig } from "../src/config";
import { ConversationService } from "../src/conversation/conversation.service";
import { SchedulingService } from "../src/scheduling/scheduling.service";

/** Monday 7 December 2026, 08:00 in Dubai. */
const NOW = new Date("2026-12-07T04:00:00.000Z");

describe("academy: a trial lesson from the guided menu", () => {
  let app: INestApplication;
  let sender: FakeSender;
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: "200000000000000", SEED_BLUEPRINT_ID: "academy", SEED_TENANT_NAME: "Demo Academy" });
  const base = { phoneNumberId: "200000000000000", from: "971500000077", profileName: "Sara" };

  beforeEach(async () => {
    sender = new FakeSender();
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule.register({ config, overrides: { sender, tenants: new InMemoryTenantRepository([seedTenantFromConfig(config)]), conversations: new InMemoryConversationRepository(), sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() } })],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
    app.get(ClassService).now = () => NOW;
    app.get(SchedulingService).now = () => NOW;
  });
  afterEach(async () => {
    await app.close();
  });

  const send = async (payload: Parameters<typeof parseWebhook>[0]) => {
    for (const ev of parseWebhook(payload)) await app.get(ConversationService).handleEvent(ev);
    return sender.to(base.from).at(-1)!;
  };
  const rows = (m: unknown) => (m as { interactive: { action: { sections: Array<{ rows: Array<{ id: string; title: string; description?: string }> }> } } }).interactive.action.sections.flatMap((x) => x.rows);
  const body = (m: unknown) => (m as { interactive?: { body: { text: string } }; text?: { body: string } }).interactive?.body.text ?? (m as { text: { body: string } }).text.body;

  it("offers lessons (not classes), skips the hour the coach is teaching, and confirms on the spot with the address", async () => {
    await send(fixtures.textMessageWebhook("hi", base));
    const lessons = await send(fixtures.buttonReplyWebhook("book", "Trial or private", base));
    expect(body(lessons)).toBe("Which lesson would you like?");
    // The three class programs are booked through "Book a class", never here.
    expect(rows(lessons).map((r) => r.title)).toEqual(["Trial session", "Private lesson 30 min", "Private lesson 60 min"]);

    const coaches = await send(fixtures.listReplyWebhook("svc_trial", "Trial session", base));
    expect(body(coaches)).toBe("Trial session: which coach would you like?");
    await send(fixtures.listReplyWebhook("res_coach_omar", "Coach Omar", base));
    await send(fixtures.listReplyWebhook("2026-12-07", "Mon 7 Dec", base));
    const times = rows(await send(fixtures.buttonReplyWebhook("evening", "Evening", base))).map((r) => r.title);
    // Coach Omar teaches Kids Foil from 17:00 to 18:00 on Mondays: a 45 minute trial cannot start between 16:30 and 17:30.
    expect(times).toContain("18:00");
    expect(times.some((t) => t === "17:00" || t === "17:30")).toBe(false);

    const slot = rows(sender.to(base.from).at(-1)!).find((r) => r.title === "18:00")!;
    await send(fixtures.listReplyWebhook(slot.id, slot.title, base));
    const done = body(await send(fixtures.buttonReplyWebhook("confirm", "Book it", base)));
    expect(done).toMatch(/^Booked! Trial session with Coach Omar on \*Mon 7 Dec, 18:00\*\. It is free\. Booking number \d+\. We will remind you before it\.\n📍 Sports Hall, Level 1, Example Sports Centre, Dubai$/);
  });
});

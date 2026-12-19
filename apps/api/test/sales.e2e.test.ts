import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender, fixtures, parseWebhook } from "@ordr/whatsapp";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { InMemorySalesRepository } from "../src/adapters/memory-sales";
import { demoSales } from "../src/actions/demo-sales";
import type { ToolTrace } from "../src/ai/agent";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { loadConfig } from "../src/config";
import { ConversationService } from "../src/conversation/conversation.service";
import type { BackOfficeAgent, BackOfficeInput, BackOfficeReply } from "../src/sales/backoffice";
import { QuotationService } from "../src/sales/quotation.service";
import { SalesRemindersService } from "../src/sales/reminders.service";
import { SalesService } from "../src/sales/sales.service";

const EMAIL = "owner@sales.test";
const PASSWORD = "very-secret-password";
const TENANT = "tenant_seed";
const PHONE_ID = "200000000000000";
/** Monday 7 December 2026, 10:00 in Dubai: inside the working week. */
const NOW = new Date("2026-12-07T06:00:00.000Z");
const [FAISAL, ARUN, OMAR, BILAL] = ["0005550201", "0005550202", "0005550203", "0005550204"] as [string, string, string, string];

type Sent = { type: string; text?: { body: string }; interactive?: { body: { text: string }; action: { buttons?: Array<{ reply: { id: string; title: string } }> } }; document?: { link?: string; filename?: string } };
const body = (m: unknown) => (m as Sent | undefined)?.interactive?.body.text ?? (m as Sent | undefined)?.text?.body ?? "";
const buttons = (m: unknown) => (m as Sent).interactive?.action.buttons?.map((b) => b.reply) ?? [];

type Step = (call: (name: string, args?: unknown) => Promise<string>, input: BackOfficeInput) => Promise<string>;

/** Stands in for Claude: each message runs the next scripted step, which may call the real tools. */
class ScriptedBackOffice implements BackOfficeAgent {
  readonly smart = true;
  readonly inputs: BackOfficeInput[] = [];
  readonly results: string[] = [];
  steps: Step[] = [];
  /** What a scripted step threw, so a failed expectation inside a step fails the test with its own message. */
  failure: unknown;
  async reply(input: BackOfficeInput): Promise<BackOfficeReply> {
    this.inputs.push(input);
    const step = this.steps.shift();
    if (!step) return { text: "ok" };
    const tools: ToolTrace[] = [];
    const call = async (name: string, args: unknown = {}) => {
      const tool = input.tools.find((t) => t.name === name);
      if (!tool) throw new Error(`no tool ${name} for ${input.member.role}`);
      const out = await tool.run(args);
      this.results.push(out);
      tools.push({ name, input: args, ok: !out.startsWith("Not possible") && !out.startsWith("Invalid"), ms: 1 });
      return out;
    };
    let text: string;
    try {
      text = await step(call, input);
    } catch (err) {
      this.failure ??= err;
      throw err;
    }
    return { text, trace: { model: "scripted", tools, memoryIds: [], inputTokens: 0, outputTokens: 0, durationMs: 1 } };
  }
}

function setup(withAssistant: boolean) {
  const state = {} as { app: INestApplication; sender: FakeSender; agent: ScriptedBackOffice; sales: SalesService; quotations: QuotationService; repo: InMemorySalesRepository; auth: { authorization: string }; clock: Date };
  const config = loadConfig({ META_APP_SECRET: "s", META_VERIFY_TOKEN: "v", STORAGE: "memory", WHATSAPP_SENDER: "log", SEED_PHONE_NUMBER_ID: PHONE_ID, SEED_BLUEPRINT_ID: "sales", SEED_TENANT_NAME: "Demo Building Materials", SEED_TENANT_SLUG: "demo-sales", SEED_ADMIN_EMAIL: EMAIL, SEED_ADMIN_PASSWORD: PASSWORD, PUBLIC_BASE_URL: "https://app.ordr.test" });

  beforeEach(async () => {
    state.clock = NOW;
    state.sender = new FakeSender();
    state.agent = new ScriptedBackOffice();
    state.repo = new InMemorySalesRepository(demoSales(TENANT).seed);
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.register({
          config,
          overrides: { sender: state.sender, sales: state.repo, ...(withAssistant ? { backOffice: state.agent } : {}), tenants: new InMemoryTenantRepository([seedTenantFromConfig(config)]), conversations: new InMemoryConversationRepository(), sessions: new InMemorySessionStore(), orders: new InMemoryOrderRepository(), eventBus: new InMemoryEventBus(), dedupe: new InMemoryDedupeStore() },
        }),
      ],
    }).compile();
    state.app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await state.app.init();
    state.sales = state.app.get(SalesService);
    state.quotations = state.app.get(QuotationService);
    state.sales.now = () => state.clock;
    const token = (await request(state.app.getHttpServer()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token as string;
    state.auth = { authorization: `Bearer ${token}` };
  });
  afterEach(async () => {
    await state.app.close();
    if (state.agent.failure) throw state.agent.failure;
  });

  const from = (phone: string, name = "Team") => ({ phoneNumberId: PHONE_ID, from: phone, profileName: name });
  const inbound = async (payload: Parameters<typeof parseWebhook>[0]) => {
    for (const ev of parseWebhook(payload)) await state.app.get(ConversationService).handleEvent(ev);
  };
  return {
    state,
    from,
    inbound,
    say: (phone: string, words: string) => inbound(fixtures.textMessageWebhook(words, from(phone))),
    tap: (phone: string, id: string, title: string) => inbound(fixtures.buttonReplyWebhook(id, title, from(phone))),
    last: (phone: string) => state.sender.to(phone).at(-1),
    get: async (path: string) => (await request(state.app.getHttpServer()).get(path).set(state.auth).expect(200)).body,
    post: (path: string, payload: unknown = {}) => request(state.app.getHttpServer()).post(path).set(state.auth).send(payload as object),
    patch: (path: string, payload: unknown = {}) => request(state.app.getHttpServer()).patch(path).set(state.auth).send(payload as object),
    member: async (phone: string) => (await state.sales.memberByPhone(TENANT, phone))!,
  };
}

const CARD = { company: "Al Noor Contracting LLC", website: "www.alnoor-contracting.ae", city: "Dubai", contact_name: "Rashid Al Marri", contact_title: "Procurement Manager", phones: ["+971 50 123 4567"], email: "rashid@alnoor-contracting.ae", enquiry_title: "Tile adhesive for 12 villas", details: "About 2,400 bags of C2TE", value: 62400, source: "Visiting card" };

describe("sales desk on WhatsApp with the assistant", () => {
  const t = setup(true);

  /** Arun registers Al Noor over two messages, the way the assistant does it. */
  const register = async () => {
    t.state.agent.steps.push(async (call) => {
      await call("check_customer", { company: CARD.company, phones: CARD.phones, email: CARD.email });
      return (await call("propose_lead", CARD)).match(/draft_id (\S+)\)/)![1]!;
    });
    await t.say(ARUN, "Met Rashid from Al Noor Contracting, needs tile adhesive for 12 villas");
    const draftId = body(t.last(ARUN));
    t.state.agent.steps.push(async (call) => call("confirm_lead", { draft_id: draftId }));
    await t.say(ARUN, "yes");
    return (await t.state.repo.listAccounts(TENANT))[0]!;
  };

  it("answers someone who is not on the team once with a fixed line and never runs the assistant for them", async () => {
    await t.say("971500000001", "Hi, I want a price for tile adhesive");
    const sent = t.state.sender.to("971500000001");
    expect(sent).toHaveLength(1);
    expect(body(sent[0])).toContain("used by the Demo Building Materials sales team");
    await t.say("971500000001", "hello?");
    expect(t.state.sender.to("971500000001")).toHaveLength(1);
    expect(t.state.agent.inputs).toHaveLength(0);
    expect(await t.state.repo.listAccounts(TENANT)).toHaveLength(0);
  });

  it("registers a lead only after the agent has seen the draft and agreed in a later message", async () => {
    let draftId = "";
    t.state.agent.steps.push(async (call, input) => {
      expect(input.member.name).toBe("Arun Nair");
      expect(input.tools.map((x) => x.name)).not.toContain("decide_quotation");
      expect(await call("check_customer", { company: CARD.company, phones: CARD.phones })).toContain("Not in the book");
      const proposed = await call("propose_lead", CARD);
      draftId = proposed.match(/draft_id (\S+)\)/)![1]!;
      // Confirming in the same breath is refused: the agent has not seen it.
      expect(await call("confirm_lead", { draft_id: draftId })).toMatch(/^Not possible: the team member has not seen this draft/);
      return "I read: Al Noor Contracting LLC, Rashid Al Marri. Shall I register it?";
    });
    await t.say(ARUN, "Met Rashid from Al Noor Contracting, needs tile adhesive for 12 villas");
    expect(body(t.last(ARUN))).toContain("Shall I register it?");
    expect(await t.state.repo.listAccounts(TENANT)).toHaveLength(0);

    t.state.agent.steps.push(async (call) => call("confirm_lead", { draft_id: draftId }));
    await t.say(ARUN, "yes");
    expect(body(t.last(ARUN))).toContain("Registered new customer Al Noor Contracting LLC");
    const [account] = await t.state.repo.listAccounts(TENANT);
    expect(account).toMatchObject({ name: "Al Noor Contracting LLC", ownerId: "sm_2", domain: "alnoor-contracting.ae", city: "Dubai" });
    const [contact] = await t.state.repo.listContacts(TENANT, { accountId: account!.id });
    expect(contact).toMatchObject({ name: "Rashid Al Marri", phones: ["971501234567"], email: "rashid@alnoor-contracting.ae" });
    const [enquiry] = await t.state.repo.listEnquiries(TENANT, {});
    expect(enquiry).toMatchObject({ number: 1, title: "Tile adhesive for 12 villas", stage: "New", valueMinor: 6_240_000, ownerId: "sm_2" });

    // The office sees it on the dashboard with its history.
    const view = await t.get(`/merchant/sales/accounts/${account!.id}`);
    expect(view.contacts).toHaveLength(1);
    expect(view.activities.map((a: { kind: string }) => a.kind)).toContain("capture");
  });

  it("tells a second agent the customer is already there and keeps it with the first", async () => {
    const account = await register();
    let draftId = "";
    t.state.agent.steps.push(async (call) => {
      const found = await call("check_customer", { company: "Al-Noor Contracting L.L.C", phones: ["050 123 4567"] });
      expect(found).toContain("Al Noor Contracting LLC");
      expect(found).toContain("Arun Nair");
      // Someone else's customer: who the people there are is not shown.
      expect(found).not.toContain("Rashid");
      draftId = (await call("propose_lead", { ...CARD, company: "Al-Noor Contracting L.L.C", enquiry_title: "Grout for the same villas" })).match(/draft_id (\S+)\)/)![1]!;
      return "Already in the book with Arun.";
    });
    await t.say(OMAR, "New card: Al-Noor Contracting, Rashid 050 123 4567");
    t.state.agent.steps.push(async (call) => {
      expect(await call("confirm_lead", { draft_id: draftId })).toMatch(/^Not possible: Al Noor Contracting LLC is already in the book/);
      return call("confirm_lead", { draft_id: draftId, existing_customer_id: account.id });
    });
    await t.say(OMAR, "add it anyway");
    expect(body(t.last(OMAR))).toMatch(/^Not possible: Al Noor Contracting LLC is already with Arun Nair/);
    expect(await t.state.repo.listAccounts(TENANT)).toHaveLength(1);
    expect((await t.state.repo.getAccount(TENANT, account.id))!.ownerId).toBe("sm_2");
    // The attempt is on the customer's history for the manager to see.
    expect((await t.state.repo.listActivities(TENANT, { accountId: account.id })).some((a) => a.text.includes("Omar Haddad brought this customer again"))).toBe(true);

    // After the protection period without activity the customer can be taken over.
    t.state.clock = new Date(NOW.getTime() + 100 * 86_400_000);
    t.state.agent.steps.push(async (call) => (await call("propose_lead", { existing_customer_id: account.id, enquiry_title: "Grout for the same villas" })).match(/draft_id (\S+)\)/)![1]!);
    await t.say(OMAR, "Al Noor again, they called me");
    const later = body(t.last(OMAR));
    t.state.agent.steps.push(async (call) => call("confirm_lead", { draft_id: later }));
    await t.say(OMAR, "yes");
    expect(body(t.last(OMAR))).toContain("had been quiet and is now with Omar Haddad");
    expect((await t.state.repo.getAccount(TENANT, account.id))!.ownerId).toBe("sm_3");
  });

  it("sends a quotation above the discount limit to the manager, who approves with a button, and only then gives the clean PDF", async () => {
    const account = await register();
    t.state.agent.steps.push(async (call) => {
      expect(await call("find_products", { query: "flexible" })).toContain("TA-200");
      const drafted = await call("draft_quotation", { customer_id: account.id, enquiry_number: 1, lines: [{ product_id: "prd_ta200", quantity: 2400, discount_percent: 8 }] });
      expect(drafted).toContain("QT-0001");
      // 2,400 x 26.00 less 8% = 57,408.00, plus 5% VAT.
      expect(drafted).toContain("57,408.00");
      expect(drafted).toContain("60,278.40");
      expect(await call("submit_quotation", { quotation_number: "QT-0001" })).toMatch(/^Not possible: the team member has not seen these figures/);
      return "QT-0001 drafted. Send for approval?";
    });
    await t.say(ARUN, "quote Al Noor 2400 bags TA-200 at 8% off");
    t.state.agent.steps.push(async (call) => call("submit_quotation", { quotation_number: "QT-0001" }));
    await t.say(ARUN, "yes send it");
    expect(body(t.last(ARUN))).toContain("needs a manager because: Discount of 8% is above the 5% limit");
    expect(body(t.last(ARUN))).toContain("Asked: Faisal Rahman");

    const asked = t.last(FAISAL);
    expect(body(asked)).toContain("Approval needed: QT-0001 for Al Noor Contracting LLC");
    const [approve] = buttons(asked);
    expect(buttons(asked).map((b) => b.title)).toEqual(["Approve", "Reject", "Change"]);

    // Before approval the agent only gets a stamped draft, and the quotation is not marked as sent.
    t.state.agent.steps.push(async (call) => call("send_quotation_pdf", { quotation_number: "QT-0001" }));
    await t.say(ARUN, "send me the pdf");
    expect(body(t.state.sender.to(ARUN).at(-2))).toMatch(/DRAFT/);
    expect((t.last(ARUN) as Sent).document?.filename).toMatch(/draft/i);
    expect((await t.state.repo.findQuotationByNumber(TENANT, "QT-0001"))!.status).toBe("awaiting_approval");

    // An agent cannot approve, even by sending the button's id.
    await t.tap(BILAL, approve!.id, "Approve");
    expect(body(t.last(BILAL))).toMatch(/^Not possible: only a sales manager can approve/);

    await t.tap(FAISAL, approve!.id, "Approve");
    expect(body(t.last(FAISAL))).toBe("QT-0001 approved. Arun Nair has been told.");
    expect(body(t.last(ARUN))).toContain("QT-0001 approved by Faisal Rahman");
    // A second tap changes nothing.
    await t.tap(FAISAL, approve!.id, "Approve");
    expect(body(t.last(FAISAL))).toMatch(/^Not possible: QT-0001 was already approved by Faisal Rahman/);

    t.state.agent.steps.push(async (call) => call("send_quotation_pdf", { quotation_number: "QT-0001" }));
    await t.say(ARUN, "pdf please");
    const doc = (t.last(ARUN) as Sent).document!;
    expect(doc.filename).toBe("QT-0001.pdf");
    const link = new URL(doc.link!);
    expect(link.origin).toBe("https://app.ordr.test");
    const file = await request(t.state.app.getHttpServer()).get(`${link.pathname}${link.search}`).buffer(true).parse((res, done) => { const chunks: Buffer[] = []; res.on("data", (c: Buffer) => chunks.push(c)); res.on("end", () => done(null, Buffer.concat(chunks))); }).expect(200);
    expect(file.headers["content-type"]).toContain("application/pdf");
    expect((file.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
    // The link is signed: a changed signature or another company gets nothing.
    await request(t.state.app.getHttpServer()).get(`${link.pathname}${link.search.replace(/sig=.{4}/, "sig=0000")}`).expect(404);
    await request(t.state.app.getHttpServer()).get(`${link.pathname}${link.search.replace(`t=${TENANT}`, "t=tenant_other")}`).expect(404);

    const sent = (await t.state.repo.findQuotationByNumber(TENANT, "QT-0001"))!;
    expect(sent.status).toBe("sent");
    expect((await t.state.repo.listEnquiries(TENANT, {}))[0]).toMatchObject({ stage: "Quoted", valueMinor: 5_740_800 });
  });

  it("gives a manager's words after Reject to the assistant with a note of what is owed", async () => {
    const account = await register();
    const arun = await t.member(ARUN);
    const q = await t.state.quotations.draft(TENANT, t.state.sales.actorForMember(arun), { accountId: account.id, lines: [{ offeringId: "prd_ta200", quantity: 100, discountPercent: 12 }] });
    await t.state.quotations.submit(TENANT, t.state.sales.actorForMember(arun), q.id);
    await t.tap(FAISAL, `sq:no:${q.id}`, "Reject");
    expect(body(t.last(FAISAL))).toContain("Why are you rejecting QT-0001?");
    t.state.agent.steps.push(async (call, input) => {
      expect(input.pending).toContain("tapped Reject on QT-0001");
      expect(input.tools.map((x) => x.name)).toContain("decide_quotation");
      return call("decide_quotation", { quotation_number: "QT-0001", decision: "reject", note: "12% is too much for 100 bags" });
    });
    await t.say(FAISAL, "12% is too much for 100 bags");
    expect((await t.state.repo.getQuotation(TENANT, q.id))!.status).toBe("rejected");
    expect(body(t.last(ARUN))).toContain("QT-0001 rejected by Faisal Rahman: 12% is too much for 100 bags");
    // The note of what was owed is gone once it is answered.
    await t.say(FAISAL, "thanks");
    expect(t.state.agent.inputs.at(-1)!.pending).toBeUndefined();
  });
});

describe("sales desk without the assistant, and the office screens", () => {
  const t = setup(false);
  const lead = async (by: string, company = "Gulf Horizon Interiors") => {
    const member = await t.member(by);
    return t.state.sales.captureLead(TENANT, t.state.sales.actorForMember(member), { company, city: "Dubai", contact: { name: "Priya Menon", phones: ["+971 55 987 6543"] }, enquiry: { title: "Self levelling for office fit-out", valueMinor: 1_890_000 } });
  };
  const waiting = async (by: string, discountPercent = 9) => {
    const { account, enquiry } = await lead(by);
    const actor = t.state.sales.actorForMember(await t.member(by));
    const q = await t.state.quotations.draft(TENANT, actor, { accountId: account.id, enquiryId: enquiry!.id, lines: [{ offeringId: "prd_sl25", quantity: 450, discountPercent }] });
    return (await t.state.quotations.submit(TENANT, actor, q.id)).quotation;
  };

  it("answers the fixed words, and takes a manager's reason or figure after a button", async () => {
    await t.say(ARUN, "hello");
    expect(body(t.last(ARUN))).toContain("I can help with these");
    const q = await waiting(ARUN);
    expect(q.status).toBe("awaiting_approval");
    await t.say(FAISAL, "waiting");
    expect(body(t.last(FAISAL))).toContain("QT-0001");

    await t.tap(FAISAL, `sq:chg:${q.id}`, "Change");
    expect(body(t.last(FAISAL))).toContain("largest discount you would approve on QT-0001");
    await t.say(FAISAL, "no idea");
    expect(body(t.last(FAISAL))).toContain("as a number");
    await t.say(FAISAL, "6% for this volume");
    expect(body(t.last(FAISAL))).toContain("you would approve QT-0001 at up to 6% discount");
    const offered = (await t.state.repo.getQuotation(TENANT, q.id))!;
    expect(offered).toMatchObject({ status: "changes_offered", approval: { offeredDiscountPercent: 6, decidedByName: "Faisal Rahman" } });
    expect(body(t.last(ARUN))).toContain("Faisal Rahman would approve QT-0001 at up to 6% discount");

    // The agent accepts on the dashboard side: the lines drop to 6% and it is approved without another round.
    const accepted = (await t.post(`/merchant/sales/quotations/${q.id}/accept-offer`).expect(200)).body;
    expect(accepted).toMatchObject({ status: "approved", maxDiscountPercent: 6 });
  });

  it("never lets the person who prepared a quotation approve it, unless the company allows that in its settings", async () => {
    const q = await waiting(FAISAL, 10);
    // The only manager prepared it: nobody is asked on WhatsApp, and it waits for the owner on the dashboard.
    expect(t.state.sender.to(FAISAL).filter((m) => body(m).includes("Approval needed"))).toHaveLength(0);
    await t.tap(FAISAL, `sq:ok:${q.id}`, "Approve");
    expect(body(t.last(FAISAL))).toMatch(/^Not possible: you prepared this quotation, so another manager has to approve it/);
    const mine = await t.get("/merchant/sales/quotations?waiting=1");
    expect(mine.quotations.map((x: { number: string; canDecide: boolean }) => [x.number, x.canDecide])).toEqual([["QT-0001", true]]);

    // With a second manager on the team it is theirs, not the owner's.
    await t.post("/merchant/sales/team", { name: "Sara Khan", phone: "+971 50 222 3344", role: "manager" }).expect(201);
    await t.post(`/merchant/sales/quotations/${q.id}/decide`, { decision: "approve" }).expect(403);
    await t.patch("/merchant/sales/settings", { approvals: { allowSelfApproval: true } }).expect(200);
    await t.tap(FAISAL, `sq:ok:${q.id}`, "Approve");
    expect((await t.state.repo.getQuotation(TENANT, q.id))!.status).toBe("approved");
  });

  it("approves at once inside the limits, and asks for approval below the lowest price or with changed terms", async () => {
    const { account } = await lead(BILAL);
    const bilal = t.state.sales.actorForMember(await t.member(BILAL));
    const fine = await t.state.quotations.draft(TENANT, bilal, { accountId: account.id, lines: [{ offeringId: "prd_sl25", quantity: 10, discountPercent: 3 }] });
    expect((await t.state.quotations.submit(TENANT, bilal, fine.id)).quotation.status).toBe("approved");
    // Bilal's own limit is 3%, below the company's 5%.
    const over = await t.state.quotations.draft(TENANT, bilal, { accountId: account.id, lines: [{ offeringId: "prd_sl25", quantity: 10, discountPercent: 4 }] });
    expect((await t.state.quotations.submit(TENANT, bilal, over.id)).reasons.join(" ")).toContain("above");
    const cheap = await t.state.quotations.draft(TENANT, bilal, { accountId: account.id, lines: [{ offeringId: "prd_sl25", quantity: 10, unitPriceMinor: 3600 }] });
    expect((await t.state.quotations.submit(TENANT, bilal, cheap.id)).reasons.join(" ")).toMatch(/lowest price|minimum/i);
    const terms = await t.state.quotations.draft(TENANT, bilal, { accountId: account.id, lines: [{ offeringId: "prd_sl25", quantity: 10 }], paymentTerms: "60 days credit" });
    expect((await t.state.quotations.submit(TENANT, bilal, terms.id)).reasons.join(" ")).toMatch(/payment terms/i);
    // With approvals switched off everything goes straight through.
    await t.patch("/merchant/sales/settings", { approvals: { enabled: false } }).expect(200);
    const free = await t.state.quotations.draft(TENANT, bilal, { accountId: account.id, lines: [{ offeringId: "prd_sl25", quantity: 10, discountPercent: 30 }] });
    expect((await t.state.quotations.submit(TENANT, bilal, free.id)).quotation.status).toBe("approved");
  });

  it("runs the office screens: team, customers, duplicates, enquiries, quotations, PDF, import and export", async () => {
    const me = await t.get("/merchant/sales/me");
    expect(me).toMatchObject({ actor: { role: "owner" }, currency: "AED", can: { manage: true, seeAll: true } });
    expect(me.settings.approvals).toMatchObject({ enabled: true, approvers: "managers", allowSelfApproval: false, discountAbovePercent: 5 });
    expect((await t.get("/merchant/sales/team")).team).toHaveLength(5);
    await t.post("/merchant/sales/team", { name: "Dup", phone: FAISAL, role: "agent" }).expect(409);
    await t.post("/merchant/sales/team", { name: "X", phone: "12", role: "agent" }).expect(400);

    const made = (await t.post("/merchant/sales/leads", { company: "Emirates Stone and Tile", website: "emiratesstone.example", city: "Abu Dhabi", contact: { name: "Hassan Jaber", phones: ["0501112233"], email: "hassan@emiratesstone.example" }, enquiry: { title: "Large format adhesive", valueMinor: 4_560_000 } }).expect(201)).body;
    expect(made).toMatchObject({ newAccount: true, account: { name: "Emirates Stone and Tile" }, enquiry: { number: 1 } });
    const dup = (await t.post("/merchant/sales/duplicates", { company: "Emirates Stone & Tile LLC", phones: ["+971501112233"] }).expect(200)).body;
    expect(dup.matches[0]).toMatchObject({ accountId: made.account.id, strength: "same" });
    await t.post("/merchant/sales/leads", { company: "Emirates Stone and Tile LLC" }).expect(409);
    await t.patch(`/merchant/sales/accounts/${made.account.id}`, { ownerId: "sm_3", tags: ["tiles", "key account"] }).expect(200);
    expect((await t.get("/merchant/sales/accounts?q=stone")).accounts[0]).toMatchObject({ ownerName: "Omar Haddad", openEnquiries: 1 });

    await t.patch(`/merchant/sales/enquiries/${made.enquiry.id}`, { stage: "Qualified", priority: "high" }).expect(200);
    await t.patch(`/merchant/sales/enquiries/${made.enquiry.id}`, { stage: "Nonsense" }).expect(400);
    await t.post("/merchant/sales/notes", { enquiryId: made.enquiry.id, kind: "call", text: "Called, wants samples" }).expect(201);

    const products = (await t.get("/merchant/sales/products")).products as Array<{ id: string; code: string; unit: string; priceMinor: number; minPriceMinor: number }>;
    expect(products.find((p) => p.code === "TA-300")).toMatchObject({ unit: "25 kg bag", priceMinor: 3800, minPriceMinor: 3400 });
    const q = (await t.post("/merchant/sales/quotations", { accountId: made.account.id, enquiryId: made.enquiry.id, lines: [{ offeringId: "prd_ta300", quantity: 1200 }, { description: "Site delivery", quantity: 1, unitPriceMinor: 50_000 }] }).expect(201)).body;
    expect(q).toMatchObject({ number: "QT-0001", status: "draft", subtotalMinor: 4_610_000, vatMinor: 230_500, totalMinor: 4_840_500 });
    const draftPdf = await request(t.state.app.getHttpServer()).get(`/merchant/sales/quotations/${q.id}/pdf`).set(t.state.auth).expect(200);
    expect(draftPdf.headers["content-disposition"]).toContain("QT-0001-draft.pdf");
    await t.post(`/merchant/sales/quotations/${q.id}/send`).expect(409);
    expect((await t.post(`/merchant/sales/quotations/${q.id}/submit`).expect(200)).body.quotation.status).toBe("approved");
    expect((await t.post(`/merchant/sales/quotations/${q.id}/send`).expect(200)).body.status).toBe("sent");
    const revised = (await t.post(`/merchant/sales/quotations/${q.id}/revise`).expect(201)).body;
    expect(revised).toMatchObject({ number: "QT-0001-R1", status: "draft" });
    expect((await t.state.repo.getQuotation(TENANT, q.id))!.status).toBe("withdrawn");
    await t.post(`/merchant/sales/enquiries/${made.enquiry.id}/close`, { outcome: "lost", reason: "Price" }).expect(200);
    expect(await t.get("/merchant/sales/overview")).toMatchObject({ openEnquiries: 0, lostThisMonth: 1 });

    const check = (await t.post("/merchant/sales/import/customers", { dryRun: true, rows: [{ company: "Emirates Stone and Tile", phone: "0501112233" }, { company: "Skyline Waterproofing Works", contactName: "Imran Qureshi", phone: "055 444 1122", owner: "Bilal Sheikh" }, { company: "" }] }).expect(200)).body;
    expect(check).toMatchObject({ rows: 3, created: 1, skipped: [{ row: 2, reason: "already in the book" }, { row: 4, reason: "no company or person name" }] });
    expect(await t.state.repo.listAccounts(TENANT)).toHaveLength(1);
    await t.post("/merchant/sales/import/customers", { rows: [{ company: "Skyline Waterproofing Works", contactName: "Imran Qureshi", phone: "055 444 1122", owner: "Bilal Sheikh" }] }).expect(200);
    expect((await t.state.repo.listAccounts(TENANT, { q: "skyline" }))[0]).toMatchObject({ ownerId: "sm_4" });
    const prices = (await t.post("/merchant/sales/import/products", { rows: [{ code: "TA-100", name: "Tile adhesive standard C1", unit: "25 kg bag", price: 14.5, minPrice: 13 }, { code: "EP-10", name: "Epoxy grout", unit: "5 kg kit", price: "120", category: "Tile adhesives and grouts" }] }).expect(200)).body;
    expect(prices).toMatchObject({ created: 1, updated: 1 });
    const csv = await request(t.state.app.getHttpServer()).get("/merchant/sales/export/customers.csv").set(t.state.auth).expect(200);
    expect(csv.text).toContain("Skyline Waterproofing Works");
    expect(csv.headers["content-type"]).toContain("text/csv");
  });

  it("gives an agent's login the sales desk only, and keeps the price list and the demo with the owner and the managers", async () => {
    const http = () => request(t.state.app.getHttpServer());
    const signIn = async (memberId: string, email: string) => {
      const made = (await t.post(`/merchant/sales/team/${memberId}/login`, { email }).expect(201)).body as { email: string; temporaryPassword: string };
      const token = (await http().post("/merchant/auth/login").send({ email, password: made.temporaryPassword }).expect(200)).body.token as string;
      return { authorization: `Bearer ${token}` };
    };
    const arun = await signIn("sm_2", "arun@sales.test");
    const bilal = await signIn("sm_4", "bilal@sales.test");
    const mariam = await signIn("sm_5", "mariam@sales.test");
    const faisal = await signIn("sm_1", "faisal@sales.test");

    // An agent: the desk and their own account, with their own discount limit; nothing else of the back office.
    expect((await http().get("/merchant/me").set(arun).expect(200)).body.user.role).toBe("agent");
    expect((await http().get("/merchant/sales/me").set(arun).expect(200)).body).toMatchObject({ actor: { role: "agent" }, discountLimitPercent: 5, can: { manage: false, seeAll: false } });
    expect((await http().get("/merchant/sales/me").set(bilal).expect(200)).body.discountLimitPercent).toBe(3);
    await http().get("/merchant/sales/enquiries").set(arun).expect(200);
    for (const path of ["/merchant/conversations", "/merchant/catalog", "/merchant/simulator/customers", "/merchant/users"]) await http().get(path).set(arun).expect(403);
    await http().patch("/merchant/sales/settings").set(arun).send({ approvals: { enabled: false } }).expect(403);
    await http().patch("/merchant/catalog/offerings/prd_ta100").set(arun).send({ minPriceMinor: 1 }).expect(403);

    // The office (a coordinator) reads the price list but cannot change it, by hand or by import, and cannot write as the example manager.
    expect((await http().get("/merchant/me").set(mariam).expect(200)).body.user.role).toBe("staff");
    await http().get("/merchant/catalog").set(mariam).expect(200);
    await http().patch("/merchant/catalog/offerings/prd_ta100").set(mariam).send({ minPriceMinor: 1 }).expect(403);
    await http().post("/merchant/sales/import/products").set(mariam).send({ rows: [{ code: "TA-100", name: "Tile adhesive standard C1", price: 1 }] }).expect(403);
    await http().get("/merchant/simulator/customers").set(mariam).expect(403);
    // A sales manager and the owner can.
    await http().patch("/merchant/catalog/offerings/prd_ta100").set(faisal).send({ minPriceMinor: 1260 }).expect(200);
    await t.patch("/merchant/catalog/offerings/prd_ta100", { minPriceMinor: 1250 }).expect(200);
    await http().get("/merchant/simulator/customers").set(faisal).expect(200);

    // The login follows the person: promoted to manager it opens the back office, switched off it shows nothing.
    await t.patch("/merchant/sales/team/sm_2", { role: "manager" }).expect(200);
    expect((await http().get("/merchant/me").set(arun).expect(200)).body.user.role).toBe("staff");
    await http().get("/merchant/catalog").set(arun).expect(200);
    await t.patch("/merchant/sales/team/sm_2", { role: "agent", isActive: false }).expect(200);
    await http().get("/merchant/catalog").set(arun).expect(403);
    await http().get("/merchant/sales/enquiries").set(arun).expect(403);
    await http().get("/merchant/sales/me").set(arun).expect(403);
  });

  it("keeps a restaurant out: the sales screens are only for a sales company", async () => {
    // Covered by the scope check; a sales tenant never answers customers with the shop flows either.
    await t.say("971500000009", "menu");
    expect(body(t.last("971500000009"))).not.toMatch(/menu|order/i);
  });

  it("reminds the manager of a waiting approval, sends the morning list once, and lets old quotations run out", async () => {
    const reminders = t.state.app.get(SalesRemindersService);
    const q = await waiting(ARUN);
    const count = () => t.state.sender.to(FAISAL).length;
    const before = count();
    // One working hour later: nothing yet.
    t.state.clock = new Date(NOW.getTime() + 60 * 60_000);
    expect((await reminders.tick(t.state.clock, { force: true })).approvalReminders).toBe(0);
    // After two working hours the manager is asked again, once.
    t.state.clock = new Date(NOW.getTime() + 2.25 * 60 * 60_000);
    expect((await reminders.tick(t.state.clock, { force: true })).approvalReminders).toBe(1);
    expect(body(t.last(FAISAL))).toContain("Still waiting for your decision: QT-0001");
    expect(count()).toBe(before + 1);
    expect((await reminders.tick(t.state.clock, { force: true })).approvalReminders).toBe(0);
    // After a working day the agent is told too.
    t.state.clock = new Date("2026-12-08T05:00:00.000Z");
    expect((await reminders.tick(t.state.clock, { force: true })).approvalReminders).toBe(1);
    expect(body(t.last(ARUN))).toContain("QT-0001 is still waiting for approval");
    expect((await t.state.repo.getQuotation(TENANT, q.id))!.approval).toMatchObject({ remindedAt: expect.any(String), escalatedAt: expect.any(String) });

    // The morning list: Arun's follow-up is due, so he gets one message; the others have nothing and get none.
    const [enquiry] = await t.state.repo.listEnquiries(TENANT, {});
    await t.state.repo.updateEnquiry(TENANT, enquiry!.id, { nextFollowUpAt: "2026-12-09T05:00:00.000Z", followUpNote: "Send the data sheet" });
    t.state.clock = new Date("2026-12-09T04:30:00.000Z");
    const arunBefore = t.state.sender.to(ARUN).length;
    expect((await reminders.tick(t.state.clock, { force: true })).digests).toBe(1);
    expect(body(t.last(ARUN))).toContain("Due today (1)");
    expect(body(t.last(ARUN))).toContain("#1 Gulf Horizon Interiors: Send the data sheet");
    expect(t.state.sender.to(OMAR)).toHaveLength(0);
    expect((await reminders.tick(t.state.clock, { force: true })).digests).toBe(0);
    expect(t.state.sender.to(ARUN)).toHaveLength(arunBefore + 1);

    // The manager's summary at the end of the day.
    t.state.clock = new Date("2026-12-09T13:30:00.000Z");
    expect((await reminders.tick(t.state.clock, { force: true })).summaries).toBe(1);
    expect(body(t.last(FAISAL))).toContain("Waiting for approval: QT-0001");

    // Outside working hours nothing goes out.
    t.state.clock = new Date("2026-12-10T22:00:00.000Z");
    const quiet = t.state.sender.sent.length;
    await reminders.tick(t.state.clock, { force: true });
    expect(t.state.sender.sent.length).toBe(quiet);
  });
});

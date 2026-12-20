import { getBlueprint } from "@ordr/blueprints";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { demoSales } from "../../src/actions/demo-sales";
import { PrismaTenantRepository, PrismaUserRepository } from "../../src/adapters/prisma";
import { PrismaCatalogRepository } from "../../src/adapters/prisma-catalog";
import { PrismaSalesRepository } from "../../src/adapters/prisma-sales";
import type { SalesNotifier } from "../../src/sales/notifier";
import { QuotationService } from "../../src/sales/quotation.service";
import { SalesService } from "../../src/sales/sales.service";
import { DuplicatePhoneError, type SalesActor, SalesError } from "../../src/sales/types";

const prisma = new PrismaClient();
const repo = new PrismaSalesRepository(prisma);
const catalog = new PrismaCatalogRepository(prisma);
const suffix = Date.now().toString(36);
let tenantId = "";
let categoryId = "";
const told: Array<{ to: string; body: string }> = [];
/** Stands in for WhatsApp: remembers who was told what. */
const notifier = { tell: async (_t: unknown, to: { name?: string }, notice: { body: string }) => (told.push({ to: to.name ?? "", body: notice.body }), { ok: true }), fileUrl: () => "https://example.test/file", fileDocument: () => ({ type: "text", text: { body: "file" } }) } as unknown as SalesNotifier;
const sales = new SalesService(repo, new PrismaTenantRepository(prisma, 0), { get: getBlueprint });
const quotations = new QuotationService(sales, repo, catalog, notifier);
const productIds = new Map<string, string>();
let arun: SalesActor;
let omar: SalesActor;
let faisal: SalesActor;

beforeAll(async () => {
  tenantId = (await prisma.tenant.create({ data: { name: "Sales IT", slug: `sales-it-${suffix}`, blueprintId: "sales", timezone: "Asia/Dubai" } })).id;
  const demo = demoSales(tenantId);
  const cat = await catalog.createCategory(tenantId, { name: { en: "Dry mix" }, sortOrder: 1, isActive: true });
  categoryId = cat.id;
  for (const o of demo.offerings.slice(0, 3)) {
    const made = await catalog.createOffering(tenantId, { categoryId: cat.id, type: "product", name: o.name, priceMinor: o.priceMinor, currency: "AED", sortOrder: o.sortOrder, isActive: true, unit: o.unit, code: o.code, minPriceMinor: o.minPriceMinor });
    productIds.set(o.id, made.id);
  }
  const member = async (name: string, n: number, role: "agent" | "manager") => sales.actorForMember(await sales.saveMember(tenantId, null, { name, phone: `00055508${suffix.slice(-3)}${n}`.replace(/\D/g, "0"), role }));
  faisal = await member("Faisal Rahman", 1, "manager");
  arun = await member("Arun Nair", 2, "agent");
  omar = await member("Omar Haddad", 3, "agent");
});

afterAll(async () => {
  const where = { tenantId };
  await prisma.salesFile.deleteMany({ where });
  await prisma.salesDraft.deleteMany({ where });
  await prisma.salesActivity.deleteMany({ where });
  await prisma.salesQuotation.deleteMany({ where });
  await prisma.salesEnquiry.deleteMany({ where });
  await prisma.salesContact.deleteMany({ where });
  await prisma.salesAccount.deleteMany({ where });
  await prisma.salesMember.deleteMany({ where });
  await prisma.user.deleteMany({ where });
  await prisma.salesCounter.deleteMany({ where });
  await prisma.offering.deleteMany({ where });
  await prisma.category.deleteMany({ where });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.$disconnect();
});

describe("Sales Desk on Postgres", () => {
  it("keeps the team with one phone number each, and the price list with unit, code and lowest price", async () => {
    const team = await repo.listMembers(tenantId);
    expect(team.map((m) => m.name)).toEqual(["Arun Nair", "Faisal Rahman", "Omar Haddad"]);
    await expect(repo.createMember(tenantId, { name: "Twin", phone: team[0]!.phone, role: "agent" })).rejects.toBeInstanceOf(DuplicatePhoneError);
    expect(await repo.findMemberByPhone(tenantId, team[1]!.phone)).toMatchObject({ name: "Faisal Rahman", role: "manager", discountLimitPercent: null });
    expect((await repo.updateMember(tenantId, arun.memberId!, { discountLimitPercent: 3, awayFrom: "2026-12-24", awayTo: "2026-12-26", lastDigestOn: "2026-12-19" }))!).toMatchObject({ discountLimitPercent: 3, awayFrom: "2026-12-24", awayTo: "2026-12-26", lastDigestOn: "2026-12-19" });
    expect((await repo.updateMember(tenantId, arun.memberId!, { discountLimitPercent: null, awayFrom: null, awayTo: null }))!).toMatchObject({ discountLimitPercent: null });
    expect(await repo.getMember("another-tenant", arun.memberId!)).toBeNull();
    const product = (await catalog.listOfferings(tenantId, categoryId)).find((o) => o.code === "TA-200");
    expect(product).toMatchObject({ unit: "25 kg bag", minPriceMinor: 2300, priceMinor: 2600 });
  });

  it("captures a lead, finds it again by phone, email domain and a similar name, and keeps it with its owner", async () => {
    const made = await sales.captureLead(tenantId, arun, { company: "Al Noor Contracting LLC", website: "www.alnoor-contracting.ae", trn: "100234567800003", city: "Dubai", contact: { name: "Rashid Al Marri", title: "Procurement Manager", phones: ["+971 50 123 4567"], email: "rashid@alnoor-contracting.ae" }, enquiry: { title: "Tile adhesive for 12 villas", valueMinor: 6_240_000 }, note: "Met on site" });
    expect(made).toMatchObject({ newAccount: true, newContact: true, account: { ownerId: arun.memberId, domain: "alnoor-contracting.ae", trn: "100234567800003" }, enquiry: { number: 1, stage: "New" } });

    const byPhone = await sales.duplicates(tenantId, { phones: ["050 123 4567"] });
    expect(byPhone[0]).toMatchObject({ strength: "same", account: { id: made.account.id } });
    expect((await sales.duplicates(tenantId, { email: "someone.else@alnoor-contracting.ae" }))[0]).toMatchObject({ strength: "same" });
    expect((await sales.duplicates(tenantId, { trn: "100-2345-6780-0003" }))[0]).toMatchObject({ strength: "same" });
    expect((await sales.duplicates(tenantId, { company: "Al-Noor Contracting L.L.C." }))[0]).toMatchObject({ strength: "same" });
    expect((await sales.duplicates(tenantId, { company: "Alnoor Contracting and Maintenance" }))[0]).toMatchObject({ strength: "likely" });
    expect(await sales.duplicates(tenantId, { company: "Skyline Waterproofing" })).toEqual([]);

    await expect(sales.captureLead(tenantId, omar, { company: "Al Noor Contracting" })).rejects.toMatchObject({ code: "conflict" });
    await expect(sales.captureLead(tenantId, omar, { accountId: made.account.id, enquiry: { title: "Grout" } })).rejects.toMatchObject({ code: "forbidden" });
    // The agent sees their own customers; the manager sees everyone's.
    expect(await sales.listAccounts(tenantId, omar)).toHaveLength(0);
    expect(await sales.listAccounts(tenantId, faisal)).toHaveLength(1);
    const view = await sales.accountView(tenantId, arun, made.account.id);
    expect(view.contacts[0]).toMatchObject({ name: "Rashid Al Marri", phones: ["971501234567"] });
    // The capture, the note, and the line that says Omar brought the same customer again.
    expect(view.activities.map((a) => a.kind).sort()).toEqual(["capture", "note", "system"]);

    // Enquiry numbers count up per company.
    const second = await sales.createEnquiry(tenantId, arun, { accountId: made.account.id, title: "Grout for the same villas" });
    expect(second.number).toBe(2);
    expect(await repo.findEnquiryByNumber(tenantId, 2)).toMatchObject({ id: second.id });
    expect((await sales.followUps(tenantId, arun, { days: 7 })).map((e) => e.number).sort()).toEqual([1, 2]);
  });

  it("numbers quotations in order, lets only one of two managers' answers count, and stores the PDF", async () => {
    const [account] = await repo.listAccounts(tenantId, {});
    const lines = [{ offeringId: productIds.get("prd_ta200")!, quantity: 2400, discountPercent: 8 }];
    const q = await quotations.draft(tenantId, arun, { accountId: account!.id, lines });
    expect(q).toMatchObject({ number: "QT-0001", status: "draft", subtotalMinor: 5_740_800, vatMinor: 287_040, totalMinor: 6_027_840, maxDiscountPercent: 8 });
    const other = await quotations.draft(tenantId, arun, { accountId: account!.id, lines: [{ offeringId: productIds.get("prd_ta100")!, quantity: 100 }] });
    expect(other.number).toBe("QT-0002");
    // Ten drafts at the same moment still get ten different numbers.
    const many = await Promise.all(Array.from({ length: 10 }, () => quotations.draft(tenantId, arun, { accountId: account!.id, lines: [{ offeringId: productIds.get("prd_ta100")!, quantity: 1 }] })));
    expect(new Set(many.map((m) => m.number)).size).toBe(10);

    const submitted = await quotations.submit(tenantId, arun, q.id);
    expect(submitted).toMatchObject({ quotation: { status: "awaiting_approval" }, asked: ["Faisal Rahman"] });
    await expect(quotations.send(tenantId, arun, q.id)).rejects.toBeInstanceOf(SalesError);
    await expect(quotations.decide(tenantId, arun, q.id, { decision: "approve" })).rejects.toMatchObject({ code: "forbidden" });

    // Approve and reject arrive together: one wins, the other is told it was already decided.
    const answers = await Promise.allSettled([quotations.decide(tenantId, faisal, q.id, { decision: "approve" }), quotations.decide(tenantId, faisal, q.id, { decision: "reject", note: "too much" })]);
    expect(answers.filter((a) => a.status === "fulfilled")).toHaveLength(1);
    expect(answers.find((a) => a.status === "rejected")).toMatchObject({ reason: { code: "conflict" } });
    const decided = (await repo.getQuotation(tenantId, q.id))!;
    expect(["approved", "rejected"]).toContain(decided.status);
    expect(told.some((m) => m.to === "Arun Nair" && m.body.includes("QT-0001"))).toBe(true);

    // A quotation inside the limits goes straight through and can be sent.
    expect((await quotations.submit(tenantId, arun, other.id)).quotation.status).toBe("approved");
    const sent = await quotations.send(tenantId, arun, other.id);
    expect(sent.quotation).toMatchObject({ status: "sent", pdfFileId: sent.file.id });
    const file = (await repo.getFile(tenantId, sent.file.id))!;
    expect(file.mimeType).toBe("application/pdf");
    expect(file.data.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await repo.getFile("another-tenant", sent.file.id)).toBeNull();
    const revised = await quotations.revise(tenantId, arun, other.id);
    expect(revised).toMatchObject({ number: "QT-0002-R1", status: "draft", revision: 1 });
    expect(await repo.findQuotationByNumber(tenantId, "QT-0002-R1")).toMatchObject({ id: revised.id });
    expect((await quotations.list(tenantId, faisal, { statuses: ["withdrawn"] })).map((x) => x.number)).toEqual(["QT-0002"]);
  });

  it("keeps a draft for a person until it is used", async () => {
    const draft = await repo.saveDraft(tenantId, { memberId: arun.memberId!, kind: "lead", payload: { company: "Marina Bay Contracting" }, inboundMessageId: "wamid.1" });
    expect(await repo.latestDraft(tenantId, arun.memberId!, "lead")).toMatchObject({ id: draft.id, payload: { company: "Marina Bay Contracting" } });
    expect(await repo.latestDraft(tenantId, arun.memberId!, "decision")).toBeNull();
    await repo.deleteDraft(tenantId, draft.id);
    expect(await repo.getDraft(tenantId, draft.id)).toBeNull();
  });

  it("reads a login's role back as it was saved, so a limited login stays limited", async () => {
    const users = new PrismaUserRepository(prisma);
    for (const role of ["owner", "staff", "crew", "agent"] as const) {
      const made = await users.create({ tenantId, email: `${role}-${suffix}@sales-it.test`, name: role, role, passwordHash: "x" });
      expect(made.role).toBe(role);
      expect((await users.findById(made.id))!.role).toBe(role);
    }
    expect((await users.listByTenant(tenantId)).map((u) => u.role).sort()).toEqual(["agent", "crew", "owner", "staff"]);
  });
});

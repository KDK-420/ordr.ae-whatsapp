import { Prisma, type PrismaClient } from "@prisma/client";
import {
  type AccountFilter,
  type ActivityKind,
  DuplicatePhoneError,
  type EnquiryFilter,
  type EnquiryPatch,
  type EnquiryStatus,
  type MatchKeys,
  type QuotationApproval,
  type QuotationCreate,
  type QuotationFilter,
  type QuotationLine,
  type QuotationPatch,
  type QuotationStatus,
  type SalesAccount,
  type SalesAccountInput,
  type SalesActivity,
  type SalesContact,
  type SalesContactInput,
  type SalesDraft,
  type SalesEnquiry,
  type SalesEnquiryInput,
  type SalesFile,
  type SalesMember,
  type SalesMemberInput,
  type SalesQuotation,
  type SalesRepository,
  type SalesRole,
} from "../sales/types";
import { quotationNumber } from "./memory-sales";

type MemberRow = Prisma.SalesMemberGetPayload<Record<string, never>>;
type AccountRow = Prisma.SalesAccountGetPayload<Record<string, never>>;
type ContactRow = Prisma.SalesContactGetPayload<Record<string, never>>;
type EnquiryRow = Prisma.SalesEnquiryGetPayload<Record<string, never>>;
type ActivityRow = Prisma.SalesActivityGetPayload<Record<string, never>>;
type QuotationRow = Prisma.SalesQuotationGetPayload<Record<string, never>>;
type Tx = Prisma.TransactionClient;

const role = (v: string): SalesRole => (v === "manager" || v === "coordinator" ? v : "agent");
const toMember = (r: MemberRow): SalesMember => ({
  id: r.id,
  tenantId: r.tenantId,
  name: r.name,
  phone: r.phone,
  role: role(r.role),
  discountLimitPercent: r.discountLimitPercent,
  language: r.language ?? undefined,
  isActive: r.isActive,
  userId: r.userId ?? undefined,
  standInId: r.standInId ?? undefined,
  awayFrom: r.awayFrom ?? undefined,
  awayTo: r.awayTo ?? undefined,
  lastDigestOn: r.lastDigestOn ?? undefined,
  lastSummaryOn: r.lastSummaryOn ?? undefined,
  createdAt: r.createdAt.toISOString(),
});
const toAccount = (r: AccountRow): SalesAccount => ({
  id: r.id,
  tenantId: r.tenantId,
  name: r.name,
  nameKey: r.nameKey,
  domain: r.domain ?? undefined,
  type: r.type === "individual" ? "individual" : "company",
  industry: r.industry ?? undefined,
  trn: r.trn ?? undefined,
  address: r.address ?? undefined,
  city: r.city ?? undefined,
  ownerId: r.ownerId ?? undefined,
  tags: r.tags,
  notes: r.notes ?? undefined,
  source: r.source ?? undefined,
  createdByName: r.createdByName ?? undefined,
  lastActivityAt: r.lastActivityAt.toISOString(),
  archivedAt: r.archivedAt?.toISOString(),
  createdAt: r.createdAt.toISOString(),
});
const toContact = (r: ContactRow): SalesContact => ({ id: r.id, tenantId: r.tenantId, accountId: r.accountId, name: r.name, title: r.title ?? undefined, phones: r.phones, email: r.email ?? undefined, cardFileId: r.cardFileId ?? undefined, notes: r.notes ?? undefined, createdAt: r.createdAt.toISOString() });
const toEnquiry = (r: EnquiryRow): SalesEnquiry => ({
  id: r.id,
  tenantId: r.tenantId,
  number: r.number,
  accountId: r.accountId,
  contactId: r.contactId ?? undefined,
  title: r.title,
  project: r.project ?? undefined,
  location: r.location ?? undefined,
  source: r.source ?? undefined,
  stage: r.stage,
  status: (r.status === "won" || r.status === "lost" ? r.status : "open") as EnquiryStatus,
  valueMinor: r.valueMinor ?? undefined,
  currency: r.currency,
  priority: r.priority === "low" || r.priority === "high" ? r.priority : "normal",
  ownerId: r.ownerId ?? undefined,
  nextFollowUpAt: r.nextFollowUpAt?.toISOString(),
  followUpNote: r.followUpNote ?? undefined,
  followUpRemindedAt: r.followUpRemindedAt?.toISOString(),
  lostReason: r.lostReason ?? undefined,
  details: r.details ?? undefined,
  closedAt: r.closedAt?.toISOString(),
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});
const toActivity = (r: ActivityRow): SalesActivity => ({ id: r.id, tenantId: r.tenantId, accountId: r.accountId, enquiryId: r.enquiryId ?? undefined, quotationId: r.quotationId ?? undefined, kind: r.kind as ActivityKind, text: r.text, actorName: r.actorName, memberId: r.memberId ?? undefined, userId: r.userId ?? undefined, at: r.at.toISOString() });
const toQuotation = (r: QuotationRow): SalesQuotation => ({
  id: r.id,
  tenantId: r.tenantId,
  number: r.number,
  seq: r.seq,
  revision: r.revision,
  accountId: r.accountId,
  contactId: r.contactId ?? undefined,
  enquiryId: r.enquiryId ?? undefined,
  ownerId: r.ownerId ?? undefined,
  status: r.status as QuotationStatus,
  currency: r.currency,
  lines: (Array.isArray(r.lines) ? r.lines : []) as unknown as QuotationLine[],
  subtotalMinor: r.subtotalMinor,
  discountMinor: r.discountMinor,
  vatRate: r.vatRate,
  vatMinor: r.vatMinor,
  totalMinor: r.totalMinor,
  maxDiscountPercent: r.maxDiscountPercent,
  validUntil: r.validUntil,
  paymentTerms: r.paymentTerms,
  deliveryTerms: r.deliveryTerms,
  notes: r.notes ?? undefined,
  approval: r.approval && typeof r.approval === "object" ? (r.approval as unknown as QuotationApproval) : undefined,
  pdfFileId: r.pdfFileId ?? undefined,
  sentAt: r.sentAt?.toISOString(),
  createdByName: r.createdByName,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

const toDraft = (r: Prisma.SalesDraftGetPayload<Record<string, never>>): SalesDraft => ({ id: r.id, tenantId: r.tenantId, memberId: r.memberId, kind: r.kind === "decision" ? "decision" : "lead", payload: r.payload, inboundMessageId: r.inboundMessageId, createdAt: r.createdAt.toISOString() });

const isUnique = (err: unknown): boolean => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
const date = (v: string | null | undefined): Date | null | undefined => (v === undefined ? undefined : v === null ? null : new Date(v));
const json = (v: unknown): Prisma.InputJsonValue => v as Prisma.InputJsonValue;

/** The company's next number of a kind, taken inside the caller's transaction so two writers never share one. */
async function nextNumber(tx: Tx, tenantId: string, name: "enquiry" | "quotation"): Promise<number> {
  const row = await tx.salesCounter.upsert({ where: { tenantId_name: { tenantId, name } }, create: { tenantId, name, value: 1 }, update: { value: { increment: 1 } } });
  return row.value;
}

export class PrismaSalesRepository implements SalesRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listMembers(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<SalesMember[]> {
    return (await this.prisma.salesMember.findMany({ where: { tenantId, ...(opts.includeInactive ? {} : { isActive: true }) }, orderBy: [{ name: "asc" }, { createdAt: "asc" }] })).map(toMember);
  }

  async getMember(tenantId: string, id: string): Promise<SalesMember | null> {
    const r = await this.prisma.salesMember.findFirst({ where: { tenantId, id } });
    return r ? toMember(r) : null;
  }

  async findMemberByPhone(tenantId: string, phone: string): Promise<SalesMember | null> {
    const r = await this.prisma.salesMember.findUnique({ where: { tenantId_phone: { tenantId, phone } } });
    return r ? toMember(r) : null;
  }

  async findMemberByUser(tenantId: string, userId: string): Promise<SalesMember | null> {
    const r = await this.prisma.salesMember.findFirst({ where: { tenantId, userId } });
    return r ? toMember(r) : null;
  }

  async createMember(tenantId: string, input: SalesMemberInput): Promise<SalesMember> {
    try {
      return toMember(await this.prisma.salesMember.create({ data: { tenantId, name: input.name, phone: input.phone, role: input.role, discountLimitPercent: input.discountLimitPercent ?? null, language: input.language ?? null, isActive: input.isActive ?? true, standInId: input.standInId ?? null, awayFrom: input.awayFrom ?? null, awayTo: input.awayTo ?? null } }));
    } catch (err) {
      if (isUnique(err)) throw new DuplicatePhoneError();
      throw err;
    }
  }

  async updateMember(tenantId: string, id: string, patch: Partial<SalesMemberInput> & { userId?: string | null; lastDigestOn?: string; lastSummaryOn?: string }): Promise<SalesMember | null> {
    if (!(await this.prisma.salesMember.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    try {
      return toMember(await this.prisma.salesMember.update({ where: { id }, data: patch }));
    } catch (err) {
      if (isUnique(err)) throw new DuplicatePhoneError();
      throw err;
    }
  }

  async deleteMember(tenantId: string, id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const [accounts, enquiries, quotations] = await Promise.all([tx.salesAccount.count({ where: { tenantId, ownerId: id } }), tx.salesEnquiry.count({ where: { tenantId, ownerId: id } }), tx.salesQuotation.count({ where: { tenantId, ownerId: id } })]);
      if (accounts + enquiries + quotations > 0) return false;
      await tx.salesMember.updateMany({ where: { tenantId, standInId: id }, data: { standInId: null } });
      return (await tx.salesMember.deleteMany({ where: { tenantId, id } })).count > 0;
    });
  }

  async listAccounts(tenantId: string, filter: AccountFilter = {}): Promise<SalesAccount[]> {
    const words = (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const rows = await this.prisma.salesAccount.findMany({
      where: {
        tenantId,
        ...(filter.includeArchived ? {} : { archivedAt: null }),
        ...(filter.ownerId ? { ownerId: filter.ownerId } : {}),
        AND: words.map((w) => ({ OR: [{ name: { contains: w, mode: "insensitive" as const } }, { nameKey: { contains: w } }, { city: { contains: w, mode: "insensitive" as const } }, { domain: { contains: w } }, { tags: { has: w } }] })),
      },
      orderBy: { lastActivityAt: "desc" },
      take: filter.limit ?? 5000,
    });
    return rows.map(toAccount);
  }

  async getAccount(tenantId: string, id: string): Promise<SalesAccount | null> {
    const r = await this.prisma.salesAccount.findFirst({ where: { tenantId, id } });
    return r ? toAccount(r) : null;
  }

  async createAccount(tenantId: string, input: SalesAccountInput & { nameKey: string; createdByName?: string }): Promise<SalesAccount> {
    return toAccount(
      await this.prisma.salesAccount.create({
        data: { tenantId, name: input.name, nameKey: input.nameKey, domain: input.domain ?? null, type: input.type ?? "company", industry: input.industry ?? null, trn: input.trn ?? null, address: input.address ?? null, city: input.city ?? null, ownerId: input.ownerId ?? null, tags: input.tags ?? [], notes: input.notes ?? null, source: input.source ?? null, createdByName: input.createdByName ?? null },
      }),
    );
  }

  async updateAccount(tenantId: string, id: string, patch: Partial<SalesAccountInput> & { nameKey?: string; lastActivityAt?: string; archivedAt?: string | null }): Promise<SalesAccount | null> {
    if (!(await this.prisma.salesAccount.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    const { lastActivityAt, archivedAt, ...rest } = patch;
    return toAccount(await this.prisma.salesAccount.update({ where: { id }, data: { ...rest, lastActivityAt: date(lastActivityAt) ?? undefined, archivedAt: date(archivedAt) } }));
  }

  async findMatches(tenantId: string, keys: MatchKeys): Promise<{ accounts: SalesAccount[]; contacts: SalesContact[] }> {
    const contactWhere: Prisma.SalesContactWhereInput[] = [];
    if (keys.phones.length) contactWhere.push({ phones: { hasSome: keys.phones } });
    if (keys.emails.length) contactWhere.push({ emailKey: { in: keys.emails } });
    const contacts = contactWhere.length ? await this.prisma.salesContact.findMany({ where: { tenantId, OR: contactWhere } }) : [];
    const accountWhere: Prisma.SalesAccountWhereInput[] = [];
    if (contacts.length) accountWhere.push({ id: { in: [...new Set(contacts.map((c) => c.accountId))] } });
    if (keys.nameKeys.length) accountWhere.push({ nameKey: { in: keys.nameKeys } });
    if (keys.domains.length) accountWhere.push({ domain: { in: keys.domains } });
    if (keys.trns.length) accountWhere.push({ trn: { in: keys.trns } });
    const accounts = accountWhere.length ? await this.prisma.salesAccount.findMany({ where: { tenantId, archivedAt: null, OR: accountWhere } }) : [];
    const live = new Set(accounts.map((a) => a.id));
    return { accounts: accounts.map(toAccount), contacts: contacts.filter((c) => live.has(c.accountId)).map(toContact) };
  }

  async listContacts(tenantId: string, filter: { accountId?: string; accountIds?: string[] } = {}): Promise<SalesContact[]> {
    return (await this.prisma.salesContact.findMany({ where: { tenantId, ...(filter.accountId ? { accountId: filter.accountId } : {}), ...(filter.accountIds ? { accountId: { in: filter.accountIds } } : {}) }, orderBy: { createdAt: "asc" } })).map(toContact);
  }

  async getContact(tenantId: string, id: string): Promise<SalesContact | null> {
    const r = await this.prisma.salesContact.findFirst({ where: { tenantId, id } });
    return r ? toContact(r) : null;
  }

  async createContact(tenantId: string, accountId: string, input: SalesContactInput): Promise<SalesContact> {
    return toContact(await this.prisma.salesContact.create({ data: { tenantId, accountId, name: input.name, title: input.title ?? null, phones: input.phones ?? [], email: input.email ?? null, emailKey: input.email?.toLowerCase() ?? null, cardFileId: input.cardFileId ?? null, notes: input.notes ?? null } }));
  }

  async updateContact(tenantId: string, id: string, patch: Partial<SalesContactInput>): Promise<SalesContact | null> {
    if (!(await this.prisma.salesContact.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    return toContact(await this.prisma.salesContact.update({ where: { id }, data: { ...patch, ...(patch.email !== undefined ? { emailKey: patch.email?.toLowerCase() ?? null } : {}) } }));
  }

  async deleteContact(tenantId: string, id: string): Promise<boolean> {
    return (await this.prisma.salesContact.deleteMany({ where: { tenantId, id } })).count > 0;
  }

  async listEnquiries(tenantId: string, filter: EnquiryFilter = {}): Promise<SalesEnquiry[]> {
    return (
      await this.prisma.salesEnquiry.findMany({
        where: { tenantId, ...(filter.status ? { status: filter.status } : {}), ...(filter.ownerId ? { ownerId: filter.ownerId } : {}), ...(filter.accountId ? { accountId: filter.accountId } : {}), ...(filter.dueBefore ? { nextFollowUpAt: { lte: new Date(filter.dueBefore) } } : {}) },
        orderBy: { updatedAt: "desc" },
        take: filter.limit ?? 2000,
      })
    ).map(toEnquiry);
  }

  async getEnquiry(tenantId: string, id: string): Promise<SalesEnquiry | null> {
    const r = await this.prisma.salesEnquiry.findFirst({ where: { tenantId, id } });
    return r ? toEnquiry(r) : null;
  }

  async findEnquiryByNumber(tenantId: string, number: number): Promise<SalesEnquiry | null> {
    const r = await this.prisma.salesEnquiry.findUnique({ where: { tenantId_number: { tenantId, number } } });
    return r ? toEnquiry(r) : null;
  }

  async createEnquiry(tenantId: string, input: SalesEnquiryInput): Promise<SalesEnquiry> {
    return this.prisma.$transaction(async (tx) => {
      const number = await nextNumber(tx, tenantId, "enquiry");
      return toEnquiry(
        await tx.salesEnquiry.create({
          data: { tenantId, number, accountId: input.accountId, contactId: input.contactId ?? null, title: input.title, project: input.project ?? null, location: input.location ?? null, source: input.source ?? null, stage: input.stage, valueMinor: input.valueMinor ?? null, currency: input.currency, priority: input.priority ?? "normal", ownerId: input.ownerId ?? null, nextFollowUpAt: date(input.nextFollowUpAt) ?? null, followUpNote: input.followUpNote ?? null, details: input.details ?? null },
        }),
      );
    });
  }

  async updateEnquiry(tenantId: string, id: string, patch: EnquiryPatch): Promise<SalesEnquiry | null> {
    if (!(await this.prisma.salesEnquiry.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    const { nextFollowUpAt, closedAt, followUpRemindedAt, ...rest } = patch;
    return toEnquiry(await this.prisma.salesEnquiry.update({ where: { id }, data: { ...rest, nextFollowUpAt: date(nextFollowUpAt), closedAt: date(closedAt), followUpRemindedAt: date(followUpRemindedAt) } }));
  }

  async addActivity(tenantId: string, input: Omit<SalesActivity, "id" | "tenantId" | "at"> & { at?: string }): Promise<SalesActivity> {
    return toActivity(await this.prisma.salesActivity.create({ data: { tenantId, accountId: input.accountId, enquiryId: input.enquiryId ?? null, quotationId: input.quotationId ?? null, kind: input.kind, text: input.text, actorName: input.actorName, memberId: input.memberId ?? null, userId: input.userId ?? null, ...(input.at ? { at: new Date(input.at) } : {}) } }));
  }

  async listActivities(tenantId: string, filter: { accountId?: string; enquiryId?: string; since?: string; limit?: number }): Promise<SalesActivity[]> {
    return (await this.prisma.salesActivity.findMany({ where: { tenantId, ...(filter.accountId ? { accountId: filter.accountId } : {}), ...(filter.enquiryId ? { enquiryId: filter.enquiryId } : {}), ...(filter.since ? { at: { gte: new Date(filter.since) } } : {}) }, orderBy: { at: "desc" }, take: filter.limit ?? 200 })).map(toActivity);
  }

  async listQuotations(tenantId: string, filter: QuotationFilter = {}): Promise<SalesQuotation[]> {
    return (
      await this.prisma.salesQuotation.findMany({
        where: { tenantId, ...(filter.statuses ? { status: { in: filter.statuses } } : {}), ...(filter.ownerId ? { ownerId: filter.ownerId } : {}), ...(filter.accountId ? { accountId: filter.accountId } : {}), ...(filter.enquiryId ? { enquiryId: filter.enquiryId } : {}) },
        orderBy: [{ createdAt: "desc" }, { seq: "desc" }, { revision: "desc" }],
        take: filter.limit ?? 2000,
      })
    ).map(toQuotation);
  }

  async getQuotation(tenantId: string, id: string): Promise<SalesQuotation | null> {
    const r = await this.prisma.salesQuotation.findFirst({ where: { tenantId, id } });
    return r ? toQuotation(r) : null;
  }

  async findQuotationByNumber(tenantId: string, number: string): Promise<SalesQuotation | null> {
    const r = await this.prisma.salesQuotation.findFirst({ where: { tenantId, number: { equals: number.trim(), mode: "insensitive" } } });
    return r ? toQuotation(r) : null;
  }

  async createQuotation(tenantId: string, input: QuotationCreate): Promise<SalesQuotation> {
    return this.prisma.$transaction(async (tx) => {
      const seq = input.seq ?? (await nextNumber(tx, tenantId, "quotation"));
      return toQuotation(
        await tx.salesQuotation.create({
          data: {
            tenantId,
            number: quotationNumber(input.prefix, seq, input.revision),
            seq,
            revision: input.revision,
            accountId: input.accountId,
            contactId: input.contactId ?? null,
            enquiryId: input.enquiryId ?? null,
            ownerId: input.ownerId ?? null,
            status: input.status,
            currency: input.currency,
            lines: json(input.lines),
            subtotalMinor: input.subtotalMinor,
            discountMinor: input.discountMinor,
            vatRate: input.vatRate,
            vatMinor: input.vatMinor,
            totalMinor: input.totalMinor,
            maxDiscountPercent: input.maxDiscountPercent,
            validUntil: input.validUntil,
            paymentTerms: input.paymentTerms,
            deliveryTerms: input.deliveryTerms,
            notes: input.notes ?? null,
            approval: input.approval ? json(input.approval) : Prisma.JsonNull,
            pdfFileId: input.pdfFileId ?? null,
            sentAt: date(input.sentAt) ?? null,
            createdByName: input.createdByName,
          },
        }),
      );
    });
  }

  async moveQuotation(tenantId: string, id: string, from: QuotationStatus[], patch: QuotationPatch): Promise<SalesQuotation | null> {
    const { lines, approval, sentAt, ...rest } = patch;
    const data: Prisma.SalesQuotationUpdateManyMutationInput = { ...rest, ...(lines ? { lines: json(lines) } : {}), ...(approval !== undefined ? { approval: approval ? json(approval) : Prisma.JsonNull } : {}), ...(sentAt !== undefined ? { sentAt: date(sentAt) } : {}) };
    // The status is part of the condition, so only one of two people deciding at once changes the row.
    const changed = await this.prisma.salesQuotation.updateMany({ where: { tenantId, id, status: { in: from } }, data });
    return changed.count ? this.getQuotation(tenantId, id) : null;
  }

  async saveDraft(tenantId: string, input: Omit<SalesDraft, "id" | "tenantId" | "createdAt">): Promise<SalesDraft> {
    const r = await this.prisma.salesDraft.create({ data: { tenantId, memberId: input.memberId, kind: input.kind, payload: json(input.payload), inboundMessageId: input.inboundMessageId } });
    return toDraft(r);
  }

  async getDraft(tenantId: string, id: string): Promise<SalesDraft | null> {
    const r = await this.prisma.salesDraft.findFirst({ where: { tenantId, id } });
    return r ? toDraft(r) : null;
  }

  async latestDraft(tenantId: string, memberId: string, kind: SalesDraft["kind"]): Promise<SalesDraft | null> {
    const r = await this.prisma.salesDraft.findFirst({ where: { tenantId, memberId, kind }, orderBy: { createdAt: "desc" } });
    return r ? toDraft(r) : null;
  }

  async deleteDraft(tenantId: string, id: string): Promise<void> {
    await this.prisma.salesDraft.deleteMany({ where: { tenantId, id } });
  }

  async saveFile(tenantId: string, input: { kind: SalesFile["kind"]; mimeType: string; filename?: string; data: Buffer }): Promise<SalesFile> {
    const r = await this.prisma.salesFile.create({ data: { tenantId, kind: input.kind, mimeType: input.mimeType, filename: input.filename ?? null, sizeBytes: input.data.length, data: new Uint8Array(input.data) }, select: { id: true, createdAt: true } });
    return { id: r.id, tenantId, kind: input.kind, mimeType: input.mimeType, filename: input.filename, sizeBytes: input.data.length, createdAt: r.createdAt.toISOString() };
  }

  async getFile(tenantId: string, id: string): Promise<(SalesFile & { data: Buffer }) | null> {
    const r = await this.prisma.salesFile.findFirst({ where: { tenantId, id } });
    return r ? { id: r.id, tenantId, kind: r.kind === "quotation" ? "quotation" : "card", mimeType: r.mimeType, filename: r.filename ?? undefined, sizeBytes: r.sizeBytes, createdAt: r.createdAt.toISOString(), data: Buffer.from(r.data as Uint8Array) } : null;
  }
}

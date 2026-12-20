import {
  type AccountFilter,
  DuplicatePhoneError,
  type EnquiryFilter,
  type EnquiryPatch,
  type MatchKeys,
  type QuotationCreate,
  type QuotationFilter,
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
} from "../sales/types";

let seq = 0;
const nextId = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const copy = <T>(v: T): T => structuredClone(v);
const nowIso = () => new Date().toISOString();

/** Sets the keys a patch names: null clears, undefined leaves alone. */
function assign<T extends object>(row: T, patch: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) continue;
    if (v === null) delete (row as Record<string, unknown>)[k];
    else (row as Record<string, unknown>)[k] = v;
  }
}

export const quotationNumber = (prefix: string, seq: number, revision: number): string => `${prefix}-${String(seq).padStart(4, "0")}${revision > 0 ? `-R${revision}` : ""}`;

export interface SalesSeed {
  members?: SalesMember[];
  accounts?: SalesAccount[];
  contacts?: SalesContact[];
  enquiries?: SalesEnquiry[];
  activities?: SalesActivity[];
  quotations?: SalesQuotation[];
}

/** Sales Desk in process memory, for tests and STORAGE=memory. Single-threaded, so "atomic" is free. */
export class InMemorySalesRepository implements SalesRepository {
  readonly members: SalesMember[];
  readonly accounts: SalesAccount[];
  readonly contacts: SalesContact[];
  readonly enquiries: SalesEnquiry[];
  readonly activities: SalesActivity[];
  readonly quotations: SalesQuotation[];
  readonly drafts: SalesDraft[] = [];
  readonly files: Array<SalesFile & { data: Buffer }> = [];

  constructor(seed: SalesSeed = {}) {
    this.members = seed.members ?? [];
    this.accounts = seed.accounts ?? [];
    this.contacts = seed.contacts ?? [];
    this.enquiries = seed.enquiries ?? [];
    this.activities = seed.activities ?? [];
    this.quotations = seed.quotations ?? [];
  }

  async listMembers(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<SalesMember[]> {
    return this.members.filter((m) => m.tenantId === tenantId && (opts.includeInactive || m.isActive)).sort((a, b) => a.name.localeCompare(b.name)).map(copy);
  }

  async getMember(tenantId: string, id: string): Promise<SalesMember | null> {
    const m = this.members.find((x) => x.tenantId === tenantId && x.id === id);
    return m ? copy(m) : null;
  }

  async findMemberByPhone(tenantId: string, phone: string): Promise<SalesMember | null> {
    const m = this.members.find((x) => x.tenantId === tenantId && x.phone === phone);
    return m ? copy(m) : null;
  }

  async findMemberByUser(tenantId: string, userId: string): Promise<SalesMember | null> {
    const m = this.members.find((x) => x.tenantId === tenantId && x.userId === userId);
    return m ? copy(m) : null;
  }

  async createMember(tenantId: string, input: SalesMemberInput): Promise<SalesMember> {
    if (this.members.some((m) => m.tenantId === tenantId && m.phone === input.phone)) throw new DuplicatePhoneError();
    const row: SalesMember = { id: nextId("smb"), tenantId, name: input.name, phone: input.phone, role: input.role, discountLimitPercent: input.discountLimitPercent ?? null, isActive: input.isActive ?? true, createdAt: nowIso() };
    assign(row, { language: input.language ?? undefined, standInId: input.standInId ?? undefined, awayFrom: input.awayFrom ?? undefined, awayTo: input.awayTo ?? undefined });
    this.members.push(row);
    return copy(row);
  }

  async updateMember(tenantId: string, id: string, patch: Partial<SalesMemberInput> & { userId?: string | null; lastDigestOn?: string; lastSummaryOn?: string }): Promise<SalesMember | null> {
    const row = this.members.find((m) => m.tenantId === tenantId && m.id === id);
    if (!row) return null;
    if (patch.phone !== undefined && patch.phone !== row.phone && this.members.some((m) => m.tenantId === tenantId && m.phone === patch.phone)) throw new DuplicatePhoneError();
    const { discountLimitPercent, ...rest } = patch;
    assign(row, rest);
    if (discountLimitPercent !== undefined) row.discountLimitPercent = discountLimitPercent;
    return copy(row);
  }

  async deleteMember(tenantId: string, id: string): Promise<boolean> {
    const owns = this.accounts.some((a) => a.tenantId === tenantId && a.ownerId === id) || this.enquiries.some((e) => e.tenantId === tenantId && e.ownerId === id) || this.quotations.some((q) => q.tenantId === tenantId && q.ownerId === id);
    if (owns) return false;
    const at = this.members.findIndex((m) => m.tenantId === tenantId && m.id === id);
    if (at < 0) return false;
    this.members.splice(at, 1);
    for (const m of this.members) if (m.tenantId === tenantId && m.standInId === id) delete m.standInId;
    return true;
  }

  async listAccounts(tenantId: string, filter: AccountFilter = {}): Promise<SalesAccount[]> {
    const words = (filter.q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    return this.accounts
      .filter((a) => a.tenantId === tenantId && (filter.includeArchived || !a.archivedAt) && (!filter.ownerId || a.ownerId === filter.ownerId))
      .filter((a) => words.every((w) => `${a.name} ${a.nameKey} ${a.city ?? ""} ${a.domain ?? ""} ${a.tags.join(" ")}`.toLowerCase().includes(w)))
      .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
      .slice(0, filter.limit ?? 5000)
      .map(copy);
  }

  async getAccount(tenantId: string, id: string): Promise<SalesAccount | null> {
    const a = this.accounts.find((x) => x.tenantId === tenantId && x.id === id);
    return a ? copy(a) : null;
  }

  async createAccount(tenantId: string, input: SalesAccountInput & { nameKey: string; createdByName?: string }): Promise<SalesAccount> {
    const now = nowIso();
    const row: SalesAccount = { id: nextId("sac"), tenantId, name: input.name, nameKey: input.nameKey, type: input.type ?? "company", tags: [...(input.tags ?? [])], lastActivityAt: now, createdAt: now };
    assign(row, { domain: input.domain ?? undefined, industry: input.industry ?? undefined, trn: input.trn ?? undefined, address: input.address ?? undefined, city: input.city ?? undefined, ownerId: input.ownerId ?? undefined, notes: input.notes ?? undefined, source: input.source ?? undefined, createdByName: input.createdByName });
    this.accounts.push(row);
    return copy(row);
  }

  async updateAccount(tenantId: string, id: string, patch: Partial<SalesAccountInput> & { nameKey?: string; lastActivityAt?: string; archivedAt?: string | null }): Promise<SalesAccount | null> {
    const row = this.accounts.find((a) => a.tenantId === tenantId && a.id === id);
    if (!row) return null;
    assign(row, patch);
    return copy(row);
  }

  async findMatches(tenantId: string, keys: MatchKeys): Promise<{ accounts: SalesAccount[]; contacts: SalesContact[] }> {
    const contacts = this.contacts.filter((c) => c.tenantId === tenantId && (c.phones.some((p) => keys.phones.includes(p)) || (!!c.email && keys.emails.includes(c.email.toLowerCase()))));
    const ids = new Set(contacts.map((c) => c.accountId));
    const accounts = this.accounts.filter((a) => a.tenantId === tenantId && !a.archivedAt && (ids.has(a.id) || keys.nameKeys.includes(a.nameKey) || (!!a.domain && keys.domains.includes(a.domain)) || (!!a.trn && keys.trns.includes(a.trn.replace(/\D/g, "")))));
    const live = new Set(accounts.map((a) => a.id));
    return { accounts: accounts.map(copy), contacts: contacts.filter((c) => live.has(c.accountId)).map(copy) };
  }

  async listContacts(tenantId: string, filter: { accountId?: string; accountIds?: string[] } = {}): Promise<SalesContact[]> {
    return this.contacts.filter((c) => c.tenantId === tenantId && (!filter.accountId || c.accountId === filter.accountId) && (!filter.accountIds || filter.accountIds.includes(c.accountId))).map(copy);
  }

  async getContact(tenantId: string, id: string): Promise<SalesContact | null> {
    const c = this.contacts.find((x) => x.tenantId === tenantId && x.id === id);
    return c ? copy(c) : null;
  }

  async createContact(tenantId: string, accountId: string, input: SalesContactInput): Promise<SalesContact> {
    const row: SalesContact = { id: nextId("sct"), tenantId, accountId, name: input.name, phones: [...(input.phones ?? [])], createdAt: nowIso() };
    assign(row, { title: input.title ?? undefined, email: input.email ?? undefined, cardFileId: input.cardFileId ?? undefined, notes: input.notes ?? undefined });
    this.contacts.push(row);
    return copy(row);
  }

  async updateContact(tenantId: string, id: string, patch: Partial<SalesContactInput>): Promise<SalesContact | null> {
    const row = this.contacts.find((c) => c.tenantId === tenantId && c.id === id);
    if (!row) return null;
    assign(row, patch);
    return copy(row);
  }

  async deleteContact(tenantId: string, id: string): Promise<boolean> {
    const at = this.contacts.findIndex((c) => c.tenantId === tenantId && c.id === id);
    if (at < 0) return false;
    this.contacts.splice(at, 1);
    return true;
  }

  async listEnquiries(tenantId: string, filter: EnquiryFilter = {}): Promise<SalesEnquiry[]> {
    return this.enquiries
      .filter((e) => e.tenantId === tenantId && (!filter.status || e.status === filter.status) && (!filter.ownerId || e.ownerId === filter.ownerId) && (!filter.accountId || e.accountId === filter.accountId) && (!filter.dueBefore || (!!e.nextFollowUpAt && e.nextFollowUpAt <= filter.dueBefore)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, filter.limit ?? 2000)
      .map(copy);
  }

  async getEnquiry(tenantId: string, id: string): Promise<SalesEnquiry | null> {
    const e = this.enquiries.find((x) => x.tenantId === tenantId && x.id === id);
    return e ? copy(e) : null;
  }

  async findEnquiryByNumber(tenantId: string, number: number): Promise<SalesEnquiry | null> {
    const e = this.enquiries.find((x) => x.tenantId === tenantId && x.number === number);
    return e ? copy(e) : null;
  }

  async createEnquiry(tenantId: string, input: SalesEnquiryInput): Promise<SalesEnquiry> {
    const now = nowIso();
    const number = this.enquiries.filter((e) => e.tenantId === tenantId).reduce((max, e) => Math.max(max, e.number), 0) + 1;
    const row: SalesEnquiry = { id: nextId("enq"), tenantId, number, accountId: input.accountId, title: input.title, stage: input.stage, status: "open", currency: input.currency, priority: input.priority ?? "normal", createdAt: now, updatedAt: now };
    assign(row, { contactId: input.contactId ?? undefined, project: input.project ?? undefined, location: input.location ?? undefined, source: input.source ?? undefined, valueMinor: input.valueMinor ?? undefined, ownerId: input.ownerId ?? undefined, nextFollowUpAt: input.nextFollowUpAt ?? undefined, followUpNote: input.followUpNote ?? undefined, details: input.details ?? undefined });
    this.enquiries.push(row);
    return copy(row);
  }

  async updateEnquiry(tenantId: string, id: string, patch: EnquiryPatch): Promise<SalesEnquiry | null> {
    const row = this.enquiries.find((e) => e.tenantId === tenantId && e.id === id);
    if (!row) return null;
    assign(row, patch);
    row.updatedAt = nowIso();
    return copy(row);
  }

  async addActivity(tenantId: string, input: Omit<SalesActivity, "id" | "tenantId" | "at"> & { at?: string }): Promise<SalesActivity> {
    const row: SalesActivity = { ...input, id: nextId("act"), tenantId, at: input.at ?? nowIso() };
    this.activities.push(row);
    return copy(row);
  }

  async listActivities(tenantId: string, filter: { accountId?: string; enquiryId?: string; since?: string; limit?: number }): Promise<SalesActivity[]> {
    return this.activities
      .filter((a) => a.tenantId === tenantId && (!filter.accountId || a.accountId === filter.accountId) && (!filter.enquiryId || a.enquiryId === filter.enquiryId) && (!filter.since || a.at >= filter.since))
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, filter.limit ?? 200)
      .map(copy);
  }

  async listQuotations(tenantId: string, filter: QuotationFilter = {}): Promise<SalesQuotation[]> {
    return this.quotations
      .filter((q) => q.tenantId === tenantId && (!filter.statuses || filter.statuses.includes(q.status)) && (!filter.ownerId || q.ownerId === filter.ownerId) && (!filter.accountId || q.accountId === filter.accountId) && (!filter.enquiryId || q.enquiryId === filter.enquiryId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.seq - a.seq || b.revision - a.revision)
      .slice(0, filter.limit ?? 2000)
      .map(copy);
  }

  async getQuotation(tenantId: string, id: string): Promise<SalesQuotation | null> {
    const q = this.quotations.find((x) => x.tenantId === tenantId && x.id === id);
    return q ? copy(q) : null;
  }

  async findQuotationByNumber(tenantId: string, number: string): Promise<SalesQuotation | null> {
    const wanted = number.trim().toUpperCase();
    const q = this.quotations.find((x) => x.tenantId === tenantId && x.number.toUpperCase() === wanted);
    return q ? copy(q) : null;
  }

  async createQuotation(tenantId: string, input: QuotationCreate): Promise<SalesQuotation> {
    const now = nowIso();
    const { prefix, seq: kept, ...rest } = input;
    const seqNo = kept ?? this.quotations.filter((q) => q.tenantId === tenantId).reduce((max, q) => Math.max(max, q.seq), 0) + 1;
    const row: SalesQuotation = { ...copy(rest), id: nextId("quo"), tenantId, seq: seqNo, number: quotationNumber(prefix, seqNo, rest.revision), createdAt: now, updatedAt: now };
    this.quotations.push(row);
    return copy(row);
  }

  async moveQuotation(tenantId: string, id: string, from: QuotationStatus[], patch: QuotationPatch): Promise<SalesQuotation | null> {
    const row = this.quotations.find((q) => q.tenantId === tenantId && q.id === id);
    if (!row || !from.includes(row.status)) return null;
    assign(row, copy(patch));
    row.updatedAt = nowIso();
    return copy(row);
  }

  async saveDraft(tenantId: string, input: Omit<SalesDraft, "id" | "tenantId" | "createdAt">): Promise<SalesDraft> {
    const row: SalesDraft = { ...copy(input), id: nextId("drf"), tenantId, createdAt: nowIso() };
    this.drafts.push(row);
    return copy(row);
  }

  async getDraft(tenantId: string, id: string): Promise<SalesDraft | null> {
    const d = this.drafts.find((x) => x.tenantId === tenantId && x.id === id);
    return d ? copy(d) : null;
  }

  async latestDraft(tenantId: string, memberId: string, kind: SalesDraft["kind"]): Promise<SalesDraft | null> {
    const d = this.drafts.filter((x) => x.tenantId === tenantId && x.memberId === memberId && x.kind === kind).at(-1);
    return d ? copy(d) : null;
  }

  async deleteDraft(tenantId: string, id: string): Promise<void> {
    const at = this.drafts.findIndex((d) => d.tenantId === tenantId && d.id === id);
    if (at >= 0) this.drafts.splice(at, 1);
  }

  async saveFile(tenantId: string, input: { kind: SalesFile["kind"]; mimeType: string; filename?: string; data: Buffer }): Promise<SalesFile> {
    const row = { id: nextId("sfl"), tenantId, kind: input.kind, mimeType: input.mimeType, filename: input.filename, sizeBytes: input.data.length, createdAt: nowIso(), data: Buffer.from(input.data) };
    this.files.push(row);
    const { data: _data, ...meta } = row;
    return meta;
  }

  async getFile(tenantId: string, id: string): Promise<(SalesFile & { data: Buffer }) | null> {
    const f = this.files.find((x) => x.tenantId === tenantId && x.id === id);
    return f ? { ...f, data: Buffer.from(f.data) } : null;
  }
}

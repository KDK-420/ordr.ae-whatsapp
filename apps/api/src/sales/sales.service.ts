import { Inject, Injectable, Logger } from "@nestjs/common";
import { addDays, formatMoney, localDateKey, type Tenant, zonedToUtc } from "@ordr/domain";
import type { AuthUser } from "../auth/auth.service";
import type { BlueprintRegistry, TenantRepository } from "../ports";
import { TOKENS } from "../tokens";
import { type AccountMatch, domainOf, emailKey, type LeadFacts, matchKeys, nameKey, phoneKey, rankMatches, trnKey } from "./matching";
import { applySettingsPatch, moneySettings, type SalesSettings, type SalesSettingsPatch, salesSettings } from "./settings";
import {
  type ActivityKind,
  DuplicatePhoneError,
  type EnquiryPatch,
  phoneDigits,
  type SalesAccount,
  type SalesAccountInput,
  type SalesActivity,
  type SalesActor,
  type SalesContact,
  type SalesContactInput,
  type SalesEnquiry,
  SalesError,
  type SalesMember,
  type SalesMemberInput,
  type SalesQuotation,
  type SalesRepository,
  seesAll,
} from "./types";

/** What the desk needs to know about the company on every call. */
export interface SalesScope {
  tenant: Tenant;
  settings: SalesSettings;
  currency: string;
  vatRate: number;
  timeZone: string;
}

export interface LeadInput {
  /** Attach to this customer instead of making a new one. */
  accountId?: string;
  company?: string;
  website?: string;
  trn?: string;
  city?: string;
  address?: string;
  industry?: string;
  source?: string;
  contact?: { name: string; title?: string; phones?: string[]; email?: string };
  /** The stored photo of the visiting card. */
  cardFileId?: string;
  enquiry?: { title: string; project?: string; location?: string; details?: string; valueMinor?: number; followUpAt?: string; followUpNote?: string };
  note?: string;
  /** Make a new customer although one with the same facts exists. Not for agents. */
  allowDuplicate?: boolean;
}

export interface LeadResult {
  account: SalesAccount;
  contact?: SalesContact;
  enquiry?: SalesEnquiry;
  newAccount: boolean;
  newContact: boolean;
  /** The customer had gone quiet and now belongs to the person who brought it back. */
  tookOver: boolean;
}

export interface EnquiryView extends SalesEnquiry {
  accountName: string;
  ownerName?: string;
  contactName?: string;
}

const DAY_MS = 24 * 60 * 60_000;
const clean = (v: string | null | undefined): string | undefined => v?.trim() || undefined;

/**
 * The rules of the Sales Desk: who is on the team, whose customer is whose, what a duplicate is,
 * and what each person may see and change. The dashboard and the WhatsApp assistant both go
 * through here, so a rule holds whichever way the request arrives.
 */
@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name);
  /** Tests pin the clock. */
  now: () => Date = () => new Date();

  constructor(
    @Inject(TOKENS.SalesRepository) readonly repo: SalesRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
  ) {}

  // -------------------------------------------------------------------------
  // The company and its settings
  // -------------------------------------------------------------------------

  scopeOf(tenant: Tenant): SalesScope | null {
    const blueprint = this.blueprints.get(tenant.blueprintId);
    if (!blueprint?.dashboardModules.includes("sales")) return null;
    return { tenant, settings: salesSettings(blueprint.settings, tenant.settings), ...moneySettings(blueprint.settings, tenant.settings), timeZone: tenant.timezone || "Asia/Dubai" };
  }

  async scope(tenantId: string): Promise<SalesScope> {
    const tenant = await this.tenants.findById(tenantId);
    const scope = tenant ? this.scopeOf(tenant) : null;
    if (!scope) throw new SalesError("not_found", "this business does not use the Sales Desk");
    return scope;
  }

  async saveSettings(tenantId: string, patch: SalesSettingsPatch): Promise<SalesSettings> {
    const scope = await this.scope(tenantId);
    const next = applySettingsPatch(scope.settings, patch);
    await this.tenants.updateSettings(tenantId, { sales: next });
    return next;
  }

  money(scope: SalesScope, minor: number): string {
    return formatMoney(minor, scope.currency);
  }

  // -------------------------------------------------------------------------
  // Who is acting
  // -------------------------------------------------------------------------

  /**
   * A dashboard login as a sales person: the owner, the linked team member's role, or, for an
   * office login that is not on the sales team, a coordinator. A login whose team member was
   * switched off or removed sees nothing: it must not fall back to seeing everyone's customers.
   */
  async actorForUser(user: AuthUser): Promise<SalesActor> {
    if (user.role === "owner") return { name: user.name, role: "owner", userId: user.id };
    const member = await this.repo.findMemberByUser(user.tenantId, user.id);
    if (member?.isActive) return { name: member.name, role: member.role, memberId: member.id, userId: user.id };
    if (member || user.role === "agent") throw new SalesError("forbidden", "your place on the sales team is switched off; ask the owner or a sales manager");
    return { name: user.name, role: "coordinator", userId: user.id };
  }

  /**
   * In a sales company the price list decides what needs approval, and the Demo page can write as
   * the manager: both are for the owner and the sales managers. Other business types are not affected.
   */
  async managerOnlyInDesk(user: AuthUser, what: string): Promise<void> {
    if (user.role === "owner" || user.platformAdmin) return;
    const tenant = await this.tenants.findById(user.tenantId);
    if (!tenant || !this.scopeOf(tenant)) return;
    const actor = await this.actorForUser(user);
    if (actor.role !== "manager") throw new SalesError("forbidden", `only the owner or a sales manager can ${what}`);
  }

  actorForMember(member: SalesMember): SalesActor {
    return { name: member.name, role: member.role, memberId: member.id, userId: member.userId };
  }

  // -------------------------------------------------------------------------
  // Team
  // -------------------------------------------------------------------------

  listTeam(tenantId: string, opts: { includeInactive?: boolean } = { includeInactive: true }): Promise<SalesMember[]> {
    return this.repo.listMembers(tenantId, opts);
  }

  async memberByPhone(tenantId: string, phone: string): Promise<SalesMember | null> {
    const member = await this.repo.findMemberByPhone(tenantId, phoneDigits(phone));
    return member?.isActive ? member : null;
  }

  async saveMember(tenantId: string, id: string | null, input: Partial<SalesMemberInput>): Promise<SalesMember> {
    await this.scope(tenantId);
    const patch: Partial<SalesMemberInput> = { ...input };
    if (patch.phone !== undefined) {
      const phone = phoneKey(patch.phone);
      if (!phone) throw new SalesError("invalid", "the phone number must be in international format, like +971 50 123 4567");
      patch.phone = phone;
    }
    if (patch.standInId) {
      if (patch.standInId === id) throw new SalesError("invalid", "someone cannot stand in for themselves");
      const standIn = await this.repo.getMember(tenantId, patch.standInId);
      if (!standIn || standIn.role !== "manager") throw new SalesError("invalid", "the stand-in has to be a sales manager");
    }
    if (patch.awayFrom && patch.awayTo && patch.awayTo < patch.awayFrom) throw new SalesError("invalid", "the away dates end before they start");
    try {
      if (!id) {
        if (!patch.name || !patch.phone || !patch.role) throw new SalesError("invalid", "a team member needs a name, a phone number and a role");
        return await this.repo.createMember(tenantId, patch as SalesMemberInput);
      }
      const updated = await this.repo.updateMember(tenantId, id, patch);
      if (!updated) throw new SalesError("not_found", "team member not found");
      return updated;
    } catch (err) {
      if (err instanceof DuplicatePhoneError) throw new SalesError("conflict", err.message);
      throw err;
    }
  }

  async removeMember(tenantId: string, id: string): Promise<void> {
    const member = await this.repo.getMember(tenantId, id);
    if (!member) throw new SalesError("not_found", "team member not found");
    if (!(await this.repo.deleteMember(tenantId, id))) throw new SalesError("conflict", `${member.name} has customers, enquiries or quotations. Switch them off instead, or move their customers to someone else first.`);
  }

  /** The managers who can be asked right now: active, and not away today (their stand-in is asked instead). */
  async approvers(tenantId: string, scope: SalesScope, exceptMemberId?: string): Promise<SalesMember[]> {
    const today = localDateKey(this.now(), scope.timeZone);
    const team = await this.repo.listMembers(tenantId);
    const managers = team.filter((m) => m.role === "manager");
    const away = (m: SalesMember) => !!m.awayFrom && m.awayFrom <= today && today <= (m.awayTo ?? m.awayFrom);
    const asked = new Map<string, SalesMember>();
    for (const m of managers) {
      if (!away(m)) asked.set(m.id, m);
      else {
        const standIn = m.standInId ? managers.find((x) => x.id === m.standInId && !away(x)) : undefined;
        if (standIn) asked.set(standIn.id, standIn);
      }
    }
    if (!scope.settings.approvals.allowSelfApproval && exceptMemberId) asked.delete(exceptMemberId);
    return [...asked.values()];
  }

  // -------------------------------------------------------------------------
  // What a person may see
  // -------------------------------------------------------------------------

  canSeeAccount(actor: SalesActor, account: Pick<SalesAccount, "ownerId">, settings: SalesSettings): boolean {
    return seesAll(actor) || !account.ownerId || account.ownerId === actor.memberId || settings.leadRule === "shared";
  }

  canSeeOwned(actor: SalesActor, row: { ownerId?: string }): boolean {
    return seesAll(actor) || !row.ownerId || row.ownerId === actor.memberId;
  }

  async requireAccount(tenantId: string, actor: SalesActor, id: string, settings: SalesSettings): Promise<SalesAccount> {
    const account = await this.repo.getAccount(tenantId, id);
    if (!account) throw new SalesError("not_found", "customer not found");
    if (!this.canSeeAccount(actor, account, settings)) throw new SalesError("forbidden", "this customer belongs to someone else on the team");
    return account;
  }

  async requireEnquiry(tenantId: string, actor: SalesActor, id: string): Promise<SalesEnquiry> {
    const enquiry = await this.repo.getEnquiry(tenantId, id);
    if (!enquiry) throw new SalesError("not_found", "enquiry not found");
    if (!this.canSeeOwned(actor, enquiry)) throw new SalesError("forbidden", "this enquiry belongs to someone else on the team");
    return enquiry;
  }

  // -------------------------------------------------------------------------
  // History
  // -------------------------------------------------------------------------

  /** Adds a line to the customer's history and marks the customer as active now. */
  async log(tenantId: string, actor: SalesActor, entry: { accountId: string; enquiryId?: string; quotationId?: string; kind: ActivityKind; text: string }): Promise<SalesActivity> {
    const at = this.now().toISOString();
    const activity = await this.repo.addActivity(tenantId, { ...entry, actorName: actor.name, memberId: actor.memberId, userId: actor.userId, at });
    await this.repo.updateAccount(tenantId, entry.accountId, { lastActivityAt: at });
    return activity;
  }

  // -------------------------------------------------------------------------
  // Customers
  // -------------------------------------------------------------------------

  async listAccounts(tenantId: string, actor: SalesActor, filter: { q?: string; ownerId?: string; mine?: boolean; includeArchived?: boolean } = {}) {
    const scope = await this.scope(tenantId);
    const ownerId = filter.mine ? actor.memberId : filter.ownerId;
    if (filter.mine && !actor.memberId) return [];
    const [accounts, team, enquiries] = await Promise.all([this.repo.listAccounts(tenantId, { q: filter.q, ownerId, includeArchived: filter.includeArchived }), this.repo.listMembers(tenantId, { includeInactive: true }), this.repo.listEnquiries(tenantId, { status: "open" })]);
    const names = new Map(team.map((m) => [m.id, m.name]));
    const visible = accounts.filter((a) => this.canSeeAccount(actor, a, scope.settings));
    const contacts = await this.repo.listContacts(tenantId, { accountIds: visible.map((a) => a.id) });
    return visible.map((a) => {
      const open = enquiries.filter((e) => e.accountId === a.id);
      const people = contacts.filter((c) => c.accountId === a.id);
      return { ...a, ownerName: a.ownerId ? names.get(a.ownerId) : undefined, openEnquiries: open.length, openValueMinor: open.reduce((sum, e) => sum + (e.valueMinor ?? 0), 0), contacts: people.length, mainContact: people[0] ? { name: people[0].name, title: people[0].title, phone: people[0].phones[0], email: people[0].email } : undefined };
    });
  }

  /** One customer with everything about it. */
  async accountView(tenantId: string, actor: SalesActor, id: string) {
    const scope = await this.scope(tenantId);
    const account = await this.requireAccount(tenantId, actor, id, scope.settings);
    const [contacts, enquiries, quotations, activities, team] = await Promise.all([this.repo.listContacts(tenantId, { accountId: id }), this.repo.listEnquiries(tenantId, { accountId: id }), this.repo.listQuotations(tenantId, { accountId: id }), this.repo.listActivities(tenantId, { accountId: id, limit: 100 }), this.repo.listMembers(tenantId, { includeInactive: true })]);
    const names = new Map(team.map((m) => [m.id, m.name]));
    return {
      account: { ...account, ownerName: account.ownerId ? names.get(account.ownerId) : undefined },
      contacts,
      enquiries: enquiries.filter((e) => this.canSeeOwned(actor, e)).map((e) => ({ ...e, ownerName: e.ownerId ? names.get(e.ownerId) : undefined })),
      quotations: quotations.filter((q) => this.canSeeOwned(actor, q)).map((q) => ({ ...q, ownerName: q.ownerId ? names.get(q.ownerId) : undefined })),
      activities,
    };
  }

  private accountFields(input: Partial<SalesAccountInput>): Partial<SalesAccountInput> & { nameKey?: string } {
    const out: Partial<SalesAccountInput> & { nameKey?: string } = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (name.length < 2) throw new SalesError("invalid", "the customer needs a name");
      out.name = name;
      out.nameKey = nameKey(name);
    }
    if (input.domain !== undefined) out.domain = input.domain ? domainOf(input.domain) : null;
    if (input.trn !== undefined) out.trn = input.trn ? (trnKey(input.trn) ?? input.trn.trim()) : null;
    for (const key of ["industry", "address", "city", "notes", "source"] as const) if (input[key] !== undefined) out[key] = clean(input[key]) ?? null;
    if (input.type !== undefined) out.type = input.type;
    if (input.tags !== undefined) out.tags = [...new Set(input.tags.map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 12);
    if (input.ownerId !== undefined) out.ownerId = input.ownerId;
    return out;
  }

  async createAccount(tenantId: string, actor: SalesActor, input: SalesAccountInput & { allowDuplicate?: boolean }): Promise<SalesAccount> {
    const fields = this.accountFields(input);
    if (!fields.name || !fields.nameKey) throw new SalesError("invalid", "the customer needs a name");
    if (!(input.allowDuplicate && seesAll(actor))) {
      const same = (await this.duplicates(tenantId, { company: input.name, website: input.domain, trn: input.trn })).filter((m) => m.strength === "same");
      if (same.length) throw new SalesError("conflict", `${same[0]!.account.name} is already in the book (${same[0]!.reasons[0]})`);
    }
    if (fields.ownerId) await this.ownerMustExist(tenantId, fields.ownerId);
    const account = await this.repo.createAccount(tenantId, { ...(fields as SalesAccountInput), nameKey: fields.nameKey, ownerId: fields.ownerId === undefined ? (actor.memberId ?? null) : fields.ownerId, createdByName: actor.name });
    await this.log(tenantId, actor, { accountId: account.id, kind: "capture", text: "Customer added" });
    return account;
  }

  async updateAccount(tenantId: string, actor: SalesActor, id: string, input: Partial<SalesAccountInput> & { archived?: boolean }): Promise<SalesAccount> {
    const scope = await this.scope(tenantId);
    const account = await this.requireAccount(tenantId, actor, id, scope.settings);
    const fields = this.accountFields(input);
    if (fields.ownerId !== undefined && fields.ownerId !== (account.ownerId ?? null)) {
      // Moving a customer to someone else is the office's call, not the agent's.
      if (!seesAll(actor)) throw new SalesError("forbidden", "only a manager or the office can move a customer to someone else");
      if (fields.ownerId) await this.ownerMustExist(tenantId, fields.ownerId);
    }
    if (input.archived !== undefined && !seesAll(actor)) throw new SalesError("forbidden", "only a manager or the office can archive a customer");
    const updated = await this.repo.updateAccount(tenantId, id, { ...fields, ...(input.archived !== undefined ? { archivedAt: input.archived ? this.now().toISOString() : null } : {}) });
    if (!updated) throw new SalesError("not_found", "customer not found");
    if (fields.ownerId !== undefined && fields.ownerId !== (account.ownerId ?? null)) {
      const to = fields.ownerId ? (await this.repo.getMember(tenantId, fields.ownerId))?.name : undefined;
      await this.log(tenantId, actor, { accountId: id, kind: "system", text: to ? `Customer moved to ${to}` : "Customer is no longer assigned to anyone" });
    }
    return updated;
  }

  private async ownerMustExist(tenantId: string, memberId: string): Promise<SalesMember> {
    const member = await this.repo.getMember(tenantId, memberId);
    if (!member) throw new SalesError("invalid", "that person is not on the sales team");
    return member;
  }

  private contactFields(input: Partial<SalesContactInput>): Partial<SalesContactInput> {
    const out: Partial<SalesContactInput> = {};
    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new SalesError("invalid", "the person needs a name");
      out.name = name;
    }
    if (input.title !== undefined) out.title = clean(input.title) ?? null;
    if (input.notes !== undefined) out.notes = clean(input.notes) ?? null;
    if (input.phones !== undefined) out.phones = [...new Set(input.phones.flatMap((p) => phoneKey(p) ?? []))].slice(0, 5);
    if (input.email !== undefined) {
      const key = input.email ? emailKey(input.email) : null;
      if (input.email && !key) throw new SalesError("invalid", "that does not look like an email address");
      out.email = key;
    }
    if (input.cardFileId !== undefined) out.cardFileId = input.cardFileId;
    return out;
  }

  async saveContact(tenantId: string, actor: SalesActor, accountId: string, contactId: string | null, input: Partial<SalesContactInput>): Promise<SalesContact> {
    const scope = await this.scope(tenantId);
    await this.requireAccount(tenantId, actor, accountId, scope.settings);
    const fields = this.contactFields(input);
    if (!contactId) {
      if (!fields.name) throw new SalesError("invalid", "the person needs a name");
      const created = await this.repo.createContact(tenantId, accountId, fields as SalesContactInput);
      await this.log(tenantId, actor, { accountId, kind: "capture", text: `Contact added: ${created.name}` });
      return created;
    }
    const existing = await this.repo.getContact(tenantId, contactId);
    if (!existing || existing.accountId !== accountId) throw new SalesError("not_found", "contact not found");
    return (await this.repo.updateContact(tenantId, contactId, fields))!;
  }

  async removeContact(tenantId: string, actor: SalesActor, accountId: string, contactId: string): Promise<void> {
    const scope = await this.scope(tenantId);
    await this.requireAccount(tenantId, actor, accountId, scope.settings);
    const existing = await this.repo.getContact(tenantId, contactId);
    if (!existing || existing.accountId !== accountId) throw new SalesError("not_found", "contact not found");
    await this.repo.deleteContact(tenantId, contactId);
  }

  // -------------------------------------------------------------------------
  // Duplicates and new leads
  // -------------------------------------------------------------------------

  /** The customers a lead may already be, the certain ones first. */
  async duplicates(tenantId: string, facts: LeadFacts): Promise<AccountMatch[]> {
    const keys = matchKeys(facts);
    const [exact, book] = await Promise.all([this.repo.findMatches(tenantId, keys), keys.nameKeys.length ? this.repo.listAccounts(tenantId, {}) : Promise.resolve([])]);
    return rankMatches(facts, exact, book);
  }

  /**
   * Whether this person may add to a customer that has an owner. With the "first owner" rule a
   * customer stays with whoever registered it, until it has been quiet for the protection period.
   */
  leadClaim(actor: SalesActor, account: SalesAccount, settings: SalesSettings): "own" | "open" | "take_over" | "protected" {
    if (!account.ownerId || account.ownerId === actor.memberId) return "own";
    if (seesAll(actor) || settings.leadRule === "shared") return "open";
    const quietDays = (this.now().getTime() - new Date(account.lastActivityAt).getTime()) / DAY_MS;
    return settings.leadProtectionDays > 0 && quietDays >= settings.leadProtectionDays ? "take_over" : "protected";
  }

  /** Registers a lead: a new customer, or a new person or enquiry at one already in the book. */
  async captureLead(tenantId: string, actor: SalesActor, input: LeadInput): Promise<LeadResult> {
    const scope = await this.scope(tenantId);
    const phones = [...new Set((input.contact?.phones ?? []).flatMap((p) => phoneKey(p) ?? []))];
    const email = emailKey(input.contact?.email);
    let account: SalesAccount;
    let newAccount = false;
    let tookOver = false;

    if (input.accountId) {
      const found = await this.repo.getAccount(tenantId, input.accountId);
      if (!found || found.archivedAt) throw new SalesError("not_found", "customer not found");
      const claim = this.leadClaim(actor, found, scope.settings);
      if (claim === "protected") {
        const owner = found.ownerId ? await this.repo.getMember(tenantId, found.ownerId) : null;
        await this.repo.addActivity(tenantId, { accountId: found.id, kind: "system", text: `${actor.name} brought this customer again${input.contact?.name ? ` (met ${input.contact.name})` : ""}; it stays with ${owner?.name ?? "its owner"}`, actorName: actor.name, memberId: actor.memberId, at: this.now().toISOString() });
        throw new SalesError("forbidden", `${found.name} is already with ${owner?.name ?? "a colleague"}. Ask your manager if you think it should move to you.`);
      }
      account = found;
      if (claim === "take_over" && actor.memberId) {
        account = (await this.repo.updateAccount(tenantId, found.id, { ownerId: actor.memberId }))!;
        tookOver = true;
      }
    } else {
      const name = clean(input.company) ?? clean(input.contact?.name);
      if (!name) throw new SalesError("invalid", "a lead needs a company name or a person's name");
      if (!(input.allowDuplicate && seesAll(actor))) {
        const same = (await this.duplicates(tenantId, { company: input.company, website: input.website, trn: input.trn, phones, email })).filter((m) => m.strength === "same");
        if (same.length) throw new SalesError("conflict", `${same[0]!.account.name} is already in the book (${same[0]!.reasons[0]}). Add this to that customer instead.`);
      }
      account = await this.repo.createAccount(tenantId, {
        name,
        nameKey: nameKey(name),
        type: input.company ? "company" : "individual",
        domain: domainOf(input.website) ?? domainOf(email) ?? null,
        trn: input.trn ? (trnKey(input.trn) ?? null) : null,
        city: clean(input.city) ?? null,
        address: clean(input.address) ?? null,
        industry: clean(input.industry) ?? null,
        source: clean(input.source) ?? null,
        ownerId: actor.memberId ?? null,
        createdByName: actor.name,
      });
      newAccount = true;
    }

    let contact: SalesContact | undefined;
    let newContact = false;
    if (input.contact?.name?.trim()) {
      const people = await this.repo.listContacts(tenantId, { accountId: account.id });
      const known = people.find((c) => c.phones.some((p) => phones.includes(p)) || (!!email && c.email === email) || c.name.trim().toLowerCase() === input.contact!.name.trim().toLowerCase());
      if (known) {
        // The same person again: keep what is there and fill in what was missing.
        contact = (await this.repo.updateContact(tenantId, known.id, { phones: [...new Set([...known.phones, ...phones])].slice(0, 5), email: known.email ?? email ?? undefined, title: known.title ?? clean(input.contact.title), cardFileId: known.cardFileId ?? input.cardFileId })) ?? known;
      } else {
        contact = await this.repo.createContact(tenantId, account.id, { name: input.contact.name.trim(), title: clean(input.contact.title) ?? null, phones, email, cardFileId: input.cardFileId ?? null });
        newContact = true;
      }
    }

    let enquiry: SalesEnquiry | undefined;
    if (input.enquiry?.title?.trim()) {
      const followUp = input.enquiry.followUpAt ? new Date(input.enquiry.followUpAt) : new Date(this.now().getTime() + scope.settings.followUpDays * DAY_MS);
      enquiry = await this.repo.createEnquiry(tenantId, {
        accountId: account.id,
        contactId: contact?.id ?? null,
        title: input.enquiry.title.trim().slice(0, 160),
        project: clean(input.enquiry.project) ?? null,
        location: clean(input.enquiry.location) ?? null,
        details: clean(input.enquiry.details) ?? null,
        source: clean(input.source) ?? null,
        stage: scope.settings.stages[0]!,
        valueMinor: input.enquiry.valueMinor ?? null,
        currency: scope.currency,
        ownerId: actor.memberId ?? account.ownerId ?? null,
        nextFollowUpAt: Number.isNaN(followUp.getTime()) ? null : followUp.toISOString(),
        followUpNote: clean(input.enquiry.followUpNote) ?? null,
      });
    }

    const parts = [newAccount ? "New customer" : tookOver ? "Customer taken over after a quiet period" : "Lead added", newContact && contact ? `contact ${contact.name}` : "", enquiry ? `enquiry #${enquiry.number}: ${enquiry.title}` : ""].filter(Boolean);
    await this.log(tenantId, actor, { accountId: account.id, enquiryId: enquiry?.id, kind: "capture", text: parts.join(", ") });
    if (input.note?.trim()) await this.log(tenantId, actor, { accountId: account.id, enquiryId: enquiry?.id, kind: "note", text: input.note.trim() });
    return { account, contact, enquiry, newAccount, newContact, tookOver };
  }

  // -------------------------------------------------------------------------
  // Enquiries
  // -------------------------------------------------------------------------

  private async enquiryViews(tenantId: string, rows: SalesEnquiry[]): Promise<EnquiryView[]> {
    if (rows.length === 0) return [];
    const [accounts, team, contacts] = await Promise.all([this.repo.listAccounts(tenantId, { includeArchived: true }), this.repo.listMembers(tenantId, { includeInactive: true }), this.repo.listContacts(tenantId, { accountIds: [...new Set(rows.map((r) => r.accountId))] })]);
    const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
    const memberNames = new Map(team.map((m) => [m.id, m.name]));
    const contactNames = new Map(contacts.map((c) => [c.id, c.name]));
    return rows.map((e) => ({ ...e, accountName: accountNames.get(e.accountId) ?? "", ownerName: e.ownerId ? memberNames.get(e.ownerId) : undefined, contactName: e.contactId ? contactNames.get(e.contactId) : undefined }));
  }

  async listEnquiries(tenantId: string, actor: SalesActor, filter: { status?: SalesEnquiry["status"]; mine?: boolean; ownerId?: string; accountId?: string; dueBefore?: string } = {}): Promise<EnquiryView[]> {
    await this.scope(tenantId);
    if (filter.mine && !actor.memberId) return [];
    const rows = await this.repo.listEnquiries(tenantId, { status: filter.status, ownerId: filter.mine ? actor.memberId : filter.ownerId, accountId: filter.accountId, dueBefore: filter.dueBefore });
    return this.enquiryViews(tenantId, rows.filter((e) => this.canSeeOwned(actor, e)));
  }

  /** Open enquiries with a follow-up due by the end of `days` from today, soonest first. */
  async followUps(tenantId: string, actor: SalesActor, opts: { days?: number; mine?: boolean } = {}): Promise<EnquiryView[]> {
    const scope = await this.scope(tenantId);
    const until = addDays(localDateKey(this.now(), scope.timeZone), (opts.days ?? 0) + 1);
    const due = await this.listEnquiries(tenantId, actor, { status: "open", mine: opts.mine, dueBefore: zonedToUtc(until, "00:00", scope.timeZone).toISOString() });
    return due.sort((a, b) => (a.nextFollowUpAt ?? "").localeCompare(b.nextFollowUpAt ?? ""));
  }

  async enquiryView(tenantId: string, actor: SalesActor, id: string) {
    const enquiry = await this.requireEnquiry(tenantId, actor, id);
    const [view] = await this.enquiryViews(tenantId, [enquiry]);
    const [activities, quotations, account, contacts] = await Promise.all([this.repo.listActivities(tenantId, { enquiryId: id, limit: 100 }), this.repo.listQuotations(tenantId, { enquiryId: id }), this.repo.getAccount(tenantId, enquiry.accountId), this.repo.listContacts(tenantId, { accountId: enquiry.accountId })]);
    return { enquiry: view!, account, contacts, activities, quotations };
  }

  async createEnquiry(tenantId: string, actor: SalesActor, input: { accountId: string; contactId?: string; title: string; project?: string; location?: string; details?: string; valueMinor?: number; source?: string; stage?: string; priority?: SalesEnquiry["priority"]; ownerId?: string; followUpAt?: string; followUpNote?: string }): Promise<SalesEnquiry> {
    const result = await this.captureLead(tenantId, actor, { accountId: input.accountId, source: input.source, enquiry: { title: input.title, project: input.project, location: input.location, details: input.details, valueMinor: input.valueMinor, followUpAt: input.followUpAt, followUpNote: input.followUpNote } });
    const patch: EnquiryPatch = {};
    if (input.stage) patch.stage = input.stage;
    if (input.priority) patch.priority = input.priority;
    if (input.contactId) patch.contactId = input.contactId;
    if (input.ownerId && seesAll(actor)) patch.ownerId = input.ownerId;
    if (!result.enquiry) throw new SalesError("invalid", "the enquiry needs a title");
    return Object.keys(patch).length ? this.updateEnquiry(tenantId, actor, result.enquiry.id, patch) : result.enquiry;
  }

  async updateEnquiry(tenantId: string, actor: SalesActor, id: string, patch: EnquiryPatch): Promise<SalesEnquiry> {
    const scope = await this.scope(tenantId);
    const enquiry = await this.requireEnquiry(tenantId, actor, id);
    const next: EnquiryPatch = {};
    const said: string[] = [];
    if (patch.stage !== undefined && patch.stage !== enquiry.stage) {
      const stage = scope.settings.stages.find((s) => s.toLowerCase() === patch.stage!.trim().toLowerCase());
      if (!stage) throw new SalesError("invalid", `"${patch.stage}" is not one of the stages (${scope.settings.stages.join(", ")})`);
      if (enquiry.status !== "open") throw new SalesError("conflict", `enquiry #${enquiry.number} is closed (${enquiry.status}); reopen it first`);
      next.stage = stage;
      said.push(`Stage: ${enquiry.stage} → ${stage}`);
    }
    if (patch.ownerId !== undefined && patch.ownerId !== (enquiry.ownerId ?? null)) {
      if (!seesAll(actor)) throw new SalesError("forbidden", "only a manager or the office can give an enquiry to someone else");
      const to = patch.ownerId ? await this.ownerMustExist(tenantId, patch.ownerId) : null;
      next.ownerId = patch.ownerId;
      said.push(to ? `Given to ${to.name}` : "No longer assigned");
    }
    if (patch.nextFollowUpAt !== undefined) {
      if (patch.nextFollowUpAt && Number.isNaN(new Date(patch.nextFollowUpAt).getTime())) throw new SalesError("invalid", "the follow-up date is not a date");
      next.nextFollowUpAt = patch.nextFollowUpAt ? new Date(patch.nextFollowUpAt).toISOString() : null;
      next.followUpRemindedAt = null;
      if ((next.nextFollowUpAt ?? undefined) !== enquiry.nextFollowUpAt) said.push(next.nextFollowUpAt ? `Follow-up set for ${localDateKey(new Date(next.nextFollowUpAt), scope.timeZone)}${patch.followUpNote ? `: ${patch.followUpNote}` : ""}` : "Follow-up cleared");
    }
    if (patch.valueMinor !== undefined && (patch.valueMinor ?? undefined) !== enquiry.valueMinor) {
      next.valueMinor = patch.valueMinor;
      said.push(patch.valueMinor === null ? "Value cleared" : `Value: ${this.money(scope, patch.valueMinor!)}`);
    }
    for (const key of ["title", "project", "location", "source", "details", "followUpNote", "priority", "contactId"] as const) {
      if (patch[key] !== undefined) (next as Record<string, unknown>)[key] = typeof patch[key] === "string" ? (patch[key] as string).trim() || null : patch[key];
    }
    if (next.title === null) throw new SalesError("invalid", "the enquiry needs a title");
    if (Object.keys(next).length === 0) return enquiry;
    const updated = (await this.repo.updateEnquiry(tenantId, id, next))!;
    if (said.length) await this.log(tenantId, actor, { accountId: enquiry.accountId, enquiryId: id, kind: next.nextFollowUpAt !== undefined && said.length === 1 ? "follow_up" : "stage", text: said.join(". ") });
    return updated;
  }

  async closeEnquiry(tenantId: string, actor: SalesActor, id: string, input: { outcome: "won" | "lost"; reason?: string; valueMinor?: number }): Promise<SalesEnquiry> {
    const scope = await this.scope(tenantId);
    const enquiry = await this.requireEnquiry(tenantId, actor, id);
    if (enquiry.status !== "open") throw new SalesError("conflict", `enquiry #${enquiry.number} is already ${enquiry.status}`);
    if (input.outcome === "lost" && !input.reason?.trim()) throw new SalesError("invalid", `say why it was lost (${scope.settings.lostReasons.join(", ")})`);
    const updated = (await this.repo.updateEnquiry(tenantId, id, { status: input.outcome, closedAt: this.now().toISOString(), lostReason: input.outcome === "lost" ? input.reason!.trim() : null, nextFollowUpAt: null, ...(input.valueMinor !== undefined ? { valueMinor: input.valueMinor } : {}) }))!;
    await this.log(tenantId, actor, { accountId: enquiry.accountId, enquiryId: id, kind: "stage", text: input.outcome === "won" ? `Enquiry #${enquiry.number} won${updated.valueMinor ? ` (${this.money(scope, updated.valueMinor)})` : ""}` : `Enquiry #${enquiry.number} lost: ${input.reason!.trim()}` });
    return updated;
  }

  async reopenEnquiry(tenantId: string, actor: SalesActor, id: string): Promise<SalesEnquiry> {
    const scope = await this.scope(tenantId);
    const enquiry = await this.requireEnquiry(tenantId, actor, id);
    if (enquiry.status === "open") return enquiry;
    const stage = scope.settings.stages.includes(enquiry.stage) ? enquiry.stage : scope.settings.stages[0]!;
    const updated = (await this.repo.updateEnquiry(tenantId, id, { status: "open", stage, closedAt: null, lostReason: null }))!;
    await this.log(tenantId, actor, { accountId: enquiry.accountId, enquiryId: id, kind: "stage", text: `Enquiry #${enquiry.number} reopened` });
    return updated;
  }

  /** A note, a call or a visit written into the customer's history. */
  async addNote(tenantId: string, actor: SalesActor, input: { accountId?: string; enquiryId?: string; kind?: "note" | "call" | "visit"; text: string }): Promise<SalesActivity> {
    const scope = await this.scope(tenantId);
    const text = input.text.trim();
    if (!text) throw new SalesError("invalid", "the note is empty");
    let accountId = input.accountId;
    if (input.enquiryId) accountId = (await this.requireEnquiry(tenantId, actor, input.enquiryId)).accountId;
    if (!accountId) throw new SalesError("invalid", "say which customer or enquiry the note is for");
    await this.requireAccount(tenantId, actor, accountId, scope.settings);
    return this.log(tenantId, actor, { accountId, enquiryId: input.enquiryId, kind: input.kind ?? "note", text: text.slice(0, 2000) });
  }

  // -------------------------------------------------------------------------
  // The numbers on the first screen
  // -------------------------------------------------------------------------

  async overview(tenantId: string, actor: SalesActor) {
    const scope = await this.scope(tenantId);
    const now = this.now();
    const today = localDateKey(now, scope.timeZone);
    const monthStart = `${today.slice(0, 7)}-01`;
    const [enquiries, quotations, team] = await Promise.all([this.repo.listEnquiries(tenantId, {}), this.repo.listQuotations(tenantId, {}), this.repo.listMembers(tenantId)]);
    const mine = enquiries.filter((e) => this.canSeeOwned(actor, e));
    const open = mine.filter((e) => e.status === "open");
    // Midnight at the end of the company's own day, not of the UTC day: in Dubai those are four hours apart.
    const endOfToday = zonedToUtc(addDays(today, 1), "00:00", scope.timeZone).toISOString();
    const closedThisMonth = mine.filter((e) => e.closedAt && localDateKey(new Date(e.closedAt), scope.timeZone) >= monthStart);
    const won = closedThisMonth.filter((e) => e.status === "won");
    const visibleQuotes = quotations.filter((q: SalesQuotation) => this.canSeeOwned(actor, q));
    return {
      currency: scope.currency,
      openEnquiries: open.length,
      openValueMinor: open.reduce((sum, e) => sum + (e.valueMinor ?? 0), 0),
      followUpsDue: open.filter((e) => e.nextFollowUpAt && e.nextFollowUpAt < endOfToday).length,
      awaitingApproval: visibleQuotes.filter((q) => q.status === "awaiting_approval").length,
      quotationsOut: visibleQuotes.filter((q) => q.status === "sent").length,
      wonThisMonth: won.length,
      wonValueMinor: won.reduce((sum, e) => sum + (e.valueMinor ?? 0), 0),
      lostThisMonth: closedThisMonth.length - won.length,
      byStage: scope.settings.stages.map((stage) => ({ stage, count: open.filter((e) => e.stage === stage).length, valueMinor: open.filter((e) => e.stage === stage).reduce((sum, e) => sum + (e.valueMinor ?? 0), 0) })),
      teamSize: team.length,
    };
  }
}

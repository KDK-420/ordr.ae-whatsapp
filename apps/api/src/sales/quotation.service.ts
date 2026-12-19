import { Inject, Injectable, Logger } from "@nestjs/common";
import { addDays, localDateKey, localized } from "@ordr/domain";
import type { CatalogRepository } from "../ports";
import { businessProfile } from "../tenant-profile";
import { TOKENS } from "../tokens";
import { SALES_APPROVAL_PURPOSE, SALES_UPDATE_PURPOSE, SalesNotifier } from "./notifier";
import { renderQuotationPdf } from "./pdf";
import { approvalReasons, managerCanDecide, mayDecide, priceLine, totalsOf } from "./quote";
import { type SalesScope, SalesService } from "./sales.service";
import { type QuotationApproval, type QuotationLine, type QuotationStatus, type SalesAccount, type SalesActor, SalesError, type SalesMember, type SalesQuotation, type SalesRepository } from "./types";

/** One line as a person asks for it: a product from the price list, or something written in by hand. */
export interface LineRequest {
  offeringId?: string;
  description?: string;
  unit?: string;
  quantity: number;
  /** The price offered per unit, before VAT. */
  unitPriceMinor?: number;
  /** Or a discount off the list price. */
  discountPercent?: number;
}

export interface QuotationInput {
  accountId: string;
  contactId?: string;
  enquiryId?: string;
  lines: LineRequest[];
  paymentTerms?: string;
  deliveryTerms?: string;
  validityDays?: number;
  notes?: string;
}

export interface QuotationView extends SalesQuotation {
  accountName: string;
  ownerName?: string;
  contactName?: string;
  enquiryNumber?: number;
  /** Whether the person looking may approve or reject it now. */
  canDecide: boolean;
  /** Why not, when it is waiting and they may not. */
  decideBlocked?: string;
}

export interface SubmitResult {
  quotation: SalesQuotation;
  /** Empty when no approval was needed. */
  reasons: string[];
  /** The managers who were asked, and the ones the message did not reach. */
  asked: string[];
  notReached: string[];
}

const EDITABLE: QuotationStatus[] = ["draft", "changes_offered", "rejected"];
const FINAL_PDF: QuotationStatus[] = ["approved", "sent", "won", "lost", "expired"];
const oneLine = (s: string, max = 200): string => s.replace(/\s+/g, " ").trim().slice(0, max);

/** Button ids on an approval request: "sq:<verb>:<quotation id>". */
export const APPROVAL_BUTTON = /^sq:(ok|no|chg):(.+)$/;

/**
 * Quotations: drafting from the price list, the approval rules, the manager's decision and the
 * PDF. One level of approval: a sales manager decides, and never on their own quotation unless
 * the company allows it. Both the dashboard and the WhatsApp assistant come through here.
 */
@Injectable()
export class QuotationService {
  private readonly logger = new Logger(QuotationService.name);

  constructor(
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(TOKENS.SalesRepository) private readonly repo: SalesRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(SalesNotifier) private readonly notifier: SalesNotifier,
  ) {}

  private now(): Date {
    return this.sales.now();
  }

  // -------------------------------------------------------------------------
  // Reading
  // -------------------------------------------------------------------------

  private async require(tenantId: string, actor: SalesActor, id: string): Promise<SalesQuotation> {
    const q = await this.repo.getQuotation(tenantId, id);
    if (!q) throw new SalesError("not_found", "quotation not found");
    if (!this.sales.canSeeOwned(actor, q)) throw new SalesError("forbidden", "this quotation belongs to someone else on the team");
    return q;
  }

  private async views(tenantId: string, actor: SalesActor, scope: SalesScope, rows: SalesQuotation[]): Promise<QuotationView[]> {
    if (rows.length === 0) return [];
    const [accounts, team, contacts, enquiries] = await Promise.all([this.repo.listAccounts(tenantId, { includeArchived: true }), this.repo.listMembers(tenantId, { includeInactive: true }), this.repo.listContacts(tenantId, { accountIds: [...new Set(rows.map((r) => r.accountId))] }), this.repo.listEnquiries(tenantId, {})]);
    const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
    const memberNames = new Map(team.map((m) => [m.id, m.name]));
    const contactNames = new Map(contacts.map((c) => [c.id, c.name]));
    const enquiryNumbers = new Map(enquiries.map((e) => [e.id, e.number]));
    return rows.map((q) => {
      const verdict = q.status === "awaiting_approval" ? mayDecide(actor, q, scope.settings, { hasManager: managerCanDecide(team, q, scope.settings) }) : null;
      return { ...q, accountName: accountNames.get(q.accountId) ?? "", ownerName: q.ownerId ? memberNames.get(q.ownerId) : undefined, contactName: q.contactId ? contactNames.get(q.contactId) : undefined, enquiryNumber: q.enquiryId ? enquiryNumbers.get(q.enquiryId) : undefined, canDecide: verdict?.ok === true, decideBlocked: verdict && !verdict.ok ? verdict.reason : undefined };
    });
  }

  async list(tenantId: string, actor: SalesActor, filter: { statuses?: QuotationStatus[]; mine?: boolean; waitingForMe?: boolean; accountId?: string; enquiryId?: string } = {}): Promise<QuotationView[]> {
    const scope = await this.sales.scope(tenantId);
    if (filter.mine && !actor.memberId) return [];
    const rows = await this.repo.listQuotations(tenantId, { statuses: filter.waitingForMe ? ["awaiting_approval"] : filter.statuses, ownerId: filter.mine ? actor.memberId : undefined, accountId: filter.accountId, enquiryId: filter.enquiryId });
    const views = await this.views(tenantId, actor, scope, rows.filter((q) => this.sales.canSeeOwned(actor, q)));
    return filter.waitingForMe ? views.filter((v) => v.canDecide) : views;
  }

  async view(tenantId: string, actor: SalesActor, id: string): Promise<QuotationView> {
    const scope = await this.sales.scope(tenantId);
    const [view] = await this.views(tenantId, actor, scope, [await this.require(tenantId, actor, id)]);
    return view!;
  }

  async byNumber(tenantId: string, actor: SalesActor, number: string): Promise<SalesQuotation> {
    const q = await this.repo.findQuotationByNumber(tenantId, number);
    if (!q) throw new SalesError("not_found", `no quotation numbered ${number}`);
    if (!this.sales.canSeeOwned(actor, q)) throw new SalesError("forbidden", "this quotation belongs to someone else on the team");
    return q;
  }

  // -------------------------------------------------------------------------
  // Drafting
  // -------------------------------------------------------------------------

  private async priceLines(tenantId: string, requests: LineRequest[]): Promise<QuotationLine[]> {
    if (requests.length === 0) throw new SalesError("invalid", "a quotation needs at least one line");
    if (requests.length > 60) throw new SalesError("invalid", "a quotation can have up to 60 lines");
    const lines: QuotationLine[] = [];
    for (const r of requests) {
      if (!(r.quantity > 0)) throw new SalesError("invalid", "every line needs a quantity above zero");
      if (r.offeringId) {
        const product = await this.catalog.getOffering(tenantId, r.offeringId);
        if (!product || !product.isActive) throw new SalesError("invalid", "one of the products is not on the price list any more");
        const name = localized(product.name, "en");
        lines.push(priceLine({ offeringId: product.id, description: r.description?.trim() || (product.code ? `${name} (${product.code})` : name), unit: r.unit ?? product.unit, quantity: r.quantity, listPriceMinor: product.priceMinor, unitPriceMinor: r.unitPriceMinor, discountPercent: r.discountPercent, minPriceMinor: product.minPriceMinor }));
      } else {
        if (!r.description?.trim()) throw new SalesError("invalid", "a line that is not from the price list needs a description");
        if (r.unitPriceMinor === undefined) throw new SalesError("invalid", `"${r.description.trim()}" is not on the price list, so it needs a price`);
        lines.push(priceLine({ description: r.description, unit: r.unit, quantity: r.quantity, listPriceMinor: r.unitPriceMinor, unitPriceMinor: r.unitPriceMinor }));
      }
    }
    return lines;
  }

  async draft(tenantId: string, actor: SalesActor, input: QuotationInput): Promise<SalesQuotation> {
    const scope = await this.sales.scope(tenantId);
    const account = await this.sales.requireAccount(tenantId, actor, input.accountId, scope.settings);
    const enquiry = input.enquiryId ? await this.sales.requireEnquiry(tenantId, actor, input.enquiryId) : null;
    if (enquiry && enquiry.accountId !== account.id) throw new SalesError("invalid", "that enquiry is for another customer");
    if (input.contactId) {
      const contact = await this.repo.getContact(tenantId, input.contactId);
      if (!contact || contact.accountId !== account.id) throw new SalesError("invalid", "that person is not at this customer");
    }
    const lines = await this.priceLines(tenantId, input.lines);
    const days = input.validityDays ?? scope.settings.quotation.validityDays;
    const q = await this.repo.createQuotation(tenantId, {
      prefix: scope.settings.quotation.prefix,
      revision: 0,
      accountId: account.id,
      contactId: input.contactId ?? enquiry?.contactId,
      enquiryId: enquiry?.id,
      ownerId: actor.memberId ?? enquiry?.ownerId ?? account.ownerId,
      status: "draft",
      currency: scope.currency,
      lines,
      ...totalsOf(lines, scope.vatRate),
      validUntil: addDays(localDateKey(this.now(), scope.timeZone), Math.min(365, Math.max(1, Math.round(days)))),
      paymentTerms: input.paymentTerms?.trim() || scope.settings.quotation.paymentTerms,
      deliveryTerms: input.deliveryTerms?.trim() || scope.settings.quotation.deliveryTerms,
      notes: input.notes?.trim() || undefined,
      createdByName: actor.name,
    });
    await this.sales.log(tenantId, actor, { accountId: account.id, enquiryId: q.enquiryId, quotationId: q.id, kind: "quotation", text: `Quotation ${q.number} drafted: ${this.sales.money(scope, q.totalMinor)} with VAT` });
    return q;
  }

  /** Changes a quotation that has not gone anywhere yet. One that was rejected or sent back becomes a draft again. */
  async edit(tenantId: string, actor: SalesActor, id: string, patch: Partial<Omit<QuotationInput, "accountId" | "enquiryId">>): Promise<SalesQuotation> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.require(tenantId, actor, id);
    if (!EDITABLE.includes(q.status)) throw new SalesError("conflict", `${q.number} is ${label(q.status)}; make a revision to change it`);
    const lines = patch.lines ? await this.priceLines(tenantId, patch.lines) : q.lines;
    const updated = await this.repo.moveQuotation(tenantId, id, EDITABLE, {
      status: "draft",
      approval: null,
      lines,
      ...totalsOf(lines, q.vatRate),
      ...(patch.paymentTerms !== undefined ? { paymentTerms: patch.paymentTerms.trim() || scope.settings.quotation.paymentTerms } : {}),
      ...(patch.deliveryTerms !== undefined ? { deliveryTerms: patch.deliveryTerms.trim() || scope.settings.quotation.deliveryTerms } : {}),
      ...(patch.validityDays !== undefined ? { validUntil: addDays(localDateKey(this.now(), scope.timeZone), Math.min(365, Math.max(1, Math.round(patch.validityDays)))) } : {}),
      ...(patch.notes !== undefined ? { notes: patch.notes.trim() || null } : {}),
      ...(patch.contactId !== undefined ? { contactId: patch.contactId } : {}),
    });
    if (!updated) throw new SalesError("conflict", `${q.number} changed while you were editing; open it again`);
    return updated;
  }

  /** A new version of a quotation that already went for approval or to the customer. The old one is withdrawn. */
  async revise(tenantId: string, actor: SalesActor, id: string): Promise<SalesQuotation> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.require(tenantId, actor, id);
    if (q.status === "won" || q.status === "lost") throw new SalesError("conflict", `${q.number} is closed (${q.status})`);
    const versions = (await this.repo.listQuotations(tenantId, { accountId: q.accountId })).filter((x) => x.seq === q.seq);
    const revision = versions.reduce((max, x) => Math.max(max, x.revision), 0) + 1;
    const next = await this.repo.createQuotation(tenantId, {
      prefix: scope.settings.quotation.prefix,
      seq: q.seq,
      revision,
      accountId: q.accountId,
      contactId: q.contactId,
      enquiryId: q.enquiryId,
      ownerId: q.ownerId,
      status: "draft",
      currency: q.currency,
      lines: q.lines,
      ...totalsOf(q.lines, q.vatRate),
      validUntil: addDays(localDateKey(this.now(), scope.timeZone), scope.settings.quotation.validityDays),
      paymentTerms: q.paymentTerms,
      deliveryTerms: q.deliveryTerms,
      notes: q.notes,
      createdByName: actor.name,
    });
    await this.repo.moveQuotation(tenantId, q.id, ["draft", "awaiting_approval", "approved", "changes_offered", "rejected", "sent", "expired"], { status: "withdrawn" });
    await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: next.id, kind: "quotation", text: `Revision ${next.number} started; ${q.number} withdrawn` });
    return next;
  }

  // -------------------------------------------------------------------------
  // Approval
  // -------------------------------------------------------------------------

  /** Sends a draft on its way: straight to "approved" when no rule asks for a manager, otherwise to the managers. */
  async submit(tenantId: string, actor: SalesActor, id: string): Promise<SubmitResult> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.require(tenantId, actor, id);
    if (q.status !== "draft") throw new SalesError("conflict", `${q.number} is ${label(q.status)}, not a draft`);
    const requester = actor.memberId ? await this.repo.getMember(tenantId, actor.memberId) : null;
    const reasons = approvalReasons(q, scope.settings, requester?.discountLimitPercent ?? null, (m) => this.sales.money(scope, m));
    if (reasons.length === 0) {
      const approved = await this.repo.moveQuotation(tenantId, id, ["draft"], { status: "approved", approval: null });
      if (!approved) throw new SalesError("conflict", `${q.number} changed just now; open it again`);
      await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: id, kind: "quotation", text: `${q.number} is within the rules and ready to send` });
      return { quotation: approved, reasons: [], asked: [], notReached: [] };
    }
    const approval: QuotationApproval = { reasons, state: "pending", requestedAt: this.now().toISOString(), requestedByName: actor.name, requestedByMemberId: actor.memberId, requestedByUserId: actor.userId };
    const waiting = await this.repo.moveQuotation(tenantId, id, ["draft"], { status: "awaiting_approval", approval });
    if (!waiting) throw new SalesError("conflict", `${q.number} changed just now; open it again`);
    await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: id, kind: "approval", text: `${q.number} sent for approval: ${reasons.join("; ")}` });
    const { asked, notReached } = await this.askApprovers(scope, waiting, actor.memberId);
    return { quotation: waiting, reasons, asked, notReached };
  }

  /** What a manager needs to decide, in a few lines. */
  async brief(scope: SalesScope, q: SalesQuotation, account?: SalesAccount | null): Promise<string> {
    const customer = account ?? (await this.repo.getAccount(scope.tenant.id, q.accountId));
    const lines = q.lines.slice(0, 6).map((l) => `• ${l.description}: ${l.quantity}${l.unit ? ` ${l.unit}` : ""} × ${this.sales.money(scope, l.unitPriceMinor)}${l.discountPercent > 0 ? ` (${l.discountPercent}% off ${this.sales.money(scope, l.listPriceMinor)})` : ""}`);
    if (q.lines.length > 6) lines.push(`• and ${q.lines.length - 6} more`);
    return [`${q.number} for ${customer?.name ?? "a customer"}`, `Prepared by ${q.approval?.requestedByName ?? q.createdByName}`, ...lines, `Total ${this.sales.money(scope, q.totalMinor)} with VAT`, `Payment: ${q.paymentTerms}`, "", `Needs approval because: ${(q.approval?.reasons ?? []).join("; ")}`].join("\n");
  }

  /** Asks every manager who can decide. `again` marks a reminder. */
  async askApprovers(scope: SalesScope, q: SalesQuotation, requesterMemberId: string | undefined, opts: { again?: "reminder" | "escalation"; only?: SalesMember[] } = {}): Promise<{ asked: string[]; notReached: string[] }> {
    const approvers = opts.only ?? (await this.sales.approvers(scope.tenant.id, scope, requesterMemberId));
    const account = await this.repo.getAccount(scope.tenant.id, q.accountId);
    const head = opts.again === "reminder" ? "Still waiting for your decision" : opts.again === "escalation" ? "Waiting for a decision since yesterday" : "Approval needed";
    const body = `${head}: ${await this.brief(scope, q, account)}`;
    const asked: string[] = [];
    const notReached: string[] = [];
    for (const m of approvers) {
      const sent = await this.notifier.tell(scope.tenant, m, {
        body,
        buttons: [
          { id: `sq:ok:${q.id}`, title: "Approve" },
          { id: `sq:no:${q.id}`, title: "Reject" },
          { id: `sq:chg:${q.id}`, title: "Change" },
        ],
        template: { purpose: SALES_APPROVAL_PURPOSE, values: { number: q.number, customer: oneLine(account?.name ?? "a customer", 60), requester: oneLine(q.approval?.requestedByName ?? q.createdByName, 40), total: this.sales.money(scope, q.totalMinor), reason: oneLine((q.approval?.reasons ?? []).join("; "), 300) } },
      });
      (sent.ok ? asked : notReached).push(m.name);
      if (!sent.ok) this.logger.warn(`tenant ${scope.tenant.id}: approval request for ${q.number} did not reach ${m.name}: ${sent.error}`);
    }
    return { asked, notReached };
  }

  /** A manager's answer. Only one answer counts: the first to arrive. */
  async decide(tenantId: string, actor: SalesActor, id: string, input: { decision: "approve" | "reject" | "offer"; note?: string; discountPercent?: number }): Promise<SalesQuotation> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.repo.getQuotation(tenantId, id);
    if (!q) throw new SalesError("not_found", "quotation not found");
    if (q.status !== "awaiting_approval") throw new SalesError("conflict", q.approval?.decidedByName ? `${q.number} was already ${label(q.status)} by ${q.approval.decidedByName}` : `${q.number} is ${label(q.status)}, not waiting for approval`);
    const team = await this.repo.listMembers(tenantId);
    const allowed = mayDecide(actor, q, scope.settings, { hasManager: managerCanDecide(team, q, scope.settings) });
    if (!allowed.ok) throw new SalesError("forbidden", allowed.reason);
    const note = input.note?.trim();
    if (input.decision === "reject" && !note) throw new SalesError("invalid", "say why, so the person who prepared it knows what to change");
    let offered: number | undefined;
    if (input.decision === "offer") {
      offered = input.discountPercent;
      if (offered === undefined || !(offered >= 0 && offered < 100)) throw new SalesError("invalid", "say the largest discount you would approve, as a percentage");
      if (offered >= q.maxDiscountPercent) throw new SalesError("invalid", `the quotation's largest discount is ${q.maxDiscountPercent}%; offer less than that, or approve it`);
    }
    const state = input.decision === "approve" ? "approved" : input.decision === "reject" ? "rejected" : "changes_offered";
    const approval: QuotationApproval = { ...q.approval!, state, decidedAt: this.now().toISOString(), decidedByName: actor.name, decidedByMemberId: actor.memberId, decidedByUserId: actor.userId, note, offeredDiscountPercent: offered };
    const decided = await this.repo.moveQuotation(tenantId, id, ["awaiting_approval"], { status: state, approval });
    if (!decided) {
      const latest = await this.repo.getQuotation(tenantId, id);
      throw new SalesError("conflict", `${q.number} was just ${label(latest?.status ?? "approved")} by ${latest?.approval?.decidedByName ?? "someone else"}`);
    }
    const said = state === "approved" ? `${q.number} approved by ${actor.name}${note ? `: ${note}` : ""}` : state === "rejected" ? `${q.number} rejected by ${actor.name}: ${note}` : `${actor.name} would approve ${q.number} at up to ${offered}% discount${note ? `: ${note}` : ""}`;
    await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: id, kind: "approval", text: said });
    await this.tellRequester(scope, decided, actor, state === "approved" ? `${said}. You can send it to the customer now.` : state === "rejected" ? `${said}. Change it and send it for approval again.` : `${said}. Reply "accept" to change ${q.number} to that, or tell me what to change.`);
    return decided;
  }

  private async tellRequester(scope: SalesScope, q: SalesQuotation, decider: SalesActor, message: string): Promise<void> {
    const memberId = q.approval?.requestedByMemberId ?? q.ownerId;
    if (!memberId || memberId === decider.memberId) return;
    const member = await this.repo.getMember(scope.tenant.id, memberId);
    if (!member?.isActive) return;
    await this.notifier.tell(scope.tenant, member, { body: message, template: { purpose: SALES_UPDATE_PURPOSE, values: { tenant: oneLine(scope.tenant.name, 60), subject: q.number, message: oneLine(message, 500) } } });
  }

  /** The person who prepared it takes the manager's offer: discounts are brought down to it and the quotation is approved. */
  async acceptOffer(tenantId: string, actor: SalesActor, id: string): Promise<SalesQuotation> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.require(tenantId, actor, id);
    const offered = q.approval?.offeredDiscountPercent;
    if (q.status !== "changes_offered" || offered === undefined) throw new SalesError("conflict", `${q.number} has no offer from a manager to accept`);
    const lines = q.lines.map((l) => (l.discountPercent > offered ? priceLine({ ...l, unitPriceMinor: undefined, discountPercent: offered }) : l));
    const approved = await this.repo.moveQuotation(tenantId, id, ["changes_offered"], { status: "approved", lines, ...totalsOf(lines, q.vatRate), approval: { ...q.approval!, state: "approved" } });
    if (!approved) throw new SalesError("conflict", `${q.number} changed just now; open it again`);
    await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: id, kind: "approval", text: `${q.number} changed to ${offered}% discount as ${q.approval?.decidedByName ?? "the manager"} offered; approved at ${this.sales.money(scope, approved.totalMinor)} with VAT` });
    return approved;
  }

  // -------------------------------------------------------------------------
  // Sending and closing
  // -------------------------------------------------------------------------

  private async render(scope: SalesScope, q: SalesQuotation, draft: boolean): Promise<Buffer> {
    const tenantId = scope.tenant.id;
    const [account, contact, owner] = await Promise.all([this.repo.getAccount(tenantId, q.accountId), q.contactId ? this.repo.getContact(tenantId, q.contactId) : null, q.ownerId ? this.repo.getMember(tenantId, q.ownerId) : null]);
    if (!account) throw new SalesError("not_found", "customer not found");
    const profile = businessProfile(scope.tenant.settings);
    const head = scope.settings.quotation;
    return renderQuotationPdf({ company: { name: scope.tenant.name, address: profile.address, phone: profile.phone, trn: head.trn || undefined, email: head.email || undefined, website: head.website || undefined }, quotation: q, account, contact: contact ?? undefined, preparedBy: owner ? { name: owner.name, phone: owner.phone } : { name: q.createdByName }, footer: head.notes || undefined, timeZone: scope.timeZone, draft });
  }

  /** The PDF as it stands. Before approval it is stamped as a draft, so it cannot be passed on as an offer. */
  async pdf(tenantId: string, actor: SalesActor, id: string): Promise<{ data: Buffer; filename: string; draft: boolean }> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.require(tenantId, actor, id);
    const filename = `${q.number}.pdf`;
    if (q.pdfFileId && FINAL_PDF.includes(q.status)) {
      const file = await this.repo.getFile(tenantId, q.pdfFileId);
      if (file) return { data: file.data, filename, draft: false };
    }
    const draft = !FINAL_PDF.includes(q.status);
    return { data: await this.render(scope, q, draft), filename, draft };
  }

  /**
   * Marks an approved quotation as sent and keeps its PDF. The team member passes the PDF to
   * the customer; the desk itself does not write to customers.
   */
  async send(tenantId: string, actor: SalesActor, id: string): Promise<{ quotation: SalesQuotation; file: { id: string; filename: string } }> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.require(tenantId, actor, id);
    if (q.status === "sent" && q.pdfFileId) return { quotation: q, file: { id: q.pdfFileId, filename: `${q.number}.pdf` } };
    if (q.status !== "approved") throw new SalesError("conflict", q.status === "awaiting_approval" ? `${q.number} is still waiting for a manager` : q.status === "draft" ? `${q.number} is a draft; send it for approval first` : `${q.number} is ${label(q.status)} and cannot be sent`);
    const today = localDateKey(this.now(), scope.timeZone);
    if (q.validUntil < today) throw new SalesError("conflict", `${q.number} was valid until ${q.validUntil}; make a revision with a new date`);
    const data = await this.render(scope, q, false);
    const file = await this.repo.saveFile(tenantId, { kind: "quotation", mimeType: "application/pdf", filename: `${q.number}.pdf`, data });
    const sent = await this.repo.moveQuotation(tenantId, id, ["approved"], { status: "sent", pdfFileId: file.id, sentAt: this.now().toISOString() });
    if (!sent) throw new SalesError("conflict", `${q.number} changed just now; open it again`);
    await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: id, kind: "quotation", text: `${q.number} sent: ${this.sales.money(scope, q.totalMinor)} with VAT, valid until ${q.validUntil}` });
    if (q.enquiryId) {
      const enquiry = await this.repo.getEnquiry(tenantId, q.enquiryId);
      const stages = scope.settings.stages;
      const quoted = stages.findIndex((s) => s.toLowerCase() === "quoted");
      if (enquiry?.status === "open") await this.repo.updateEnquiry(tenantId, enquiry.id, { valueMinor: q.subtotalMinor, ...(quoted >= 0 && stages.indexOf(enquiry.stage) < quoted ? { stage: stages[quoted]! } : {}) });
    }
    return { quotation: sent, file: { id: file.id, filename: `${q.number}.pdf` } };
  }

  async close(tenantId: string, actor: SalesActor, id: string, input: { outcome: "won" | "lost"; reason?: string }): Promise<SalesQuotation> {
    const scope = await this.sales.scope(tenantId);
    const q = await this.require(tenantId, actor, id);
    if (input.outcome === "lost" && !input.reason?.trim()) throw new SalesError("invalid", `say why it was lost (${scope.settings.lostReasons.join(", ")})`);
    const closed = await this.repo.moveQuotation(tenantId, id, ["sent", "approved", "expired"], { status: input.outcome });
    if (!closed) throw new SalesError("conflict", `${q.number} is ${label(q.status)}; only a quotation that went to the customer can be won or lost`);
    await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: id, kind: "quotation", text: input.outcome === "won" ? `${q.number} won: ${this.sales.money(scope, q.totalMinor)} with VAT` : `${q.number} lost: ${input.reason!.trim()}` });
    if (q.enquiryId) {
      const enquiry = await this.repo.getEnquiry(tenantId, q.enquiryId);
      // The quotation's fate is the enquiry's: closing it here saves the team a second step. A refusal (someone else's enquiry) is not an error.
      if (enquiry?.status === "open") await this.sales.closeEnquiry(tenantId, actor, enquiry.id, { outcome: input.outcome, reason: input.reason, valueMinor: input.outcome === "won" ? q.subtotalMinor : undefined }).catch((err: unknown) => this.logger.warn(`enquiry ${enquiry.id} not closed with ${q.number}: ${err instanceof Error ? err.message : String(err)}`));
    }
    return closed;
  }

  async withdraw(tenantId: string, actor: SalesActor, id: string): Promise<SalesQuotation> {
    const q = await this.require(tenantId, actor, id);
    const withdrawn = await this.repo.moveQuotation(tenantId, id, ["draft", "awaiting_approval", "approved", "changes_offered", "rejected"], { status: "withdrawn" });
    if (!withdrawn) throw new SalesError("conflict", `${q.number} is ${label(q.status)} and cannot be withdrawn`);
    await this.sales.log(tenantId, actor, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: id, kind: "quotation", text: `${q.number} withdrawn` });
    return withdrawn;
  }

  /** Quotations out with the customer whose date has passed. */
  async expireDue(scope: SalesScope): Promise<number> {
    const today = localDateKey(this.now(), scope.timeZone);
    let count = 0;
    for (const q of await this.repo.listQuotations(scope.tenant.id, { statuses: ["sent"] })) {
      if (q.validUntil >= today) continue;
      if (await this.repo.moveQuotation(scope.tenant.id, q.id, ["sent"], { status: "expired" })) {
        count++;
        await this.repo.addActivity(scope.tenant.id, { accountId: q.accountId, enquiryId: q.enquiryId, quotationId: q.id, kind: "quotation", text: `${q.number} expired (valid until ${q.validUntil})`, actorName: "Sales Desk", at: this.now().toISOString() });
      }
    }
    return count;
  }
}

/** A status as a person would say it. */
export function label(status: QuotationStatus): string {
  return ({ draft: "a draft", awaiting_approval: "waiting for approval", approved: "approved", changes_offered: "sent back with an offer", rejected: "rejected", sent: "sent", won: "won", lost: "lost", expired: "expired", withdrawn: "withdrawn" } as const)[status];
}

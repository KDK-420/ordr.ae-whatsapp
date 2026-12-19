/**
 * Sales Desk: the data a field sales team keeps (customers, the people there, enquiries,
 * quotations and what happened with each), and the storage port behind it. Everything is scoped
 * to one tenant: every method takes the tenant id and never returns another tenant's rows.
 */

export type SalesRole = "agent" | "manager" | "coordinator";

/** A person on the sales team, known by the WhatsApp number they write from. */
export interface SalesMember {
  id: string;
  tenantId: string;
  name: string;
  /** Digits only, with country code. */
  phone: string;
  role: SalesRole;
  /** The largest discount this person may quote without approval; null uses the company rule. */
  discountLimitPercent: number | null;
  language?: string;
  isActive: boolean;
  /** Dashboard login linked to this person, when they have one. */
  userId?: string;
  /** Who answers approvals for this manager while they are away. */
  standInId?: string;
  /** Away dates as local YYYY-MM-DD, both inclusive. */
  awayFrom?: string;
  awayTo?: string;
  /** Local date the morning list was last sent, so it goes once a day. */
  lastDigestOn?: string;
  /** Local date the manager's daily summary was last sent. */
  lastSummaryOn?: string;
  createdAt: string;
}

export interface SalesMemberInput {
  name: string;
  phone: string;
  role: SalesRole;
  discountLimitPercent?: number | null;
  language?: string | null;
  isActive?: boolean;
  standInId?: string | null;
  awayFrom?: string | null;
  awayTo?: string | null;
}

/** A customer company (or a person buying for themselves). */
export interface SalesAccount {
  id: string;
  tenantId: string;
  name: string;
  /** The name with legal endings, punctuation and case removed, for finding the same company twice. */
  nameKey: string;
  /** Website or email domain, lower case, without "www". */
  domain?: string;
  type: "company" | "individual";
  industry?: string;
  /** Tax registration number. */
  trn?: string;
  address?: string;
  city?: string;
  /** The team member this customer belongs to. */
  ownerId?: string;
  tags: string[];
  notes?: string;
  source?: string;
  lastActivityAt: string;
  archivedAt?: string;
  createdAt: string;
  createdByName?: string;
}

export interface SalesAccountInput {
  name: string;
  domain?: string | null;
  type?: "company" | "individual";
  industry?: string | null;
  trn?: string | null;
  address?: string | null;
  city?: string | null;
  ownerId?: string | null;
  tags?: string[];
  notes?: string | null;
  source?: string | null;
}

/** A person at a customer. */
export interface SalesContact {
  id: string;
  tenantId: string;
  accountId: string;
  name: string;
  title?: string;
  /** Digits only, with country code. */
  phones: string[];
  email?: string;
  /** Photo of the visiting card, kept privately. */
  cardFileId?: string;
  notes?: string;
  createdAt: string;
}

export interface SalesContactInput {
  name: string;
  title?: string | null;
  phones?: string[];
  email?: string | null;
  cardFileId?: string | null;
  notes?: string | null;
}

export type EnquiryStatus = "open" | "won" | "lost";

/** Something a customer may buy: one row on the board. */
export interface SalesEnquiry {
  id: string;
  tenantId: string;
  /** Counts up per company: 1, 2, 3. */
  number: number;
  accountId: string;
  contactId?: string;
  title: string;
  /** The building or job the material is for. */
  project?: string;
  location?: string;
  source?: string;
  /** One of the company's own stage names while open. */
  stage: string;
  status: EnquiryStatus;
  valueMinor?: number;
  currency: string;
  priority: "low" | "normal" | "high";
  ownerId?: string;
  nextFollowUpAt?: string;
  followUpNote?: string;
  /** When the owner was last reminded about the follow-up. */
  followUpRemindedAt?: string;
  lostReason?: string;
  details?: string;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SalesEnquiryInput {
  accountId: string;
  contactId?: string | null;
  title: string;
  project?: string | null;
  location?: string | null;
  source?: string | null;
  stage: string;
  valueMinor?: number | null;
  currency: string;
  priority?: "low" | "normal" | "high";
  ownerId?: string | null;
  nextFollowUpAt?: string | null;
  followUpNote?: string | null;
  details?: string | null;
}

export type EnquiryPatch = Partial<Omit<SalesEnquiryInput, "accountId" | "currency">> & { status?: EnquiryStatus; lostReason?: string | null; closedAt?: string | null; followUpRemindedAt?: string | null };

export type ActivityKind = "note" | "call" | "visit" | "capture" | "stage" | "follow_up" | "quotation" | "approval" | "import" | "system";

/** One line in a customer's history. Never edited. */
export interface SalesActivity {
  id: string;
  tenantId: string;
  accountId: string;
  enquiryId?: string;
  quotationId?: string;
  kind: ActivityKind;
  text: string;
  /** Who did it, as shown. */
  actorName: string;
  memberId?: string;
  userId?: string;
  at: string;
}

export type QuotationStatus = "draft" | "awaiting_approval" | "approved" | "changes_offered" | "rejected" | "sent" | "won" | "lost" | "expired" | "withdrawn";

export interface QuotationLine {
  offeringId?: string;
  description: string;
  unit?: string;
  quantity: number;
  /** Price list price per unit, before VAT. */
  listPriceMinor: number;
  /** Price offered per unit, before VAT. */
  unitPriceMinor: number;
  /** How far the offered price is below the list price, 0 to 100. */
  discountPercent: number;
  /** The lowest price allowed without approval, when the product has one. */
  minPriceMinor?: number;
  lineTotalMinor: number;
}

export type ApprovalState = "pending" | "approved" | "rejected" | "changes_offered";

/** Why a quotation needed a manager, and what the manager decided. */
export interface QuotationApproval {
  reasons: string[];
  state: ApprovalState;
  requestedAt: string;
  requestedByName: string;
  requestedByMemberId?: string;
  requestedByUserId?: string;
  decidedAt?: string;
  decidedByName?: string;
  decidedByMemberId?: string;
  decidedByUserId?: string;
  note?: string;
  /** With "changes_offered": the largest discount the manager would accept. */
  offeredDiscountPercent?: number;
  remindedAt?: string;
  escalatedAt?: string;
}

export interface SalesQuotation {
  id: string;
  tenantId: string;
  /** As printed, e.g. "QT-0042" or "QT-0042-R1". */
  number: string;
  seq: number;
  revision: number;
  accountId: string;
  contactId?: string;
  enquiryId?: string;
  ownerId?: string;
  status: QuotationStatus;
  currency: string;
  lines: QuotationLine[];
  subtotalMinor: number;
  /** List value minus offered value, for showing "you saved". */
  discountMinor: number;
  vatRate: number;
  vatMinor: number;
  totalMinor: number;
  /** Largest line discount, 0 to 100. */
  maxDiscountPercent: number;
  /** Local YYYY-MM-DD. */
  validUntil: string;
  paymentTerms: string;
  deliveryTerms: string;
  notes?: string;
  approval?: QuotationApproval;
  pdfFileId?: string;
  sentAt?: string;
  createdByName: string;
  createdAt: string;
  updatedAt: string;
}

export type QuotationCreate = Omit<SalesQuotation, "id" | "tenantId" | "number" | "seq" | "createdAt" | "updatedAt"> & { prefix: string; seq?: number };
export type QuotationPatch = Partial<Pick<SalesQuotation, "status" | "lines" | "subtotalMinor" | "discountMinor" | "vatRate" | "vatMinor" | "totalMinor" | "maxDiscountPercent" | "validUntil" | "paymentTerms" | "deliveryTerms" | "contactId" | "enquiryId">> & { notes?: string | null; approval?: QuotationApproval | null; pdfFileId?: string | null; sentAt?: string | null };

/** Something the assistant prepared and showed to the team member, waiting for their yes. */
export interface SalesDraft {
  id: string;
  tenantId: string;
  memberId: string;
  /** lead: a customer or enquiry to register. decision: a manager tapped Reject or Change and still owes the reason or the figure. */
  kind: "lead" | "decision";
  payload: unknown;
  /** The WhatsApp message that led to the draft. Confirming needs a later, different message. */
  inboundMessageId: string;
  createdAt: string;
}

/** A file kept privately: a visiting card photo or a quotation PDF. */
export interface SalesFile {
  id: string;
  tenantId: string;
  kind: "card" | "quotation";
  mimeType: string;
  filename?: string;
  sizeBytes: number;
  createdAt: string;
}

export interface AccountFilter {
  /** Words in the name, city or tags. */
  q?: string;
  ownerId?: string;
  includeArchived?: boolean;
  limit?: number;
}

export interface EnquiryFilter {
  status?: EnquiryStatus;
  ownerId?: string;
  accountId?: string;
  /** Follow-ups due at or before this time. */
  dueBefore?: string;
  limit?: number;
}

export interface QuotationFilter {
  statuses?: QuotationStatus[];
  ownerId?: string;
  accountId?: string;
  enquiryId?: string;
  limit?: number;
}

/** The facts used to find a customer that is already in the book. */
export interface MatchKeys {
  nameKeys: string[];
  domains: string[];
  trns: string[];
  phones: string[];
  emails: string[];
}

export interface SalesRepository {
  listMembers(tenantId: string, opts?: { includeInactive?: boolean }): Promise<SalesMember[]>;
  getMember(tenantId: string, id: string): Promise<SalesMember | null>;
  findMemberByPhone(tenantId: string, phone: string): Promise<SalesMember | null>;
  findMemberByUser(tenantId: string, userId: string): Promise<SalesMember | null>;
  /** Throws DuplicatePhoneError when the number is already on the team. */
  createMember(tenantId: string, input: SalesMemberInput): Promise<SalesMember>;
  updateMember(tenantId: string, id: string, patch: Partial<SalesMemberInput> & { userId?: string | null; lastDigestOn?: string; lastSummaryOn?: string }): Promise<SalesMember | null>;
  /** False when the person owns customers, enquiries or quotations; switch them off instead. */
  deleteMember(tenantId: string, id: string): Promise<boolean>;

  listAccounts(tenantId: string, filter?: AccountFilter): Promise<SalesAccount[]>;
  getAccount(tenantId: string, id: string): Promise<SalesAccount | null>;
  createAccount(tenantId: string, input: SalesAccountInput & { nameKey: string; createdByName?: string }): Promise<SalesAccount>;
  updateAccount(tenantId: string, id: string, patch: Partial<SalesAccountInput> & { nameKey?: string; lastActivityAt?: string; archivedAt?: string | null }): Promise<SalesAccount | null>;
  /** Customers and people that share an exact name key, domain, tax number, phone or email with the keys. */
  findMatches(tenantId: string, keys: MatchKeys): Promise<{ accounts: SalesAccount[]; contacts: SalesContact[] }>;

  listContacts(tenantId: string, filter?: { accountId?: string; accountIds?: string[] }): Promise<SalesContact[]>;
  getContact(tenantId: string, id: string): Promise<SalesContact | null>;
  createContact(tenantId: string, accountId: string, input: SalesContactInput): Promise<SalesContact>;
  updateContact(tenantId: string, id: string, patch: Partial<SalesContactInput>): Promise<SalesContact | null>;
  deleteContact(tenantId: string, id: string): Promise<boolean>;

  listEnquiries(tenantId: string, filter?: EnquiryFilter): Promise<SalesEnquiry[]>;
  getEnquiry(tenantId: string, id: string): Promise<SalesEnquiry | null>;
  findEnquiryByNumber(tenantId: string, number: number): Promise<SalesEnquiry | null>;
  /** Gives the enquiry the company's next number. */
  createEnquiry(tenantId: string, input: SalesEnquiryInput): Promise<SalesEnquiry>;
  updateEnquiry(tenantId: string, id: string, patch: EnquiryPatch): Promise<SalesEnquiry | null>;

  addActivity(tenantId: string, input: Omit<SalesActivity, "id" | "tenantId" | "at"> & { at?: string }): Promise<SalesActivity>;
  listActivities(tenantId: string, filter: { accountId?: string; enquiryId?: string; since?: string; limit?: number }): Promise<SalesActivity[]>;

  listQuotations(tenantId: string, filter?: QuotationFilter): Promise<SalesQuotation[]>;
  getQuotation(tenantId: string, id: string): Promise<SalesQuotation | null>;
  findQuotationByNumber(tenantId: string, number: string): Promise<SalesQuotation | null>;
  /** Gives a new quotation the next number; a revision passes the `seq` it keeps. */
  createQuotation(tenantId: string, input: QuotationCreate): Promise<SalesQuotation>;
  /**
   * Changes a quotation only while it is in one of `from`. Null when it is not: someone else
   * decided first, so two managers pressing Approve at once settle to one answer.
   */
  moveQuotation(tenantId: string, id: string, from: QuotationStatus[], patch: QuotationPatch): Promise<SalesQuotation | null>;

  saveDraft(tenantId: string, input: Omit<SalesDraft, "id" | "tenantId" | "createdAt">): Promise<SalesDraft>;
  getDraft(tenantId: string, id: string): Promise<SalesDraft | null>;
  /** The newest draft of a kind that a person has open. */
  latestDraft(tenantId: string, memberId: string, kind: SalesDraft["kind"]): Promise<SalesDraft | null>;
  deleteDraft(tenantId: string, id: string): Promise<void>;

  saveFile(tenantId: string, input: { kind: SalesFile["kind"]; mimeType: string; filename?: string; data: Buffer }): Promise<SalesFile>;
  getFile(tenantId: string, id: string): Promise<(SalesFile & { data: Buffer }) | null>;
}

export class DuplicatePhoneError extends Error {
  constructor() {
    super("this number is already on the team");
    this.name = "DuplicatePhoneError";
  }
}

/** A refusal by the sales rules, with a reason a person can read. */
export class SalesError extends Error {
  constructor(
    public readonly code: "not_found" | "invalid" | "conflict" | "forbidden",
    message: string,
  ) {
    super(message);
    this.name = "SalesError";
  }
}

/** Who is acting: a team member on WhatsApp, or a person signed in to the dashboard. */
export interface SalesActor {
  name: string;
  /** "owner" is the company's dashboard owner; the rest are sales roles. */
  role: SalesRole | "owner";
  memberId?: string;
  userId?: string;
}

/** Managers, coordinators and the owner see every customer; an agent sees their own. */
export const seesAll = (actor: SalesActor): boolean => actor.role !== "agent";

/** Digits only, without the "00" some people dial first. A demo number (three zeros) is kept whole. */
export const phoneDigits = (phone: string): string => {
  const d = phone.replace(/\D/g, "");
  return d.startsWith("000") ? d : d.replace(/^00/, "");
};

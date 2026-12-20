/** Client for the Sales Desk screens: the team, customers, enquiries, quotations with approval, settings, import and export. */
import { call } from "./api";

export type SalesRole = "agent" | "manager" | "coordinator";
export interface SalesActor {
  name: string;
  role: SalesRole | "owner";
  memberId?: string;
  userId?: string;
}

export interface ApprovalSettings {
  enabled: boolean;
  discountAbovePercent: number | null;
  totalAboveMinor: number | null;
  belowMinimumPrice: boolean;
  changedTerms: boolean;
  approvers: "managers" | "managers_and_owner";
  allowSelfApproval: boolean;
  reminderHours: number;
  escalateHours: number;
}
export interface SalesSettings {
  stages: string[];
  lostReasons: string[];
  sources: string[];
  leadRule: "first_owner" | "shared";
  leadProtectionDays: number;
  approvals: ApprovalSettings;
  quotation: { prefix: string; validityDays: number; paymentTerms: string; deliveryTerms: string; notes: string; trn: string; email: string; website: string };
  followUpDays: number;
  digestHour: number;
  summaryHour: number;
  workingDays: number[];
  workingHours: { start: number; end: number };
}
/** A change to the settings: any part may be left out. */
export type SalesSettingsPatch = Partial<Omit<SalesSettings, "approvals" | "quotation" | "workingHours">> & { approvals?: Partial<ApprovalSettings>; quotation?: Partial<SalesSettings["quotation"]>; workingHours?: SalesSettings["workingHours"] };

export interface SalesMe {
  actor: SalesActor;
  settings: SalesSettings;
  currency: string;
  vatRate: number;
  timeZone: string;
  /** The discount this person may give without approval: their own limit, else the company's. Null: no limit. */
  discountLimitPercent: number | null;
  can: { manage: boolean; seeAll: boolean };
}

export interface SalesMember {
  id: string;
  name: string;
  phone: string;
  role: SalesRole;
  discountLimitPercent: number | null;
  language?: string;
  isActive: boolean;
  userId?: string;
  loginEmail?: string;
  standInId?: string;
  awayFrom?: string;
  awayTo?: string;
  createdAt: string;
}
export interface SalesMemberInput {
  name: string;
  phone: string;
  role: SalesRole;
  discountLimitPercent?: number | null;
  language?: "en" | "ar" | null;
  isActive?: boolean;
  standInId?: string | null;
  awayFrom?: string | null;
  awayTo?: string | null;
}

export interface SalesAccount {
  id: string;
  name: string;
  domain?: string;
  type: "company" | "individual";
  industry?: string;
  trn?: string;
  address?: string;
  city?: string;
  ownerId?: string;
  ownerName?: string;
  tags: string[];
  notes?: string;
  source?: string;
  lastActivityAt: string;
  archivedAt?: string;
  createdAt: string;
  createdByName?: string;
}
export interface AccountRow extends SalesAccount {
  openEnquiries: number;
  openValueMinor: number;
  contacts: number;
  mainContact?: { name: string; title?: string; phone?: string; email?: string };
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

export interface SalesContact {
  id: string;
  accountId: string;
  name: string;
  title?: string;
  phones: string[];
  email?: string;
  cardFileId?: string;
  notes?: string;
  createdAt: string;
}
export interface SalesContactInput {
  name: string;
  title?: string | null;
  phones?: string[];
  email?: string | null;
  notes?: string | null;
}

export interface SalesEnquiry {
  id: string;
  number: number;
  accountId: string;
  accountName: string;
  contactId?: string;
  contactName?: string;
  title: string;
  project?: string;
  location?: string;
  source?: string;
  stage: string;
  status: "open" | "won" | "lost";
  valueMinor?: number;
  currency: string;
  priority: "low" | "normal" | "high";
  ownerId?: string;
  ownerName?: string;
  nextFollowUpAt?: string;
  followUpNote?: string;
  lostReason?: string;
  details?: string;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
}
export interface EnquiryPatch {
  title?: string;
  project?: string | null;
  location?: string | null;
  details?: string | null;
  source?: string | null;
  stage?: string;
  valueMinor?: number | null;
  priority?: "low" | "normal" | "high";
  ownerId?: string | null;
  contactId?: string | null;
  nextFollowUpAt?: string | null;
  followUpNote?: string | null;
}

export type ActivityKind = "note" | "call" | "visit" | "capture" | "stage" | "follow_up" | "quotation" | "approval" | "import" | "system";
export interface SalesActivity {
  id: string;
  accountId: string;
  enquiryId?: string;
  quotationId?: string;
  kind: ActivityKind;
  text: string;
  actorName: string;
  at: string;
}

export type QuotationStatus = "draft" | "awaiting_approval" | "approved" | "changes_offered" | "rejected" | "sent" | "won" | "lost" | "expired" | "withdrawn";
export interface QuotationLine {
  offeringId?: string;
  description: string;
  unit?: string;
  quantity: number;
  listPriceMinor: number;
  unitPriceMinor: number;
  discountPercent: number;
  minPriceMinor?: number;
  lineTotalMinor: number;
}
export interface QuotationApproval {
  reasons: string[];
  state: "pending" | "approved" | "rejected" | "changes_offered";
  requestedAt: string;
  requestedByName: string;
  decidedAt?: string;
  decidedByName?: string;
  note?: string;
  offeredDiscountPercent?: number;
}
export interface Quotation {
  id: string;
  number: string;
  revision: number;
  accountId: string;
  accountName: string;
  contactId?: string;
  contactName?: string;
  enquiryId?: string;
  enquiryNumber?: number;
  ownerId?: string;
  ownerName?: string;
  status: QuotationStatus;
  currency: string;
  lines: QuotationLine[];
  subtotalMinor: number;
  discountMinor: number;
  vatRate: number;
  vatMinor: number;
  totalMinor: number;
  maxDiscountPercent: number;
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
  /** Whether the person looking may approve or reject it now, and why not. */
  canDecide: boolean;
  decideBlocked?: string;
}
export interface LineInput {
  offeringId?: string;
  description?: string;
  unit?: string;
  quantity: number;
  unitPriceMinor?: number;
  discountPercent?: number;
}
export interface QuotationInput {
  accountId: string;
  contactId?: string;
  enquiryId?: string;
  lines: LineInput[];
  paymentTerms?: string;
  deliveryTerms?: string;
  validityDays?: number;
  notes?: string;
}

export interface Product {
  id: string;
  name: string;
  code?: string;
  unit?: string;
  priceMinor: number;
  minPriceMinor?: number;
  category?: string;
}

export interface Overview {
  currency: string;
  openEnquiries: number;
  openValueMinor: number;
  followUpsDue: number;
  awaitingApproval: number;
  quotationsOut: number;
  wonThisMonth: number;
  wonValueMinor: number;
  lostThisMonth: number;
  byStage: Array<{ stage: string; count: number; valueMinor: number }>;
  teamSize: number;
}

export interface DuplicateMatch {
  accountId: string;
  name: string;
  strength: "same" | "likely";
  reasons: string[];
  ownerName?: string;
  lastActivityAt: string;
  /** "own" and "open" may be added to; "take_over" has been quiet long enough to move; "protected" stays with its owner. */
  claim: "own" | "open" | "take_over" | "protected";
}

export interface LeadInput {
  accountId?: string;
  company?: string;
  website?: string;
  trn?: string;
  city?: string;
  address?: string;
  industry?: string;
  source?: string;
  contact?: { name: string; title?: string; phones?: string[]; email?: string };
  enquiry?: { title: string; project?: string; location?: string; details?: string; valueMinor?: number; followUpAt?: string; followUpNote?: string };
  note?: string;
  allowDuplicate?: boolean;
}

export interface ImportReport {
  rows: number;
  created: number;
  updated: number;
  skipped: Array<{ row: number; reason: string }>;
  dryRun: boolean;
}
export type CustomerRow = Partial<Record<"company" | "contactName" | "title" | "phone" | "phone2" | "email" | "website" | "trn" | "city" | "address" | "industry" | "owner" | "tags" | "notes", string>>;
export type ProductRow = Partial<Record<"code" | "name" | "unit" | "price" | "minPrice" | "category", string>>;

const base = "/merchant/sales";
const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });
const query = (params: Record<string, string | boolean | undefined>): string => {
  const q = Object.entries(params).flatMap(([k, v]) => (v === undefined || v === false || v === "" ? [] : [`${k}=${encodeURIComponent(v === true ? "1" : v)}`]));
  return q.length ? `?${q.join("&")}` : "";
};

export const salesMe = () => call<SalesMe>(`${base}/me`);
export const getOverview = () => call<Overview>(`${base}/overview`);
export const saveSalesSettings = (patch: SalesSettingsPatch) => call<SalesSettings>(`${base}/settings`, json("PATCH", patch));

export const getSalesTeam = () => call<{ team: SalesMember[] }>(`${base}/team`).then((r) => r.team);
export const addMember = (input: SalesMemberInput) => call<SalesMember>(`${base}/team`, json("POST", input));
export const updateMember = (id: string, input: Partial<SalesMemberInput>) => call<SalesMember>(`${base}/team/${id}`, json("PATCH", input));
export const removeMember = (id: string) => call<void>(`${base}/team/${id}`, json("DELETE"));
export const createMemberLogin = (id: string, email: string) => call<{ email: string; temporaryPassword: string }>(`${base}/team/${id}/login`, json("POST", { email }));
export const removeMemberLogin = (id: string) => call<void>(`${base}/team/${id}/login`, json("DELETE"));

export const listAccounts = (filter: { q?: string; mine?: boolean; owner?: string; archived?: boolean } = {}) => call<{ accounts: AccountRow[] }>(`${base}/accounts${query(filter)}`).then((r) => r.accounts);
export const getAccount = (id: string) => call<{ account: SalesAccount; contacts: SalesContact[]; enquiries: SalesEnquiry[]; quotations: Quotation[]; activities: SalesActivity[] }>(`${base}/accounts/${id}`);
export const createAccount = (input: SalesAccountInput & { allowDuplicate?: boolean }) => call<SalesAccount>(`${base}/accounts`, json("POST", input));
export const updateAccount = (id: string, input: Partial<SalesAccountInput> & { archived?: boolean }) => call<SalesAccount>(`${base}/accounts/${id}`, json("PATCH", input));
export const addContact = (accountId: string, input: SalesContactInput) => call<SalesContact>(`${base}/accounts/${accountId}/contacts`, json("POST", input));
export const updateContact = (accountId: string, contactId: string, input: Partial<SalesContactInput>) => call<SalesContact>(`${base}/accounts/${accountId}/contacts/${contactId}`, json("PATCH", input));
export const removeContact = (accountId: string, contactId: string) => call<void>(`${base}/accounts/${accountId}/contacts/${contactId}`, json("DELETE"));
export const findDuplicates = (facts: { company?: string; website?: string; trn?: string; phones?: string[]; email?: string }) => call<{ matches: DuplicateMatch[] }>(`${base}/duplicates`, json("POST", facts)).then((r) => r.matches);
export const captureLead = (input: LeadInput) => call<{ account: SalesAccount; contact?: SalesContact; enquiry?: SalesEnquiry; newAccount: boolean; newContact: boolean; tookOver: boolean }>(`${base}/leads`, json("POST", input));

export const listEnquiries = (filter: { status?: "open" | "won" | "lost"; mine?: boolean; owner?: string; account?: string } = {}) => call<{ enquiries: SalesEnquiry[] }>(`${base}/enquiries${query(filter)}`).then((r) => r.enquiries);
export const getEnquiry = (id: string) => call<{ enquiry: SalesEnquiry; account: SalesAccount | null; contacts: SalesContact[]; activities: SalesActivity[]; quotations: Quotation[] }>(`${base}/enquiries/${id}`);
export const createEnquiry = (input: { accountId: string; contactId?: string; title: string; project?: string; location?: string; details?: string; valueMinor?: number; source?: string; stage?: string; priority?: "low" | "normal" | "high"; ownerId?: string; followUpAt?: string; followUpNote?: string }) => call<SalesEnquiry>(`${base}/enquiries`, json("POST", input));
export const updateEnquiry = (id: string, patch: EnquiryPatch) => call<SalesEnquiry>(`${base}/enquiries/${id}`, json("PATCH", patch));
export const closeEnquiry = (id: string, input: { outcome: "won" | "lost"; reason?: string; valueMinor?: number }) => call<SalesEnquiry>(`${base}/enquiries/${id}/close`, json("POST", input));
export const reopenEnquiry = (id: string) => call<SalesEnquiry>(`${base}/enquiries/${id}/reopen`, json("POST"));
export const addNote = (input: { accountId?: string; enquiryId?: string; kind?: "note" | "call" | "visit"; text: string }) => call<SalesActivity>(`${base}/notes`, json("POST", input));

export const listProducts = () => call<{ products: Product[] }>(`${base}/products`).then((r) => r.products);
export const listQuotations = (filter: { status?: string; mine?: boolean; waiting?: boolean; account?: string; enquiry?: string } = {}) => call<{ quotations: Quotation[] }>(`${base}/quotations${query(filter)}`).then((r) => r.quotations);
export const getQuotation = (id: string) => call<Quotation>(`${base}/quotations/${id}`);
export const draftQuotation = (input: QuotationInput) => call<{ id: string; number: string }>(`${base}/quotations`, json("POST", input));
export const editQuotation = (id: string, input: Partial<Omit<QuotationInput, "accountId" | "enquiryId">>) => call<{ id: string }>(`${base}/quotations/${id}`, json("PATCH", input));
export const submitQuotation = (id: string) => call<{ quotation: { status: QuotationStatus }; reasons: string[]; asked: string[]; notReached: string[] }>(`${base}/quotations/${id}/submit`, json("POST"));
export const decideQuotation = (id: string, input: { decision: "approve" | "reject" | "offer"; note?: string; discountPercent?: number }) => call<{ id: string }>(`${base}/quotations/${id}/decide`, json("POST", input));
export const acceptOffer = (id: string) => call<{ id: string }>(`${base}/quotations/${id}/accept-offer`, json("POST"));
export const sendQuotation = (id: string) => call<{ id: string }>(`${base}/quotations/${id}/send`, json("POST"));
export const reviseQuotation = (id: string) => call<{ id: string; number: string }>(`${base}/quotations/${id}/revise`, json("POST"));
export const closeQuotation = (id: string, input: { outcome: "won" | "lost"; reason?: string }) => call<{ id: string }>(`${base}/quotations/${id}/close`, json("POST", input));
export const withdrawQuotation = (id: string) => call<{ id: string }>(`${base}/quotations/${id}/withdraw`, json("POST"));
export const quotationPdfUrl = (id: string) => `${base}/quotations/${id}/pdf`;
export const fileUrl = (id: string) => `${base}/files/${id}`;

export const importCustomers = (rows: CustomerRow[], dryRun: boolean) => call<ImportReport>(`${base}/import/customers`, json("POST", { rows, dryRun }));
export const importProducts = (rows: ProductRow[], dryRun: boolean) => call<ImportReport>(`${base}/import/products`, json("POST", { rows, dryRun }));
export const exportUrl = (what: "customers" | "enquiries" | "quotations") => `${base}/export/${what}.csv`;

export const ROLE_LABEL: Record<SalesRole | "owner", string> = { agent: "Sales agent", manager: "Sales manager", coordinator: "Coordinator", owner: "Owner" };
export const QUOTATION_LABEL: Record<QuotationStatus, string> = { draft: "Draft", awaiting_approval: "Waiting for approval", approved: "Approved", changes_offered: "Change offered", rejected: "Rejected", sent: "Sent", won: "Won", lost: "Lost", expired: "Expired", withdrawn: "Withdrawn" };
/** Colours of a quotation's state: amber waits on someone, green is good to go, red needs work. */
export const QUOTATION_TONE: Record<QuotationStatus, Tone> = { draft: "slate", awaiting_approval: "amber", approved: "green", changes_offered: "amber", rejected: "red", sent: "blue", won: "green", lost: "red", expired: "slate", withdrawn: "slate" };
export type Tone = "slate" | "amber" | "green" | "red" | "blue";

/** A demo number (three zeros) is shown as it is; a real one with its plus. */
export const shownPhone = (phone: string): string => (phone.startsWith("000") ? phone : `+${phone}`);
/** "12.50" typed by a person, as fils; null when it is not a number. */
export const toMinor = (typed: string): number | null => {
  const n = Number(typed.replace(/,/g, "").trim());
  return typed.trim() !== "" && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};
export const fromMinor = (minor: number | null | undefined): string => (minor === null || minor === undefined ? "" : (minor / 100).toFixed(2).replace(/\.00$/, ""));

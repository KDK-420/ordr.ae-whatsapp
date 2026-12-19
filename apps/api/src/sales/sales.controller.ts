import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, Res, UseGuards } from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { AgentAllowed, AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { hashPassword } from "../auth/password";
import type { AppConfig } from "../config";
import { temporaryPassword } from "../merchant/users.controller";
import type { UserRepository } from "../ports";
import { TOKENS } from "../tokens";
import { verifyFileLink } from "./files";
import { SalesImportService } from "./import.service";
import { QuotationService } from "./quotation.service";
import { SalesService } from "./sales.service";
import { SalesSettingsPatchSchema } from "./settings";
import { type SalesActor, SalesError, seesAll } from "./types";

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) throw new BadRequestException(res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return res.data;
}

/** Turns the desk's refusals into answers the screen can show. */
function rethrow(err: unknown): never {
  if (err instanceof SalesError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "invalid") throw new BadRequestException(err.message);
    if (err.code === "forbidden") throw new ForbiddenException(err.message);
    throw new ConflictException(err.message);
  }
  if (err instanceof z.ZodError) throw new BadRequestException(err.issues.map((i) => `${i.path.join(".") || "settings"}: ${i.message}`).join("; "));
  throw err;
}

/** An agent's login shows only the sales desk; a manager or coordinator works in the back office too. */
const loginRole = (role: "agent" | "manager" | "coordinator"): "agent" | "staff" => (role === "agent" ? "agent" : "staff");

const Str = (max: number) => z.string().trim().max(max);
const Opt = (max: number) => Str(max).nullable().optional();
const Minor = z.number().int().min(0).max(100_000_000_000);
const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const When = z.string().datetime({ offset: true });

export const SalesMemberSchema = z.object({
  name: Str(80).min(2),
  phone: Str(40).min(6),
  role: z.enum(["agent", "manager", "coordinator"]),
  discountLimitPercent: z.number().min(0).max(100).nullable().optional(),
  language: z.enum(["en", "ar"]).nullable().optional(),
  isActive: z.boolean().optional(),
  standInId: z.string().min(1).nullable().optional(),
  awayFrom: DateKey.nullable().optional(),
  awayTo: DateKey.nullable().optional(),
});
export const SalesAccountSchema = z.object({
  name: Str(160).min(2),
  domain: Opt(200),
  type: z.enum(["company", "individual"]).optional(),
  industry: Opt(80),
  trn: Opt(30),
  address: Opt(300),
  city: Opt(80),
  ownerId: z.string().min(1).nullable().optional(),
  tags: z.array(Str(30).min(1)).max(12).optional(),
  notes: Opt(2000),
  source: Opt(40),
});
export const SalesContactSchema = z.object({ name: Str(120).min(1), title: Opt(120), phones: z.array(Str(40)).max(5).optional(), email: Opt(160), notes: Opt(1000) });
export const SalesLeadSchema = z.object({
  accountId: z.string().min(1).optional(),
  company: Str(160).optional(),
  website: Str(200).optional(),
  trn: Str(30).optional(),
  city: Str(80).optional(),
  address: Str(300).optional(),
  industry: Str(80).optional(),
  source: Str(40).optional(),
  contact: z.object({ name: Str(120).min(1), title: Str(120).optional(), phones: z.array(Str(40)).max(5).optional(), email: Str(160).optional() }).optional(),
  enquiry: z.object({ title: Str(160).min(1), project: Str(160).optional(), location: Str(160).optional(), details: Str(1500).optional(), valueMinor: Minor.optional(), followUpAt: When.optional(), followUpNote: Str(200).optional() }).optional(),
  note: Str(1500).optional(),
  allowDuplicate: z.boolean().optional(),
});
export const SalesEnquirySchema = z.object({
  accountId: z.string().min(1),
  contactId: z.string().min(1).optional(),
  title: Str(160).min(1),
  project: Str(160).optional(),
  location: Str(160).optional(),
  details: Str(1500).optional(),
  valueMinor: Minor.optional(),
  source: Str(40).optional(),
  stage: Str(40).optional(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  ownerId: z.string().min(1).optional(),
  followUpAt: When.optional(),
  followUpNote: Str(200).optional(),
});
export const SalesEnquiryPatchSchema = z.object({
  title: Str(160).min(1).optional(),
  project: Opt(160),
  location: Opt(160),
  details: Opt(1500),
  source: Opt(40),
  stage: Str(40).optional(),
  valueMinor: Minor.nullable().optional(),
  priority: z.enum(["low", "normal", "high"]).optional(),
  ownerId: z.string().min(1).nullable().optional(),
  contactId: z.string().min(1).nullable().optional(),
  nextFollowUpAt: When.nullable().optional(),
  followUpNote: Opt(200),
});
const Line = z.object({ offeringId: z.string().min(1).optional(), description: Str(200).optional(), unit: Str(20).optional(), quantity: z.number().positive().max(10_000_000), unitPriceMinor: Minor.optional(), discountPercent: z.number().min(0).max(100).optional() });
export const SalesQuotationSchema = z.object({ accountId: z.string().min(1), contactId: z.string().min(1).optional(), enquiryId: z.string().min(1).optional(), lines: z.array(Line).min(1).max(60), paymentTerms: Str(300).optional(), deliveryTerms: Str(300).optional(), validityDays: z.number().int().min(1).max(365).optional(), notes: Str(1000).optional() });
export const SalesQuotationPatchSchema = SalesQuotationSchema.omit({ accountId: true, enquiryId: true }).partial();
export const SalesDecisionSchema = z.object({ decision: z.enum(["approve", "reject", "offer"]), note: Str(300).optional(), discountPercent: z.number().min(0).max(100).optional() });
export const SalesCloseSchema = z.object({ outcome: z.enum(["won", "lost"]), reason: Str(200).optional(), valueMinor: Minor.optional() });
export const SalesNoteSchema = z.object({ accountId: z.string().min(1).optional(), enquiryId: z.string().min(1).optional(), kind: z.enum(["note", "call", "visit"]).optional(), text: Str(2000).min(1) });
const Cell = z.union([z.string().max(500), z.number()]).optional();
const cellText = Cell.transform((v) => (v === undefined ? undefined : String(v)));
export const SalesCustomerImportSchema = z.object({
  dryRun: z.boolean().optional(),
  rows: z.array(z.object({ company: cellText, contactName: cellText, title: cellText, phone: cellText, phone2: cellText, email: cellText, website: cellText, trn: cellText, city: cellText, address: cellText, industry: cellText, owner: cellText, tags: cellText, notes: cellText })).max(5000),
});
export const SalesProductImportSchema = z.object({ dryRun: z.boolean().optional(), rows: z.array(z.object({ code: cellText, name: cellText, unit: cellText, price: Cell, minPrice: Cell, category: cellText })).max(5000) });
const QUOTATION_STATUSES = ["draft", "awaiting_approval", "approved", "changes_offered", "rejected", "sent", "won", "lost", "expired", "withdrawn"] as const;

const flag = (v: string | undefined): boolean => v === "1" || v === "true";

/**
 * The office side of the Sales Desk: the team, customers, enquiries, quotations with their
 * approval, the settings, and import and export. Only for business types with the "sales"
 * module; every call is scoped to the signed-in user's company.
 */
@Controller("merchant/sales")
@UseGuards(AuthGuard)
@AgentAllowed()
export class SalesController {
  constructor(
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(QuotationService) private readonly quotations: QuotationService,
    @Inject(SalesImportService) private readonly io: SalesImportService,
    @Inject(TOKENS.UserRepository) private readonly users: UserRepository,
  ) {}

  private actor(user: AuthUser): Promise<SalesActor> {
    return this.sales.actorForUser(user).catch(rethrow);
  }

  /** Changing the team is the owner's; a sales manager may too. */
  private async manages(user: AuthUser): Promise<SalesActor> {
    const actor = await this.actor(user);
    if (actor.role !== "owner" && actor.role !== "manager") throw new ForbiddenException("only the owner or a sales manager can change this");
    return actor;
  }

  /** Who is signed in as far as the desk is concerned, and what the screens need to draw themselves. */
  @Get("me")
  async me(@CurrentUser() user: AuthUser) {
    const [scope, actor] = await Promise.all([this.sales.scope(user.tenantId).catch(rethrow), this.actor(user)]);
    // The discount this person may give without approval: their own limit when they have one, else the company's. Null: no limit.
    const member = actor.memberId ? (await this.sales.listTeam(user.tenantId)).find((m) => m.id === actor.memberId) : undefined;
    const discountLimitPercent = member?.discountLimitPercent ?? scope.settings.approvals.discountAbovePercent;
    return { actor, settings: scope.settings, currency: scope.currency, vatRate: scope.vatRate, timeZone: scope.timeZone, discountLimitPercent, can: { manage: actor.role === "owner" || actor.role === "manager", seeAll: seesAll(actor) } };
  }

  @Get("overview")
  async overview(@CurrentUser() user: AuthUser) {
    return this.sales.overview(user.tenantId, await this.actor(user)).catch(rethrow);
  }

  @Patch("settings")
  async saveSettings(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.manages(user);
    return this.sales.saveSettings(user.tenantId, parse(SalesSettingsPatchSchema, body)).catch(rethrow);
  }

  // ----- team -----

  @Get("team")
  async team(@CurrentUser() user: AuthUser) {
    await this.sales.scope(user.tenantId).catch(rethrow);
    const [team, users] = await Promise.all([this.sales.listTeam(user.tenantId), this.users.listByTenant(user.tenantId)]);
    const emails = new Map(users.filter((u) => u.isActive).map((u) => [u.id, u.email]));
    return { team: team.map((m) => ({ ...m, loginEmail: m.userId ? emails.get(m.userId) : undefined })) };
  }

  @Post("team")
  @HttpCode(201)
  async addMember(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.manages(user);
    return this.sales.saveMember(user.tenantId, null, parse(SalesMemberSchema, body)).catch(rethrow);
  }

  @Patch("team/:id")
  async updateMember(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.manages(user);
    const saved = await this.sales.saveMember(user.tenantId, id, parse(SalesMemberSchema.partial(), body)).catch(rethrow);
    // The login follows the role: an agent promoted to manager gets the back office, a manager made an agent loses it.
    if (saved.userId) await this.users.update(saved.userId, { role: loginRole(saved.role) });
    return saved;
  }

  @Delete("team/:id")
  @HttpCode(204)
  async removeMember(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.manages(user);
    await this.sales.removeMember(user.tenantId, id).catch(rethrow);
  }

  /** Gives a team member a dashboard login tied to their sales role. The temporary password is shown once. */
  @Post("team/:id/login")
  @HttpCode(201)
  async createLogin(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    if (user.role !== "owner") throw new ForbiddenException("only the owner can create logins");
    const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email().max(200) }), body);
    const person = await this.sales.repo.getMember(user.tenantId, id);
    if (!person) throw new NotFoundException("team member not found");
    if (person.userId) throw new ConflictException("this person already has a login");
    if (await this.users.findByEmail(email)) throw new ConflictException("an account with this email already exists");
    const password = temporaryPassword();
    const created = await this.users.create({ tenantId: user.tenantId, email, name: person.name, role: loginRole(person.role), passwordHash: hashPassword(password) });
    await this.sales.repo.updateMember(user.tenantId, id, { userId: created.id });
    return { email: created.email, temporaryPassword: password };
  }

  @Delete("team/:id/login")
  @HttpCode(204)
  async removeLogin(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    if (user.role !== "owner") throw new ForbiddenException("only the owner can remove logins");
    const person = await this.sales.repo.getMember(user.tenantId, id);
    if (!person?.userId) return;
    await this.users.update(person.userId, { isActive: false });
    await this.sales.repo.updateMember(user.tenantId, id, { userId: null });
  }

  // ----- customers -----

  @Get("accounts")
  async accounts(@CurrentUser() user: AuthUser, @Query("q") q?: string, @Query("mine") mine?: string, @Query("owner") owner?: string, @Query("archived") archived?: string) {
    return { accounts: await this.sales.listAccounts(user.tenantId, await this.actor(user), { q: q?.slice(0, 100), mine: flag(mine), ownerId: owner || undefined, includeArchived: flag(archived) }).catch(rethrow) };
  }

  @Post("accounts")
  @HttpCode(201)
  async createAccount(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.sales.createAccount(user.tenantId, await this.actor(user), parse(SalesAccountSchema.extend({ allowDuplicate: z.boolean().optional() }), body)).catch(rethrow);
  }

  @Get("accounts/:id")
  async account(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.sales.accountView(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  @Patch("accounts/:id")
  async updateAccount(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.sales.updateAccount(user.tenantId, await this.actor(user), id, parse(SalesAccountSchema.partial().extend({ archived: z.boolean().optional() }), body)).catch(rethrow);
  }

  @Post("accounts/:id/contacts")
  @HttpCode(201)
  async addContact(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.sales.saveContact(user.tenantId, await this.actor(user), id, null, parse(SalesContactSchema, body)).catch(rethrow);
  }

  @Patch("accounts/:id/contacts/:contactId")
  async updateContact(@CurrentUser() user: AuthUser, @Param("id") id: string, @Param("contactId") contactId: string, @Body() body: unknown) {
    return this.sales.saveContact(user.tenantId, await this.actor(user), id, contactId, parse(SalesContactSchema.partial(), body)).catch(rethrow);
  }

  @Delete("accounts/:id/contacts/:contactId")
  @HttpCode(204)
  async removeContact(@CurrentUser() user: AuthUser, @Param("id") id: string, @Param("contactId") contactId: string) {
    await this.sales.removeContact(user.tenantId, await this.actor(user), id, contactId).catch(rethrow);
  }

  /** Whether a company or person is already in the book: what the "new customer" form shows while typing. */
  @Post("duplicates")
  @HttpCode(200)
  async duplicates(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const facts = parse(z.object({ company: Str(160).optional(), website: Str(200).optional(), trn: Str(30).optional(), phones: z.array(Str(40)).max(5).optional(), email: Str(160).optional() }), body);
    const [scope, actor] = await Promise.all([this.sales.scope(user.tenantId).catch(rethrow), this.actor(user)]);
    const [matches, team] = await Promise.all([this.sales.duplicates(user.tenantId, facts), this.sales.listTeam(user.tenantId)]);
    const names = new Map(team.map((m) => [m.id, m.name]));
    // Someone else's customer shows that it exists and whose it is, not who the people there are.
    return { matches: matches.slice(0, 8).map((m) => ({ accountId: m.account.id, name: m.account.name, strength: m.strength, reasons: this.sales.canSeeAccount(actor, m.account, scope.settings) ? m.reasons : m.reasons.map((r) => r.replace(/ \(.*\)$/, "")), ownerName: m.account.ownerId ? names.get(m.account.ownerId) : undefined, lastActivityAt: m.account.lastActivityAt, claim: this.sales.leadClaim(actor, m.account, scope.settings) })) };
  }

  @Post("leads")
  @HttpCode(201)
  async lead(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.sales.captureLead(user.tenantId, await this.actor(user), parse(SalesLeadSchema, body)).catch(rethrow);
  }

  // ----- enquiries -----

  @Get("enquiries")
  async enquiries(@CurrentUser() user: AuthUser, @Query("status") status?: string, @Query("mine") mine?: string, @Query("owner") owner?: string, @Query("account") account?: string) {
    const wanted = status === "open" || status === "won" || status === "lost" ? status : undefined;
    return { enquiries: await this.sales.listEnquiries(user.tenantId, await this.actor(user), { status: wanted, mine: flag(mine), ownerId: owner || undefined, accountId: account || undefined }).catch(rethrow) };
  }

  @Get("follow-ups")
  async followUps(@CurrentUser() user: AuthUser, @Query("days") days?: string, @Query("mine") mine?: string) {
    return { enquiries: await this.sales.followUps(user.tenantId, await this.actor(user), { days: Math.min(60, Math.max(0, Number(days) || 0)), mine: flag(mine) }).catch(rethrow) };
  }

  @Post("enquiries")
  @HttpCode(201)
  async createEnquiry(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.sales.createEnquiry(user.tenantId, await this.actor(user), parse(SalesEnquirySchema, body)).catch(rethrow);
  }

  @Get("enquiries/:id")
  async enquiry(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.sales.enquiryView(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  @Patch("enquiries/:id")
  async updateEnquiry(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.sales.updateEnquiry(user.tenantId, await this.actor(user), id, parse(SalesEnquiryPatchSchema, body)).catch(rethrow);
  }

  @Post("enquiries/:id/close")
  @HttpCode(200)
  async closeEnquiry(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.sales.closeEnquiry(user.tenantId, await this.actor(user), id, parse(SalesCloseSchema, body)).catch(rethrow);
  }

  @Post("enquiries/:id/reopen")
  @HttpCode(200)
  async reopenEnquiry(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.sales.reopenEnquiry(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  @Post("notes")
  @HttpCode(201)
  async note(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.sales.addNote(user.tenantId, await this.actor(user), parse(SalesNoteSchema, body)).catch(rethrow);
  }

  // ----- quotations -----

  @Get("products")
  async products(@CurrentUser() user: AuthUser) {
    return { products: await this.io.priceList(user.tenantId, await this.actor(user)).catch(rethrow) };
  }

  @Get("quotations")
  async listQuotations(@CurrentUser() user: AuthUser, @Query("status") status?: string, @Query("mine") mine?: string, @Query("waiting") waiting?: string, @Query("account") account?: string, @Query("enquiry") enquiry?: string) {
    const statuses = (status ?? "").split(",").filter((s): s is (typeof QUOTATION_STATUSES)[number] => (QUOTATION_STATUSES as readonly string[]).includes(s));
    return { quotations: await this.quotations.list(user.tenantId, await this.actor(user), { statuses: statuses.length ? statuses : undefined, mine: flag(mine), waitingForMe: flag(waiting), accountId: account || undefined, enquiryId: enquiry || undefined }).catch(rethrow) };
  }

  @Post("quotations")
  @HttpCode(201)
  async draftQuotation(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    return this.quotations.draft(user.tenantId, await this.actor(user), parse(SalesQuotationSchema, body)).catch(rethrow);
  }

  @Get("quotations/:id")
  async quotation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.quotations.view(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  @Patch("quotations/:id")
  async editQuotation(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.quotations.edit(user.tenantId, await this.actor(user), id, parse(SalesQuotationPatchSchema, body)).catch(rethrow);
  }

  @Post("quotations/:id/submit")
  @HttpCode(200)
  async submitQuotation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.quotations.submit(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  @Post("quotations/:id/decide")
  @HttpCode(200)
  async decideQuotation(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.quotations.decide(user.tenantId, await this.actor(user), id, parse(SalesDecisionSchema, body)).catch(rethrow);
  }

  @Post("quotations/:id/accept-offer")
  @HttpCode(200)
  async acceptOffer(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.quotations.acceptOffer(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  @Post("quotations/:id/send")
  @HttpCode(200)
  async sendQuotation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return (await this.quotations.send(user.tenantId, await this.actor(user), id).catch(rethrow)).quotation;
  }

  @Post("quotations/:id/revise")
  @HttpCode(201)
  async reviseQuotation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.quotations.revise(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  @Post("quotations/:id/close")
  @HttpCode(200)
  async closeQuotation(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.quotations.close(user.tenantId, await this.actor(user), id, parse(SalesCloseSchema.omit({ valueMinor: true }), body)).catch(rethrow);
  }

  @Post("quotations/:id/withdraw")
  @HttpCode(200)
  async withdrawQuotation(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    return this.quotations.withdraw(user.tenantId, await this.actor(user), id).catch(rethrow);
  }

  /** The PDF as it stands; stamped DRAFT until the quotation is approved. */
  @Get("quotations/:id/pdf")
  async quotationPdf(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res() res: Response) {
    const pdf = await this.quotations.pdf(user.tenantId, await this.actor(user), id).catch(rethrow);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${pdf.draft ? pdf.filename.replace(/\.pdf$/, "-draft.pdf") : pdf.filename}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.send(pdf.data);
  }

  /** A visiting card photo or a stored PDF, for signed-in users of the company only. */
  @Get("files/:id")
  async file(@CurrentUser() user: AuthUser, @Param("id") id: string, @Res() res: Response) {
    await this.sales.scope(user.tenantId).catch(rethrow);
    const file = await this.sales.repo.getFile(user.tenantId, id);
    if (!file) throw new NotFoundException("file not found");
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file.data);
  }

  // ----- import and export -----

  @Post("import/customers")
  @HttpCode(200)
  async importCustomers(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { rows, dryRun } = parse(SalesCustomerImportSchema, body);
    return this.io.customers(user.tenantId, await this.actor(user), rows, { dryRun }).catch(rethrow);
  }

  @Post("import/products")
  @HttpCode(200)
  async importProducts(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    const { rows, dryRun } = parse(SalesProductImportSchema, body);
    return this.io.products(user.tenantId, await this.actor(user), rows, { dryRun }).catch(rethrow);
  }

  @Get("export/:what")
  async export(@CurrentUser() user: AuthUser, @Param("what") what: string, @Res() res: Response) {
    const actor = await this.actor(user);
    const name = what.replace(/\.csv$/, "");
    const body = name === "customers" ? await this.io.exportCustomers(user.tenantId, actor).catch(rethrow) : name === "enquiries" ? await this.io.exportEnquiries(user.tenantId, actor).catch(rethrow) : name === "quotations" ? await this.io.exportQuotations(user.tenantId, actor).catch(rethrow) : null;
    if (body === null) throw new NotFoundException("nothing to export under that name");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${name}.csv"`);
    res.setHeader("Cache-Control", "private, no-store");
    // The byte order mark makes Excel read Arabic names correctly.
    res.send(`\uFEFF${body}`);
  }
}

/**
 * A private file through a short-lived signed link, so WhatsApp can fetch a quotation PDF to
 * deliver it. No login: the signature names the company and the file and expires in minutes.
 */
@Controller("v1/sales/files")
export class SalesFileLinkController {
  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(SalesService) private readonly sales: SalesService,
  ) {}

  @Get(":id")
  async serve(@Param("id") id: string, @Query("t") tenantId: string | undefined, @Query("exp") exp: string | undefined, @Query("sig") sig: string | undefined, @Res() res: Response) {
    const secret = this.config.AUTH_SECRET ?? this.config.META_APP_SECRET;
    if (!tenantId || !exp || !sig || !verifyFileLink(secret, tenantId, id, exp, sig, new Date())) throw new NotFoundException("file not found");
    const file = await this.sales.repo.getFile(tenantId, id);
    if (!file) throw new NotFoundException("file not found");
    res.setHeader("Content-Type", file.mimeType);
    if (file.filename) res.setHeader("Content-Disposition", `inline; filename="${file.filename.replace(/[^\w.-]/g, "_")}"`);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.send(file.data);
  }
}

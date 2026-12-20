import { localDateKey, localized, zonedToUtc } from "@ordr/domain";
import { z } from "zod";
import type { CatalogRepository } from "../ports";
import type { AccountMatch } from "./matching";
import { label, type LineRequest, type QuotationService } from "./quotation.service";
import { approvalReasons } from "./quote";
import type { EnquiryView, LeadInput, SalesScope, SalesService } from "./sales.service";
import { type SalesActor, type SalesEnquiry, SalesError, type SalesMember, type SalesQuotation, seesAll } from "./types";

/**
 * What the back-office assistant can do, as plain functions. Each tool is bound to one company
 * and one team member when it is built, so nothing the assistant is told can make it act for
 * another company or another person. The model sees names and descriptions; the rules live in
 * the services the tools call.
 */
export interface SalesTool {
  name: string;
  description: string;
  schema: z.ZodType;
  run(args: unknown): Promise<string>;
}

export interface SalesToolContext {
  scope: SalesScope;
  member: SalesMember;
  actor: SalesActor;
  /** The WhatsApp message being answered. */
  inboundMessageId: string;
  /** The stored photo that came with this message, when there was one. */
  cardFileId?: string;
  /** Files to send after the reply. */
  files: Array<{ id: string; filename: string; caption?: string }>;
  /** Quotations drafted or changed while answering this message: they cannot also be submitted in it. */
  touched: Set<string>;
}

export interface SalesToolDeps {
  sales: SalesService;
  quotations: QuotationService;
  catalog: CatalogRepository;
}

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
const MONEY = z.number().min(0).max(1_000_000_000).describe("Amount in the company's currency, e.g. 18.5 (not fils)");
const minor = (amount: number): number => Math.round(amount * 100);

function tool<S extends z.ZodType>(name: string, description: string, schema: S, run: (args: z.infer<S>) => Promise<string>): SalesTool {
  return {
    name,
    description,
    schema,
    run: async (args: unknown) => {
      try {
        return await run(schema.parse(args));
      } catch (err) {
        if (err instanceof SalesError) return `Not possible: ${err.message}`;
        if (err instanceof z.ZodError) return `Invalid input: ${err.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}`;
        throw err;
      }
    },
  };
}

export function salesTools(ctx: SalesToolContext, deps: SalesToolDeps): SalesTool[] {
  const { sales, quotations, catalog } = deps;
  const tenantId = ctx.scope.tenant.id;
  const { actor, scope } = ctx;
  const money = (m: number) => sales.money(scope, m);
  const day = (iso: string | undefined) => (iso ? localDateKey(new Date(iso), scope.timeZone) : "");
  const at9 = (date: string) => zonedToUtc(date, "09:00", scope.timeZone).toISOString();

  const enquiryByNumber = async (number: number): Promise<SalesEnquiry> => {
    const e = await sales.repo.findEnquiryByNumber(tenantId, number);
    if (!e) throw new SalesError("not_found", `no enquiry #${number}`);
    return sales.requireEnquiry(tenantId, actor, e.id);
  };
  const enquiryLine = (e: EnquiryView) => `#${e.number} ${e.accountName}: ${e.title} [${e.status === "open" ? e.stage : e.status}]${e.valueMinor ? ` ${money(e.valueMinor)}` : ""}${e.nextFollowUpAt ? `, follow-up ${day(e.nextFollowUpAt)}${e.followUpNote ? ` (${e.followUpNote})` : ""}` : ""}${e.ownerName && e.ownerId !== actor.memberId ? `, with ${e.ownerName}` : ""}`;
  const quotationLine = (q: SalesQuotation & { accountName?: string }) => `${q.number}${q.accountName ? ` ${q.accountName}` : ""}: ${money(q.totalMinor)} with VAT, ${label(q.status)}${q.status === "sent" ? `, valid until ${q.validUntil}` : ""}`;
  const quotationText = (q: SalesQuotation, accountName?: string): string =>
    [
      `${q.number}${accountName ? ` for ${accountName}` : ""} (${label(q.status)})`,
      ...q.lines.map((l, i) => `${i + 1}. ${l.description}: ${l.quantity}${l.unit ? ` ${l.unit}` : ""} × ${money(l.unitPriceMinor)} = ${money(l.lineTotalMinor)}${l.discountPercent > 0 ? ` (${l.discountPercent}% off list ${money(l.listPriceMinor)})` : ""}`),
      `Subtotal ${money(q.subtotalMinor)}, VAT ${money(q.vatMinor)}, total ${money(q.totalMinor)}`,
      `Payment: ${q.paymentTerms}. Delivery: ${q.deliveryTerms}. Valid until ${q.validUntil}.`,
      q.approval ? `Approval: ${q.approval.state}${q.approval.decidedByName ? ` by ${q.approval.decidedByName}` : ""}${q.approval.note ? ` ("${q.approval.note}")` : ""}${q.approval.offeredDiscountPercent !== undefined ? `, offered up to ${q.approval.offeredDiscountPercent}% discount` : ""}. Asked because: ${q.approval.reasons.join("; ")}` : "",
    ]
      .filter(Boolean)
      .join("\n");

  /** A match as the team member may see it: someone else's customer shows only that it exists and whose it is. */
  const matchLine = async (m: AccountMatch): Promise<string> => {
    const owner = m.account.ownerId ? await sales.repo.getMember(tenantId, m.account.ownerId) : null;
    const visible = sales.canSeeAccount(actor, m.account, scope.settings);
    const claim = sales.leadClaim(actor, m.account, scope.settings);
    const whose = !owner ? "not assigned to anyone" : owner.id === actor.memberId ? "yours" : `with ${owner.name}`;
    const rule = claim === "protected" ? " It stays with them: do not register it again; suggest asking the manager." : claim === "take_over" ? " It has been quiet long enough that this person may take it over." : "";
    const people = visible ? m.contacts.map((c) => `${c.name}${c.title ? ` (${c.title})` : ""}`).join(", ") : "";
    return `- ${m.strength === "same" ? "SAME" : "POSSIBLY THE SAME"}: ${m.account.name} (customer_id ${m.account.id}), ${whose}, last activity ${day(m.account.lastActivityAt)}. Matched on: ${(visible ? m.reasons : m.reasons.map((r) => r.replace(/ \(.*\)$/, ""))).join("; ")}.${people ? ` People there: ${people}.` : ""}${rule}`;
  };

  const leadSchema = z.object({
    existing_customer_id: z.string().optional().describe("Set when this lead belongs to a customer already in the book (from check_customer)."),
    company: z.string().max(160).optional(),
    website: z.string().max(200).optional(),
    trn: z.string().max(30).optional().describe("Tax registration number, if printed on the card"),
    city: z.string().max(80).optional(),
    address: z.string().max(300).optional(),
    industry: z.string().max(80).optional(),
    source: z.string().max(40).optional().describe(`How the lead came in. One of: ${scope.settings.sources.join(", ")}`),
    contact_name: z.string().max(120).optional(),
    contact_title: z.string().max(120).optional(),
    phones: z.array(z.string().max(30)).max(5).optional(),
    email: z.string().max(160).optional(),
    enquiry_title: z.string().max(160).optional().describe("What they want, in a few words, e.g. '400 bags tile adhesive for Marina tower'. Leave out when it is only a contact with no request yet."),
    project: z.string().max(160).optional(),
    location: z.string().max(160).optional(),
    details: z.string().max(1500).optional().describe("Quantities, products and anything else said about the request"),
    value: MONEY.optional().describe("Expected value before VAT, when the team member gave one"),
    follow_up_date: DATE.optional(),
    follow_up_note: z.string().max(200).optional(),
    note: z.string().max(1500).optional(),
  });
  const toLead = (a: z.infer<typeof leadSchema>, withCard: boolean): LeadInput => ({
    accountId: a.existing_customer_id,
    company: a.company,
    website: a.website,
    trn: a.trn,
    city: a.city,
    address: a.address,
    industry: a.industry,
    source: a.source,
    contact: a.contact_name ? { name: a.contact_name, title: a.contact_title, phones: a.phones, email: a.email } : undefined,
    cardFileId: withCard ? ctx.cardFileId : undefined,
    enquiry: a.enquiry_title ? { title: a.enquiry_title, project: a.project, location: a.location, details: a.details, valueMinor: a.value !== undefined ? minor(a.value) : undefined, followUpAt: a.follow_up_date ? at9(a.follow_up_date) : undefined, followUpNote: a.follow_up_note } : undefined,
    note: a.note,
  });

  const lineSchema = z.object({
    product_id: z.string().optional().describe("From find_products. Leave out only for something that is not on the price list."),
    description: z.string().max(200).optional(),
    unit: z.string().max(20).optional(),
    quantity: z.number().positive().max(10_000_000),
    unit_price: MONEY.optional().describe("Price offered per unit before VAT. Leave out to use the list price."),
    discount_percent: z.number().min(0).max(100).optional().describe("Or a discount off the list price"),
  });
  const toLines = (lines: Array<z.infer<typeof lineSchema>>): LineRequest[] => lines.map((l) => ({ offeringId: l.product_id, description: l.description, unit: l.unit, quantity: l.quantity, unitPriceMinor: l.unit_price !== undefined ? minor(l.unit_price) : undefined, discountPercent: l.discount_percent }));
  const wouldNeed = async (q: SalesQuotation): Promise<string> => {
    const reasons = approvalReasons(q, scope.settings, ctx.member.discountLimitPercent, money);
    return reasons.length ? `If submitted it will go to a manager because: ${reasons.join("; ")}.` : "It is within the rules: once submitted it can be sent without a manager.";
  };

  const tools: SalesTool[] = [
    tool(
      "check_customer",
      "Looks in the customer book for a company or person before anything is registered. Always call this first for a visiting card, a shared contact or a new lead. Give every fact you have.",
      z.object({ company: z.string().max(160).optional(), website: z.string().max(200).optional(), trn: z.string().max(30).optional(), phones: z.array(z.string().max(30)).max(5).optional(), email: z.string().max(160).optional() }),
      async (a) => {
        const matches = await sales.duplicates(tenantId, { company: a.company, website: a.website, trn: a.trn, phones: a.phones, email: a.email });
        if (matches.length === 0) return "Not in the book: this is a new customer.";
        return [`Found ${matches.length} in the book:`, ...(await Promise.all(matches.slice(0, 5).map(matchLine))), "Tell the team member what was found and whose it is before registering anything."].join("\n");
      },
    ),
    tool(
      "propose_lead",
      "Prepares a lead for the team member to confirm: a new customer, or a new person or enquiry at an existing one. Nothing is saved yet. Show them a short summary of what you read and ask for a yes; call confirm_lead only after their next message agrees.",
      leadSchema,
      async (a) => {
        if (!a.existing_customer_id && !a.company && !a.contact_name) throw new SalesError("invalid", "a lead needs a company name or a person's name");
        const matches = a.existing_customer_id ? [] : await sales.duplicates(tenantId, { company: a.company, website: a.website, trn: a.trn, phones: a.phones, email: a.email });
        const draft = await sales.repo.saveDraft(tenantId, { memberId: ctx.member.id, kind: "lead", payload: { ...a, cardFileId: ctx.cardFileId }, inboundMessageId: ctx.inboundMessageId });
        const found = matches.length ? ["Already in the book:", ...(await Promise.all(matches.slice(0, 5).map(matchLine))), "If it is one of these, say so and, when the team member agrees, confirm with existing_customer_id set to it. A SAME match cannot be registered as a new customer."] : ["Not in the book yet."];
        return [`Draft saved (draft_id ${draft.id}). Not registered yet.`, ...found, "Show the summary and ask the team member to confirm or correct it."].join("\n");
      },
    ),
    tool(
      "confirm_lead",
      "Registers a lead prepared with propose_lead, after the team member agreed in a later message. To attach it to an existing customer, pass existing_customer_id.",
      z.object({ draft_id: z.string(), existing_customer_id: z.string().optional() }),
      async (a) => {
        const draft = await sales.repo.getDraft(tenantId, a.draft_id);
        if (!draft || draft.memberId !== ctx.member.id || draft.kind !== "lead") throw new SalesError("not_found", "that draft is gone; prepare it again with propose_lead");
        if (draft.inboundMessageId === ctx.inboundMessageId) throw new SalesError("conflict", "the team member has not seen this draft yet. Show them the summary and wait for their answer.");
        const payload = leadSchema.extend({ cardFileId: z.string().optional() }).parse(draft.payload);
        const lead = toLead({ ...payload, existing_customer_id: a.existing_customer_id ?? payload.existing_customer_id }, false);
        const result = await sales.captureLead(tenantId, actor, { ...lead, cardFileId: payload.cardFileId });
        await sales.repo.deleteDraft(tenantId, draft.id);
        return [
          result.newAccount ? `Registered new customer ${result.account.name} (customer_id ${result.account.id}).` : result.tookOver ? `${result.account.name} had been quiet and is now with ${actor.name} (customer_id ${result.account.id}).` : `Added to ${result.account.name} (customer_id ${result.account.id}).`,
          result.contact ? `${result.newContact ? "Contact saved" : "Contact already known"}: ${result.contact.name}.` : "",
          result.enquiry ? `Enquiry #${result.enquiry.number} opened: ${result.enquiry.title}. Follow-up ${day(result.enquiry.nextFollowUpAt)}.` : "No enquiry opened.",
        ]
          .filter(Boolean)
          .join(" ");
      },
    ),
    tool(
      "find_customers",
      "Searches the customer book by words in the name, city or tags. Agents see their own customers and unassigned ones.",
      z.object({ query: z.string().max(100).optional(), mine_only: z.boolean().optional() }),
      async (a) => {
        const rows = await sales.listAccounts(tenantId, actor, { q: a.query, mine: a.mine_only });
        if (rows.length === 0) return "No customers found.";
        return [`${rows.length} customer(s)${rows.length > 15 ? ", first 15" : ""}:`, ...rows.slice(0, 15).map((r) => `- ${r.name} (customer_id ${r.id})${r.city ? `, ${r.city}` : ""}${r.ownerName ? `, with ${r.ownerName}` : ", unassigned"}, ${r.openEnquiries} open enquiry(ies), last activity ${day(r.lastActivityAt)}`)].join("\n");
      },
    ),
    tool("customer_details", "Everything about one customer: the people there, enquiries, quotations and recent history.", z.object({ customer_id: z.string() }), async (a) => {
      const v = await sales.accountView(tenantId, actor, a.customer_id);
      return [
        `${v.account.name}${v.account.city ? `, ${v.account.city}` : ""}${v.account.ownerName ? ` (with ${v.account.ownerName})` : " (unassigned)"}${v.account.trn ? `, TRN ${v.account.trn}` : ""}${v.account.domain ? `, ${v.account.domain}` : ""}`,
        v.contacts.length ? `People: ${v.contacts.map((c) => `${c.name}${c.title ? ` (${c.title})` : ""}${c.phones[0] ? ` +${c.phones[0]}` : ""}${c.email ? ` ${c.email}` : ""} [contact_id ${c.id}]`).join("; ")}` : "No people saved.",
        v.enquiries.length ? `Enquiries:\n${v.enquiries.slice(0, 10).map((e) => `- #${e.number} ${e.title} [${e.status === "open" ? e.stage : e.status}]${e.valueMinor ? ` ${money(e.valueMinor)}` : ""}`).join("\n")}` : "No enquiries.",
        v.quotations.length ? `Quotations:\n${v.quotations.slice(0, 10).map((q) => `- ${quotationLine(q)}`).join("\n")}` : "No quotations.",
        v.activities.length ? `Recent history:\n${v.activities.slice(0, 8).map((x) => `- ${day(x.at)} ${x.actorName}: ${x.text}`).join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
    }),
    tool(
      "list_enquiries",
      "Lists enquiries. By default the team member's own open ones; managers and the office can ask for everyone's.",
      z.object({ status: z.enum(["open", "won", "lost"]).optional(), everyone: z.boolean().optional(), customer_id: z.string().optional() }),
      async (a) => {
        const rows = await sales.listEnquiries(tenantId, actor, { status: a.status ?? "open", mine: !(a.everyone && seesAll(actor)) && !a.customer_id, accountId: a.customer_id });
        if (rows.length === 0) return "No enquiries.";
        return [`${rows.length} enquiry(ies)${rows.length > 20 ? ", first 20" : ""}:`, ...rows.slice(0, 20).map((e) => `- ${enquiryLine(e)}`)].join("\n");
      },
    ),
    tool("follow_ups", "Open enquiries whose follow-up is due today or earlier (or within the next days given).", z.object({ within_days: z.number().int().min(0).max(30).optional(), everyone: z.boolean().optional() }), async (a) => {
      const rows = await sales.followUps(tenantId, actor, { days: a.within_days ?? 0, mine: !(a.everyone && seesAll(actor)) });
      if (rows.length === 0) return "Nothing is due.";
      return [`${rows.length} follow-up(s) due:`, ...rows.slice(0, 20).map((e) => `- ${enquiryLine(e)}`)].join("\n");
    }),
    tool(
      "update_enquiry",
      `Changes an enquiry: its stage (${scope.settings.stages.join(", ")}), value, follow-up date or wording. Use close_enquiry for won or lost.`,
      z.object({ enquiry_number: z.number().int().positive(), stage: z.string().max(40).optional(), value: MONEY.optional(), follow_up_date: DATE.optional(), follow_up_note: z.string().max(200).optional(), title: z.string().max(160).optional(), project: z.string().max(160).optional(), location: z.string().max(160).optional(), details: z.string().max(1500).optional() }),
      async (a) => {
        const e = await enquiryByNumber(a.enquiry_number);
        const updated = await sales.updateEnquiry(tenantId, actor, e.id, { stage: a.stage, valueMinor: a.value !== undefined ? minor(a.value) : undefined, nextFollowUpAt: a.follow_up_date ? at9(a.follow_up_date) : undefined, followUpNote: a.follow_up_note, title: a.title, project: a.project, location: a.location, details: a.details });
        return `Enquiry #${updated.number} updated: stage ${updated.stage}${updated.valueMinor ? `, value ${money(updated.valueMinor)}` : ""}${updated.nextFollowUpAt ? `, follow-up ${day(updated.nextFollowUpAt)}` : ""}.`;
      },
    ),
    tool("close_enquiry", `Marks an enquiry won or lost. Lost needs a reason (${scope.settings.lostReasons.join(", ")}).`, z.object({ enquiry_number: z.number().int().positive(), outcome: z.enum(["won", "lost"]), reason: z.string().max(200).optional(), value: MONEY.optional() }), async (a) => {
      const e = await enquiryByNumber(a.enquiry_number);
      const closed = await sales.closeEnquiry(tenantId, actor, e.id, { outcome: a.outcome, reason: a.reason, valueMinor: a.value !== undefined ? minor(a.value) : undefined });
      return `Enquiry #${closed.number} marked ${closed.status}.`;
    }),
    tool("add_note", "Writes a note, a call or a visit into a customer's history. Give the enquiry number when it is about one enquiry, otherwise the customer.", z.object({ customer_id: z.string().optional(), enquiry_number: z.number().int().positive().optional(), kind: z.enum(["note", "call", "visit"]).optional(), text: z.string().min(1).max(2000) }), async (a) => {
      const enquiry = a.enquiry_number ? await enquiryByNumber(a.enquiry_number) : null;
      await sales.addNote(tenantId, actor, { accountId: a.customer_id, enquiryId: enquiry?.id, kind: a.kind, text: a.text });
      return "Saved to the history.";
    }),
    tool("find_products", "Searches the price list by words in the name or by product code. Returns the list price before VAT and the unit.", z.object({ query: z.string().max(100).optional() }), async (a) => {
      const words = (a.query ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      const all = (await catalog.listAllOfferings(tenantId)).filter((o) => o.isActive && o.type === "product");
      const hits = all.filter((o) => words.every((w) => `${localized(o.name, "en")} ${o.code ?? ""}`.toLowerCase().includes(w)));
      if (hits.length === 0) return all.length === 0 ? "The price list is empty. The office adds products on the dashboard." : `Nothing on the price list matches "${a.query}". Ask what they mean, or quote it as a line that is not on the list (it then needs a price).`;
      return [`${hits.length} product(s)${hits.length > 20 ? ", first 20" : ""}:`, ...hits.slice(0, 20).map((o) => `- ${localized(o.name, "en")}${o.code ? ` [${o.code}]` : ""} (product_id ${o.id}): ${money(o.priceMinor)} per ${o.unit ?? "unit"}${seesAll(actor) && o.minPriceMinor !== undefined ? `, minimum ${money(o.minPriceMinor)}` : ""}`)].join("\n");
    }),
    tool(
      "draft_quotation",
      "Prepares a quotation as a draft from price list products. All totals are worked out here: never calculate them yourself. Show the result to the team member; submit it only after their next message agrees.",
      z.object({ customer_id: z.string(), enquiry_number: z.number().int().positive().optional(), contact_id: z.string().optional(), lines: z.array(lineSchema).min(1).max(60), payment_terms: z.string().max(300).optional().describe("Only when different from the standard terms"), delivery_terms: z.string().max(300).optional(), validity_days: z.number().int().min(1).max(365).optional(), notes: z.string().max(1000).optional() }),
      async (a) => {
        const enquiry = a.enquiry_number ? await enquiryByNumber(a.enquiry_number) : null;
        const q = await quotations.draft(tenantId, actor, { accountId: a.customer_id, enquiryId: enquiry?.id, contactId: a.contact_id, lines: toLines(a.lines), paymentTerms: a.payment_terms, deliveryTerms: a.delivery_terms, validityDays: a.validity_days, notes: a.notes });
        ctx.touched.add(q.id);
        return [`Draft saved:`, quotationText(q), await wouldNeed(q), "Show these figures to the team member and ask whether to submit it."].join("\n");
      },
    ),
    tool(
      "change_quotation",
      "Changes a quotation that is still a draft, was rejected, or came back with an offer. Give the full list of lines when changing lines.",
      z.object({ quotation_number: z.string().max(30), lines: z.array(lineSchema).min(1).max(60).optional(), payment_terms: z.string().max(300).optional(), delivery_terms: z.string().max(300).optional(), validity_days: z.number().int().min(1).max(365).optional(), notes: z.string().max(1000).optional() }),
      async (a) => {
        const found = await quotations.byNumber(tenantId, actor, a.quotation_number);
        const q = await quotations.edit(tenantId, actor, found.id, { lines: a.lines ? toLines(a.lines) : undefined, paymentTerms: a.payment_terms, deliveryTerms: a.delivery_terms, validityDays: a.validity_days, notes: a.notes });
        ctx.touched.add(q.id);
        return [`Changed:`, quotationText(q), await wouldNeed(q), "Show these figures to the team member and ask whether to submit it."].join("\n");
      },
    ),
    tool("submit_quotation", "Submits a draft quotation after the team member agreed to the figures in a later message. It is approved at once when it is within the rules; otherwise it goes to the managers and waits.", z.object({ quotation_number: z.string().max(30) }), async (a) => {
      const found = await quotations.byNumber(tenantId, actor, a.quotation_number);
      if (ctx.touched.has(found.id)) throw new SalesError("conflict", "the team member has not seen these figures yet. Show them the draft and wait for their answer.");
      const r = await quotations.submit(tenantId, actor, found.id);
      if (r.reasons.length === 0) return `${r.quotation.number} is approved (no manager needed). It can be sent now: use send_quotation_pdf when the team member wants the PDF.`;
      const who = r.asked.length ? `Asked: ${r.asked.join(", ")}.` : "No manager could be reached on WhatsApp; the office sees it on the dashboard.";
      return `${r.quotation.number} needs a manager because: ${r.reasons.join("; ")}. ${who}${r.notReached.length ? ` Not reached: ${r.notReached.join(", ")}.` : ""} The team member will be told when it is decided. It cannot be sent until then.`;
    }),
    tool("list_quotations", "Lists quotations: the team member's own by default. Managers can ask for the ones waiting for them.", z.object({ status: z.enum(["draft", "awaiting_approval", "approved", "changes_offered", "rejected", "sent", "won", "lost", "expired", "withdrawn"]).optional(), waiting_for_me: z.boolean().optional(), everyone: z.boolean().optional(), customer_id: z.string().optional() }), async (a) => {
      const rows = await quotations.list(tenantId, actor, { statuses: a.status ? [a.status] : undefined, waitingForMe: a.waiting_for_me, mine: !a.waiting_for_me && !a.customer_id && !(a.everyone && seesAll(actor)), accountId: a.customer_id });
      if (rows.length === 0) return a.waiting_for_me ? "Nothing is waiting for your approval." : "No quotations.";
      return [`${rows.length} quotation(s)${rows.length > 15 ? ", first 15" : ""}:`, ...rows.slice(0, 15).map((q) => `- ${quotationLine(q)}${q.status === "awaiting_approval" && q.approval ? ` (asked by ${q.approval.requestedByName}: ${q.approval.reasons.join("; ")})` : ""}`)].join("\n");
    }),
    tool("quotation_details", "One quotation in full: lines, totals, terms and where it stands.", z.object({ quotation_number: z.string().max(30) }), async (a) => {
      const q = await quotations.byNumber(tenantId, actor, a.quotation_number);
      const account = await sales.repo.getAccount(tenantId, q.accountId);
      return quotationText(q, account?.name);
    }),
    tool(
      "send_quotation_pdf",
      "Sends the team member the quotation as a PDF in this chat, to pass on to the customer. An approved quotation is marked as sent. One that is not approved yet comes stamped DRAFT and must not go to the customer.",
      z.object({ quotation_number: z.string().max(30) }),
      async (a) => {
        const q = await quotations.byNumber(tenantId, actor, a.quotation_number);
        if (q.status === "approved" || (q.status === "sent" && q.pdfFileId)) {
          const sent = await quotations.send(tenantId, actor, q.id);
          ctx.files.push({ id: sent.file.id, filename: sent.file.filename, caption: `${sent.quotation.number}` });
          return `${sent.quotation.number} is marked as sent and its PDF follows this message. Tell the team member to forward it to the customer.`;
        }
        const pdf = await quotations.pdf(tenantId, actor, q.id);
        const file = await sales.repo.saveFile(tenantId, { kind: "quotation", mimeType: "application/pdf", filename: pdf.draft ? `${q.number}-draft.pdf` : pdf.filename, data: pdf.data });
        ctx.files.push({ id: file.id, filename: file.filename ?? pdf.filename, caption: pdf.draft ? `${q.number} (draft, not approved)` : q.number });
        return pdf.draft ? `A copy of ${q.number} stamped DRAFT follows this message. It is ${label(q.status)}: say clearly that it must not be sent to the customer yet.` : `The PDF of ${q.number} follows this message.`;
      },
    ),
    tool("accept_offer", "When a manager sent a quotation back offering a smaller discount: changes the quotation to that discount and approves it. Only after the team member says they accept.", z.object({ quotation_number: z.string().max(30) }), async (a) => {
      const found = await quotations.byNumber(tenantId, actor, a.quotation_number);
      const q = await quotations.acceptOffer(tenantId, actor, found.id);
      return [`Accepted. ${q.number} is approved:`, quotationText(q)].join("\n");
    }),
    tool("revise_quotation", "Starts a new revision of a quotation that already went for approval or to the customer. The old one is withdrawn and the new one is a draft to change.", z.object({ quotation_number: z.string().max(30) }), async (a) => {
      const found = await quotations.byNumber(tenantId, actor, a.quotation_number);
      const q = await quotations.revise(tenantId, actor, found.id);
      ctx.touched.add(q.id);
      return [`Revision started:`, quotationText(q), "Change it with change_quotation, then show it to the team member."].join("\n");
    }),
    tool("close_quotation", "Marks a quotation that went to the customer as won or lost, or withdraws one that has not gone out. Lost needs a reason.", z.object({ quotation_number: z.string().max(30), outcome: z.enum(["won", "lost", "withdrawn"]), reason: z.string().max(200).optional() }), async (a) => {
      const found = await quotations.byNumber(tenantId, actor, a.quotation_number);
      const q = a.outcome === "withdrawn" ? await quotations.withdraw(tenantId, actor, found.id) : await quotations.close(tenantId, actor, found.id, { outcome: a.outcome, reason: a.reason });
      return `${q.number} is ${label(q.status)}.`;
    }),
  ];

  if (actor.role === "manager" || actor.role === "owner") {
    tools.push(
      tool(
        "decide_quotation",
        "A manager's decision on a quotation waiting for approval: approve, reject (with the reason), or offer the largest discount they would approve. Use only on the manager's clear instruction about that quotation.",
        z.object({ quotation_number: z.string().max(30), decision: z.enum(["approve", "reject", "offer"]), note: z.string().max(300).optional(), discount_percent: z.number().min(0).max(100).optional() }),
        async (a) => {
          const found = await sales.repo.findQuotationByNumber(tenantId, a.quotation_number);
          if (!found) throw new SalesError("not_found", `no quotation numbered ${a.quotation_number}`);
          const q = await quotations.decide(tenantId, actor, found.id, { decision: a.decision, note: a.note, discountPercent: a.discount_percent });
          return `${q.number} is ${label(q.status)}. ${q.approval?.requestedByName ?? "The person who prepared it"} has been told.`;
        },
      ),
      tool("pipeline_summary", "The whole team's numbers: open enquiries by stage, follow-ups due, quotations waiting, won and lost this month.", z.object({}), async () => {
        const o = await sales.overview(tenantId, actor);
        return [`Open enquiries: ${o.openEnquiries} worth ${money(o.openValueMinor)}`, ...o.byStage.map((s) => `- ${s.stage}: ${s.count} (${money(s.valueMinor)})`), `Follow-ups due: ${o.followUpsDue}`, `Quotations waiting for approval: ${o.awaitingApproval}; out with customers: ${o.quotationsOut}`, `This month: won ${o.wonThisMonth} (${money(o.wonValueMinor)}), lost ${o.lostThisMonth}`].join("\n");
      }),
    );
  }

  return tools;
}

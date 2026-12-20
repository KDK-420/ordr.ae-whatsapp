import { Inject, Injectable } from "@nestjs/common";
import { formatMoney, localized } from "@ordr/domain";
import type { CatalogRepository } from "../ports";
import { TOKENS } from "../tokens";
import { emailKey, nameKey, phoneKey } from "./matching";
import { label } from "./quotation.service";
import { SalesService } from "./sales.service";
import { type SalesActor, SalesError, seesAll } from "./types";

/** One row of a customer sheet, after the columns were matched on the dashboard. */
export interface CustomerRow {
  company?: string;
  contactName?: string;
  title?: string;
  phone?: string;
  phone2?: string;
  email?: string;
  website?: string;
  trn?: string;
  city?: string;
  address?: string;
  industry?: string;
  /** The team member's name or phone number. */
  owner?: string;
  tags?: string;
  notes?: string;
}

export interface ProductRow {
  code?: string;
  name?: string;
  unit?: string;
  /** In the company's currency, e.g. 18.5. */
  price?: number | string;
  minPrice?: number | string;
  category?: string;
}

export interface ImportReport {
  rows: number;
  created: number;
  /** Rows added to something already there: a new person at a known customer, a new price for a known product. */
  updated: number;
  skipped: Array<{ row: number; reason: string }>;
  /** True when nothing was written: this is what would happen. */
  dryRun: boolean;
}

const amount = (v: number | string | undefined): number | null => {
  if (v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[^\d.,-]/g, "").replace(/,(?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
};
const csvCell = (v: unknown): string => {
  const s = v === undefined || v === null ? "" : String(v);
  // A cell that starts like a formula would run in a spreadsheet; a leading apostrophe keeps it as text.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const csv = (head: string[], rows: unknown[][]): string => [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";

/**
 * Getting a company's existing sheets in, and its data out again. A customer sheet goes through
 * the same duplicate check as a lead from WhatsApp, so importing the same file twice adds nothing.
 */
@Injectable()
export class SalesImportService {
  constructor(
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
  ) {}

  private office(actor: SalesActor): void {
    if (!seesAll(actor)) throw new SalesError("forbidden", "only a manager or the office can import and export");
  }

  async customers(tenantId: string, actor: SalesActor, rows: CustomerRow[], opts: { dryRun?: boolean } = {}): Promise<ImportReport> {
    this.office(actor);
    await this.sales.scope(tenantId);
    if (rows.length > 5000) throw new SalesError("invalid", "import up to 5,000 rows at a time");
    const team = await this.sales.listTeam(tenantId);
    const ownerOf = (value: string | undefined): string | null | undefined => {
      const v = value?.trim();
      if (!v) return undefined;
      const phone = phoneKey(v);
      const found = team.find((m) => m.name.toLowerCase() === v.toLowerCase() || (!!phone && m.phone === phone));
      return found ? found.id : null;
    };
    const report: ImportReport = { rows: rows.length, created: 0, updated: 0, skipped: [], dryRun: !!opts.dryRun };
    // Customers this file already made, so two rows for one company become one customer with two people.
    const made = new Map<string, string>();
    for (const [i, row] of rows.entries()) {
      const line = i + 2; // row 1 is the heading
      const company = row.company?.trim();
      const person = row.contactName?.trim();
      if (!company && !person) {
        report.skipped.push({ row: line, reason: "no company or person name" });
        continue;
      }
      const ownerId = ownerOf(row.owner);
      if (ownerId === null) {
        report.skipped.push({ row: line, reason: `"${row.owner}" is not on the sales team` });
        continue;
      }
      const phones = [row.phone, row.phone2].flatMap((p) => phoneKey(p) ?? []);
      const key = nameKey(company ?? person!);
      let accountId = made.get(key);
      if (!accountId) {
        const same = (await this.sales.duplicates(tenantId, { company, website: row.website, trn: row.trn, phones, email: row.email })).find((m) => m.strength === "same");
        accountId = same?.account.id;
      }
      if (accountId && !person) {
        report.skipped.push({ row: line, reason: "already in the book" });
        continue;
      }
      if (opts.dryRun) {
        if (accountId?.startsWith("new:")) report.updated++;
        else if (accountId) {
          // The same test the real run makes: a person already listed there is not an update.
          const people = await this.sales.repo.listContacts(tenantId, { accountId });
          const email = emailKey(row.email);
          const known = people.some((c) => c.phones.some((p) => phones.includes(p)) || (!!email && c.email === email) || c.name.trim().toLowerCase() === person!.toLowerCase());
          if (known) report.skipped.push({ row: line, reason: "already in the book" });
          else report.updated++;
        } else {
          report.created++;
          made.set(key, `new:${key}`);
        }
        continue;
      }
      try {
        const existing = accountId && !accountId.startsWith("new:") ? accountId : undefined;
        // The office is importing: the rule that keeps a customer with its first owner is about agents, not about this.
        const result = await this.sales.captureLead(tenantId, actor, { accountId: existing, company, website: row.website, trn: row.trn, city: row.city, address: row.address, industry: row.industry, source: "Import", contact: person ? { name: person, title: row.title, phones, email: row.email } : undefined, note: row.notes });
        made.set(key, result.account.id);
        if (result.newAccount) {
          const tags = (row.tags ?? "").split(/[,;]/).map((t) => t.trim()).filter(Boolean);
          if (ownerId !== undefined || tags.length) await this.sales.repo.updateAccount(tenantId, result.account.id, { ...(ownerId !== undefined ? { ownerId } : {}), ...(tags.length ? { tags: tags.map((t) => t.toLowerCase()).slice(0, 12) } : {}) });
          report.created++;
        } else if (result.newContact) report.updated++;
        else report.skipped.push({ row: line, reason: "already in the book" });
      } catch (err) {
        if (!(err instanceof SalesError)) throw err;
        report.skipped.push({ row: line, reason: err.message });
      }
    }
    return report;
  }

  /** A price list: a known product (same code, or same name) gets its price, unit and minimum updated; anything else is added. */
  async products(tenantId: string, actor: SalesActor, rows: ProductRow[], opts: { dryRun?: boolean } = {}): Promise<ImportReport> {
    // Prices and lowest prices decide what needs approval: the same people as the price list screen.
    if (actor.role !== "owner" && actor.role !== "manager") throw new SalesError("forbidden", "only the owner or a sales manager can change the price list");
    const scope = await this.sales.scope(tenantId);
    if (rows.length > 5000) throw new SalesError("invalid", "import up to 5,000 rows at a time");
    const [existing, categories] = await Promise.all([this.catalog.listAllOfferings(tenantId), this.catalog.listAllCategories(tenantId)]);
    const byCode = new Map(existing.filter((o) => o.code).map((o) => [o.code!.toLowerCase(), o]));
    const byName = new Map(existing.map((o) => [localized(o.name, "en").trim().toLowerCase(), o]));
    const categoryIds = new Map(categories.map((c) => [localized(c.name, "en").trim().toLowerCase(), c.id]));
    const report: ImportReport = { rows: rows.length, created: 0, updated: 0, skipped: [], dryRun: !!opts.dryRun };
    for (const [i, row] of rows.entries()) {
      const line = i + 2;
      const name = row.name?.trim();
      const code = row.code?.toString().trim() || undefined;
      const price = amount(row.price);
      if (!name) {
        report.skipped.push({ row: line, reason: "no product name" });
        continue;
      }
      if (price === null) {
        report.skipped.push({ row: line, reason: "no price, or the price is not a number" });
        continue;
      }
      const minPrice = amount(row.minPrice);
      if (minPrice !== null && minPrice > price) {
        report.skipped.push({ row: line, reason: "the minimum price is above the list price" });
        continue;
      }
      const known = (code ? byCode.get(code.toLowerCase()) : undefined) ?? byName.get(name.toLowerCase());
      if (opts.dryRun) {
        if (known) report.updated++;
        else report.created++;
        continue;
      }
      let categoryId: string | null | undefined;
      const categoryName = row.category?.trim();
      if (categoryName) {
        categoryId = categoryIds.get(categoryName.toLowerCase());
        if (!categoryId) {
          categoryId = (await this.catalog.createCategory(tenantId, { name: { en: categoryName } })).id;
          categoryIds.set(categoryName.toLowerCase(), categoryId);
        }
      }
      const unit = row.unit?.trim() || undefined;
      if (known) {
        await this.catalog.updateOffering(tenantId, known.id, { priceMinor: price, ...(unit ? { unit } : {}), ...(code ? { code } : {}), ...(minPrice !== null ? { minPriceMinor: minPrice } : {}), ...(categoryId ? { categoryId } : {}) });
        report.updated++;
      } else {
        const created = await this.catalog.createOffering(tenantId, { type: "product", name: { en: name }, priceMinor: price, currency: scope.currency, unit: unit ?? null, code: code ?? null, minPriceMinor: minPrice, categoryId: categoryId ?? null });
        if (code) byCode.set(code.toLowerCase(), created);
        byName.set(name.toLowerCase(), created);
        report.created++;
      }
    }
    return report;
  }

  async exportCustomers(tenantId: string, actor: SalesActor): Promise<string> {
    this.office(actor);
    const [accounts, contacts] = await Promise.all([this.sales.listAccounts(tenantId, actor, { includeArchived: true }), this.sales.repo.listContacts(tenantId)]);
    const rows: unknown[][] = [];
    for (const a of accounts) {
      const people = contacts.filter((c) => c.accountId === a.id);
      const base = [a.name, a.type, a.city ?? "", a.address ?? "", a.industry ?? "", a.domain ?? "", a.trn ?? "", a.ownerName ?? "", a.tags.join("; "), a.source ?? "", a.lastActivityAt.slice(0, 10), a.archivedAt ? "archived" : "active"];
      if (people.length === 0) rows.push([...base, "", "", "", "", ""]);
      for (const c of people) rows.push([...base, c.name, c.title ?? "", c.phones[0] ? `+${c.phones[0]}` : "", c.phones[1] ? `+${c.phones[1]}` : "", c.email ?? ""]);
    }
    return csv(["Company", "Type", "City", "Address", "Industry", "Website", "TRN", "Owner", "Tags", "Source", "Last activity", "Status", "Contact", "Title", "Phone", "Phone 2", "Email"], rows);
  }

  async exportEnquiries(tenantId: string, actor: SalesActor): Promise<string> {
    this.office(actor);
    const scope = await this.sales.scope(tenantId);
    const rows = await this.sales.listEnquiries(tenantId, actor, {});
    return csv(
      ["Number", "Customer", "Title", "Project", "Location", "Stage", "Status", "Value", "Currency", "Owner", "Source", "Follow-up", "Lost reason", "Created", "Closed"],
      rows.map((e) => [e.number, e.accountName, e.title, e.project ?? "", e.location ?? "", e.stage, e.status, e.valueMinor !== undefined ? (e.valueMinor / 100).toFixed(2) : "", scope.currency, e.ownerName ?? "", e.source ?? "", e.nextFollowUpAt?.slice(0, 10) ?? "", e.lostReason ?? "", e.createdAt.slice(0, 10), e.closedAt?.slice(0, 10) ?? ""]),
    );
  }

  async exportQuotations(tenantId: string, actor: SalesActor): Promise<string> {
    this.office(actor);
    const [quotations, accounts, team] = await Promise.all([this.sales.repo.listQuotations(tenantId, {}), this.sales.repo.listAccounts(tenantId, { includeArchived: true }), this.sales.listTeam(tenantId)]);
    const accountNames = new Map(accounts.map((a) => [a.id, a.name]));
    const names = new Map(team.map((m) => [m.id, m.name]));
    return csv(
      ["Number", "Customer", "Status", "Subtotal", "VAT", "Total", "Currency", "Largest discount %", "Valid until", "Owner", "Approval asked by", "Approval reasons", "Decided by", "Decision note", "Created", "Sent"],
      quotations.map((q) => [q.number, accountNames.get(q.accountId) ?? "", label(q.status), (q.subtotalMinor / 100).toFixed(2), (q.vatMinor / 100).toFixed(2), (q.totalMinor / 100).toFixed(2), q.currency, q.maxDiscountPercent, q.validUntil, q.ownerId ? (names.get(q.ownerId) ?? "") : "", q.approval?.requestedByName ?? "", q.approval?.reasons.join("; ") ?? "", q.approval?.decidedByName ?? "", q.approval?.note ?? "", q.createdAt.slice(0, 10), q.sentAt?.slice(0, 10) ?? ""]),
    );
  }

  /** The price list as the quotation screen needs it. */
  async priceList(tenantId: string, actor: SalesActor) {
    const scope = await this.sales.scope(tenantId);
    const [offerings, categories] = await Promise.all([this.catalog.listAllOfferings(tenantId), this.catalog.listAllCategories(tenantId)]);
    const categoryNames = new Map(categories.map((c) => [c.id, localized(c.name, "en")]));
    return offerings
      .filter((o) => o.isActive && o.type === "product")
      .map((o) => ({ id: o.id, name: localized(o.name, "en"), code: o.code, unit: o.unit, priceMinor: o.priceMinor, price: formatMoney(o.priceMinor, scope.currency), category: o.categoryId ? categoryNames.get(o.categoryId) : undefined, ...(seesAll(actor) ? { minPriceMinor: o.minPriceMinor } : {}) }));
  }
}

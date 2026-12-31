import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { addDays, type Channel, localDateKey, type Tenant, zonedToUtc } from "@ordr/domain";
import { type DemoData, type DemoSet, demoDataFor } from "../actions/demo";
import { type CoffeeDemo, demoCoffee } from "../actions/demo-coffee";
import { razatMenu } from "../actions/menu-razat";
import type { AcademyDemo } from "../actions/demo-academy";

import type { EventsDemo } from "../actions/demo-events";
import type { SalesDemo } from "../actions/demo-sales";
import { QuotationService } from "../sales/quotation.service";
import { SalesService } from "../sales/sales.service";
import { hashPassword } from "../auth/password";
import { ClassFullError, type ClassRepository, type ClassSchedule, occurrences } from "../classes/types";
import { temporaryPassword } from "../merchant/users.controller";
import { MoneyService } from "../money/money.service";
import { OrderService } from "../orders/order.service";
import type { BlueprintRegistry, CatalogRepository, MessageTemplateRecord, ChannelInput, ConversationRepository, NumberPoolRepository, PooledNumber, PropertyRepository, ResourceRepository, TenantRepository, UserRecord, UserRepository } from "../ports";
import { type DemoSettings, demoSettings, type InventoryRepository, SUITE_MODULES, type SuiteModule, type SuiteRepository, type SwatchId } from "../suite/types";
import { EventService } from "../staffing/event.service";
import { StaffingService } from "../staffing/staffing.service";
import type { StaffingRepository } from "../staffing/types";
import { TravelDeskService } from "../travel/travel.service";
import type { TravelDemo } from "../actions/demo-travel";
import { templateButtons, TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";

/** Subdomains ordr.ae uses itself; the dashboard's host routing (apps/dashboard/lib/hosts.ts) skips the same names. */
export const RESERVED_SLUGS = ["app", "www", "api", "admin", "mail", "staging", "demo", "pos", "booking", "sales", "distributors"] as const;

export interface TenantOverview {
  tenant: Tenant;
  channel: { id: string; phoneNumberId: string; displayPhone: string } | null;
  owners: Array<{ id: string; email: string; name: string }>;
  /** Where the WhatsApp templates stand with Meta: approved, waiting for review, refused. */
  templates: { approved: number; waiting: number; refused: number };
}

/** One WhatsApp template of a merchant, as the operator sees it. */
export interface TemplateLine {
  name: string;
  language: string;
  purpose: string;
  body: string;
  /** Answer buttons under the message, in order. */
  buttons: string[];
  status: string;
  rejectedReason?: string;
  updatedAt: string;
}

export interface TenantTemplates {
  /** Whether the merchant has a WhatsApp number; without one nothing can be sent to Meta. */
  connected: boolean;
  templates: TemplateLine[];
  /** Why the last send to Meta did nothing at all. */
  error?: string;
}

export interface CreateTenantRequest {
  name: string;
  blueprintId: string;
  ownerEmail: string;
  ownerName: string;
  defaultLanguage?: string;
  timezone?: string;
  /** Pool number to attach right away. */
  numberId?: string;
  /** Load the vertical's demo catalog (and salon staff) so the bot has something to show. */
  seedDemo?: boolean;
  /** Restaurant suite modules to switch on; left out, the merchant has WhatsApp only. */
  modules?: SuiteModule[];
  /** Theme swatch for the ordering site and the staff apps. */
  swatch?: SwatchId;
  /** A fuller demo than the vertical's plain catalog. "coffee": a coffee shop with photos, stations, stock, recipes and suppliers. */
  demoSet?: DemoSet;
  /** Academy and events demos: also load made-up customers with their class places or event requests, so the staff screens are not empty. */
  sampleBookings?: boolean;
  /**
   * A shop KDK420 built to show a business owner what theirs could look like. Marked from the
   * moment it is created, so it is never public without the notice saying what it is.
   */
  isDemo?: boolean;
}

export interface CreateTenantResult {
  tenant: Tenant;
  owner: { id: string; email: string; temporaryPassword: string };
  channel: Channel | null;
}

export class AdminError extends Error {
  constructor(
    public readonly code: "not_found" | "conflict" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "AdminError";
  }
}

const templateLine = (t: MessageTemplateRecord): TemplateLine => ({ name: t.name, language: t.language, purpose: t.purpose, body: t.body, buttons: templateButtons(t.name, t.language), status: t.status, ...(t.rejectedReason ? { rejectedReason: t.rejectedReason } : {}), updatedAt: t.updatedAt });

/** Platform operations: create merchants and hand them WhatsApp numbers from the pool. */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.UserRepository) private readonly users: UserRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.ResourceRepository) private readonly resources: ResourceRepository,
    @Inject(TOKENS.PropertyRepository) private readonly properties: PropertyRepository,
    @Inject(TOKENS.NumberPoolRepository) private readonly numbers: NumberPoolRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(TOKENS.SuiteRepository) private readonly suite: SuiteRepository,
    @Inject(TOKENS.InventoryRepository) private readonly inventory: InventoryRepository,
    @Optional() @Inject(TOKENS.ClassRepository) private readonly classes?: ClassRepository,
    @Optional() @Inject(TOKENS.ConversationRepository) private readonly customers?: ConversationRepository,
    @Optional() @Inject(TOKENS.StaffingRepository) private readonly staffingRepo?: StaffingRepository,
    @Optional() @Inject(EventService) private readonly events?: EventService,
    @Optional() @Inject(StaffingService) private readonly staffing?: StaffingService,
    @Optional() @Inject(MoneyService) private readonly money?: MoneyService,
    @Optional() @Inject(OrderService) private readonly orders?: OrderService,
    @Optional() @Inject(TemplateService) private readonly templates?: TemplateService,
    @Optional() @Inject(SalesService) private readonly sales?: SalesService,
    @Optional() @Inject(QuotationService) private readonly quotations?: QuotationService,
    @Optional() @Inject(TravelDeskService) private readonly travel?: TravelDeskService,
  ) {}

  async listTenants(): Promise<TenantOverview[]> {
    const rows = await this.tenants.list();
    return Promise.all(
      rows.map(async ({ tenant, channel }) => {
        const statuses = ((await this.templates?.list(tenant.id)) ?? []).map((t) => t.status);
        return {
          tenant,
          channel: channel ? { id: channel.id, phoneNumberId: channel.phoneNumberId, displayPhone: channel.displayPhone } : null,
          owners: (await this.users.listByTenant(tenant.id)).filter((u) => u.role === "owner" && u.isActive).map((u) => ({ id: u.id, email: u.email, name: u.name })),
          templates: { approved: statuses.filter((s) => s === "approved").length, waiting: statuses.filter((s) => s === "pending").length, refused: statuses.filter((s) => s !== "approved" && s !== "pending" && s !== "draft").length },
        };
      }),
    );
  }

  async createTenant(req: CreateTenantRequest): Promise<CreateTenantResult> {
    const blueprint = this.blueprints.get(req.blueprintId);
    if (!blueprint) throw new AdminError("invalid", `unknown vertical "${req.blueprintId}"`);
    if (req.demoSet === "coffee" && req.blueprintId !== "restaurant" && req.blueprintId !== "events") throw new AdminError("invalid", "the coffee shop demo is for the restaurant and events verticals");
    if (req.demoSet === "asas" && req.blueprintId !== "grocery") throw new AdminError("invalid", "the ASAS Al Madina catalogue is for the grocery vertical");
    if (req.demoSet === "easemytrip" && req.blueprintId !== "travel") throw new AdminError("invalid", "the EaseMyTrip data is for the travel agency vertical");
    const email = req.ownerEmail.trim().toLowerCase();
    if (await this.users.findByEmail(email)) throw new AdminError("conflict", `${email} already has an account`);
    const number = req.numberId ? await this.pooled(req.numberId) : null;
    if (number?.tenantId) throw new AdminError("conflict", "that number is already assigned");

    const slug = await this.uniqueSlug(req.name);
    let tenant = await this.tenants.create({ name: req.name.trim(), slug, blueprintId: req.blueprintId, defaultLanguage: req.defaultLanguage, timezone: req.timezone });
    if (req.modules || req.swatch || req.isDemo) {
      const settings: Record<string, unknown> = {};
      if (req.modules) settings.modules = SUITE_MODULES.filter((m) => req.modules!.includes(m));
      if (req.swatch) settings.theme = { swatch: req.swatch };
      // Marked from the first moment it exists, so a demo is never public without its notice.
      if (req.isDemo) settings.demo = { isDemo: true, retired: false } satisfies DemoSettings;
      tenant = (await this.tenants.updateSettings(tenant.id, settings)) ?? tenant;
    }
    const password = temporaryPassword();
    const owner = await this.users.create({ tenantId: tenant.id, email, name: req.ownerName.trim(), role: "owner", passwordHash: hashPassword(password) });
    // A sales desk gets its number first: the sample quotation that waits for approval then sits in the example manager's chat, ready to approve on the Demo page.
    const numberFirst = !!number && req.blueprintId === "sales";
    let channel = numberFirst ? await this.attach(number, tenant.id) : null;
    if (req.seedDemo ?? true) tenant = await this.seedDemo(tenant, req);
    if (number && !numberFirst) channel = await this.attach(number, tenant.id);
    this.logger.log(`tenant "${tenant.name}" (${tenant.id}, ${tenant.blueprintId}) created for ${email}${channel ? ` on ${channel.displayPhone}` : ""}`);
    return { tenant, owner: { id: owner.id, email: owner.email, temporaryPassword: password }, channel };
  }

  async resetOwnerPassword(tenantId: string, userId: string): Promise<{ email: string; temporaryPassword: string }> {
    const user = await this.users.findById(userId);
    if (!user || user.tenantId !== tenantId) throw new AdminError("not_found", "user not found");
    const password = temporaryPassword();
    await this.users.update(user.id, { passwordHash: hashPassword(password) });
    return { email: user.email, temporaryPassword: password };
  }

  listNumbers(): Promise<PooledNumber[]> {
    return this.numbers.list();
  }

  async addNumber(input: ChannelInput & { label?: string }): Promise<PooledNumber> {
    if ((await this.numbers.list()).some((n) => n.phoneNumberId === input.phoneNumberId)) throw new AdminError("conflict", "that phone number id is already in the pool");
    return this.numbers.create(input);
  }

  /** Points the number at the tenant; the previous tenant, if any, loses it. */
  async assignNumber(numberId: string, tenantId: string): Promise<PooledNumber> {
    const number = await this.pooled(numberId);
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new AdminError("not_found", "tenant not found");
    await this.attach(number, tenant.id);
    return (await this.numbers.findById(numberId))!;
  }

  async releaseNumber(numberId: string): Promise<PooledNumber> {
    const number = await this.pooled(numberId);
    await this.tenants.detachChannel(number.phoneNumberId);
    return (await this.numbers.setTenant(number.id, null))!;
  }

  /** The merchant's WhatsApp templates and where each stands with Meta. */
  async templatesOf(tenantId: string): Promise<TenantTemplates> {
    if (!(await this.tenants.findById(tenantId))) throw new AdminError("not_found", "tenant not found");
    const connected = !!(await this.tenants.findContextById(tenantId));
    return { connected, templates: ((await this.templates?.list(tenantId)) ?? []).map(templateLine) };
  }

  /** Sends Meta the templates it does not have yet for this merchant and reads back the review status of all of them. */
  async sendTemplates(tenantId: string): Promise<TenantTemplates> {
    if (!(await this.tenants.findById(tenantId))) throw new AdminError("not_found", "tenant not found");
    const connected = !!(await this.tenants.findContextById(tenantId));
    if (!connected || !this.templates) return { ...(await this.templatesOf(tenantId)), error: "This merchant has no WhatsApp number yet. Assign one first." };
    const result = await this.templates.ensure(tenantId);
    return { connected, templates: result.templates.map(templateLine), ...(result.error ? { error: result.error } : {}) };
  }

  private async attach(number: PooledNumber, tenantId: string): Promise<Channel> {
    const channel = await this.tenants.attachChannel(tenantId, { phoneNumberId: number.phoneNumberId, wabaId: number.wabaId, displayPhone: number.displayPhone, accessToken: number.accessToken });
    await this.numbers.setTenant(number.id, tenantId);
    // The templates go to Meta for review straight away, so nobody has to remember to send them. A refusal never undoes the assignment.
    await this.templates?.ensure(tenantId);
    return channel;
  }

  private async pooled(id: string): Promise<PooledNumber> {
    const n = await this.numbers.findById(id);
    if (!n) throw new AdminError("not_found", "number not found");
    return n;
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "tenant";
    const taken = new Set((await this.tenants.list()).map((t) => t.tenant.slug));
    // Hosts of our own (api.ordr.ae, app.ordr.ae, ...) are never a business's address.
    for (const reserved of RESERVED_SLUGS) taken.add(reserved);
    let slug = base;
    for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
    return slug;
  }

  /**
   * Puts the coffee shop (menu, stations, stock, recipes, suppliers) onto a business that already
   * exists, such as an events business that now also sells coffee. Refused when it already has
   * products, so nothing the business added is ever doubled up or overwritten.
   */
  /**
   * Marks a shop as a demo, retires it or brings it back. Only the keys given change, so retiring
   * a demo does not forget that it is one, and a demo can be marked without being retired.
   */
  async setDemo(tenantId: string, change: { isDemo?: boolean; retired?: boolean }): Promise<DemoSettings> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new AdminError("not_found", "merchant not found");
    const now = demoSettings(tenant.settings);
    const demo: DemoSettings = { isDemo: change.isDemo ?? now.isDemo, retired: change.retired ?? now.retired };
    const saved = await this.tenants.updateSettings(tenantId, { demo });
    if (!saved) throw new AdminError("not_found", "merchant not found");
    this.logger.log(`tenant ${tenantId} demo: ${demo.isDemo ? "yes" : "no"}, ${demo.retired ? "retired" : "serving"}`);
    return demo;
  }

  async addShop(tenantId: string, modules?: SuiteModule[]): Promise<Tenant> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new AdminError("not_found", "merchant not found");
    if (tenant.blueprintId !== "events" && tenant.blueprintId !== "restaurant") throw new AdminError("invalid", "a shop can be added to events and restaurant businesses");
    if ((await this.catalog.listAllOfferings(tenantId)).some((o) => o.type === "product")) throw new AdminError("conflict", "this business already has products: add to them in the Catalog instead");
    const coffee = demoCoffee(tenant.id);
    const ids = await this.loadCatalog(tenant.id, coffee, new Map());
    return this.seedSuite(tenant, coffee, ids, { modules }, true);
  }

  /**
   * Replaces the example coffee menu with RAZAT Cafe's own. The shop is set up first when the business has none.
   * The example items and their categories are switched off, not deleted, so nothing is lost and stock and recipes stay intact.
   * The new categories go to the Bar and Bakery stations so the kitchen display shows them.
   */
  async loadRazatMenu(tenantId: string): Promise<{ categories: number; items: number }> {
    let tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new AdminError("not_found", "merchant not found");
    if (tenant.blueprintId !== "events" && tenant.blueprintId !== "restaurant") throw new AdminError("invalid", "a menu can be loaded for events and restaurant businesses");
    if ((await this.catalog.listAllCategories(tenantId)).some((c) => c.isActive && c.name.en === "Hot Coffee")) throw new AdminError("conflict", "this menu is already loaded");
    const products = (await this.catalog.listAllOfferings(tenantId)).filter((o) => o.type === "product");
    if (!products.length) tenant = await this.addShop(tenantId);
    const old = (await this.catalog.listAllOfferings(tenantId)).filter((o) => o.type === "product" && o.isActive);
    const oldCategoryIds = new Set(old.map((o) => o.categoryId).filter((c): c is string => !!c));
    for (const o of old) await this.catalog.updateOffering(tenantId, o.id, { isActive: false });
    for (const id of oldCategoryIds) await this.catalog.updateCategory(tenantId, id, { isActive: false });

    const menu = razatMenu(tenant.id);
    const ids = await this.loadCatalog(tenant.id, menu, new Map());
    const sweets = ids.categoryIds.get("rz_sweets");
    const drinks = ["rz_hot", "rz_cold", "rz_drinks", "rz_soft"].map((k) => ids.categoryIds.get(k)).filter((c): c is string => !!c);
    for (const branch of await this.suite.listBranches(tenantId)) {
      const stations = branch.stations.map((st, i) => (/bakery|kitchen/i.test(st.name) ? { ...st, categoryIds: sweets ? [sweets] : [] } : i === 0 || /bar/i.test(st.name) ? { ...st, categoryIds: drinks } : st));
      await this.suite.updateBranch(tenantId, branch.id, { stations });
    }
    // The cafe's own logo; its page, colours and hero photo are left as they are.
    const fresh = (await this.tenants.findById(tenantId)) ?? tenant;
    await this.tenants.updateSettings(tenantId, { theme: { ...((fresh.settings.theme as Record<string, unknown> | undefined) ?? {}), logoUrl: "/art/razat/logo.png" } });
    return { categories: menu.categories.length, items: menu.offerings.length };
  }

  /** Loads a demo's categories and offerings for a tenant; the maps say which stored id each demo id became. */
  private async loadCatalog(tenantId: string, demo: Pick<DemoData, "categories" | "offerings">, propertyIds: Map<string, string>) {
    const categoryIds = new Map<string, string>();
    for (const c of demo.categories) {
      const created = await this.catalog.createCategory(tenantId, { name: c.name, sortOrder: c.sortOrder, isActive: c.isActive });
      categoryIds.set(c.id, created.id);
    }
    const offeringIds = new Map<string, string>();
    const optionIds = new Map<string, string>();
    for (const o of demo.offerings) {
      const created = await this.catalog.createOffering(tenantId, {
        categoryId: o.categoryId ? (categoryIds.get(o.categoryId) ?? null) : null,
        type: o.type,
        name: o.name,
        description: o.description ?? null,
        priceMinor: o.priceMinor,
        currency: o.currency,
        durationMinutes: o.durationMinutes ?? null,
        imageUrl: o.imageUrl ?? null,
        stock: o.stock ?? null,
        propertyId: o.propertyId ? (propertyIds.get(o.propertyId) ?? null) : null,
        maxGuests: o.maxGuests ?? null,
        units: o.units ?? null,
        unit: o.unit ?? null,
        code: o.code ?? null,
        minPriceMinor: o.minPriceMinor ?? null,
        variants: (o.variants ?? []).map((v) => ({ name: v.name, sku: v.sku, priceMinor: v.priceMinor, stock: v.stock, sortOrder: v.sortOrder, isActive: v.isActive })),
        sortOrder: o.sortOrder,
        isActive: o.isActive,
        modifierGroups: o.modifierGroups.map((g) => ({ name: g.name, minSelect: g.minSelect, maxSelect: g.maxSelect, sortOrder: g.sortOrder, options: g.options.map((op) => ({ name: op.name, priceDeltaMinor: op.priceDeltaMinor, sortOrder: op.sortOrder, isActive: op.isActive })) })),
      });
      offeringIds.set(o.id, created.id);
      // Recipes name the option they depend on (the large size, the extra shot): follow the demo's ids to the stored ones, by name.
      // Postgres hands stored names back with their languages in another order, so compare them language by language.
      const canon = (n: Record<string, string>) => JSON.stringify(Object.entries(n).sort(([a], [b]) => a.localeCompare(b)));
      const same = (a: Record<string, string>, b: Record<string, string>) => canon(a) === canon(b);
      for (const g of o.modifierGroups) {
        const storedGroup = created.modifierGroups.find((x) => same(x.name, g.name));
        for (const op of g.options) {
          const stored = storedGroup?.options.find((x) => same(x.name, op.name))?.id;
          if (op.id && stored) optionIds.set(op.id, stored);
        }
      }
    }
    return { categoryIds, offeringIds, optionIds };
  }

  /** The same demo data the seed loads, with fresh ids so several tenants can have it. */
  private async seedDemo(tenant: Tenant, req: Pick<CreateTenantRequest, "demoSet" | "modules" | "swatch" | "sampleBookings"> = {}): Promise<Tenant> {
    const demo = demoDataFor(tenant.blueprintId, tenant.id, req.demoSet);
    const propertyIds = new Map<string, string>();
    for (const p of demo.properties) {
      const created = await this.properties.create(tenant.id, { name: p.name, description: p.description ?? null, address: p.address ?? null, mapsUrl: p.mapsUrl ?? null, phone: p.phone ?? null, checkInTime: p.checkInTime, checkOutTime: p.checkOutTime, amenities: p.amenities, imageUrls: p.imageUrls, sortOrder: p.sortOrder, isActive: p.isActive });
      propertyIds.set(p.id, created.id);
    }
    const { categoryIds, offeringIds, optionIds } = await this.loadCatalog(tenant.id, demo, propertyIds);
    const resourceIds = new Map<string, string>();
    for (const r of demo.resources) {
      const created = await this.resources.create(tenant.id, { name: r.name, type: r.type, hours: r.hours, skills: r.skills.map((s) => offeringIds.get(s) ?? s), sortOrder: r.sortOrder, isActive: r.isActive });
      resourceIds.set(r.id, created.id);
    }
    if (demo.academy) return this.seedAcademy(tenant, demo.academy, { offeringIds, resourceIds }, req.sampleBookings === true);
    if (demo.events) {
      const events = await this.seedEvents(tenant, demo.events, offeringIds, req.sampleBookings === true);
      // An events business can also run a shop: the coffee menu, its stations, stock and recipes beside the packages.
      if (req.demoSet !== "coffee") return events;
      const coffee = demoCoffee(tenant.id);
      const shop = await this.loadCatalog(tenant.id, coffee, propertyIds);
      return this.seedSuite(events, coffee, shop, req);
    }
    // A grocery: the delivery fee and the facts the assistant shares about delivery and payment.
    if (demo.grocery) return (await this.tenants.updateSettings(tenant.id, demo.grocery.settings)) ?? tenant;
    if (demo.travel) return this.seedTravel(tenant, demo.travel, offeringIds, req.sampleBookings === true);
    if (demo.sales) return this.seedSales(tenant, demo.sales, offeringIds, req.sampleBookings === true);
    return demo.suite ? this.seedSuite(tenant, demo.suite, { categoryIds, offeringIds, optionIds }, req) : tenant;
  }

  /**
   * A Sales Desk demo: the letterhead and terms, and with the sample switched on an example team
   * and a month of leads at different stages, one of them waiting for the manager. Everything goes
   * through the same services the team uses, so the history and the numbers are real. The people
   * have demo numbers, which never reach WhatsApp.
   */
  private async seedSales(tenant: Tenant, demo: SalesDemo, offeringIds: Map<string, string>, withSample = false): Promise<Tenant> {
    const saved = (await this.tenants.updateSettings(tenant.id, demo.settings)) ?? tenant;
    if (!withSample || !this.sales || !this.quotations) return saved;
    const sales = this.sales;
    const quotations = this.quotations;
    const memberIds = new Map<string, string>();
    for (const m of demo.seed.members) {
      const made = await sales.saveMember(tenant.id, null, { name: m.name, phone: m.phone, role: m.role, discountLimitPercent: m.discountLimitPercent, language: m.language ?? null });
      memberIds.set(m.id, made.id);
    }
    const team = await sales.listTeam(tenant.id);
    const manager = team.find((m) => m.role === "manager");
    const now = Date.now();
    let made = 0;
    for (const lead of demo.sample.leads) {
      const member = team.find((m) => m.id === memberIds.get(lead.by));
      if (!member) continue;
      const actor = sales.actorForMember(member);
      try {
        const e = lead.enquiry;
        const result = await sales.captureLead(tenant.id, actor, {
          company: lead.company,
          website: lead.website,
          trn: lead.trn,
          city: lead.city,
          industry: lead.industry,
          source: lead.source,
          contact: { name: lead.contact.name, title: lead.contact.title, phones: [lead.contact.phone], email: lead.contact.email },
          enquiry: e ? { title: e.title, project: e.project, location: e.location, details: e.details, valueMinor: e.valueMinor, followUpAt: e.followUpInDays === undefined ? undefined : new Date(now + e.followUpInDays * 86_400_000).toISOString(), followUpNote: e.followUpNote } : undefined,
          note: lead.note,
        });
        made += 1;
        if (result.enquiry && e && (e.stage || e.priority)) await sales.updateEnquiry(tenant.id, actor, result.enquiry.id, { stage: e.stage, priority: e.priority });
        const want = lead.quotation;
        if (!want) continue;
        const lines = want.lines.flatMap((l) => (offeringIds.has(l.productId) ? [{ offeringId: offeringIds.get(l.productId)!, quantity: l.quantity, discountPercent: l.discountPercent }] : []));
        if (!lines.length) continue;
        const draft = await quotations.draft(tenant.id, actor, { accountId: result.account.id, contactId: result.contact?.id, enquiryId: result.enquiry?.id, lines });
        if (want.state === "draft") continue;
        const submitted = await quotations.submit(tenant.id, actor, draft.id);
        if (want.state === "waiting") continue;
        if (submitted.quotation.status === "awaiting_approval" && manager) await quotations.decide(tenant.id, sales.actorForMember(manager), draft.id, { decision: "approve", note: "Agreed for this volume" });
        if (want.state === "approved") continue;
        await quotations.send(tenant.id, actor, draft.id);
        if (want.state === "won" || want.state === "lost") await quotations.close(tenant.id, actor, draft.id, { outcome: want.state, reason: want.lostReason });
      } catch (err) {
        // A sample that does not fit is left out; the company is created all the same.
        this.logger.warn(`demo sales ${tenant.slug}: sample for ${lead.company} skipped: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    this.logger.log(`demo sales ${tenant.slug}: ${team.length} team members, ${made} sample leads`);
    return saved;
  }

  /** A travel agency demo: what the assistant may say, and with the sample switched on, requests at different stages. */
  private async seedTravel(tenant: Tenant, demo: TravelDemo, offeringIds: Map<string, string>, withSample = false): Promise<Tenant> {
    const saved = (await this.tenants.updateSettings(tenant.id, demo.settings)) ?? tenant;
    if (!withSample || !this.travel || !this.customers || !this.orders) return saved;
    const today = localDateKey(new Date(), tenant.timezone || "Asia/Dubai");
    let made = 0;
    for (const s of demo.sample) {
      try {
        const customer = await this.customers.upsertCustomer(tenant.id, s.waId, s.customer);
        const details = { ...s.details, departOn: s.departIn === undefined ? undefined : addDays(today, s.departIn), returnOn: s.returnIn === undefined ? undefined : addDays(today, s.returnIn), packageId: s.packageId ? offeringIds.get(s.packageId) : undefined };
        const { order } = await this.travel.request({ tenantId: tenant.id, customerId: customer.id, details, language: tenant.defaultLanguage });
        made += 1;
        if (!s.quote) continue;
        await this.travel.quote(tenant.id, order.id, { ...s.quote, validUntil: addDays(today, 7) }, "demo");
        if (s.then) await this.orders.transition(tenant.id, order.id, "approve", "demo");
        if (s.then === "confirm") await this.orders.transition(tenant.id, order.id, "confirm", "demo");
      } catch (err) {
        this.logger.warn(`demo travel ${tenant.slug}: sample for ${s.customer} skipped: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    this.logger.log(`demo travel ${tenant.slug}: ${made} sample requests`);
    return saved;
  }

  /** The team side of an events demo: the people, the head count each package needs, and what the assistant and the public page say. */
  private async seedEvents(tenant: Tenant, demo: EventsDemo, offeringIds: Map<string, string>, withSample = false): Promise<Tenant> {
    if (!this.staffingRepo) return tenant;
    // The example team is for demos only: a real business adds its own people, so nobody is ever asked on a made-up number.
    if (withSample) for (const person of demo.staff) await this.staffingRepo.createStaff(tenant.id, { name: person.name, phone: person.phone, roles: person.roles, language: person.language ?? null });
    // The head counts are kept per package: follow the demo's package ids to the stored ones.
    const rules = (demo.settings.events ?? {}) as { staffing?: Record<string, Record<string, number>> };
    const staffing = Object.fromEntries(Object.entries(rules.staffing ?? {}).flatMap(([demoId, need]) => (offeringIds.has(demoId) ? [[offeringIds.get(demoId)!, need]] : [])));
    const saved = (await this.tenants.updateSettings(tenant.id, { ...demo.settings, events: { ...rules, staffing } })) ?? tenant;
    if (withSample) await this.seedEventRequests(saved, demo, offeringIds);
    return saved;
  }

  /**
   * A busy fortnight for a demo events business: requests at different stages, from just received
   * to confirmed with its team and advance payment. Customers and team have demo numbers, which
   * the platform never sends to WhatsApp.
   */
  private async seedEventRequests(tenant: Tenant, demo: EventsDemo, offeringIds: Map<string, string>, now = new Date()): Promise<void> {
    if (!this.events || !this.staffing || !this.staffingRepo || !this.customers || !this.money || !this.orders) return;
    const tz = tenant.timezone || "Asia/Dubai";
    const today = localDateKey(now, tz);
    let made = 0;
    for (const sample of demo.sample.events) {
      const offeringId = offeringIds.get(sample.packageId);
      if (!offeringId) continue;
      try {
        const customer = await this.customers.upsertCustomer(tenant.id, sample.waId, sample.customer);
        const { order, details } = await this.events.request({ tenantId: tenant.id, customerId: customer.id, offeringId, startAt: zonedToUtc(addDays(today, sample.inDays), sample.time, tz), eventType: sample.eventType, emirate: sample.emirate, venue: sample.venue, guests: sample.guests, notes: sample.notes, language: tenant.defaultLanguage, source: "whatsapp" });
        made += 1;
        if (sample.staffed !== "none") {
          const ownerAssigns = (await this.staffing.rules(tenant.id)).assign === "owner";
          const invited = (await this.staffingRepo.listAssignments(tenant.id, { orderId: order.id })).filter((a) => a.status === "invited");
          const team = await this.staffingRepo.listStaff(tenant.id);
          for (const [i, need] of details.requirements.entries()) {
            // "some": only the first role gets its people, and one place short when it needs more than one.
            const take = sample.staffed === "all" ? need.count : i === 0 ? Math.max(1, need.count - 1) : 0;
            if (ownerAssigns) {
              // The owner puts people on by hand: the first free people who can do the role.
              let placed = 0;
              for (const person of team.filter((x) => x.roles.includes(need.role))) {
                if (placed >= take) break;
                if (await this.staffing.assign(tenant.id, order.id, person.id, need.role).then(() => true, () => false)) placed += 1;
              }
            } else {
              for (const a of invited.filter((x) => x.role === need.role).slice(0, take)) await this.staffing.respond(tenant.id, a.id, true, { quiet: true });
            }
          }
        }
        if (sample.depositPaid && details.depositMinor > 0) await this.money.payOrder(tenant.id, order.id, { method: "transfer", amountMinor: details.depositMinor, note: "Advance payment", actor: "demo" });
        if (sample.confirmed) await this.orders.transition(tenant.id, order.id, "confirm", "demo");
      } catch (err) {
        // A sample that does not fit (the day is full) is left out; the business is created all the same.
        this.logger.warn(`demo events ${tenant.slug}: sample for ${sample.customer} skipped: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    this.logger.log(`demo events ${tenant.slug}: ${demo.staff.length} team members, ${made} sample requests`);
  }

  /** The class side of an academy demo: the weekly timetable, the passes it sells and what the assistant may say. */
  private async seedAcademy(tenant: Tenant, demo: AcademyDemo, ids: { offeringIds: Map<string, string>; resourceIds: Map<string, string> }, withPeople = false): Promise<Tenant> {
    if (!this.classes) return tenant;
    const scheduleIds = new Map<string, ClassSchedule>();
    const planIds = new Map<string, string>();
    for (const s of demo.schedules) {
      const offeringId = ids.offeringIds.get(s.offeringId);
      // A slot whose program did not make it across is dropped rather than left pointing nowhere.
      if (!offeringId) continue;
      const capacity = withPeople ? (demo.sample.capacity[s.id] ?? s.capacity) : s.capacity;
      const created = await this.classes.createSchedule(tenant.id, { offeringId, resourceId: s.resourceId ? ids.resourceIds.get(s.resourceId) : undefined, weekday: s.weekday, startTime: s.startTime, durationMinutes: s.durationMinutes, capacity, minAge: s.minAge, maxAge: s.maxAge, level: s.level, startsOn: s.startsOn, endsOn: s.endsOn, isActive: s.isActive });
      scheduleIds.set(s.id, created);
    }
    for (const p of demo.plans) {
      const created = await this.classes.createPlan(tenant.id, { name: p.name, sessions: p.sessions, validDays: p.validDays, priceMinor: p.priceMinor, offeringIds: p.offeringIds.map((o) => ids.offeringIds.get(o)).filter((o): o is string => !!o), sortOrder: p.sortOrder, isActive: p.isActive });
      planIds.set(p.id, created.id);
    }
    if (withPeople) await this.seedAcademyPeople(tenant, demo, scheduleIds, planIds);
    return (await this.tenants.updateSettings(tenant.id, demo.settings)) ?? tenant;
  }

  /**
   * A lived-in week for a demo academy: families with their children, passes, and places in last
   * week's classes (attendance marked) and the next two weeks' (one class full, with people
   * waiting). The families have no phone number and nothing is queued, so no message can go out.
   */
  private async seedAcademyPeople(tenant: Tenant, demo: AcademyDemo, schedules: Map<string, ClassSchedule>, planIds: Map<string, string>, now = new Date()): Promise<void> {
    if (!this.classes || !this.customers) return;
    const tz = tenant.timezone || "Asia/Dubai";
    const today = localDateKey(now, tz);
    const plans = new Map(demo.plans.map((p) => [p.id, p]));
    let seats = 0;
    for (const [f, family] of demo.sample.families.entries()) {
      const customer = await this.customers.upsertCustomer(tenant.id, `demo-family-${f + 1}`, family.name);
      for (const person of family.people) {
        const participant = await this.classes.createParticipant(tenant.id, customer.id, { name: person.name, birthYear: person.birthYear, level: person.level });
        const plan = person.planId ? plans.get(person.planId) : undefined;
        const validFrom = addDays(today, -14);
        const pass = plan
          ? await this.classes.createPass({ tenantId: tenant.id, customerId: customer.id, participantId: participant.id, planId: planIds.get(plan.id), name: plan.name[tenant.defaultLanguage] ?? plan.name.en ?? "Pass", sessionsTotal: plan.sessions, validFrom, validUntil: addDays(validFrom, plan.validDays - 1), offeringIds: [], pricePaidMinor: plan.priceMinor, createdBy: "demo" })
          : null;
        for (const key of person.schedules) {
          const schedule = schedules.get(key);
          if (!schedule) continue;
          for (const o of occurrences(schedule, addDays(today, -7), addDays(today, 13), tz)) {
            const past = o.startAt <= now;
            let seat: Awaited<ReturnType<ClassRepository["takeSeat"]>>;
            try {
              // Only classes still to come keep a waiting list.
              seat = await this.classes.takeSeat({ tenantId: tenant.id, scheduleId: schedule.id, date: o.date, startAt: zonedToUtc(o.date, schedule.startTime, tz).toISOString(), customerId: customer.id, participantId: participant.id, source: "demo", createdBy: "demo" }, schedule.capacity, !past);
            } catch (err) {
              if (err instanceof ClassFullError) continue;
              throw err;
            }
            seats += 1;
            if (seat.status !== "booked") continue;
            const used = pass ? await this.classes.usePass(tenant.id, pass.id, 1) : null;
            // Last week's classes have their attendance taken; roughly one in nine did not come.
            await this.classes.updateBooking(tenant.id, seat.id, { ...(used ? { passId: used.id } : {}), ...(past ? { status: seats % 9 === 4 ? "no_show" : "attended" } : {}) });
          }
        }
      }
    }
    this.logger.log(`demo academy ${tenant.slug}: ${demo.sample.families.length} sample families, ${seats} class places`);
  }

  /**
   * The operational side of a suite demo: a branch with its kitchen stations, the stock list with
   * opening levels, a recipe per menu item, suppliers, and the shop's settings. Every id is the
   * new tenant's own; the demo's ids only say what points at what.
   */
  private async seedSuite(tenant: Tenant, demo: CoffeeDemo, ids: { categoryIds: Map<string, string>; offeringIds: Map<string, string>; optionIds: Map<string, string> }, req: Pick<CreateTenantRequest, "modules" | "swatch">, keepLook = false): Promise<Tenant> {
    let firstBranchId: string | undefined;
    for (const b of demo.branches) {
      const stations = b.stations.map((st) => ({ ...st, categoryIds: st.categoryIds.map((c) => ids.categoryIds.get(c)).filter((c): c is string => !!c) }));
      const created = await this.suite.createBranch(tenant.id, { name: b.name, address: b.address ?? null, phone: b.phone ?? null, stations, sortOrder: b.sortOrder, isActive: b.isActive });
      firstBranchId ??= created.id;
    }
    const stockIds = new Map<string, { id: string; unitSize: number; costMinor: number }>();
    for (const i of demo.stockItems) {
      const created = await this.inventory.createItem(tenant.id, { name: i.name, category: i.category ?? null, kind: i.kind, baseUnit: i.baseUnit, unitLabel: i.unitLabel, unitSize: i.unitSize, reorderLevel: i.reorderLevel, costMinor: i.costMinor, isActive: i.isActive });
      stockIds.set(i.id, { id: created.id, unitSize: i.unitSize, costMinor: i.costMinor });
    }
    const recipes = new Map<string, Array<{ stockItemId: string; quantity: number; modifierOptionId?: string; appliesTo: CoffeeDemo["recipeLines"][number]["appliesTo"] }>>();
    for (const l of demo.recipeLines) {
      const offeringId = ids.offeringIds.get(l.offeringId);
      const stock = stockIds.get(l.stockItemId);
      const optionId = l.modifierOptionId ? ids.optionIds.get(l.modifierOptionId) : undefined;
      // A line whose item, stock or option did not make it across is dropped rather than left pointing nowhere.
      if (!offeringId || !stock || (l.modifierOptionId && !optionId)) continue;
      recipes.set(offeringId, [...(recipes.get(offeringId) ?? []), { stockItemId: stock.id, quantity: l.quantity, modifierOptionId: optionId, appliesTo: l.appliesTo }]);
    }
    for (const [offeringId, lines] of recipes) await this.inventory.setRecipe(tenant.id, offeringId, lines);
    for (const sup of demo.suppliers) await this.inventory.createSupplier(tenant.id, { name: sup.name, phone: sup.phone, email: sup.email, notes: sup.notes, leadDays: sup.leadDays, isActive: sup.isActive });
    if (firstBranchId) {
      const opening = demo.opening.flatMap((o) => {
        const stock = stockIds.get(o.stockItemId);
        return stock && o.units > 0 ? [{ tenantId: tenant.id, branchId: firstBranchId!, stockItemId: stock.id, type: "count" as const, quantity: o.units * stock.unitSize, unitCostMinor: stock.costMinor, note: "Opening stock" }] : [];
      });
      if (opening.length) await this.inventory.move(opening);
    }
    // The shop's own settings come from the demo; which modules it has and how it looks stay the operator's choice.
    const { modules: demoModules, theme: demoTheme, ...shop } = demo.settings;
    // A business that already exists keeps its own page, address and colours, and any setting it already has.
    if (keepLook) {
      const { site: _site, profile: _profile, ...own } = shop;
      return (await this.tenants.updateSettings(tenant.id, { ...Object.fromEntries(Object.entries(own).filter(([k]) => !(k in tenant.settings))), modules: req.modules ? SUITE_MODULES.filter((m) => req.modules!.includes(m)) : demoModules })) ?? tenant;
    }
    const theme = { ...(demoTheme as Record<string, unknown>), ...(req.swatch ? { swatch: req.swatch } : {}) };
    const modules = req.modules ? SUITE_MODULES.filter((m) => req.modules!.includes(m)) : demoModules;
    return (await this.tenants.updateSettings(tenant.id, { ...shop, modules, theme })) ?? tenant;
  }
}

export const publicOwner = (u: UserRecord) => ({ id: u.id, email: u.email, name: u.name });

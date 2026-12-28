import { randomBytes } from "node:crypto";
import { BadRequestException, Inject, Injectable, NotFoundException, UnauthorizedException, Optional } from "@nestjs/common";
import { localized, type Offering, type Tenant } from "@ordr/domain";
import type { ConversationAgent } from "../ai/agent";
import { chooseOptions, CommerceError, CommerceService, lineKey, liveGroups, wordForms } from "../commerce/commerce.service";
import { deliveryMinimum, OrderService } from "../orders/order.service";
import type { CartRecord, CatalogRepository, ConversationRepository, OrderRepository, TenantRepository, WebSessionRecord, WebSessionRepository } from "../ports";
import { toTracked, type TrackedOrder } from "../suite/store.service";
import { phoneDigits } from "../suite/suite-order.service";
import { demoSettings, listedInSearch, servesPublicPages, tenantTheme } from "../suite/types";
import { businessProfile, type BusinessProfile } from "../tenant-profile";
import { PromoService } from "../promo/promo.service";
import { promoSettings } from "../promo/types";
import { TOKENS } from "../tokens";
import { hashToken, WebChatService } from "../webchat/webchat.service";
import type { ListPhoto, ListReader } from "./list-reader";

export interface ShopProduct {
  id: string;
  categoryId?: string;
  name: string;
  priceMinor: number;
  /** The earlier price, for a product on offer. */
  wasMinor?: number;
  imageUrl?: string;
  soldOut?: boolean;
  /** Choices a customer makes for the product (a size): the price is priceMinor plus the chosen options' deltas. Absent when there are none. */
  modifierGroups?: ShopOptionGroup[];
}

export interface ShopOptionGroup {
  id: string;
  name: string;
  /** At least this many options must be chosen; 0 means optional. */
  minSelect: number;
  maxSelect: number;
  options: Array<{ id: string; name: string; priceDeltaMinor: number }>;
}

export interface PublicShop {
  slug: string;
  name: string;
  language: string;
  languages: string[];
  currency: string;
  /** False for demo and unfinished shops: pages carry "noindex". */
  indexable: boolean;
  /** True for a shop we built to show an owner what theirs could be: the page says so. */
  demo: boolean;
  theme: { primary: string; logoUrl?: string; tagline?: string };
  /** The shop's WhatsApp number in digits, for "Continue on WhatsApp". */
  whatsapp?: string;
  profile: BusinessProfile;
  deliveryFeeMinor: number;
  /** Delivery only from this basket total, in fils; 0 when any basket is delivered. */
  deliveryMinOrderMinor: number;
  fulfillmentTypes: string[];
  /** The assistant answers in the chat on the page. */
  /** The shop sends an offers flyer on WhatsApp; checkout then asks whether to send it. */
  offers: boolean;
  assistant: boolean;
  /** Shopping lists are read by the assistant: photos, any language, loose wording. */
  smartList: boolean;
  categories: Array<{ id: string; name: string; count: number; imageUrl?: string }>;
  products: ShopProduct[];
}

export interface BasketView {
  /** One line per product and chosen options; lineId names the line for PUT basket/lines/:lineId. */
  lines: Array<{ lineId: string; productId: string; name: string; optionIds: string[]; options: string[]; notes?: string; imageUrl?: string; quantity: number; unitPriceMinor: number; lineTotalMinor: number }>;
  count: number;
  subtotalMinor: number;
  currency: string;
}

export interface ListMatch {
  /** What the customer asked for. */
  asked: string;
  quantity: number;
  /** The product chosen for it; absent when the shop has nothing that fits. */
  product?: ShopProduct;
  /** Other products to swap to. */
  alternatives: ShopProduct[];
}

export interface CheckoutInput {
  name: string;
  phone: string;
  fulfillment: "delivery" | "pickup";
  address?: string;
  latitude?: number;
  longitude?: number;
  notes?: string;
  /** Ticked at checkout: this number may be sent the shop's offers. */
  offers?: boolean;
  language?: string;
}

const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const LANGUAGES = ["en", "ar"];
/** A grocery with no colours of its own wears a fresh green, not the coffee brown of the restaurant suite. */
const DEFAULT_PRIMARY = "#1E8A4C";
/** "On offer, was AED 12.50" in a product's description puts it in the Offers row with the old price struck through. */
const WAS_PRICE = /\bwas\s+(?:[A-Z]{3}\s*)?(\d+(?:\.\d{1,2})?)/i;
const CATALOGUE_TTL_MS = 30_000;

interface Catalogue {
  at: number;
  offerings: Offering[];
  byId: Map<string, Offering>;
  categories: Array<{ id: string; name: Record<string, string> }>;
}

/**
 * The public shopping site of a grocery: catalogue, a basket per visitor, shopping lists turned
 * into baskets, cash checkout and order tracking. The basket is the same server-side cart the
 * assistant fills, held by an anonymous web session, so the page, the pasted list and the chat
 * all work on one basket. Only grocery tenants have a shop; every other slug looks unknown.
 */
@Injectable()
export class ShopService {
  private readonly catalogues = new Map<string, Catalogue>();
  now: () => number = () => Date.now();

  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.ConversationRepository) private readonly customers: ConversationRepository,
    @Inject(TOKENS.WebSessionRepository) private readonly sessions: WebSessionRepository,
    @Inject(TOKENS.ListReader) private readonly reader: ListReader,
    @Inject(TOKENS.Agent) private readonly agent: ConversationAgent,
    @Inject(CommerceService) private readonly commerce: CommerceService,
    @Inject(OrderService) private readonly orderService: OrderService,
    @Inject(WebChatService) private readonly chat: WebChatService,
    @Optional() @Inject(PromoService) private readonly promo?: PromoService,
  ) {}

  async shopTenant(slug: string): Promise<Tenant> {
    const tenant = SUBDOMAIN.test(slug) ? await this.tenants.findBySlug(slug) : null;
    if (!tenant || tenant.blueprintId !== "grocery") throw new NotFoundException("no such shop");
    // A grocery shop has no other gate: it is public from the moment the tenant exists. So this
    // is the only thing standing between a retired demo and the open web.
    if (!servesPublicPages(tenant.settings)) throw new NotFoundException("no such shop");
    return tenant;
  }

  async shop(slug: string, requestedLanguage?: string): Promise<PublicShop> {
    const tenant = await this.shopTenant(slug);
    const language = this.language(tenant, requestedLanguage);
    const [catalogue, settings, blueprint, context] = await Promise.all([this.catalogue(tenant.id), this.orderService.settingsFor(tenant.id), this.orderService.blueprintFor(tenant.id), this.tenants.findContextById(tenant.id)]);
    const products = catalogue.offerings.map((o) => this.product(o, language, tenant.defaultLanguage));
    const categories = catalogue.categories
      .map((c) => {
        const own = products.filter((p) => p.categoryId === c.id);
        return { id: c.id, name: localized(c.name, language, tenant.defaultLanguage), count: own.length, imageUrl: own.find((p) => p.imageUrl)?.imageUrl };
      })
      .filter((c) => c.count > 0);
    const theme = tenantTheme(tenant.settings);
    // A logo alone (Settings > Branding) also makes a theme; the colour is the shop's own only once a swatch was chosen.
    const raw = tenant.settings.theme && typeof tenant.settings.theme === "object" ? (tenant.settings.theme as Record<string, unknown>) : {};
    const own = typeof raw.swatch === "string";
    const digits = (context?.channel.displayPhone ?? "").replace(/\D/g, "");
    return {
      slug: tenant.slug,
      name: tenant.name,
      language,
      languages: LANGUAGES,
      currency: settings.currency,
      indexable: listedInSearch(tenant.settings),
      demo: demoSettings(tenant.settings).isDemo,
      theme: { primary: own ? theme.primary : DEFAULT_PRIMARY, logoUrl: theme.logoUrl, tagline: theme.tagline },
      // Demo numbers start with 000 and open nothing in WhatsApp.
      whatsapp: digits.length >= 8 && !digits.startsWith("000") ? digits : undefined,
      profile: businessProfile(tenant.settings),
      deliveryFeeMinor: settings.deliveryFeeMinor,
      deliveryMinOrderMinor: deliveryMinimum(settings),
      fulfillmentTypes: ["delivery", "pickup"].filter((t) => blueprint.fulfillmentTypes.includes(t)),
      // Only a shop with the offers flyer asks at checkout whether to send offers.
      offers: promoSettings(tenant.settings).monthlyLimit > 0,
      assistant: this.agent.enabled,
      smartList: this.reader.smart,
      categories,
      products,
    };
  }

  /** A new visitor: an anonymous session that holds their basket and, when they open it, their chat. */
  async start(slug: string, language?: string): Promise<{ sessionId: string; token: string }> {
    const tenant = await this.shopTenant(slug);
    const { token, view } = await this.chat.start(tenant.slug, { language: language && LANGUAGES.includes(language) ? language : undefined });
    return { sessionId: view.sessionId, token };
  }

  /** The visitor behind a token; the token only works for the shop it was made in. */
  async visitor(slug: string, token: string | undefined): Promise<{ tenant: Tenant; session: WebSessionRecord }> {
    const tenant = await this.shopTenant(slug);
    const session = token ? await this.sessions.findByTokenHash(hashToken(token)) : null;
    if (!session || session.tenantId !== tenant.id) throw new UnauthorizedException("invalid session");
    await this.sessions.touch(session.id, new Date(this.now()));
    return { tenant, session };
  }

  async basket(tenant: Tenant, session: WebSessionRecord, requestedLanguage?: string): Promise<BasketView> {
    return this.present(tenant, await this.commerce.cart(tenant.id, session.customerId), requestedLanguage);
  }

  /** Sets how many of one product are in the basket; zero takes it out. */
  async setQuantity(tenant: Tenant, session: WebSessionRecord, productId: string, quantity: number, requestedLanguage?: string): Promise<BasketView> {
    const cart = await this.guard(() => this.commerce.setCartQuantity(tenant.id, session.customerId, { offeringId: productId, quantity, language: tenant.defaultLanguage, conversationId: session.conversationId }));
    return this.present(tenant, cart, requestedLanguage);
  }

  /** Sets one basket line (a product with its chosen options); zero takes it out. */
  async setLine(tenant: Tenant, session: WebSessionRecord, lineId: string, quantity: number, requestedLanguage?: string): Promise<BasketView> {
    const cart = await this.guard(() => this.commerce.setCartQuantity(tenant.id, session.customerId, { lineKey: lineId, quantity, language: tenant.defaultLanguage, conversationId: session.conversationId }));
    return this.present(tenant, cart, requestedLanguage);
  }

  /**
   * Adds several products at once, for a reviewed shopping list or one product with its options.
   * A single line with options chosen is one product picked on the page: a refusal ("only 2 left") is the answer.
   * Otherwise, as for a list, lines that cannot be added are skipped.
   */
  async addMany(tenant: Tenant, session: WebSessionRecord, lines: Array<{ productId: string; quantity: number; optionIds?: string[]; notes?: string }>, requestedLanguage?: string): Promise<BasketView & { skipped: string[] }> {
    const skipped: string[] = [];
    if (lines.length === 1 && (lines[0]!.optionIds || lines[0]!.notes)) {
      const [line] = lines;
      await this.guard(() => this.commerce.addToCart(tenant.id, session.customerId, { offeringId: line!.productId, optionIds: line!.optionIds, notes: line!.notes, quantity: line!.quantity, language: tenant.defaultLanguage, conversationId: session.conversationId }));
      return { ...(await this.basket(tenant, session, requestedLanguage)), skipped };
    }
    for (const line of lines) {
      try {
        await this.commerce.addToCart(tenant.id, session.customerId, { offeringId: line.productId, optionIds: line.optionIds, notes: line.notes, quantity: line.quantity, language: tenant.defaultLanguage, conversationId: session.conversationId });
      } catch (err) {
        if (!(err instanceof CommerceError)) throw err;
        skipped.push(line.productId);
      }
    }
    return { ...(await this.basket(tenant, session, requestedLanguage)), skipped };
  }

  async empty(tenant: Tenant, session: WebSessionRecord): Promise<BasketView> {
    await this.commerce.clearCart(tenant.id, session.customerId);
    return this.basket(tenant, session);
  }

  /** Reads a shopping list and proposes a product for every line. Changes nothing: the customer reviews it first. */
  async readList(tenant: Tenant, input: { text?: string; photo?: ListPhoto; language?: string }): Promise<{ smart: boolean; matches: ListMatch[] }> {
    if (!input.text?.trim() && !input.photo) throw new BadRequestException("write your list or add a photo of it");
    if (input.photo && !this.reader.smart) throw new BadRequestException("photos of a list cannot be read here yet: please type the list");
    const language = this.language(tenant, input.language);
    const catalogue = await this.catalogue(tenant.id, true);
    const sellable = catalogue.offerings.filter((o) => !soldOut(o));
    const lines = await this.reader.read({
      text: input.text,
      photo: input.photo,
      catalog: sellable.map((o) => ({ id: o.id, name: localized(o.name, tenant.defaultLanguage, tenant.defaultLanguage), priceMinor: o.priceMinor })),
      currency: sellable[0]?.currency ?? "AED",
    });
    const found = await this.commerce.searchMany(tenant.id, lines.map((l) => l.name), { plainFirst: true, limit: 60 });
    const view = (o: Offering) => this.product(o, language, tenant.defaultLanguage);
    const matches = lines.map((line, i): ListMatch => {
      // The reader saw the whole catalogue and found nothing: say so instead of offering the nearest name.
      if (line.productId === null) return { asked: line.name, quantity: line.quantity, product: undefined, alternatives: [] };
      const searched = shelfFirst(found[i]!.matches.map((m) => m.offering).filter(canSell), line.name, line.size);
      const picked = line.productId ? catalogue.byId.get(line.productId) : undefined;
      const chosen = picked && canSell(picked) ? picked : searched[0];
      const others = [...(line.alternativeIds ?? []).flatMap((id) => catalogue.byId.get(id) ?? []).filter(canSell), ...searched];
      const alternatives = [...new Map(others.filter((o) => o.id !== chosen?.id).map((o) => [o.id, o])).values()].slice(0, 5);
      return { asked: line.name, quantity: line.quantity, product: chosen ? view(chosen) : undefined, alternatives: alternatives.map(view) };
    });
    return { smart: this.reader.smart, matches };
  }

  /** Places the visitor's basket as a cash order for the person who gave their name and number. */
  async checkout(tenant: Tenant, session: WebSessionRecord, input: CheckoutInput): Promise<{ token: string; order: TrackedOrder }> {
    const name = input.name.trim().slice(0, 80);
    if (name.length < 2) throw new BadRequestException("please give your name");
    const phone = phoneDigits(input.phone);
    if (!phone) throw new BadRequestException("that phone number does not look right");
    const blueprint = await this.orderService.blueprintFor(tenant.id);
    if (!blueprint.fulfillmentTypes.includes(input.fulfillment)) throw new BadRequestException(`this shop does not offer ${input.fulfillment}`);
    // The order belongs to the person, found by their number, so the shop can message them and their later WhatsApp chat knows it.
    const customer = await this.customers.upsertCustomer(tenant.id, phone, name);
    const publicToken = randomBytes(16).toString("base64url");
    const { order } = await this.guard(() =>
      this.commerce.placeCashOrder(tenant.id, session.customerId, {
        fulfillmentType: input.fulfillment,
        address: input.address,
        latitude: input.latitude,
        longitude: input.longitude,
        notes: input.notes,
        source: "web",
        contact: { customerId: customer.id, name, phone },
        publicToken,
      }),
    );
    // Asked for at checkout, and never a reason for an order to fail.
    if (input.offers) await this.promo?.websiteOptIn(tenant, phone, name).catch(() => false);
    const settings = await this.orderService.settingsFor(tenant.id);
    return { token: publicToken, order: toTracked(order, this.language(tenant, input.language), settings.vatInclusive) };
  }

  async track(slug: string, token: string, requestedLanguage?: string): Promise<TrackedOrder> {
    const tenant = await this.shopTenant(slug);
    const order = token.length >= 16 ? await this.orders.findByPublicToken(token) : null;
    if (!order || order.tenantId !== tenant.id) throw new NotFoundException("no such order");
    const settings = await this.orderService.settingsFor(tenant.id);
    return toTracked(order, this.language(tenant, requestedLanguage), settings.vatInclusive);
  }

  private language(tenant: Tenant, requested?: string): string {
    return requested && LANGUAGES.includes(requested) ? requested : tenant.defaultLanguage;
  }

  private product(o: Offering, language: string, fallback: string): ShopProduct {
    const was = WAS_PRICE.exec(o.description?.en ?? "");
    const wasMinor = was ? Math.round(Number(was[1]) * 100) : undefined;
    return {
      id: o.id,
      categoryId: o.categoryId,
      name: localized(o.name, language, fallback),
      priceMinor: o.priceMinor,
      wasMinor: wasMinor && wasMinor > o.priceMinor ? wasMinor : undefined,
      imageUrl: o.imageUrl,
      soldOut: soldOut(o) || undefined,
      modifierGroups: optionGroups(o, language, fallback),
    };
  }

  private async present(tenant: Tenant, cart: CartRecord | null, requestedLanguage?: string): Promise<BasketView> {
    const language = this.language(tenant, requestedLanguage);
    const catalogue = await this.catalogue(tenant.id);
    // Prices and names come from the catalogue as it is now; a product that left the shop leaves the basket view.
    const lines = (cart?.items ?? []).flatMap((line) => {
      const o = catalogue.byId.get(line.offeringId);
      if (!o || line.variantId) return [];
      // An option that left the shop, or a size the product now needs, takes the line out of the view (and out of the order).
      let chosen;
      try {
        chosen = chooseOptions(o, (line.modifiers ?? []).map((m) => m.optionId), language);
      } catch {
        return [];
      }
      const names = new Map(liveGroups(o).flatMap((g) => g.options).map((op) => [op.id, localized(op.name, language, tenant.defaultLanguage)]));
      const unit = o.priceMinor + chosen.reduce((n, m) => n + m.priceDeltaMinor, 0);
      return [{ lineId: lineKey(line), productId: o.id, name: localized(o.name, language, tenant.defaultLanguage), optionIds: chosen.map((m) => m.optionId), options: chosen.map((m) => names.get(m.optionId) ?? m.title), ...(line.notes ? { notes: line.notes } : {}), imageUrl: o.imageUrl, quantity: line.quantity, unitPriceMinor: unit, lineTotalMinor: unit * line.quantity }];
    });
    return { lines, count: lines.reduce((n, l) => n + l.quantity, 0), subtotalMinor: lines.reduce((n, l) => n + l.lineTotalMinor, 0), currency: cart?.currency ?? catalogue.offerings[0]?.currency ?? "AED" };
  }

  /** The shop's sellable products, read once and kept for half a minute: every page view and basket change needs them. */
  private async catalogue(tenantId: string, fresh = false): Promise<Catalogue> {
    const cached = this.catalogues.get(tenantId);
    if (cached && !fresh && this.now() - cached.at < CATALOGUE_TTL_MS) return cached;
    const [categories, all] = await Promise.all([this.catalog.listCategories(tenantId), this.catalog.listAllOfferings(tenantId)]);
    const order = new Map(categories.map((c, i) => [c.id, i]));
    // Plain products only: one with sizes or colours to choose needs a page of its own, which a grocery shelf does not have.
    const offerings = all
      .filter((o) => o.isActive && o.type === "product" && !(o.variants ?? []).some((v) => v.isActive) && (!o.categoryId || order.has(o.categoryId)))
      .sort((a, b) => (order.get(a.categoryId ?? "") ?? 999) - (order.get(b.categoryId ?? "") ?? 999) || a.sortOrder - b.sortOrder);
    const catalogue: Catalogue = { at: this.now(), offerings, byId: new Map(offerings.map((o) => [o.id, o])), categories: categories.map((c) => ({ id: c.id, name: c.name })) };
    this.catalogues.set(tenantId, catalogue);
    return catalogue;
  }

  /** Runs a basket or order step, turning the shop's own refusals ("only 2 left") into a 400 the page can show. */
  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (err) {
      if (err instanceof CommerceError) throw new BadRequestException(err.message);
      throw err;
    }
  }
}

const soldOut = (o: Offering) => o.stock !== undefined && o.stock <= 0;

/** A product's choices for the page, in the visitor's language; undefined when it has none. */
function optionGroups(o: Offering, language: string, fallback: string): ShopOptionGroup[] | undefined {
  const groups = liveGroups(o).map((g) => ({ id: g.id, name: localized(g.name, language, fallback), minSelect: g.minSelect, maxSelect: g.maxSelect, options: g.options.map((op) => ({ id: op.id, name: localized(op.name, language, fallback), priceDeltaMinor: op.priceDeltaMinor })) }));
  return groups.length ? groups : undefined;
}
const canSell = (o: Offering) => o.isActive && !soldOut(o) && !(o.variants ?? []).some((v) => v.isActive);
const squash = (s: string) => s.toLowerCase().replace(/\s+/g, "");

/** How many of the words asked for are in the product's own name. */
function wordsNamed(o: Offering, terms: string[][]): number {
  const name = Object.values(o.name).join(" ").toLowerCase();
  return terms.filter((forms) => forms.some((f) => name.includes(f))).length;
}

/**
 * Orders search results for one line of a list when no model chose the product. The product's
 * own name has to carry the words asked for (both of two, most of more): a match on the category
 * alone is not the item, and "dragon fruit" is not any fruit. Among those, products from the
 * shelf where most of the matches sit come first, so "milk" is milk from the dairy shelf and not
 * a chocolate bar with milk in its name; then a product in the size that was asked for.
 */
function shelfFirst(results: Offering[], asked: string, size?: string): Offering[] {
  const terms = asked
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 1)
    .map(wordForms);
  if (terms.length === 0) return [];
  const needed = terms.length <= 2 ? terms.length : terms.length - 1;
  const fits = results.map((o) => ({ o, named: wordsNamed(o, terms) })).filter((x) => x.named >= needed);
  const shelf = new Map<string, number>();
  for (const { o } of fits) shelf.set(o.categoryId ?? "", (shelf.get(o.categoryId ?? "") ?? 0) + 1);
  const wanted = size ? squash(size) : null;
  const sized = (o: Offering) => (wanted && squash(Object.values(o.name).join(" ")).includes(wanted) ? 1 : 0);
  return fits
    .map((x, i) => ({ ...x, i }))
    .sort((a, b) => b.named - a.named || (shelf.get(b.o.categoryId ?? "") ?? 0) - (shelf.get(a.o.categoryId ?? "") ?? 0) || sized(b.o) - sized(a.o) || a.i - b.i)
    .map((x) => x.o);
}

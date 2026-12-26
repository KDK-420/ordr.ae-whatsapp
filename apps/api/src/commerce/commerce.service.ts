import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { type CartModifier, type DomainEvent, formatMoney, localized, type Offering, type Order, type ProductVariant, vatIncludedIn, vatOnTopOf } from "@ordr/domain";
import type { AppConfig } from "../config";
import { deliveryMinimum, OrderService } from "../orders/order.service";
import { type PaymentEvent, type PaymentProvider } from "../payments/payment-provider";
import type { BlueprintRegistry, CartLine, CartRecord, CartRepository, CatalogRepository, EventBus, OrderRepository, PaymentIntentRecord, PaymentIntentRepository, StockLine, WebhookReceiptRepository } from "../ports";
import { TOKENS } from "../tokens";

export class CommerceError extends Error {
  constructor(
    public readonly code: "not_found" | "out_of_stock" | "empty_cart" | "invalid" | "not_allowed",
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "CommerceError";
  }
}

export interface ProductMatch {
  offering: Offering;
  variant?: ProductVariant;
  priceMinor: number;
  available: boolean;
  stock?: number;
  /** The shelf the product sits on, in every language, so a reply can say "a cut fruit plate" when the name only says "plate". */
  categoryName?: Record<string, string>;
}

/** Retail order states (ADR 0004). */
export const RETAIL_STATES = { pendingPayment: "pending_payment", paid: "paid", failed: "failed", cancelled: "cancelled" } as const;

/** A product's option groups that can still be chosen, in their order, each with its live options in order. */
export function liveGroups(offering: Pick<Offering, "modifierGroups">) {
  return [...(offering.modifierGroups ?? [])]
    .map((g) => ({ ...g, options: g.options.filter((o) => o.isActive).sort((a, b) => a.sortOrder - b.sortOrder) }))
    .filter((g) => g.options.length > 0)
    .sort((a, b) => a.sortOrder - b.sortOrder);
}

/**
 * The options a customer chose for a product, checked against its groups: every option known,
 * every required group answered, no group over its limit. Answers them in the product's order.
 */
export function chooseOptions(offering: Pick<Offering, "name" | "modifierGroups">, optionIds: string[] | undefined, language = "en"): CartModifier[] {
  const groups = liveGroups(offering);
  const wanted = [...new Set(optionIds ?? [])];
  const product = localized(offering.name, language);
  for (const id of wanted) {
    if (!groups.some((g) => g.options.some((o) => o.id === id))) throw new CommerceError("invalid", `unknown option ${id} for ${product}`);
  }
  const chosen: CartModifier[] = [];
  for (const g of groups) {
    const picked = g.options.filter((o) => wanted.includes(o.id));
    const group = localized(g.name, language);
    if (picked.length < g.minSelect) throw new CommerceError("invalid", `choose ${group} for ${product}: ${g.options.map((o) => `${o.id} (${localized(o.name, language)})`).join(", ")}`);
    if (picked.length > g.maxSelect) throw new CommerceError("invalid", `choose at most ${g.maxSelect} for ${group}`);
    for (const o of picked) chosen.push({ groupId: g.id, optionId: o.id, title: localized(o.name, language), priceDeltaMinor: o.priceDeltaMinor });
  }
  return chosen;
}

/** Most a line's note may hold. */
export const MAX_LINE_NOTE = 200;

/** A line's note as kept: one line of text, trimmed and capped; nothing when empty. */
export function lineNote(text: string | undefined | null): string | undefined {
  const note = (text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LINE_NOTE).trim();
  return note || undefined;
}

/** A short fingerprint of a note, so a line's key stays short whatever the note says. */
function noteMark(note: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < note.length; i++) h = Math.imul(h ^ note.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** One basket line per product, variant, set of options and note. */
export function lineKey(line: { offeringId: string; variantId?: string; modifiers?: Array<{ optionId: string }>; notes?: string }): string {
  const key = [line.offeringId, line.variantId ?? "", ...(line.modifiers ?? []).map((m) => m.optionId)].join("~");
  return line.notes ? `${key}~#${noteMark(line.notes)}` : key;
}

/**
 * Catalog search, carts, checkout and payment outcomes. Every price comes from the catalog at
 * the moment of the call, stock is reserved atomically at checkout, and an order is paid only
 * when `applyPaymentEvent` receives a webhook the provider adapter verified.
 */
@Injectable()
export class CommerceService {
  private readonly logger = new Logger(CommerceService.name);

  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.CartRepository) private readonly carts: CartRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.PaymentIntentRepository) private readonly intents: PaymentIntentRepository,
    @Inject(TOKENS.WebhookReceiptRepository) private readonly receipts: WebhookReceiptRepository,
    @Inject(TOKENS.PaymentProvider) private readonly provider: PaymentProvider,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(TOKENS.EventBus) private readonly bus: EventBus,
    @Inject(OrderService) private readonly orderService: OrderService,
  ) {}

  /** Relevance search over names, descriptions and categories in every language, with an optional price ceiling. */
  async searchProducts(tenantId: string, query: string, opts: { maxPriceMinor?: number; language?: string; limit?: number } = {}): Promise<ProductMatch[]> {
    return (await this.searchMany(tenantId, [query], opts))[0]!.matches;
  }

  /**
   * Several searches over one read of the catalog: a shopping list is many items, and one round trip beats one per line.
   * A product that carries more of the words asked for comes first, wherever it carries them: "cut fruit" is every plate on
   * the "cut fruit" shelf before "Dragon Fruit", which has one of the two words in its name. Among those, a word in the
   * name beats one in the description or the category, and a word few products carry beats one most of them carry.
   * `total` counts the matches that carry as many of the words as the first one, the ones the limit left out too.
   */
  async searchMany(tenantId: string, queries: string[], opts: { maxPriceMinor?: number; language?: string; limit?: number; /** Among equal matches, the product with the shortest name first: "Farm potatoes" before "Sea salt potato chips". */ plainFirst?: boolean } = {}): Promise<Array<{ query: string; matches: ProductMatch[]; /** Matches as good as the first one (as many of the words), shown or not. */ total: number }>> {
    const [offerings, categories] = await Promise.all([this.catalog.listAllOfferings(tenantId), this.catalog.listCategories(tenantId)]);
    const shelves = new Map(categories.map((c) => [c.id, c.name as Record<string, string>]));
    const all = offerings
      .filter((o) => o.isActive && o.type === "product")
      .map((o) => {
        const name = searchText(Object.values(o.name).join(" "));
        const rest = searchText([...Object.values(o.description ?? {}), ...Object.values(shelves.get(o.categoryId ?? "") ?? {}), ...(o.variants ?? []).flatMap((v) => Object.values(v.name))].join(" "));
        return { o, name, words: new Set(name.split(/[^\p{L}\p{N}]+/u).filter(Boolean)), rest };
      });
    return queries.map((query) => {
      const terms = searchText(query).split(/[^\p{L}\p{N}.]+/u).filter((t) => t.length > 1).map(wordForms);
      const points = all.map((x) => terms.map((forms) => (forms.some((f) => x.words.has(f)) ? 3 : forms.some((f) => x.name.includes(f)) ? 2 : forms.some((f) => x.rest.includes(f)) ? 1 : 0)));
      // A word few products carry tells more than one most of them carry: in "فواكه مقطعة" the cut ones are the point, not "fruit".
      const weight = terms.map((_, i) => Math.log(1 + all.length / Math.max(1, points.filter((p) => p[i]! > 0).length)));
      const scored = all
        .map((x, j) => {
          const p = points[j]!;
          return { o: x.o, words: x.words.size, hits: terms.length === 0 ? 1 : p.filter((n) => n > 0).length, score: terms.length === 0 ? 1 : p.reduce((a: number, n, i) => a + n * weight[i]!, 0) };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.hits - a.hits || b.score - a.score || (opts.plainFirst ? a.words - b.words : 0) || a.o.sortOrder - b.o.sortOrder);
      const limit = opts.limit ?? 8;
      const matches: ProductMatch[] = [];
      let total = 0;
      let best = 0;
      for (const { o, hits } of scored) {
        const variants = (o.variants ?? []).filter((v) => v.isActive);
        const priceMinor = variants.length === 0 ? o.priceMinor : Math.min(...variants.map((v) => v.priceMinor ?? o.priceMinor));
        if (opts.maxPriceMinor !== undefined && priceMinor > opts.maxPriceMinor) continue;
        best ||= hits;
        if (hits === best) total++;
        if (matches.length >= limit) continue;
        const categoryName = shelves.get(o.categoryId ?? "");
        if (variants.length === 0) matches.push({ offering: o, priceMinor, available: o.stock === undefined || o.stock > 0, stock: o.stock, categoryName });
        else matches.push({ offering: o, priceMinor, available: variants.some((v) => v.stock === undefined || v.stock > 0), categoryName });
      }
      return { query, matches, total };
    });
  }

  async product(tenantId: string, offeringId: string): Promise<Offering | null> {
    const o = await this.catalog.getOffering(tenantId, offeringId);
    return o && o.isActive && o.type === "product" ? o : null;
  }

  async cart(tenantId: string, customerId: string): Promise<CartRecord | null> {
    return this.carts.findOpen(tenantId, customerId);
  }

  /** Adds or raises a line after checking the item exists and has stock for the requested total. */
  async addToCart(tenantId: string, customerId: string, input: { offeringId: string; variantId?: string; optionIds?: string[]; notes?: string; quantity: number; language?: string; conversationId?: string }): Promise<CartRecord> {
    if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 50) throw new CommerceError("invalid", "quantity must be between 1 and 50");
    const offering = await this.product(tenantId, input.offeringId);
    if (!offering) throw new CommerceError("not_found", "that product is not available");
    const variants = (offering.variants ?? []).filter((v) => v.isActive);
    let variant: ProductVariant | undefined;
    if (variants.length) {
      variant = variants.find((v) => v.id === input.variantId);
      if (!variant) throw new CommerceError("invalid", `choose a variant: ${variants.map((v) => `${v.id} (${localized(v.name, input.language ?? "en")})`).join(", ")}`);
    }
    const modifiers = chooseOptions(offering, input.optionIds, input.language ?? "en");
    const cart = (await this.carts.findOpen(tenantId, customerId)) ?? (await this.carts.create(tenantId, customerId, offering.currency, input.conversationId));
    const notes = lineNote(input.notes);
    const key = lineKey({ offeringId: offering.id, variantId: variant?.id, modifiers, notes });
    const existing = cart.items.find((l) => lineKey(l) === key);
    const wanted = (existing?.quantity ?? 0) + input.quantity;
    // Stock is the product's (or the variant's): every size of it in the basket counts.
    const alsoHeld = cart.items.filter((l) => l !== existing && l.offeringId === offering.id && (l.variantId ?? null) === (variant?.id ?? null)).reduce((n, l) => n + l.quantity, 0);
    const stock = variant ? variant.stock : offering.stock;
    if (stock !== undefined && stock < wanted + alsoHeld) throw new CommerceError("out_of_stock", `only ${stock} left of ${localized(offering.name, input.language ?? "en")}${variant ? ` ${localized(variant.name, input.language ?? "en")}` : ""}`, { available: stock });
    const unit = (variant?.priceMinor ?? offering.priceMinor) + modifiers.reduce((n, m) => n + m.priceDeltaMinor, 0);
    const title = localized(offering.name, input.language ?? "en");
    if (existing) {
      existing.quantity = wanted;
      existing.unitPriceMinor = unit;
      existing.lineTotalMinor = unit * wanted;
    } else {
      cart.items.push({ offeringId: offering.id, variantId: variant?.id, title, variantTitle: variant ? localized(variant.name, input.language ?? "en") : undefined, ...(modifiers.length ? { modifiers } : {}), ...(notes ? { notes } : {}), quantity: input.quantity, unitPriceMinor: unit, lineTotalMinor: unit * input.quantity });
    }
    cart.conversationId = input.conversationId ?? cart.conversationId;
    cart.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();
    return this.carts.save(cart);
  }

  async removeFromCart(tenantId: string, customerId: string, input: { offeringId: string; variantId?: string; optionIds?: string[]; quantity?: number }): Promise<CartRecord> {
    const cart = await this.carts.findOpen(tenantId, customerId);
    if (!cart) throw new CommerceError("not_found", "the cart is empty");
    // Without options named, the product's first line; with them, that exact line.
    const want = input.optionIds ? [...new Set(input.optionIds)].sort().join(",") : null;
    const line = cart.items.find((l) => l.offeringId === input.offeringId && (l.variantId ?? null) === (input.variantId ?? null) && (want === null || (l.modifiers ?? []).map((m) => m.optionId).sort().join(",") === want));
    if (!line) throw new CommerceError("not_found", "that item is not in the cart");
    const remove = input.quantity ?? line.quantity;
    line.quantity -= remove;
    line.lineTotalMinor = line.quantity * line.unitPriceMinor;
    cart.items = cart.items.filter((l) => l.quantity > 0);
    return this.carts.save(cart);
  }

  /** Totals with the tenant's VAT rules, recomputed from live catalog prices. */
  async quote(tenantId: string, cart: CartRecord): Promise<{ subtotalMinor: number; vatMinor: number; totalMinor: number; currency: string; repriced: boolean; items: CartLine[] }> {
    const s = await this.orderService.settingsFor(tenantId);
    let repriced = false;
    const items: CartLine[] = [];
    for (const line of cart.items) {
      const o = await this.product(tenantId, line.offeringId);
      if (!o) {
        repriced = true;
        continue;
      }
      const v = line.variantId ? (o.variants ?? []).find((x) => x.id === line.variantId && x.isActive) : undefined;
      if (line.variantId && !v) {
        repriced = true;
        continue;
      }
      // Options are priced from the catalogue as it is now; a line whose option was withdrawn drops out like a withdrawn product.
      let modifiers: CartModifier[];
      try {
        modifiers = line.modifiers?.length || liveGroups(o).some((g) => g.minSelect > 0) ? chooseOptions(o, (line.modifiers ?? []).map((m) => m.optionId)).map((m) => ({ ...m, title: line.modifiers?.find((x) => x.optionId === m.optionId)?.title ?? m.title })) : [];
      } catch {
        repriced = true;
        continue;
      }
      const unit = (v?.priceMinor ?? o.priceMinor) + modifiers.reduce((n, m) => n + m.priceDeltaMinor, 0);
      if (unit !== line.unitPriceMinor) repriced = true;
      items.push({ ...line, ...(modifiers.length ? { modifiers } : {}), unitPriceMinor: unit, lineTotalMinor: unit * line.quantity });
    }
    const subtotalMinor = items.reduce((n, l) => n + l.lineTotalMinor, 0);
    const vatMinor = s.vatInclusive ? vatIncludedIn(subtotalMinor, s.vatRate) : vatOnTopOf(subtotalMinor, s.vatRate);
    const totalMinor = s.vatInclusive ? subtotalMinor : subtotalMinor + vatMinor;
    return { subtotalMinor, vatMinor, totalMinor, currency: cart.currency, repriced, items };
  }

  /**
   * Reserves stock, creates the order in pending_payment and a hosted checkout. Returns the
   * link the customer pays at. Throws out_of_stock with the shortages when the catalog moved.
   */
  async checkout(tenantId: string, customerId: string, input: { conversationId?: string; source?: Order["source"]; fulfillmentType?: string; language?: string }): Promise<{ order: Order; intent: PaymentIntentRecord; repriced: boolean }> {
    const cart = await this.carts.findOpen(tenantId, customerId);
    if (!cart || cart.items.length === 0) throw new CommerceError("empty_cart", "the cart is empty");
    const q = await this.quote(tenantId, cart);
    if (q.items.length === 0) throw new CommerceError("not_found", "nothing in the cart is still available");
    const lines: StockLine[] = q.items.map((l) => ({ offeringId: l.offeringId, variantId: l.variantId, quantity: l.quantity }));
    const reserved = await this.catalog.reserveStock(tenantId, lines);
    if (!reserved.ok) throw new CommerceError("out_of_stock", `not enough stock: ${reserved.shortages.map((s) => `${this.lineTitle(q.items, s)} (${s.available} left)`).join(", ")}`, { shortages: reserved.shortages });
    const settings = await this.orderService.settingsFor(tenantId);
    const blueprint = this.blueprints.get(settings.tenant.blueprintId);
    const fulfillmentType = input.fulfillmentType ?? blueprint?.fulfillmentTypes[0] ?? "pickup";
    const eventId = randomUUID();
    let order: Order;
    try {
      order = await this.orders.create(
        {
          tenantId,
          customerId,
          conversationId: input.conversationId ?? cart.conversationId,
          kind: "order",
          initialStatus: RETAIL_STATES.pendingPayment,
          fulfillmentType,
          source: input.source ?? "web",
          items: q.items.map((l) => ({ offeringId: l.offeringId, variantId: l.variantId, variantTitle: l.variantTitle, title: l.title, quantity: l.quantity, unitPriceMinor: l.unitPriceMinor, modifiers: l.modifiers ?? [], lineTotalMinor: l.lineTotalMinor, ...(l.notes ? { notes: l.notes } : {}) })),
          currency: q.currency,
          subtotalMinor: q.subtotalMinor,
          deliveryFeeMinor: 0,
          vatMinor: q.vatMinor,
          totalMinor: q.totalMinor,
          paymentStatus: "pending",
          paymentMethod: this.provider.name,
        },
        (o) => this.event(eventId, "order.checkout_created", o, { totalMinor: o.totalMinor }),
      );
    } catch (err) {
      await this.catalog.releaseStock(tenantId, lines);
      throw err;
    }
    await this.publish(this.event(eventId, "order.checkout_created", order, { totalMinor: order.totalMinor }));
    const intentId = randomUUID();
    const expiresAt = new Date(Date.now() + this.config.CHECKOUT_MINUTES * 60_000);
    const checkout = await this.provider.createCheckout({ intentId, tenantId, orderId: order.id, amountMinor: order.totalMinor, currency: order.currency, description: `Order #${order.number}`, returnUrl: `${this.config.PUBLIC_BASE_URL}/pay/${intentId}` });
    const intent = await this.intents.create({ id: intentId, tenantId, orderId: order.id, provider: this.provider.name, amountMinor: order.totalMinor, currency: order.currency, checkoutUrl: checkout.checkoutUrl, providerRef: checkout.providerRef, expiresAt: expiresAt.toISOString() });
    cart.status = "checked_out";
    await this.carts.save(cart);
    this.logger.log(`order #${order.number} awaiting payment (${formatMoney(order.totalMinor, order.currency)}) via ${this.provider.name}`);
    return { order, intent, repriced: q.repriced };
  }

  /**
   * Turns the cart into an order paid on delivery or at pickup: no payment page. For shops whose
   * customers pay the driver, such as a grocery. Stock that is counted is taken at once, and given
   * back when the order cannot be created.
   */
  async placeCashOrder(
    tenantId: string,
    customerId: string,
    input: {
      fulfillmentType: "delivery" | "pickup";
      address?: string;
      latitude?: number;
      longitude?: number;
      notes?: string;
      conversationId?: string;
      source?: Order["source"];
      /** A website order: the basket is the visitor's, the order goes to the person who gave their name and number. */
      contact?: { customerId: string; name?: string; phone?: string };
      publicToken?: string;
    },
  ): Promise<{ order: Order; repriced: boolean }> {
    const cart = await this.carts.findOpen(tenantId, customerId);
    if (!cart || cart.items.length === 0) throw new CommerceError("empty_cart", "the cart is empty");
    const address = input.address?.trim().slice(0, 300) || undefined;
    const pinned = input.latitude !== undefined && input.longitude !== undefined;
    if (input.fulfillmentType === "delivery" && !address && !pinned) throw new CommerceError("invalid", "delivery needs an address or a shared location");
    const q = await this.quote(tenantId, cart);
    if (q.items.length === 0) throw new CommerceError("not_found", "nothing in the cart is still available");
    if (input.fulfillmentType === "delivery") {
      // Checked on today's prices, before any stock is held: a basket under the shop's minimum is picked up or topped up.
      const minimum = deliveryMinimum(await this.orderService.settingsFor(tenantId));
      if (minimum > 0 && q.totalMinor < minimum) {
        throw new CommerceError("invalid", `delivery is for orders of ${formatMoney(minimum, q.currency)} or more; this basket is ${formatMoney(q.totalMinor, q.currency)}, so add ${formatMoney(minimum - q.totalMinor, q.currency)} more or choose pickup`, { minimumMinor: minimum, shortMinor: minimum - q.totalMinor });
      }
    }
    const lines: StockLine[] = q.items.map((l) => ({ offeringId: l.offeringId, variantId: l.variantId, quantity: l.quantity }));
    const reserved = await this.catalog.reserveStock(tenantId, lines);
    if (!reserved.ok) throw new CommerceError("out_of_stock", `not enough stock: ${reserved.shortages.map((s) => `${this.lineTitle(q.items, s)} (${s.available} left)`).join(", ")}`, { shortages: reserved.shortages });
    let order: Order;
    try {
      order = await this.orderService.place({
        tenantId,
        customerId: input.contact?.customerId ?? customerId,
        // A website order has no chat with the person it belongs to, so nothing is sent to one.
        conversationId: input.contact ? undefined : input.conversationId ?? cart.conversationId,
        contactName: input.contact?.name,
        contactPhone: input.contact?.phone,
        publicToken: input.publicToken,
        cart: { currency: q.currency, subtotalMinor: q.subtotalMinor, items: q.items.map((l) => ({ offeringId: l.offeringId, variantId: l.variantId, variantTitle: l.variantTitle, title: l.title, quantity: l.quantity, unitPriceMinor: l.unitPriceMinor, modifiers: l.modifiers ?? [], lineTotalMinor: l.lineTotalMinor, ...(l.notes ? { notes: l.notes } : {}) })) },
        fulfillmentType: input.fulfillmentType,
        // A typed address has no coordinates; 0,0 marks "no pin", as on orders from the ordering website.
        deliveryLocation: input.fulfillmentType === "delivery" ? { latitude: pinned ? input.latitude! : 0, longitude: pinned ? input.longitude! : 0, address } : undefined,
        notes: input.notes?.trim().slice(0, 500) || undefined,
        paymentMethod: "cash",
        source: input.source ?? "whatsapp",
      });
    } catch (err) {
      await this.catalog.releaseStock(tenantId, lines);
      throw err;
    }
    cart.status = "checked_out";
    await this.carts.save(cart);
    return { order, repriced: q.repriced };
  }

  /**
   * Sets how many of a product are in the cart, for a shop page with plus and minus buttons:
   * zero removes the line. Products that come in variants are not sold this way.
   */
  /**
   * Sets one basket line to a quantity (0 removes it). The line is named by its key, or by the
   * product and its options; a product whose size must be chosen cannot be set without one.
   */
  async setCartQuantity(tenantId: string, customerId: string, input: { offeringId?: string; optionIds?: string[]; notes?: string; lineKey?: string; quantity: number; language?: string; conversationId?: string }): Promise<CartRecord | null> {
    if (!Number.isInteger(input.quantity) || input.quantity < 0 || input.quantity > 50) throw new CommerceError("invalid", "quantity must be between 0 and 50");
    const cart = await this.carts.findOpen(tenantId, customerId);
    let existing: CartLine | undefined;
    let offeringId = input.offeringId;
    let optionIds = input.optionIds;
    let notes = lineNote(input.notes);
    if (input.lineKey) {
      existing = cart?.items.find((l) => lineKey(l) === input.lineKey);
      if (!existing) throw new CommerceError("not_found", "that line is not in the basket");
      offeringId = existing.offeringId;
      optionIds = (existing.modifiers ?? []).map((m) => m.optionId);
      notes = existing.notes;
    } else {
      if (!offeringId) throw new CommerceError("invalid", "say which product");
      const want = [...new Set(optionIds ?? [])].sort().join(",");
      existing = cart?.items.find((l) => l.offeringId === offeringId && !l.variantId && (l.modifiers ?? []).map((m) => m.optionId).sort().join(",") === want && (l.notes ?? undefined) === notes);
    }
    if (input.quantity === 0) {
      if (!cart || !existing) return cart;
      cart.items = cart.items.filter((l) => l !== existing);
      return this.carts.save(cart);
    }
    if (!existing) return this.addToCart(tenantId, customerId, { offeringId: offeringId!, optionIds, notes, quantity: input.quantity, language: input.language, conversationId: input.conversationId });
    const offering = await this.product(tenantId, offeringId!);
    if (!offering) throw new CommerceError("not_found", "that product is not available");
    const modifiers = chooseOptions(offering, optionIds, input.language ?? "en");
    const alsoHeld = cart!.items.filter((l) => l !== existing && l.offeringId === offering.id && !l.variantId).reduce((n, l) => n + l.quantity, 0);
    if (offering.stock !== undefined && offering.stock < input.quantity + alsoHeld) throw new CommerceError("out_of_stock", `only ${offering.stock} left of ${localized(offering.name, input.language ?? "en")}`, { available: offering.stock });
    const unit = offering.priceMinor + modifiers.reduce((n, m) => n + m.priceDeltaMinor, 0);
    existing.quantity = input.quantity;
    existing.unitPriceMinor = unit;
    existing.lineTotalMinor = unit * input.quantity;
    cart!.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60_000).toISOString();
    return this.carts.save(cart!);
  }

  /** Empties the open cart, for a customer who wants to start over. */
  async clearCart(tenantId: string, customerId: string): Promise<void> {
    const cart = await this.carts.findOpen(tenantId, customerId);
    if (!cart) return;
    cart.items = [];
    await this.carts.save(cart);
  }

  /** Verifies the raw webhook, dedupes on the provider's event id and moves the order once. */
  async handleWebhook(rawBody: Buffer, headers: Record<string, string | string[] | undefined>): Promise<{ accepted: boolean; applied: boolean; order?: Order }> {
    const event = this.provider.verifyWebhook(rawBody, headers);
    if (!event) return { accepted: false, applied: false };
    return { accepted: true, ...(await this.applyPaymentEvent(event)) };
  }

  async applyPaymentEvent(event: PaymentEvent): Promise<{ applied: boolean; order?: Order }> {
    if (!(await this.receipts.claim(this.provider.name, event.eventId))) {
      this.logger.log(`payment event ${event.eventId} already processed; ignoring replay`);
      return { applied: false };
    }
    const intent = await this.intents.findById(event.intentId);
    if (!intent) {
      this.logger.warn(`payment event ${event.eventId} for unknown intent ${event.intentId}`);
      return { applied: false };
    }
    if (intent.status !== "pending") return { applied: false };
    if (event.status === "paid" && event.amountMinor !== undefined && event.amountMinor !== intent.amountMinor) {
      this.logger.error(`payment event ${event.eventId}: amount ${event.amountMinor} does not match intent ${intent.amountMinor}; not applied`);
      return { applied: false };
    }
    const order = await this.orders.findById(intent.tenantId, intent.orderId);
    if (!order) return { applied: false };
    if (event.status === "paid") {
      await this.intents.setStatus(intent.id, "paid", { providerRef: event.providerRef, paidAt: new Date() });
      const eventId = randomUUID();
      const updated = await this.orders.updatePayment(intent.tenantId, order.id, "paid", RETAIL_STATES.paid, { type: "order.paid", payload: { providerRef: event.providerRef } }, (o) => this.event(eventId, "order.status_changed", o, { from: order.status, to: RETAIL_STATES.paid }));
      await this.publish(this.event(eventId, "order.status_changed", updated, { from: order.status, to: RETAIL_STATES.paid }));
      this.logger.log(`order #${order.number} paid (${event.providerRef ?? event.eventId})`);
      return { applied: true, order: updated };
    }
    await this.intents.setStatus(intent.id, "failed", { providerRef: event.providerRef });
    await this.catalog.releaseStock(intent.tenantId, order.items.map((i) => ({ offeringId: i.offeringId, variantId: i.variantId, quantity: i.quantity })));
    const updated = await this.orders.updatePayment(intent.tenantId, order.id, "failed", RETAIL_STATES.failed, { type: "order.payment_failed", payload: { providerRef: event.providerRef } });
    return { applied: true, order: updated };
  }

  /** Releases stock and cancels orders whose checkout deadline passed. Run by the worker. */
  async expireCheckouts(now = new Date()): Promise<number> {
    const expired = await this.intents.listExpired(now);
    for (const intent of expired) {
      const order = await this.orders.findById(intent.tenantId, intent.orderId);
      await this.intents.setStatus(intent.id, "expired");
      if (order && order.status === RETAIL_STATES.pendingPayment) {
        await this.catalog.releaseStock(intent.tenantId, order.items.map((i) => ({ offeringId: i.offeringId, variantId: i.variantId, quantity: i.quantity })));
        await this.orders.updatePayment(intent.tenantId, order.id, "failed", RETAIL_STATES.cancelled, { type: "order.checkout_expired" });
      }
    }
    return expired.length;
  }

  async intent(intentId: string): Promise<{ intent: PaymentIntentRecord; order: Order } | null> {
    const intent = await this.intents.findById(intentId);
    if (!intent) return null;
    const order = await this.orders.findById(intent.tenantId, intent.orderId);
    return order ? { intent, order } : null;
  }

  async recentOrders(tenantId: string, customerId: string, limit = 5): Promise<Order[]> {
    const rows = await this.orders.listRecent(tenantId, { limit: 200 });
    return rows.filter((o) => o.customerId === customerId && o.kind === "order").slice(0, limit);
  }

  private lineTitle(items: CartLine[], s: StockLine): string {
    const l = items.find((i) => i.offeringId === s.offeringId && (i.variantId ?? null) === (s.variantId ?? null));
    return l ? `${l.title}${l.variantTitle ? ` ${l.variantTitle}` : ""}` : s.offeringId;
  }

  private event(id: string, type: string, order: Order, payload: Record<string, unknown>): DomainEvent {
    return { id, type, tenantId: order.tenantId, occurredAt: new Date().toISOString(), subject: { kind: "order", id: order.id }, payload: { orderNumber: order.number, customerId: order.customerId, status: order.status, ...payload } };
  }

  private async publish(event: DomainEvent): Promise<void> {
    try {
      await this.bus.publish(event);
    } catch (err) {
      this.logger.error(`event ${event.type} failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

/** Short vowels, shadda, sukun, Quranic marks and the tatweel: a name written "مقطّعات" is still found by "مقطعات". */
const ARABIC_MARKS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

/** Text as search compares it: lower case, Arabic without marks and with one spelling of alef, ya and ta marbuta. */
export function searchText(text: string): string {
  return text.toLowerCase().replace(ARABIC_MARKS, "").replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
}

/**
 * A search word with its plain singular and plural, so "tomatoes" finds "Tomato" and "egg" finds "Eggs". An Arabic word also
 * comes without "ال" / "وال" in front and without a feminine or plural ending, so "مقطعة" finds "ومقطّعات" and "الفواكه" finds
 * "فواكه". The word as given is always kept, so text compared without `searchText` still matches it.
 */
export function wordForms(term: string): string[] {
  const forms = new Set([term]);
  const plain = searchText(term);
  forms.add(plain);
  if (/\p{Script=Arabic}/u.test(plain)) {
    let stem = plain;
    for (const prefix of ["وال", "ال"]) {
      if (stem.startsWith(prefix) && stem.length - prefix.length >= 3) {
        stem = stem.slice(prefix.length);
        break;
      }
    }
    forms.add(stem);
    for (const ending of ["ات", "ه"]) {
      if (stem.endsWith(ending) && stem.length - ending.length >= 3) {
        forms.add(stem.slice(0, -ending.length));
        break;
      }
    }
  } else if (term.length > 3) {
    if (term.endsWith("ies")) forms.add(`${term.slice(0, -3)}y`);
    if (term.endsWith("es")) forms.add(term.slice(0, -2));
    if (term.endsWith("s")) forms.add(term.slice(0, -1));
    else forms.add(`${term}s`).add(`${term}es`);
  }
  return [...forms];
}

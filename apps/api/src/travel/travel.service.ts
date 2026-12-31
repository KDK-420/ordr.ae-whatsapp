import { Inject, Injectable } from "@nestjs/common";
import { addDays, localDateKey, localized, type Offering, type Order } from "@ordr/domain";
import { machineFor } from "@ordr/flow-schema";
import { OrderService } from "../orders/order.service";
import type { CatalogRepository, HandoffRequestRepository, OrderRepository } from "../ports";
import { TOKENS } from "../tokens";
import { travelTitle } from "./copy";
import { TRAVEL_FULFILLMENT, type TravelDetails, TravelError, type TravelQuote, type TravelRepository, type TravelRequest } from "./types";

/** Airlines sell up to nine seats in one booking; a larger party is a group fare. */
const MAX_SEATS = 9;
/** Asking twice for the same thing within this time returns the first request. */
const SAME_REQUEST_MS = 30 * 60_000;

export interface TravelRequestView {
  order: Order;
  details: TravelDetails;
  quote?: TravelQuote;
}

/**
 * A travel agency's requests. The assistant takes down what the traveller wants; the team finds
 * the fare or the package and sends a price; the traveller accepts it in the chat. Each request is
 * an Order (so it has a number, a status and a place on the board) with its travel details beside it.
 */
@Injectable()
export class TravelDeskService {
  /** Overridable clock so tests can pin "today". */
  now: () => Date = () => new Date();

  constructor(
    @Inject(TOKENS.TravelRepository) private readonly travel: TravelRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(OrderService) private readonly orderService: OrderService,
    @Inject(TOKENS.HandoffRequestRepository) private readonly handoffs: HandoffRequestRepository,
  ) {}

  /** The holiday packages on sale; prices are per person and "from". */
  async packages(tenantId: string): Promise<Offering[]> {
    const categories = await this.catalog.listCategories(tenantId);
    const lists = await Promise.all(categories.map((c) => this.catalog.listOfferings(tenantId, c.id)));
    return lists.flat().filter((o) => o.isActive);
  }

  async request(input: { tenantId: string; customerId: string; conversationId?: string; details: TravelDetails; language: string; source?: Order["source"] }): Promise<TravelRequestView & { existing: boolean }> {
    const settings = await this.orderService.settingsFor(input.tenantId);
    const details = await this.checked(input.tenantId, input.details, settings.tenant.timezone || "Asia/Dubai", input.language);
    const twin = (await this.mine(input.tenantId, input.customerId)).find((r) => r.order.status === "requested" && this.now().getTime() - Date.parse(r.order.createdAt) < SAME_REQUEST_MS && sameTrip(r.details, details));
    if (twin) return { ...twin, existing: true };

    const blueprint = await this.orderService.blueprintFor(input.tenantId);
    const title = travelTitle(details, input.language);
    const order = await this.orderService.placeThrough(input.tenantId, (outbox) =>
      this.orders.create(
        {
          tenantId: input.tenantId,
          customerId: input.customerId,
          conversationId: input.conversationId,
          kind: "order",
          initialStatus: machineFor(blueprint, "order").initial,
          fulfillmentType: TRAVEL_FULFILLMENT,
          source: input.source ?? "whatsapp",
          // No price yet: it is written when the team quotes.
          items: [{ offeringId: details.packageId ?? "", title, quantity: 1, unitPriceMinor: 0, modifiers: [], lineTotalMinor: 0 }],
          currency: settings.currency,
          subtotalMinor: 0,
          deliveryFeeMinor: 0,
          vatMinor: 0,
          totalMinor: 0,
          paymentStatus: "unpaid",
          notes: details.notes,
        },
        outbox,
      ),
    );
    await this.travel.save({ orderId: order.id, tenantId: input.tenantId, details });
    return { order, details, existing: false };
  }

  /** The traveller's own requests, newest first. */
  async mine(tenantId: string, customerId: string, limit = 10): Promise<TravelRequestView[]> {
    const orders = (await this.orders.listRecent(tenantId, { customerId, limit })).filter((o) => o.fulfillmentType === TRAVEL_FULFILLMENT);
    const found = await this.views(tenantId, orders);
    return orders.flatMap((order) => {
      const r = found.get(order.id);
      return r ? [{ order, details: r.details, quote: r.quote }] : [];
    });
  }

  async views(tenantId: string, orders: Order[]): Promise<Map<string, TravelRequest>> {
    const rows = orders.length ? await this.travel.list(tenantId, orders.map((o) => o.id)) : [];
    return new Map(rows.map((r) => [r.orderId, r]));
  }

  /** The team's price. Sends it to the traveller through the status notification; quoting again replaces the earlier price. */
  async quote(tenantId: string, orderId: string, input: { totalMinor: number; summary: string; validUntil: string }, actor: string): Promise<Order> {
    const order = await this.orders.findById(tenantId, orderId);
    const request = await this.travel.get(tenantId, orderId);
    if (!order || !request) throw new TravelError("not_found", "travel request not found");
    if (order.status !== "requested" && order.status !== "quoted") throw new TravelError("conflict", `a request that is ${order.status} cannot be quoted`);
    const tz = (await this.orderService.settingsFor(tenantId)).tenant.timezone || "Asia/Dubai";
    if (!isDate(input.validUntil) || input.validUntil < localDateKey(this.now(), tz)) throw new TravelError("invalid", "the price must be valid until today or later");
    if (!Number.isInteger(input.totalMinor) || input.totalMinor <= 0) throw new TravelError("invalid", "enter the total price");
    const quote: TravelQuote = { totalMinor: input.totalMinor, currency: order.currency, summary: input.summary.trim(), validUntil: input.validUntil, quotedAt: this.now().toISOString(), quotedBy: actor };
    await this.travel.save({ ...request, quote });
    const line = order.items[0]?.id;
    await this.orders.patch(tenantId, orderId, { subtotalMinor: input.totalMinor, totalMinor: input.totalMinor }, line ? [{ id: line, unitPriceMinor: input.totalMinor, lineTotalMinor: input.totalMinor }] : []);
    const updated = await this.orderService.transition(tenantId, orderId, "quote", actor);
    // The question to the team was "what does it cost": it is answered now. Any other open question, such as an urgent one, stays open.
    const open = order.conversationId ? await this.handoffs.findOpen(order.conversationId) : null;
    if (open?.reason && new RegExp(`#${order.number}\\b`).test(open.reason)) await this.handoffs.resolve(order.conversationId!, actor, this.now());
    return updated;
  }

  /** The traveller takes the price. Refused once the price has run out, so nobody is held to an old fare. */
  async accept(tenantId: string, customerId: string, number: number): Promise<TravelRequestView> {
    const view = await this.byNumber(tenantId, customerId, number);
    if (view.order.status !== "quoted" || !view.quote) throw new TravelError("conflict", view.order.status === "requested" ? "the team has not sent a price for this request yet" : `this request is already ${view.order.status}`);
    const tz = (await this.orderService.settingsFor(tenantId)).tenant.timezone || "Asia/Dubai";
    if (view.quote.validUntil < localDateKey(this.now(), tz)) throw new TravelError("conflict", "that price has expired; the team has to check it again");
    return { ...view, order: await this.orderService.transition(tenantId, view.order.id, "approve", "customer") };
  }

  /** Withdraws a request that is not booked yet. A confirmed booking is cancelled by the team, because the airline or hotel charges for it. */
  async withdraw(tenantId: string, customerId: string, number: number): Promise<TravelRequestView> {
    const view = await this.byNumber(tenantId, customerId, number);
    if (!["requested", "quoted"].includes(view.order.status)) throw new TravelError("conflict", `this request is ${view.order.status}, so only the team can cancel it and tell the traveller the charges`);
    return { ...view, order: await this.orderService.transition(tenantId, view.order.id, "cancel", "customer") };
  }

  private async byNumber(tenantId: string, customerId: string, number: number): Promise<TravelRequestView> {
    const view = (await this.mine(tenantId, customerId, 50)).find((r) => r.order.number === number);
    if (!view) throw new TravelError("not_found", `this traveller has no request #${number}`);
    return view;
  }

  /** What every request must get right before the team sees it. */
  private async checked(tenantId: string, d: TravelDetails, tz: string, language: string): Promise<TravelDetails> {
    const today = localDateKey(this.now(), tz);
    const bad = (message: string): never => {
      throw new TravelError("invalid", message);
    };
    // An existing booking may be in the past (a refund, a lost bag); a new trip may not.
    const past = d.service === "after_sale";
    for (const date of [d.departOn, d.returnOn]) {
      if (!date) continue;
      if (!isDate(date)) bad(`${date} is not a real date`);
      if (!past && date < today) bad(`${date} is in the past; today is ${today}`);
      if (!past && date > addDays(today, 540)) bad(`${date} is more than 18 months away; ask for the date again`);
    }
    if (d.departOn && d.returnOn && d.returnOn < d.departOn) bad("the return date is before the departure date");
    if (d.service === "hotel" && d.departOn && d.returnOn && d.returnOn === d.departOn) bad("check-out must be after check-in");
    if (d.from && d.to && d.from.trim().toLowerCase() === d.to.trim().toLowerCase() && d.service === "flight") bad("the departure and arrival city are the same");
    if ((d.infants ?? 0) > (d.adults ?? 1)) bad("each infant travels on an adult's lap, so there cannot be more infants than adults");
    if (d.service === "flight") {
      if (!d.from || !d.to || !d.departOn || !d.adults) bad("a flight request needs from, to, the departure date and the number of adults");
      if ((d.adults ?? 0) + (d.children ?? 0) > MAX_SEATS) bad(`more than ${MAX_SEATS} seats is a group booking: send it with service "group"`);
    }
    if (d.service === "hotel" && (!d.to || !d.departOn || !d.returnOn || !d.adults)) bad("a hotel request needs the city, check-in, check-out and the number of adults");
    if (d.service === "holiday" && ((!d.to && !d.packageId) || !d.adults)) bad("a holiday request needs a package or a destination, and the number of adults");
    if (d.service === "visa" && (!d.to || !d.nationality)) bad("a visa request needs the destination and the traveller's nationality");
    if (d.service === "after_sale" && !d.help) bad("say what help is needed");
    if (["group", "charter", "cruise", "activity", "transfer", "insurance"].includes(d.service) && !d.to) bad("a destination is needed");
    if (!d.packageId) return { ...d, packageName: undefined };
    const pack = await this.catalog.getOffering(tenantId, d.packageId);
    if (!pack || !pack.isActive) return bad("unknown package; use an id from list_packages");
    return { ...d, packageName: localized(pack.name, language) };
  }
}

const isDate = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

const KEYS: Array<keyof TravelDetails> = ["service", "from", "to", "departOn", "returnOn", "adults", "children", "infants", "rooms", "cabin", "nationality", "packageId", "help", "bookingReference"];
const norm = (v: unknown): string => String(v ?? "").trim().toLowerCase();
const sameTrip = (a: TravelDetails, b: TravelDetails): boolean => KEYS.every((k) => norm(a[k]) === norm(b[k]));

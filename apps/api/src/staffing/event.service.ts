import { Inject, Injectable } from "@nestjs/common";
import { addItem, quote as buildQuote, emptyCart, formatMoney, localDateKey, localized, type Offering, type Order } from "@ordr/domain";
import { MoneyService } from "../money/money.service";
import { OrderService } from "../orders/order.service";
import { formatDay, formatTime } from "../scheduling/format";
import { ANY_RESOURCE, BookingError, type Period, SchedulingService, type Slot } from "../scheduling/scheduling.service";
import { depositFor, requirementsFor } from "./rules";
import { type EventStaffing, StaffingService } from "./staffing.service";
import type { EventDetails, EventRules } from "./types";

export interface EventQuote {
  offering: Offering;
  totalMinor: number;
  depositMinor: number;
  currency: string;
  durationMinutes: number;
}

export interface EventRequestInput {
  tenantId: string;
  customerId: string;
  conversationId?: string;
  offeringId: string;
  startAt: Date;
  /** A station from the slot list, or left out for whichever is free. */
  resourceId?: string;
  eventType: string;
  emirate: string;
  venue: string;
  guests?: number;
  notes?: string;
  language: string;
  source?: Order["source"];
}

/** What the office sees of an event next to its order. */
export interface EventView extends EventDetails {
  /** Money received so far, less anything given back. */
  receivedMinor: number;
  depositPaid: boolean;
  staffing: EventStaffing | null;
}

const clean = (v: string, max: number): string => v.replace(/\s+/g, " ").trim().slice(0, max);

/**
 * The customer's side of an event: packages, the price with its advance payment, which start
 * times a station is free for, and the request itself. A request holds the station from the
 * first moment; the office confirms it once the advance payment is in.
 */
@Injectable()
export class EventService {
  constructor(
    @Inject(SchedulingService) private readonly scheduling: SchedulingService,
    @Inject(OrderService) private readonly orders: OrderService,
    @Inject(StaffingService) private readonly staffing: StaffingService,
    @Inject(MoneyService) private readonly money: MoneyService,
  ) {}

  /** The event packages: services only. An events business that also runs a shop keeps its coffee and food (products) out of this list. */
  async packages(tenantId: string): Promise<Offering[]> {
    return (await this.scheduling.services(tenantId)).filter((o) => o.type === "service");
  }

  rules(tenantId: string): Promise<EventRules> {
    return this.staffing.rules(tenantId);
  }

  /** One package; a shop item is not one. */
  private async package(tenantId: string, offeringId: string): Promise<Offering> {
    const offering = await this.scheduling.service(tenantId, offeringId);
    if (offering.type !== "service") throw new BookingError("unavailable", "that is not an event package");
    return offering;
  }

  /** The price of a package as the order will carry it, with the advance payment that confirms it. */
  async quote(tenantId: string, offeringId: string): Promise<EventQuote> {
    const [offering, settings, rules] = await Promise.all([this.package(tenantId, offeringId), this.orders.settingsFor(tenantId), this.staffing.rules(tenantId)]);
    const cart = addItem(emptyCart(offering.currency), { offeringId: offering.id, title: "", quantity: 1, unitPriceMinor: offering.priceMinor, modifiers: [] });
    const q = buildQuote(cart, { fulfillmentType: "at_venue", deliveryFeeMinor: 0, vatRate: settings.vatRate, vatInclusive: settings.vatInclusive });
    return { offering, totalMinor: q.totalMinor, depositMinor: depositFor(q.totalMinor, rules.depositPercent), currency: q.currency, durationMinutes: offering.durationMinutes ?? 0 };
  }

  /** Start times on a date for which a station is free through setup, service and dismantle. */
  async startTimes(tenantId: string, offeringId: string, date: string, opts: { period?: Period; forCustomerId?: string } = {}): Promise<Slot[]> {
    return this.scheduling.slots(tenantId, offeringId, ANY_RESOURCE, date, opts);
  }

  /** Whether the date can be booked at all: not too soon, not past the horizon, and something is free. */
  async dateOpen(tenantId: string, offeringId: string, date: string): Promise<boolean> {
    const settings = await this.scheduling.settings(tenantId);
    const today = localDateKey(this.scheduling.now(), settings.tz);
    if (date < today) return false;
    return (await this.startTimes(tenantId, offeringId, date)).length > 0;
  }

  /** Takes the request: books the station, keeps the event's details and starts asking the team. */
  async request(input: EventRequestInput): Promise<{ order: Order; details: EventDetails; quote: EventQuote }> {
    const venue = clean(input.venue, 200);
    const emirate = clean(input.emirate, 60);
    const eventType = clean(input.eventType, 60);
    if (venue.length < 3) throw new BookingError("unavailable", "the venue is needed: its name and area");
    if (!emirate) throw new BookingError("unavailable", "the emirate is needed");
    if (!eventType) throw new BookingError("unavailable", "the kind of event is needed");
    const rules = await this.staffing.rules(input.tenantId);
    await this.package(input.tenantId, input.offeringId);
    const { order, offering } = await this.scheduling.book({
      tenantId: input.tenantId,
      customerId: input.customerId,
      conversationId: input.conversationId,
      offeringId: input.offeringId,
      resourceId: input.resourceId ?? ANY_RESOURCE,
      startAt: input.startAt,
      language: input.language,
      notes: input.notes ? clean(input.notes, 500) : undefined,
      source: input.source,
    });
    const depositMinor = depositFor(order.totalMinor, rules.depositPercent);
    const details = await this.staffing.saveDetails({
      orderId: order.id,
      tenantId: input.tenantId,
      eventType,
      emirate,
      venue,
      guests: input.guests && input.guests > 0 ? Math.min(100_000, Math.round(input.guests)) : undefined,
      depositMinor,
      requirements: requirementsFor(rules, offering.id),
      setupMinutes: rules.setupMinutes,
      dismantleMinutes: rules.dismantleMinutes,
    });
    if (rules.allocateOn === "request") await this.staffing.allocate(input.tenantId, order.id);
    return { order, details, quote: { offering, totalMinor: order.totalMinor, depositMinor, currency: order.currency, durationMinutes: order.durationMinutes ?? 0 } };
  }

  /** The customer's coming events with their places, soonest first. */
  async upcoming(tenantId: string, customerId: string): Promise<Array<{ order: Order; details: EventDetails | null }>> {
    const rows = await this.scheduling.upcoming(tenantId, customerId);
    const details = await this.staffing.detailsFor(tenantId, rows.map((o) => o.id));
    return rows.map((order) => ({ order, details: details.find((d) => d.orderId === order.id) ?? null }));
  }

  /**
   * Moves the customer's event to another start time; the team is asked again for the new time.
   * `actor` is set when the office moves it for the customer ("user:<email>").
   */
  async move(tenantId: string, customerId: string, orderId: string, startAt: Date, actor?: string): Promise<Order> {
    const { order } = await this.scheduling.reschedule({ tenantId, customerId, orderId, resourceId: ANY_RESOURCE, startAt, actor });
    return order;
  }

  cancel(tenantId: string, customerId: string, orderId: string): Promise<Order> {
    return this.scheduling.cancel(tenantId, customerId, orderId);
  }

  /** Event details, money and team for the orders given; orders that are not events are left out. */
  async views(tenantId: string, orders: Order[]): Promise<Map<string, EventView>> {
    const out = new Map<string, EventView>();
    const details = await this.staffing.detailsFor(tenantId, orders.map((o) => o.id));
    if (details.length === 0) return out;
    const staffing = await this.staffing.staffingFor(tenantId, orders, details);
    await Promise.all(
      details.map(async (d) => {
        const money = await this.money.orderMoney(tenantId, d.orderId).catch(() => null);
        const receivedMinor = money ? money.paidMinor - money.refundedMinor : 0;
        out.set(d.orderId, { ...d, receivedMinor, depositPaid: d.depositMinor > 0 ? receivedMinor >= d.depositMinor : receivedMinor > 0, staffing: staffing.get(d.orderId) ?? null });
      }),
    );
    return out;
  }
}

/** "Sun 20 Dec, 18:00 to 23:00" in the tenant's zone. */
export function eventWhen(startAt: Date, durationMinutes: number, tz: string, language: string): string {
  const to = language === "ar" ? "إلى" : "to";
  return `${formatDay(localDateKey(startAt, tz), tz, language)}, ${formatTime(startAt, tz, language)} ${to} ${formatTime(new Date(startAt.getTime() + durationMinutes * 60_000), tz, language)}`;
}

/** "5 hours", "4.5 hours", "1 hour". */
export function hoursLabel(minutes: number, language: string): string {
  const h = Math.round((minutes / 60) * 10) / 10;
  if (language === "ar") return h === 1 ? "ساعة واحدة" : h === 2 ? "ساعتان" : `${h} ساعات`;
  return `${h} ${h === 1 ? "hour" : "hours"}`;
}

/** One line per package: "100 cups, 5 hours: AED 1,600.00". */
export function priceLine(o: Offering, language: string): string {
  return `${localized(o.name, language)}${o.durationMinutes ? `, ${hoursLabel(o.durationMinutes, language)}` : ""}: ${formatMoney(o.priceMinor, o.currency)}`;
}

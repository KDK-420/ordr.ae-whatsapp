import { Inject, Injectable, Optional } from "@nestjs/common";
import { machineFor } from "@ordr/flow-schema";
import { type Customer, isTerminal, localDateKey, type Order, type Resource, type StateMachine, zonedToUtc } from "@ordr/domain";
import { OrderService } from "../orders/order.service";
import type { BlueprintRegistry, ConversationRepository, OrderRepository, PropertyRepository, ResourceRepository } from "../ports";
import { localized } from "@ordr/domain";
import { EventService, type EventView } from "../staffing/event.service";
import { TOKENS } from "../tokens";

export type OrderScope = "board" | "active" | "all";

export interface OrderView extends Order {
  customer: { id: string; name?: string; waId?: string; language?: string } | null;
  /** Stays: the resort's name, for the board. */
  propertyName?: string;
  /** Events at a customer's venue: the place, the advance payment and the team. */
  event?: EventView;
  /** Transition events the merchant may apply from the current status, e.g. ["accept", "reject"]. */
  allowedEvents: string[];
  isTerminal: boolean;
}

export interface OrderListResult {
  orders: OrderView[];
  /** The tenant's blueprint state machine, so the UI can lay out columns and label events. */
  states: StateMachine;
}

export interface BookingListResult {
  bookings: OrderView[];
  resources: Resource[];
  states: StateMachine;
  timezone: string;
}

/** How long finished orders stay on the board. */
const DONE_WINDOW_MS = 24 * 60 * 60 * 1000;

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60_000;

@Injectable()
export class MerchantOrdersService {
  constructor(
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(TOKENS.ResourceRepository) private readonly resources: ResourceRepository,
    @Inject(TOKENS.PropertyRepository) private readonly properties: PropertyRepository,
    @Inject(OrderService) private readonly orderService: OrderService,
    @Optional() @Inject(EventService) private readonly events?: EventService,
  ) {}

  /**
   * The instants a dated request means, read in the shop's own timezone: `day` for one local day,
   * or `from` and `to` for a range of them, `to` being the last day asked for and included. Returns
   * null when nothing dated was asked for, so the caller falls back to the ordinary scopes.
   */
  async dayRange(tenantId: string, q: { day?: string; from?: string; to?: string }): Promise<{ from: Date; to: Date } | null> {
    const first = DATE_ONLY.test(q.day ?? "") ? q.day! : DATE_ONLY.test(q.from ?? "") ? q.from! : null;
    if (!first) return null;
    const { tenant } = await this.orderService.settingsFor(tenantId);
    const tz = tenant.timezone || "Asia/Dubai";
    const last = q.day ? first : DATE_ONLY.test(q.to ?? "") ? q.to! : localDateKey(new Date(), tz);
    if (last < first) return null;
    return { from: zonedToUtc(first, "00:00", tz), to: new Date(zonedToUtc(last, "00:00", tz).getTime() + DAY_MS) };
  }

  /** Every booking scheduled in [from, to), any status, plus the resources to lay them out by. */
  async bookings(tenantId: string, from: Date, to: Date): Promise<BookingListResult> {
    const settings = await this.orderService.settingsFor(tenantId);
    const blueprint = await this.blueprintOf(tenantId);
    const states = blueprint.orderStates;
    const [rows, resources] = await Promise.all([this.orders.listBookings(tenantId, { from, to }), this.resources.list(tenantId, { includeInactive: true })]);
    return { bookings: await this.present(rows, blueprint), resources, states, timezone: settings.tenant.timezone || "Asia/Dubai" };
  }

  /**
   * The Orders board. A business that takes bookings and also sells goods keeps two lists: its
   * events (`events`) and its shop orders (`shop`), each with its own status flow. Anyone else
   * has one flow and one list.
   */
  async list(tenantId: string, scope: OrderScope = "board", limit = 100, which?: "events" | "shop", day?: { from: Date; to: Date }): Promise<OrderListResult> {
    const blueprint = await this.blueprintOf(tenantId);
    const kinds = which === "shop" ? ["order"] : which === "events" ? ["booking", "appointment", "stay"] : undefined;
    const states = which === "shop" ? machineFor(blueprint, "order") : blueprint.orderStates;
    const active = states.states.filter((s) => !isTerminal(states, s));
    let rows: Order[];
    // A dated range answers "what did we take that day", whatever became of each order, so it
    // ignores the board's open-and-recently-done split and the scope with it.
    if (day) {
      rows = await this.orders.listRecent(tenantId, { kinds, limit, createdSince: day.from, createdUntil: day.to });
    } else if (scope === "all") {
      rows = await this.orders.listRecent(tenantId, { kinds, limit });
    } else if (scope === "active") {
      rows = await this.orders.listRecent(tenantId, { statuses: active, kinds, limit });
    } else {
      const [open, done] = await Promise.all([
        this.orders.listRecent(tenantId, { statuses: active, kinds, limit }),
        this.orders.listRecent(tenantId, { statuses: states.terminal, kinds, since: new Date(Date.now() - DONE_WINDOW_MS), limit }),
      ]);
      rows = [...open, ...done];
    }
    return { orders: await this.present(rows, blueprint), states };
  }

  async get(tenantId: string, orderId: string): Promise<OrderView | null> {
    const order = await this.orders.findById(tenantId, orderId);
    if (!order) return null;
    const [view] = await this.present([order], await this.blueprintOf(tenantId));
    return view ?? null;
  }

  /** Applies a blueprint event on behalf of a dashboard user. Throws like OrderService.transition. */
  async transition(tenantId: string, orderId: string, event: string, actor: string): Promise<OrderView> {
    const order = await this.orderService.transition(tenantId, orderId, event, actor);
    const [view] = await this.present([order], await this.blueprintOf(tenantId));
    return view!;
  }

  private async blueprintOf(tenantId: string) {
    const settings = await this.orderService.settingsFor(tenantId);
    const blueprint = this.blueprints.get(settings.tenant.blueprintId);
    if (!blueprint) throw new Error(`blueprint ${settings.tenant.blueprintId} not found`);
    return blueprint;
  }

  private async present(orders: Order[], blueprint: { orderStates: StateMachine; shopOrderStates?: StateMachine }): Promise<OrderView[]> {
    const tenantId = orders[0]?.tenantId;
    const [customers, properties] = await Promise.all([
      this.conversations.findCustomersByIds([...new Set(orders.map((o) => o.customerId))]),
      tenantId && orders.some((o) => o.propertyId) ? this.properties.list(tenantId, { includeInactive: true }) : Promise.resolve([]),
    ]);
    const byId = new Map<string, Customer>(customers.map((c) => [c.id, c]));
    // Only bookings can be events; other businesses never pay for the lookup.
    const eventViews = tenantId && this.events && orders.some((o) => o.fulfillmentType === "at_venue") ? await this.events.views(tenantId, orders.filter((o) => o.fulfillmentType === "at_venue")) : new Map<string, EventView>();
    const propertyNames = new Map(properties.map((p) => [p.id, localized(p.name, "en")]));
    return orders.map((order) => {
      const c = byId.get(order.customerId);
      const states = machineFor(blueprint, order.kind);
      return {
        ...order,
        customer: c ? { id: c.id, name: c.name, waId: c.waId, language: c.language } : null,
        propertyName: order.propertyId ? propertyNames.get(order.propertyId) : undefined,
        event: eventViews.get(order.id),
        allowedEvents: states.transitions.filter((t) => t.from === order.status).map((t) => t.on),
        isTerminal: isTerminal(states, order.status),
      };
    });
  }
}

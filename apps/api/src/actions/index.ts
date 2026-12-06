import { MapActionRegistry } from "@ordr/flow-schema";
import type { ClassService } from "../classes/class.service";
import type { OrderService } from "../orders/order.service";
import type { CatalogRepository } from "../ports";
import type { SchedulingService } from "../scheduling/scheduling.service";
import type { EventService } from "../staffing/event.service";
import { registerBookingActions } from "./booking.actions";
import { registerCartActions } from "./cart.actions";
import { registerCatalogActions } from "./catalog.actions";
import { registerClassActions } from "./class.actions";
import { registerEventActions } from "./event.actions";
import { registerOrderActions } from "./order.actions";

/** Every action a blueprint may call, bound to the tenant-scoped services behind it. */
export function createActionRegistry(deps: { catalog: CatalogRepository; orders: OrderService; scheduling?: SchedulingService; classes?: ClassService; events?: EventService }): MapActionRegistry {
  const registry = new MapActionRegistry();
  registerCatalogActions(registry, deps.catalog);
  registerCartActions(registry, deps.catalog);
  registerOrderActions(registry, deps.orders);
  if (deps.scheduling) registerBookingActions(registry, deps.scheduling);
  if (deps.classes) registerClassActions(registry, deps.classes, deps.scheduling);
  if (deps.events && deps.scheduling) registerEventActions(registry, deps.events, deps.scheduling);
  return registry;
}

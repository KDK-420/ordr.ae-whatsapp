import type { Category, Offering, Property, Resource } from "@ordr/domain";
import { type AcademyDemo, demoAcademy } from "./demo-academy";
import { type CoffeeDemo, demoCoffee } from "./demo-coffee";
import { demoCatalog } from "./demo-catalog";
import { type EventsDemo, demoEvents } from "./demo-events";
import { type GroceryDemo, demoGrocery } from "./demo-grocery";
import { demoResortCatalog } from "./demo-resort";
import { demoRetailCatalog } from "./demo-retail";
import { type SalesDemo, demoSales } from "./demo-sales";
import { demoSalonCatalog } from "./demo-salon";
import { demoSportsCatalog } from "./demo-sports";
import { demoTravel, type TravelDemo } from "./demo-travel";

export interface DemoData {
  categories: Category[];
  offerings: Offering[];
  resources: Resource[];
  /** Resorts for the resort vertical; empty elsewhere. */
  properties: Property[];
  /** Restaurant suite demo (branch, stations, stock, recipes, settings); only with the coffee set. */
  suite?: CoffeeDemo;
  /** Academy demo: the class timetable, the passes on sale and the facts the assistant shares. */
  academy?: AcademyDemo;
  /** Events demo: the team, the head count each package needs and the facts the assistant shares. */
  events?: EventsDemo;
  /** Sales Desk demo: a price list with units and lowest prices, the example team and a month of made-up leads. */
  sales?: SalesDemo;
  /** Grocery demo: the delivery terms and the facts the assistant shares. */
  grocery?: GroceryDemo;
  /** Travel agency demo: the facts the assistant shares and requests at different stages. */
  travel?: TravelDemo;
}

/** Demo sets besides a vertical's plain one. "coffee": the coffee shop for a restaurant or events business. "asas": the real catalogue of ASAS Al Madina Supermarket, for a grocery. "easemytrip": the published packages and policies of EaseMyTrip UAE, for a travel agency. */
export const DEMO_SETS = ["coffee", "asas", "easemytrip"] as const;
export type DemoSet = (typeof DEMO_SETS)[number];

/** The demo data that fits a vertical: salon services and staff, retail products with stock, four resorts with room types, sports courts, an academy timetable, event packages with a team, else the restaurant menu. */
export function demoDataFor(blueprintId: string, tenantId: string, set?: DemoSet): DemoData {
  if (blueprintId === "restaurant" && set === "coffee") {
    const coffee = demoCoffee(tenantId);
    return { categories: coffee.categories, offerings: coffee.offerings, resources: [], properties: [], suite: coffee };
  }
  if (blueprintId === "salon") return { ...demoSalonCatalog(tenantId), properties: [] };
  if (blueprintId === "grocery") {
    const grocery = demoGrocery(tenantId, set);
    return { categories: grocery.categories, offerings: grocery.offerings, resources: [], properties: [], grocery };
  }
  if (blueprintId === "retail") return { ...demoRetailCatalog(tenantId), properties: [] };
  if (blueprintId === "resort") return demoResortCatalog(tenantId);
  if (blueprintId === "sports") return { ...demoSportsCatalog(tenantId), properties: [] };
  if (blueprintId === "academy") {
    const academy = demoAcademy(tenantId);
    return { categories: academy.categories, offerings: academy.offerings, resources: academy.resources, properties: [], academy };
  }
  if (blueprintId === "events") {
    const events = demoEvents(tenantId);
    return { categories: events.categories, offerings: events.offerings, resources: events.resources, properties: [], events };
  }
  if (blueprintId === "travel") {
    const travel = demoTravel(tenantId, set);
    return { categories: travel.categories, offerings: travel.offerings, resources: [], properties: [], travel };
  }
  if (blueprintId === "sales") {
    const sales = demoSales(tenantId);
    return { categories: sales.categories, offerings: sales.offerings, resources: [], properties: [], sales };
  }
  // A distributor starts empty: its product list is its own, imported on the order desk (which also offers a sample list).
  if (blueprintId === "distributor") return { categories: [], offerings: [], resources: [], properties: [] };
  return { ...demoCatalog(tenantId), resources: [], properties: [] };
}

import type { Category, Offering, Property, Resource } from "@ordr/domain";
import { type AcademyDemo, demoAcademy } from "./demo-academy";
import { type CoffeeDemo, demoCoffee } from "./demo-coffee";
import { demoCatalog } from "./demo-catalog";
import { type EventsDemo, demoEvents } from "./demo-events";
import { demoResortCatalog } from "./demo-resort";
import { demoRetailCatalog } from "./demo-retail";
import { type SalesDemo, demoSales } from "./demo-sales";
import { demoSalonCatalog } from "./demo-salon";
import { demoSportsCatalog } from "./demo-sports";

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
}

/** Demo sets a restaurant can be seeded with besides the default menu. */
export const DEMO_SETS = ["coffee"] as const;
export type DemoSet = (typeof DEMO_SETS)[number];

/** The demo data that fits a vertical: salon services and staff, retail products with stock, four resorts with room types, sports courts, an academy timetable, event packages with a team, else the restaurant menu. */
export function demoDataFor(blueprintId: string, tenantId: string, set?: DemoSet): DemoData {
  if (blueprintId === "restaurant" && set === "coffee") {
    const coffee = demoCoffee(tenantId);
    return { categories: coffee.categories, offerings: coffee.offerings, resources: [], properties: [], suite: coffee };
  }
  if (blueprintId === "salon") return { ...demoSalonCatalog(tenantId), properties: [] };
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
  if (blueprintId === "sales") {
    const sales = demoSales(tenantId);
    return { categories: sales.categories, offerings: sales.offerings, resources: [], properties: [], sales };
  }
  return { ...demoCatalog(tenantId), resources: [], properties: [] };
}

import type { Endpoint, JsonSchema } from "../openapi";
import { appEndpoints } from "./app";
import { authEndpoints } from "./auth";
import { customerEndpoints } from "./customer";
import { staffEndpoints } from "./staff";
import { suiteEndpoints } from "./suite";

export interface EndpointGroup {
  endpoints: Endpoint[];
  /** Shared shapes, referenced with ref("Name"). Names are unique across groups. */
  schemas?: Record<string, JsonSchema>;
}

export const TAGS: { name: string; description: string }[] = [
  { name: "App", description: "Start here: launch settings for a business's own app (name, logo, colours, features). No login." },
  { name: "Store", description: "Customer app: a business's menu, prices, orders and order tracking. No login." },
  { name: "Events", description: "Customer app: event packages a business offers, free days and times, and a request for a quote. No login." },
  { name: "Sites", description: "Customer app: a booking business's public page (services, classes, rooms) and free times. No login." },
  { name: "Chat", description: "Customer app: chat with the business's assistant, as on its website. No login." },
  { name: "Media", description: "Pictures: load them (public) and upload them (staff)." },
  { name: "Auth", description: "Staff app: sign in, refresh the token, who am I." },
  { name: "Orders", description: "Staff app: WhatsApp and online orders, and moving them along." },
  { name: "Inbox", description: "Staff app: WhatsApp conversations with customers." },
  { name: "Catalog", description: "Staff app: categories, products and services." },
  { name: "Bookings", description: "Staff app: appointments and bookings." },
  { name: "Home", description: "Staff app: today's summary." },
  { name: "Suite", description: "Staff app: the business's branches, modules and live updates." },
  { name: "POS", description: "Staff app: the till. Price, ring up and take payment for counter orders." },
  { name: "KDS", description: "Staff app: the kitchen screen. Tickets and their progress." },
  { name: "Inventory", description: "Staff app: stock, recipes, suppliers and purchases." },
];

export const GROUPS: EndpointGroup[] = [appEndpoints, customerEndpoints, authEndpoints, staffEndpoints, suiteEndpoints];

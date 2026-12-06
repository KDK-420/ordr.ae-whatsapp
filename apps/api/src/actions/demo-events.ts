import type { Category, Offering, Resource, WeeklyHours } from "@ordr/domain";
import type { StaffMember } from "../staffing/types";

export interface EventsDemo {
  categories: Category[];
  offerings: Offering[];
  resources: Resource[];
  /** The people who work events. Their numbers are demo numbers, so no message ever leaves the platform. */
  staff: StaffMember[];
  /** Event rules (who each package needs), the facts the assistant may share and the public page. */
  settings: Record<string, unknown>;
  /** Made-up event requests for a demo, so the staff screens show a busy fortnight. Never loaded for a real business. */
  sample: EventsSample;
}

export interface EventsSample {
  events: Array<{
    /** Demo WhatsApp number of the customer (starts with 000, never reaches WhatsApp). */
    waId: string;
    customer: string;
    packageId: string;
    /** Days from today, and the start time on that day. */
    inDays: number;
    time: string;
    eventType: string;
    emirate: string;
    venue: string;
    guests?: number;
    notes?: string;
    /** How far along the request is: team answers recorded, the advance written down, the booking confirmed. */
    staffed: "all" | "some" | "none";
    depositPaid: boolean;
    confirmed: boolean;
  }>;
}

/**
 * Demo mobile coffee business: six cup packages priced per event, two coffee stations that can
 * each be at one event at a time, a team of baristas, assistants and drivers, and the head count
 * each package needs. Ids are stable so tests can use them.
 */
export function demoEvents(tenantId: string): EventsDemo {
  const categories: Category[] = [{ id: "cat_packages", tenantId, name: { en: "Coffee station packages", ar: "باقات ركن القهوة" }, sortOrder: 1, isActive: true }];

  const pack = (id: string, cups: number, hours: number, priceMinor: number, sortOrder: number): Offering => ({
    id,
    tenantId,
    categoryId: "cat_packages",
    type: "service",
    name: { en: `${cups} cups`, ar: `${cups} كوب` },
    description: {
      en: `${hours} hours of service. Hot and iced specialty coffee and mojitos, served by our baristas.`,
      ar: `${hours} ساعات خدمة. قهوة مختصة ساخنة وباردة وموهيتو يقدمها فريق الباريستا.`,
    },
    priceMinor,
    currency: "AED",
    durationMinutes: hours * 60,
    sortOrder,
    isActive: true,
    modifierGroups: [],
  });

  const offerings: Offering[] = [
    pack("pkg_30", 30, 3, 75000, 1),
    pack("pkg_50", 50, 4, 90000, 2),
    pack("pkg_70", 70, 5, 120000, 3),
    pack("pkg_100", 100, 5, 160000, 4),
    pack("pkg_150", 150, 5, 230000, 5),
    pack("pkg_200", 200, 5, 300000, 6),
  ];

  // A day that ends before it starts runs past midnight: events can start from 08:00 and service can run until 03:00.
  const day = [{ start: "08:00", end: "03:00" }];
  const hours: WeeklyHours = { sun: day, mon: day, tue: day, wed: day, thu: day, fri: day, sat: day };
  const station = (id: string, n: number): Resource => ({ id, tenantId, type: "asset", name: { en: `Coffee station ${n}`, ar: `ركن القهوة ${n}` }, hours, skills: [], sortOrder: n, isActive: true });
  const resources: Resource[] = [station("res_station_1", 1), station("res_station_2", 2)];

  // Invented people. Every number starts with 000: the platform keeps such messages in the inbox and never sends them to WhatsApp.
  const person = (n: number, name: string, roles: string[], language?: string): StaffMember => ({ id: `stf_${n}`, tenantId, name, phone: `00055501${String(n).padStart(2, "0")}`, roles, language, isActive: true, createdAt: new Date(0).toISOString() });
  const staff: StaffMember[] = [
    person(1, "Khalid Rahman", ["barista", "supervisor"], "ar"),
    person(2, "Maryam Yusuf", ["barista"], "ar"),
    person(3, "Joseph Santos", ["barista"]),
    person(4, "Aisha Noor", ["barista", "assistant"], "ar"),
    person(5, "Ravi Kumar", ["assistant"]),
    person(6, "Hassan Ali", ["assistant", "driver"], "ar"),
    person(7, "Lina Farouk", ["assistant"]),
    person(8, "Imran Sheikh", ["driver"]),
  ];

  const settings: Record<string, unknown> = {
    events: {
      staffing: {
        pkg_30: { barista: 1 },
        pkg_50: { barista: 1, assistant: 1 },
        pkg_70: { barista: 1, assistant: 1 },
        pkg_100: { barista: 2, assistant: 1 },
        pkg_150: { barista: 2, assistant: 2 },
        pkg_200: { barista: 3, assistant: 2 },
      },
    },
    profile: { hours: "Events every day, from 08:00 until late" },
    facts: [
      "We bring a specialty coffee station with professional baristas to weddings and other events, anywhere in the UAE.",
      "A booking is confirmed once 50% of the price is paid in advance. The rest is paid on the day of the event.",
      "Hours after midnight cost AED 100 for each extra hour, not including drinks.",
      "Hot coffee: Americano, Espresso, Flat White, Latte, Cappuccino, Cortado, Piccolo, Macchiato, Spanish Latte, Spanish Cortado, Matcha, Hot Chocolate, White Mocha, Dark Mocha, Salted Caramel, Saffron Latte.",
      "Iced coffee: Americano, Latte, Spanish Latte, Matcha, Ice Chocolate, White Mocha, Dark Mocha, Salted Caramel, Saffron Latte.",
      "Mojitos: Strawberry, Blueberry, Passion Fruit, Lemon Mint, Mixed Berry.",
      "Cups can be printed with a name or a logo. Ask the team for details.",
      "For a number of cups that is not in the packages, the team prepares a custom offer.",
    ],
    site: {
      published: true,
      headline: "Specialty coffee for your event",
      about: "A mobile coffee station with professional baristas for weddings, engagements, corporate events and family gatherings across the UAE. Hot and iced coffee, mojitos and cups printed for your occasion.",
    },
  };

  const sample: EventsSample = {
    events: [
      { waId: "0005550201", customer: "Noura Al Suwaidi", packageId: "pkg_100", inDays: 3, time: "18:00", eventType: "Wedding", emirate: "Dubai", venue: "Example Ballroom, Dubai Marina", guests: 120, staffed: "all", depositPaid: true, confirmed: true },
      { waId: "0005550202", customer: "Faisal Al Hammadi", packageId: "pkg_50", inDays: 5, time: "16:00", eventType: "Corporate event", emirate: "Abu Dhabi", venue: "Example Tower, Al Maryah Island", guests: 45, notes: "Company logo on the cups.", staffed: "all", depositPaid: true, confirmed: false },
      { waId: "0005550203", customer: "Hessa Al Mazrouei", packageId: "pkg_150", inDays: 6, time: "19:00", eventType: "Engagement", emirate: "Sharjah", venue: "Family villa, Al Khan", guests: 160, staffed: "some", depositPaid: false, confirmed: false },
      { waId: "0005550204", customer: "Omar Darwish", packageId: "pkg_30", inDays: 9, time: "10:00", eventType: "Family gathering", emirate: "Dubai", venue: "Example Residences, Jumeirah", staffed: "none", depositPaid: false, confirmed: false },
      { waId: "0005550205", customer: "Latifa Bin Rashid", packageId: "pkg_200", inDays: 12, time: "20:00", eventType: "Wedding", emirate: "Ras Al Khaimah", venue: "Example Beach Resort", guests: 250, notes: "Service may run past midnight.", staffed: "some", depositPaid: true, confirmed: false },
    ],
  };

  return { categories, offerings, resources, staff, settings, sample };
}

import type { Category, Offering } from "@ordr/domain";
import type { TravelDetails } from "../travel/types";

export interface TravelDemo {
  categories: Category[];
  offerings: Offering[];
  /** The facts the assistant may share. */
  settings: Record<string, unknown>;
  /** Made-up requests so the board has something on it. The customers have demo numbers that never reach WhatsApp. */
  sample: TravelSample[];
}

export interface TravelSample {
  waId: string;
  customer: string;
  /** Dates are days from today. */
  departIn?: number;
  returnIn?: number;
  packageId?: string;
  details: Omit<TravelDetails, "departOn" | "returnOn" | "packageId">;
  quote?: { totalMinor: number; summary: string };
  /** How far a quoted request went. */
  then?: "approve" | "confirm";
}

interface Pack {
  id: string;
  en: string;
  ar: string;
  nights: number;
  stars: number;
  price: number;
}

const SAMPLE: TravelSample[] = [
  { waId: "0005550301", customer: "Mariam Saleh", departIn: 21, returnIn: 28, details: { service: "flight", from: "Dubai", to: "London", adults: 2, children: 1, cabin: "economy", notes: "Prefers a direct morning flight, two checked bags." } },
  { waId: "0005550302", customer: "Arjun Menon", departIn: 45, returnIn: 50, packageId: "trv_kerala", details: { service: "holiday", adults: 2, notes: "Anniversary trip, would like a houseboat night if possible." }, quote: { totalMinor: 412000, summary: "Example quote: return flights from Dubai, 5 nights with breakfast, airport transfers. One checked bag each." } },
  { waId: "0005550303", customer: "Sofia Reyes", departIn: 14, returnIn: 17, details: { service: "hotel", to: "Istanbul", adults: 2, rooms: 1, notes: "Walking distance to Sultanahmet, breakfast included." }, quote: { totalMinor: 138000, summary: "Example quote: 4-star hotel, 3 nights, breakfast, free cancellation until 7 days before arrival." }, then: "approve" },
  { waId: "0005550304", customer: "Hamad Al Ketbi", departIn: 60, details: { service: "visa", to: "France", nationality: "Jordanian", adults: 2 } },
  { waId: "0005550305", customer: "Priya Nair", departIn: 5, details: { service: "after_sale", help: "date_change", bookingReference: "EXAMPLE1", notes: "Wants to fly two days later than booked." } },
  { waId: "0005550306", customer: "Daniel Okafor", departIn: 90, returnIn: 96, details: { service: "group", from: "Abu Dhabi", to: "Tbilisi", adults: 24, notes: "Company trip, needs a meeting room on day two." } },
];

const GENERIC: Pack[] = [
  { id: "trv_georgia", en: "Georgia", ar: "جورجيا", nights: 4, stars: 4, price: 2400 },
  { id: "trv_kerala", en: "Kerala", ar: "كيرلا", nights: 5, stars: 4, price: 2100 },
  { id: "trv_turkey", en: "Istanbul and Cappadocia", ar: "إسطنبول وكابادوكيا", nights: 6, stars: 4, price: 3600 },
  { id: "trv_maldives", en: "Maldives", ar: "المالديف", nights: 4, stars: 5, price: 5900 },
  { id: "trv_bali", en: "Bali", ar: "بالي", nights: 6, stars: 4, price: 3900 },
];

/**
 * EaseMyTrip UAE, from its public pages (easemytrip.ae/holidays, /terms.html and /contact-us.html, read on
 * 31 December 2026). Starting prices are the ones its holiday page showed as "priced on 29 December".
 * Built so the company can see what its assistant would do: it is not a live connection to its systems.
 */
const EASEMYTRIP: Pack[] = [
  { id: "trv_goa", en: "Goa", ar: "غوا", nights: 3, stars: 3, price: 1765 },
  { id: "trv_kerala", en: "Kerala", ar: "كيرلا", nights: 5, stars: 3, price: 1800 },
  { id: "trv_bali", en: "Bali", ar: "بالي", nights: 5, stars: 3, price: 3030 },
  { id: "trv_singapore", en: "Singapore", ar: "سنغافورة", nights: 4, stars: 3, price: 3050 },
  { id: "trv_srilanka", en: "Sri Lanka", ar: "سريلانكا", nights: 6, stars: 4, price: 3370 },
  { id: "trv_thailand", en: "Thailand", ar: "تايلاند", nights: 4, stars: 3, price: 4120 },
  { id: "trv_switzerland", en: "Switzerland", ar: "سويسرا", nights: 6, stars: 4, price: 6150 },
];

const EASEMYTRIP_FACTS = [
  "Phone in the UAE: +971 4 566 2367 and +971 4 303 5888. Email: care@easemytrip.ae.",
  "Offices: EaseMyTrip Middleeast DMCC, 1103 Fortune Tower, Cluster C, JLT, Dubai. EaseMyTrip Tours LLC, 2113 Al Manara Tower, Business Bay, Dubai.",
  "Opening hours are not known here: ask the team rather than guessing.",
  "Holiday starting prices are per person, for two people sharing, with flights from Dubai and the hotel. They were priced on 29 December 2026 and change until booking.",
  "Cancelling a flight: the airline's own charges, plus a service charge of AED 25 per passenger per sector for domestic or AED 50 per passenger per sector for international flights.",
  "Changing a flight: an admin fee of AED 25 per passenger for domestic or AED 50 per passenger for international flights, plus any airline charges and fare difference.",
  "Tickets are non-refundable, non-changeable and non-transferable unless the fare says otherwise. Convenience fees and travel insurance fees are not refunded.",
  "Travellers can also cancel online under My Booking at mybookings.easemytrip.ae, or by email to care@easemytrip.ae. For a flight within 24 hours, contact the airline directly first, then send the cancellation request.",
  "Refunds are processed after the airline has refunded the agency: about 72 hours to a credit card and about 7 days by net banking after that.",
  "A refund for an unused ticket must be claimed within 180 days of the travel date.",
  "Most airlines do not allow a name change. Some allow a spelling correction for a fee, at their discretion.",
  "Payment: Visa and Mastercard, bank transfer or cash deposit. Full payment is needed before a booking is confirmed. The e-ticket is sent within 24 to 48 hours of full payment.",
  "Some economy fares do not include checked baggage; the booking confirmation shows it. Baggage can be added later, usually at a higher price.",
  "A passport should be valid for at least 6 months beyond the return date.",
  "Infants are under 2 years and travel on an adult's lap, one per adult. Children are 2 to 11 years. Both need proof of age and must travel with someone aged 16 or older.",
  "Pregnant travellers may need a medical clearance dated within 7 days before travel.",
];

const GENERIC_FACTS = [
  "Package prices are per person, for two people sharing, with flights from the UAE and the hotel. The team confirms the exact price for the traveller's dates.",
  "A booking is confirmed once it is paid in full. The team sends the payment details in this chat.",
  "Changing or cancelling depends on the fare or hotel rules. The team says what it costs before anything is changed.",
  "A passport should be valid for at least 6 months beyond the return date.",
];

/** A travel agency demo. "easemytrip" loads that company's published packages, policies and contacts; otherwise an invented agency. */
export function demoTravel(tenantId: string, set?: string): TravelDemo {
  const own = set === "easemytrip";
  const categories: Category[] = [{ id: "cat_holidays", tenantId, name: { en: "Holiday packages from the UAE", ar: "باقات العطلات من الإمارات" }, sortOrder: 1, isActive: true }];
  const offerings = (own ? EASEMYTRIP : GENERIC).map(
    (p, i): Offering => ({
      id: p.id,
      tenantId,
      categoryId: "cat_holidays",
      type: "service",
      name: { en: `${p.en}, ${p.nights} nights`, ar: `${p.ar}، ${p.nights} ليالٍ` },
      description: { en: `Flights from ${own ? "Dubai" : "the UAE"} and a ${p.stars}-star hotel. Starting price per person, two sharing.`, ar: `رحلات من ${own ? "دبي" : "الإمارات"} وفندق ${p.stars} نجوم. السعر يبدأ من هذا المبلغ للشخص عند مشاركة شخصين.` },
      priceMinor: p.price * 100,
      currency: "AED",
      sortOrder: i + 1,
      isActive: true,
      modifierGroups: [],
    }),
  );
  return { categories, offerings, // The company has not asked for a public page under its name: only the chat and the dashboard show this demo.
    settings: { facts: own ? EASEMYTRIP_FACTS : GENERIC_FACTS, ...(own ? { site: { published: false } } : {}) }, sample: SAMPLE };
}

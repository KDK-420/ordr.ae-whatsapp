import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { BetaRunnableTool } from "@anthropic-ai/sdk/lib/tools/BetaRunnableTool";
import { formatMoney, localized } from "@ordr/domain";
import { z } from "zod";
import { statusLabel } from "../actions/copy";
import { travellers, travelTitle } from "../travel/copy";
import type { TravelDeskService, TravelRequestView } from "../travel/travel.service";
import { AFTER_SALE_KINDS, TRAVEL_SERVICES, type TravelDetails } from "../travel/types";

export interface TravelToolContext {
  tenantId: string;
  customerId: string;
  conversationId: string;
  language: string;
  source: "web" | "whatsapp";
  /** Wraps a tool so its calls are recorded and its errors become words. */
  traced: <I>(name: string, run: (args: I) => Promise<string>) => (args: I) => Promise<string>;
  /** Puts the thread in front of the team, with the reason they see. */
  alertTeam: (reason: string) => void;
}

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe("YYYY-MM-DD");
const NEW_TRIP = TRAVEL_SERVICES.filter((s) => s !== "after_sale") as [string, ...string[]];

/** What a travel agency's assistant can do: show packages, take a request, follow it, accept or withdraw it. */
export function travelTools(ctx: TravelToolContext, travel: TravelDeskService): BetaRunnableTool[] {
  const { tenantId, customerId, conversationId, language, source } = ctx;
  const line = (r: TravelRequestView): string => {
    const price = r.quote ? `, quoted ${formatMoney(r.quote.totalMinor, r.quote.currency)} in total, valid until ${r.quote.validUntil}: ${r.quote.summary.replace(/\s+/g, " ")}` : "";
    return `#${r.order.number} ${travelTitle(r.details, language)}${travellers(r.details, "en") ? ` (${travellers(r.details, "en")})` : ""}: ${statusLabel(r.order.status, "en")}${price}`;
  };
  return [
    betaZodTool({
      name: "list_packages",
      description: "The holiday packages this agency has on offer, with ids and the starting price per person. The only prices you may quote besides a quote from my_requests.",
      inputSchema: z.object({}),
      run: ctx.traced("list_packages", async () => {
        const rows = await travel.packages(tenantId);
        if (rows.length === 0) return "No packages are listed. Take a holiday request and the team will prepare one.";
        return `${rows.map((p) => `${p.id}: ${localized(p.name, language)} - from ${formatMoney(p.priceMinor, p.currency)} per person${p.description ? ` (${localized(p.description, language)})` : ""}${p.imageUrl ? " [photo]" : ""}`).join("\n")}\nThese are starting prices. The team confirms the exact price for the traveller's dates.`;
      }),
    }),
    betaZodTool({
      name: "request_trip",
      description:
        "Sends a new travel request to the team, who find the fare or package and send a price in this chat. Call only after you restated the details and the traveller agreed. Flights: from, to, depart_on, adults; return_on for a return trip. Hotels: to (the city), depart_on as check-in, return_on as check-out, adults. Holidays: package_id or to, and adults. Visas: to and nationality. More than 9 seats, corporate travel, school or religious groups: service 'group'.",
      inputSchema: z.object({
        service: z.enum(NEW_TRIP),
        from: z.string().max(80).optional().describe("Departure city, or pickup place for a transfer"),
        to: z.string().max(80).optional().describe("Destination city or country"),
        depart_on: DATE.optional(),
        return_on: DATE.optional(),
        adults: z.number().int().min(1).max(500).optional().describe("12 years and older"),
        children: z.number().int().min(0).max(100).optional().describe("2 to 11 years"),
        infants: z.number().int().min(0).max(50).optional().describe("Under 2 years"),
        rooms: z.number().int().min(1).max(100).optional(),
        cabin: z.enum(["economy", "premium_economy", "business", "first"]).optional(),
        nationality: z.string().max(60).optional(),
        budget: z.string().max(80).optional(),
        package_id: z.string().optional().describe("From list_packages"),
        notes: z.string().max(600).optional().describe("Everything else the team needs: more cities, flexible dates, preferred airline or time, baggage, hotel stars or area, children's ages, special needs"),
      }),
      run: ctx.traced("request_trip", async (a) => {
        const details: TravelDetails = {
          service: a.service as TravelDetails["service"], from: a.from, to: a.to, departOn: a.depart_on, returnOn: a.return_on, adults: a.adults, children: a.children, infants: a.infants,
          rooms: a.rooms, cabin: a.cabin, nationality: a.nationality, budget: a.budget, packageId: a.package_id, notes: a.notes,
        };
        const r = await travel.request({ tenantId, customerId, conversationId, details, language, source });
        if (r.existing) return `This was already sent as request #${r.order.number}; nothing new was sent. The team is working on it.`;
        ctx.alertTeam(`Travel request #${r.order.number}: ${travelTitle(r.details, "en")}`);
        return `Request #${r.order.number} is with the team: ${travelTitle(r.details, language)}. Nothing is booked or held yet. The team will send the price in this chat.`;
      }),
    }),
    betaZodTool({
      name: "request_booking_help",
      description: "Sends the team a request about a booking the traveller already has: date change, cancellation, refund status, name correction, baggage, seat or meal, check-in, ticket or invoice, a flight the airline changed or cancelled, special assistance. Ask for the booking reference first; send without it when they do not have it.",
      inputSchema: z.object({
        help: z.enum(AFTER_SALE_KINDS),
        booking_reference: z.string().max(40).optional().describe("Booking id or airline PNR, as the traveller wrote it"),
        travel_on: DATE.optional().describe("Date of the affected trip"),
        urgent: z.boolean().default(false).describe("True when the trip is within 48 hours, or the traveller is at the airport or stranded"),
        notes: z.string().max(600).describe("What they want, in their words: new dates, the correct spelling, which bag"),
      }),
      run: ctx.traced("request_booking_help", async (a) => {
        const details: TravelDetails = { service: "after_sale", help: a.help, bookingReference: a.booking_reference, departOn: a.travel_on, notes: `${a.urgent ? "URGENT. " : ""}${a.notes}` };
        const r = await travel.request({ tenantId, customerId, conversationId, details, language, source });
        if (r.existing) return `The team already has this as request #${r.order.number}; nothing new was sent.`;
        ctx.alertTeam(`${a.urgent ? "URGENT: " : ""}request #${r.order.number}, ${travelTitle(r.details, "en")}`);
        return `Request #${r.order.number} is with the team: ${travelTitle(r.details, language)}. Nothing has been changed, cancelled or refunded yet; the team confirms any charges here first.${a.urgent ? " It is marked urgent: also give the agency's phone number from the business details or facts, and suggest contacting the airline directly." : ""}`;
      }),
    }),
    betaZodTool({
      name: "my_requests",
      description: "This traveller's requests with their numbers, status and any price the team sent. Call for 'where is my quote', 'is my trip booked', and before accepting or withdrawing one.",
      inputSchema: z.object({}),
      run: ctx.traced("my_requests", async () => {
        const rows = await travel.mine(tenantId, customerId);
        return rows.length ? rows.map(line).join("\n") : "No travel requests from this traveller yet.";
      }),
    }),
    betaZodTool({
      name: "accept_quote",
      description: "Accepts the team's price for a request, after the traveller clearly said yes to that price. The team then takes payment and issues the booking.",
      inputSchema: z.object({ request_number: z.number().int().positive() }),
      run: ctx.traced("accept_quote", async ({ request_number }) => {
        const r = await travel.accept(tenantId, customerId, request_number);
        ctx.alertTeam(`Quote accepted for request #${request_number}: ${travelTitle(r.details, "en")}, ${formatMoney(r.quote!.totalMinor, r.quote!.currency)}`);
        return `Quote for request #${request_number} accepted at ${formatMoney(r.quote!.totalMinor, r.quote!.currency)}. It is not booked yet: the team checks the seats or rooms, collects the traveller names and arranges payment, then confirms here.`;
      }),
    }),
    betaZodTool({
      name: "withdraw_request",
      description: "Withdraws a request that is not booked yet, after the traveller confirmed. For a booking that is confirmed or ticketed use request_booking_help with 'cancellation'.",
      inputSchema: z.object({ request_number: z.number().int().positive() }),
      run: ctx.traced("withdraw_request", async ({ request_number }) => {
        await travel.withdraw(tenantId, customerId, request_number);
        return `Request #${request_number} is withdrawn. Nothing was booked, so there is nothing to pay.`;
      }),
    }),
  ];
}

/** How to gather what the team needs, and what an assistant must never promise about travel. */
export const TRAVEL_RULES = [
  "- Work out what they need: a flight, a hotel, a holiday, a visa, an activity, a transfer, insurance, a cruise, group or business travel, or help with a booking they already have. Use everything they already said and ask only for what is missing, one or two details per message.",
  "- Flights: from, to, date, one way or return, how many adults, children (2 to 11) and infants (under 2), and the cabin only if they care. Hotels: city, check-in, check-out, guests, rooms. Holidays: show two or three packages that fit from list_packages, or take the destination, dates, travellers and budget. Visas: destination, nationality, travel date. Trips with several cities go in one request, with every leg and date in the notes.",
  "- Before sending, restate the request in two or three short lines with the dates written out, and ask whether to send it. When they agree, call request_trip at once; do not ask twice. When one message needs two services, such as a flight and a hotel, send one request for each unless a package covers both.",
  "- Then give the request number and say the team will send the price here. Never promise when.",
  "- You cannot see live fares, seats, rooms, flight status or bookings. Never state or estimate a fare, an airline's schedule, or whether seats are left; the only prices you may give are starting prices from list_packages and a quote shown by my_requests. When asked 'how much is a flight', offer to send the request for a price.",
  "- A trip is booked only when my_requests shows it as confirmed. A quote that was accepted is not a booking yet. You cannot see payments: when they say they paid or send a receipt, thank them and call hand_over_to_human.",
  "- When a price from the team is in the chat and the traveller says yes, call my_requests if you are unsure which one, then accept_quote. If they want something changed, call hand_over_to_human with the request number and the change.",
  "- Changes, cancellations and refunds: share the agency's policy from the business facts when it is there, say the airline's or hotel's own charges come on top, and send request_booking_help. Never say what a refund will be, or that something is refundable.",
  "- Visas and entry rules: never say a visa is guaranteed, or that someone does or does not need one, or how long it takes. Say the team checks it for their passport and that the embassy decides.",
  "- Urgent: a trip within 48 hours, a cancelled flight, someone at the airport or stranded. Send request_booking_help with urgent true straight away, even with details missing, and give the agency's phone number.",
  "- Never ask for card numbers, passport numbers or photos of a passport in this chat. If one is sent, do not repeat any number from it; say the team will collect travel documents securely when they book.",
];

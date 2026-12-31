/** Client for travel requests: what the traveller asked for and the price the team sends. */
import { call, type OrderView } from "./api";

export interface TravelDetails {
  service: string;
  from?: string;
  to?: string;
  departOn?: string;
  returnOn?: string;
  adults?: number;
  children?: number;
  infants?: number;
  rooms?: number;
  cabin?: string;
  nationality?: string;
  budget?: string;
  packageName?: string;
  help?: string;
  bookingReference?: string;
  notes?: string;
}

export interface TravelQuote {
  totalMinor: number;
  currency: string;
  summary: string;
  validUntil: string;
  quotedAt: string;
  quotedBy: string;
}

export interface TravelView {
  details: TravelDetails;
  quote?: TravelQuote;
}

export const sendQuote = (id: string, input: { totalMinor: number; summary: string; validUntil: string }) =>
  call<OrderView>(`/merchant/travel/${encodeURIComponent(id)}/quote`, { method: "POST", body: JSON.stringify(input) });

export const SERVICE_LABEL: Record<string, string> = {
  flight: "Flight",
  hotel: "Hotel",
  holiday: "Holiday",
  visa: "Visa",
  activity: "Activities",
  transfer: "Transfer",
  insurance: "Travel insurance",
  cruise: "Cruise",
  charter: "Charter",
  group: "Group or business travel",
  after_sale: "Help with a booking",
};

export const HELP_LABEL: Record<string, string> = {
  date_change: "Date change",
  cancellation: "Cancellation",
  refund_status: "Refund status",
  name_correction: "Name correction",
  baggage: "Baggage",
  seat_or_meal: "Seat or meal",
  check_in: "Check-in",
  ticket_or_invoice: "Ticket or invoice",
  schedule_change: "Changed or cancelled by the airline",
  special_assistance: "Special assistance",
  other: "Booking question",
};

export const CABIN_LABEL: Record<string, string> = { economy: "Economy", premium_economy: "Premium economy", business: "Business class", first: "First class" };

/** What a traveller can ask an agency for. Everything is a request the team prices or settles; nothing is ticketed by the assistant. */
export const TRAVEL_SERVICES = ["flight", "hotel", "holiday", "visa", "activity", "transfer", "insurance", "cruise", "charter", "group", "after_sale"] as const;
export type TravelService = (typeof TRAVEL_SERVICES)[number];

/** Help with a booking the traveller already has, wherever it was made with the agency. */
export const AFTER_SALE_KINDS = ["date_change", "cancellation", "refund_status", "name_correction", "baggage", "seat_or_meal", "check_in", "ticket_or_invoice", "schedule_change", "special_assistance", "other"] as const;
export type AfterSaleKind = (typeof AFTER_SALE_KINDS)[number];

export interface TravelDetails {
  service: TravelService;
  from?: string;
  to?: string;
  /** Local dates, YYYY-MM-DD. For a stay these are check-in and check-out. */
  departOn?: string;
  returnOn?: string;
  adults?: number;
  /** 2 to 11 years. */
  children?: number;
  /** Under 2 years. */
  infants?: number;
  rooms?: number;
  cabin?: "economy" | "premium_economy" | "business" | "first";
  nationality?: string;
  budget?: string;
  /** Holiday package from the catalog, with its name when the request was made. */
  packageId?: string;
  packageName?: string;
  /** Help with an existing booking. */
  help?: AfterSaleKind;
  bookingReference?: string;
  /** Anything else the traveller said: flexible dates, more cities, baggage, hotel area. */
  notes?: string;
}

/** The team's price, as the traveller sees it. */
export interface TravelQuote {
  totalMinor: number;
  currency: string;
  /** What is included, fare rules, options; sent to the traveller word for word. */
  summary: string;
  /** Last local date the price holds. */
  validUntil: string;
  quotedAt: string;
  quotedBy: string;
}

export interface TravelRequest {
  orderId: string;
  tenantId: string;
  details: TravelDetails;
  quote?: TravelQuote;
}

export interface TravelRepository {
  save(request: TravelRequest): Promise<TravelRequest>;
  get(tenantId: string, orderId: string): Promise<TravelRequest | null>;
  list(tenantId: string, orderIds: string[]): Promise<TravelRequest[]>;
}

export class TravelError extends Error {
  constructor(
    public readonly code: "not_found" | "invalid" | "conflict",
    message: string,
  ) {
    super(message);
    this.name = "TravelError";
  }
}

/** The fulfillment type every travel request carries, which is how the rest of the platform recognises one. */
export const TRAVEL_FULFILLMENT = "travel";

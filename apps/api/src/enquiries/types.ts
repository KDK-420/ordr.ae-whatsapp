/**
 * An enquiry sent from the form on the marketing website (ordr.ae and its product sites).
 * It belongs to the platform, not to a merchant: only platform admins read it.
 */
export interface WebsiteEnquiry {
  id: string;
  name: string;
  company: string;
  phone: string;
  /** Optional: a visitor at a desk may prefer a reply by email. */
  email: string | null;
  businessType: string;
  city: string;
  message: string | null;
  /** The page the form was on, as "ordr.ae/guides/…": which article brought the visitor. */
  page: string;
  lang: "en" | "ar";
  /** Set once someone on the team has dealt with it. */
  handledAt: Date | null;
  handledBy: string | null;
  createdAt: Date;
}

export type NewWebsiteEnquiry = Pick<WebsiteEnquiry, "name" | "company" | "phone" | "email" | "businessType" | "city" | "message" | "page" | "lang">;

export interface EnquiryRepository {
  create(input: NewWebsiteEnquiry): Promise<WebsiteEnquiry>;
  /** Newest first. */
  list(limit: number): Promise<WebsiteEnquiry[]>;
  countOpen(): Promise<number>;
  /** Marks it dealt with, or open again when `by` is null. Null when there is no such enquiry. */
  setHandled(id: string, by: string | null): Promise<WebsiteEnquiry | null>;
}

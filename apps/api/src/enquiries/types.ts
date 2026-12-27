/**
 * What a visitor sent from the form on the marketing website (ordr.ae and its product sites).
 * It is forwarded to the team by email and kept nowhere.
 */
export interface WebsiteEnquiry {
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
}

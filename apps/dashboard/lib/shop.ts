/** Client for a grocery's public shopping site (no merchant session; a per-visitor token that holds the basket). */
import type { TrackedOrder } from "./suite";

export type { TrackedOrder };

export interface ShopProduct {
  id: string;
  categoryId?: string;
  name: string;
  priceMinor: number;
  /** The earlier price, for a product on offer. */
  wasMinor?: number;
  imageUrl?: string;
  soldOut?: boolean;
  /** Choices for the product (a size): the price is priceMinor plus the chosen options' deltas. */
  modifierGroups?: ShopOptionGroup[];
}

export interface ShopOptionGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  options: Array<{ id: string; name: string; priceDeltaMinor: number }>;
}

export interface ShopCategory {
  id: string;
  name: string;
  count: number;
  imageUrl?: string;
}

export interface PublicShop {
  slug: string;
  name: string;
  language: string;
  languages: string[];
  currency: string;
  indexable: boolean;
  /** True for a shop KDK420 built to show an owner what theirs could be: every page says so. */
  demo: boolean;
  theme: { primary: string; logoUrl?: string; tagline?: string };
  /** The shop's WhatsApp number in digits. */
  whatsapp?: string;
  profile: { address?: string; mapsUrl?: string; phone?: string; hours?: string };
  deliveryFeeMinor: number;
  /** Delivery only from this basket total, in fils; 0 or missing when any basket is delivered. */
  deliveryMinOrderMinor?: number;
  fulfillmentTypes: string[];
  /** The shop sends a weekly offers flyer on WhatsApp, so checkout asks whether to send it. */
  offers?: boolean;
  assistant: boolean;
  smartList: boolean;
  categories: ShopCategory[];
  products: ShopProduct[];
}

export interface Basket {
  lines: BasketViewLine[];
  count: number;
  subtotalMinor: number;
  currency: string;
}

export interface BasketViewLine {
  /** Names the line: a product with its chosen options. */
  lineId: string;
  productId: string;
  name: string;
  optionIds: string[];
  options: string[];
  /** The customer's request for this line ("no sugar"). */
  notes?: string;
  imageUrl?: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
}

export interface ListMatch {
  asked: string;
  quantity: number;
  product?: ShopProduct;
  alternatives: ShopProduct[];
}

export interface ListPhoto {
  mediaType: "image/jpeg" | "image/png" | "image/webp";
  data: string;
}

export interface CheckoutInput {
  name: string;
  phone: string;
  fulfillment: "delivery" | "pickup";
  address?: string;
  latitude?: number;
  longitude?: number;
  notes?: string;
  offers?: boolean;
  language?: string;
}

export class ShopError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, cache: "no-store" });
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = (await res.json()) as { message?: string | string[] };
      if (body.message) message = Array.isArray(body.message) ? body.message.join(", ") : body.message;
    } catch {
      // keep the status text
    }
    throw new ShopError(message || `HTTP ${res.status}`, res.status);
  }
  return (await res.json()) as T;
}

const shop = (slug: string) => `/v1/shop/${encodeURIComponent(slug)}`;
const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body) });

export const shopSession = (slug: string, language: string) => call<{ sessionId: string; token: string }>(`${shop(slug)}/session`, json({ language }));
export const shopBasket = (slug: string, token: string, language: string) => call<Basket>(`${shop(slug)}/basket?lang=${language}`, {}, token);
export const shopSetQuantity = (slug: string, token: string, productId: string, quantity: number) => call<Basket>(`${shop(slug)}/basket/items/${encodeURIComponent(productId)}`, json({ quantity }, "PUT"), token);
export const shopSetLine = (slug: string, token: string, lineId: string, quantity: number) => call<Basket>(`${shop(slug)}/basket/lines/${encodeURIComponent(lineId)}`, json({ quantity }, "PUT"), token);
export const shopAdd = (slug: string, token: string, lines: Array<{ productId: string; quantity: number; optionIds?: string[]; notes?: string }>) => call<Basket & { skipped: string[] }>(`${shop(slug)}/basket/items`, json({ lines }), token);
export const shopEmpty = (slug: string, token: string) => call<Basket>(`${shop(slug)}/basket`, { method: "DELETE" }, token);
export const shopReadList = (slug: string, token: string, input: { text?: string; photo?: ListPhoto; language: string }) => call<{ smart: boolean; matches: ListMatch[] }>(`${shop(slug)}/list`, json(input), token);
export const shopCheckout = (slug: string, token: string, input: CheckoutInput) => call<{ token: string; order: TrackedOrder }>(`${shop(slug)}/checkout`, json(input), token);
export const shopTrack = (slug: string, token: string, language: string) => call<TrackedOrder>(`${shop(slug)}/orders/${encodeURIComponent(token)}?lang=${language}`);

/** "12.50" for 1250: the currency is shown beside it, smaller. */
export const amount = (minor: number) => (minor / 100).toFixed(2);

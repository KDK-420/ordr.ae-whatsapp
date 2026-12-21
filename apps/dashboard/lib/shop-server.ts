import type { PublicShop, TrackedOrder } from "./shop";

const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:3000";

/** A grocery's shopping site as the API publishes it; null when the slug is not a grocery. */
export async function loadShop(slug: string, lang?: string): Promise<PublicShop | null> {
  const query = lang ? `?lang=${encodeURIComponent(lang)}` : "";
  const res = await fetch(`${API_INTERNAL_URL}/v1/shop/${encodeURIComponent(slug)}${query}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`shop ${slug}: API answered ${res.status}`);
  return (await res.json()) as PublicShop;
}

export async function loadShopOrder(slug: string, token: string, lang?: string): Promise<TrackedOrder | null> {
  const query = lang ? `?lang=${encodeURIComponent(lang)}` : "";
  const res = await fetch(`${API_INTERNAL_URL}/v1/shop/${encodeURIComponent(slug)}/orders/${encodeURIComponent(token)}${query}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`order ${token}: API answered ${res.status}`);
  return (await res.json()) as TrackedOrder;
}

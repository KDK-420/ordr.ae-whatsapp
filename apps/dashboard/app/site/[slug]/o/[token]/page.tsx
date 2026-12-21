import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { StoreFrame } from "@/components/store/chrome";
import { StoreTrack } from "@/components/store/pages";
import { storeBase } from "@/lib/hosts";
import { groceryFonts } from "@/components/grocery/fonts";
import { PlainHeader, ShopFrame } from "@/components/grocery/shop";
import { OrderPage } from "@/components/grocery/track";
import { loadShop, loadShopOrder } from "@/lib/shop-server";
import { loadStore, loadTrackedOrder } from "@/lib/store-server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { absolute: "Your order" }, robots: { index: false } };

/** One order, for the customer who placed it: served at <host>/o/<token>. The token is the only key. */
export default async function TrackPage({ params, searchParams }: { params: Promise<{ slug: string; token: string }>; searchParams: Promise<{ lang?: string }> }) {
  const [{ slug, token }, { lang }] = await Promise.all([params, searchParams]);
  const shop = await loadShop(slug, lang);
  if (shop) {
    const placed = await loadShopOrder(slug, token, lang);
    if (!placed) notFound();
    const base = storeBase((await headers()).get("host") ?? "", slug);
    return (
      <ShopFrame shop={shop} fonts={groceryFonts}>
        <PlainHeader shop={shop} base={base} />
        <OrderPage shop={shop} base={base} token={token} initial={placed} />
      </ShopFrame>
    );
  }
  const [store, order] = await Promise.all([loadStore(slug), loadTrackedOrder(slug, token)]);
  if (!store || !order) notFound();
  return (
    <StoreFrame store={store} base={storeBase((await headers()).get("host") ?? "", slug)} plain>
      <StoreTrack token={token} initial={order} />
    </StoreFrame>
  );
}

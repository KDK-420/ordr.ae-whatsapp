import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { type PublicSite, SitePage } from "@/components/site/site-page";
import { StoreFrame } from "@/components/store/chrome";
import { StoreHome } from "@/components/store/pages";
import { customerSlug, storeBase } from "@/lib/hosts";
import { JsonLd } from "@/components/store/json-ld";
import { groceryFonts } from "@/components/grocery/fonts";
import { GroceryShop } from "@/components/grocery/shop";
import { loadShop } from "@/lib/shop-server";
import { loadStore, restaurantJsonLd, storeOrigin, storeSeo } from "@/lib/store-server";

export const dynamic = "force-dynamic";

const API_INTERNAL_URL = process.env.API_INTERNAL_URL ?? "http://localhost:3000";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ lang?: string }> };

async function load(slug: string, lang: string | undefined): Promise<PublicSite | null> {
  const query = lang ? `?lang=${encodeURIComponent(lang)}` : "";
  const res = await fetch(`${API_INTERNAL_URL}/v1/sites/${encodeURIComponent(slug)}${query}`, { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`site ${slug}: API answered ${res.status}`);
  return (await res.json()) as PublicSite;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, { lang }] = await Promise.all([params, searchParams]);
  const store = await loadStore(slug, lang);
  if (store) {
    const design = store.homepage.template === "editorial" ? store.homepage.design : undefined;
    const intro = design?.subtitle && [store.headline, design.emphasis, design.subtitle].filter(Boolean).join(" ");
    return storeSeo(store, "/", store.name, (intro || store.about || store.theme.tagline || store.headline || store.name).slice(0, 160));
  }
  const shop = await loadShop(slug, lang);
  if (shop) {
    const description = shop.theme.tagline ?? `Order groceries from ${shop.name}: ${shop.categories.slice(0, 6).map((c) => c.name).join(", ")}. Cash on delivery.`;
    return { title: { absolute: shop.name }, description, alternates: { canonical: `${storeOrigin(shop.slug)}/` }, robots: shop.indexable ? undefined : { index: false, follow: false }, openGraph: { title: shop.name, description, images: shop.theme.logoUrl ? [shop.theme.logoUrl] : undefined } };
  }
  const site = await load(slug, lang);
  if (!site) return { title: "Not found" };
  const description = site.about?.slice(0, 160) ?? site.headline;
  return {
    title: { absolute: site.name },
    description,
    // A demo carries a real company's name: search engines must not list it as theirs.
    robots: site.demo ? { index: false, follow: false } : undefined,
    openGraph: { title: site.name, description, images: site.heroImageUrl ? [site.heroImageUrl] : undefined },
  };
}

/**
 * A customer's public page; the proxy serves it at the root of <slug>.ordr.ae. A restaurant with
 * the Storefront module gets its ordering site here, a grocery its shop; everyone else the one-page site.
 */
export default async function CustomerSite({ params, searchParams }: Props) {
  const [{ slug }, { lang }] = await Promise.all([params, searchParams]);
  const store = await loadStore(slug, lang);
  if (store) {
    const base = storeBase((await headers()).get("host") ?? "", slug);
    return (
      <StoreFrame store={store} base={base}>
        <JsonLd data={restaurantJsonLd(store)} />
        <StoreHome />
      </StoreFrame>
    );
  }
  // A grocery's front page is its shop.
  const shop = await loadShop(slug, lang);
  if (shop) return <GroceryShop shop={shop} base={storeBase((await headers()).get("host") ?? "", slug)} fonts={groceryFonts} />;
  const site = await load(slug, lang);
  if (!site) {
    // A company with no public page still has its own host: the front door there is its sign-in page.
    if (customerSlug((await headers()).get("host") ?? "") === slug) redirect("/login");
    notFound();
  }
  return <SitePage site={site} />;
}

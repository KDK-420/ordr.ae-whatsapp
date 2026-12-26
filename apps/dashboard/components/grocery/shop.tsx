"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { DemoBanner, DemoFooterLine } from "@/components/demo/notice";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { amount, type PublicShop, type ShopCategory, type ShopProduct } from "@/lib/shop";
import { BasketDrawer, useWhatsAppLink } from "./basket";
import { Assistant, openAssistant } from "./chat";
import { Checkout } from "./checkout";
import { ListBox } from "./list";
import { AddButton, discount, Glyph, type GlyphName, Grid, OfferBadge, Price, ProductCard, ProductImage, ProductOpener, Rail, Shelf, Thumbs, tint, WhatsAppMark } from "./parts";
import { ShopProvider, shopStyle, useShop } from "./state";

/** The shop's colours, direction and faces around any of its pages. */
export function ShopFrame({ shop, fonts, children }: { shop: PublicShop; fonts: string; children: ReactNode }) {
  return (
    <div style={shopStyle(shop)} dir={shop.language === "ar" ? "rtl" : "ltr"} lang={shop.language} className={`grocery ${fonts} flex min-h-dvh flex-col bg-[#F4F6F1] text-[#0F1F17]`}>
      {/* First thing on the page, on every page of the shop. */}
      {shop.demo ? <DemoBanner language={shop.language} /> : null}
      {children}
      {shop.demo ? <DemoFooterLine language={shop.language} /> : null}
    </div>
  );
}

export function ShopMark({ shop, size = 40 }: { shop: PublicShop; size?: number }) {
  if (shop.theme.logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={shop.theme.logoUrl} alt="" width={size} height={size} className="shrink-0 rounded-[12px] bg-white object-contain" style={{ width: size, height: size }} />;
  }
  return (
    <span className="g-display flex shrink-0 items-center justify-center rounded-[12px] bg-[var(--g-primary)] font-bold text-[var(--g-on-primary)]" style={{ width: size, height: size, fontSize: size * 0.46 }} aria-hidden="true">
      {shop.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

/** A bar with only the shop's name, for the order page. */
export function PlainHeader({ shop, base }: { shop: PublicShop; base: string }) {
  return (
    <header className="mx-auto flex w-full max-w-2xl items-center gap-3 px-4 pt-4 md:px-6">
      <a href={`${base || "/"}${shop.language !== "en" ? `?lang=${shop.language}` : ""}`} className="flex min-w-0 items-center gap-2.5">
        <ShopMark shop={shop} size={36} />
        <span className="g-display truncate text-lg font-bold">{shop.name}</span>
      </a>
    </header>
  );
}

type View = { kind: "home" } | { kind: "category"; id: string } | { kind: "categories" } | { kind: "offers" } | { kind: "again" } | { kind: "search"; q: string } | { kind: "checkout" };
type Go = (next: Record<string, string>, opts?: { replace?: boolean; keepScroll?: boolean }) => void;

/** The grocery's whole shop on one page: browse, search, list, basket and checkout, with the address bar following along so Back works. */
export function GroceryShop({ shop, base, fonts }: { shop: PublicShop; base: string; fonts: string }) {
  return (
    <ShopFrame shop={shop} fonts={fonts}>
      <ShopProvider shop={shop} base={base}>
        <ShopPages />
      </ShopProvider>
    </ShopFrame>
  );
}

/** Brings the shopping-list box into view and puts the cursor in it. */
function focusList() {
  setTimeout(() => {
    const box = document.getElementById("shopping-list");
    box?.scrollIntoView({ block: "center" });
    box?.focus({ preventScroll: true });
  }, 80);
}

function ShopPages() {
  const { shop, setBasketOpen, notice, product } = useShop();
  const params = useSearchParams();
  const pathname = usePathname();
  const view: View = useMemo(() => {
    const named = params.get("view");
    if (named === "checkout") return { kind: "checkout" };
    if (named === "offers") return { kind: "offers" };
    if (named === "again") return { kind: "again" };
    if (named === "categories") return { kind: "categories" };
    const q = params.get("q");
    if (q) return { kind: "search", q };
    const c = params.get("c");
    if (c && shop.categories.some((x) => x.id === c)) return { kind: "category", id: c };
    return { kind: "home" };
  }, [params, shop.categories]);
  const shown = product(params.get("p") ?? "");

  const go: Go = useCallback(
    (next, opts = {}) => {
      const query = new URLSearchParams(next);
      const lang = params.get("lang");
      if (lang) query.set("lang", lang);
      const url = `${pathname}${query.size ? `?${query}` : ""}`;
      if (opts.replace) window.history.replaceState(null, "", url);
      else window.history.pushState(null, "", url);
      if (!opts.keepScroll) window.scrollTo({ top: 0 });
    },
    [params, pathname],
  );

  // A product opens over the page it was tapped on; Back closes it again.
  const pushed = useRef(0);
  const openProduct = useCallback(
    (id: string) => {
      const query = new URLSearchParams(params);
      const swapping = query.has("p");
      query.set("p", id);
      const url = `${pathname}?${query}`;
      if (swapping) window.history.replaceState(null, "", url);
      else {
        pushed.current += 1;
        window.history.pushState(null, "", url);
      }
    },
    [params, pathname],
  );
  const closeProduct = useCallback(() => {
    if (pushed.current > 0) {
      pushed.current -= 1;
      window.history.back();
      return;
    }
    const query = new URLSearchParams(params);
    query.delete("p");
    window.history.replaceState(null, "", `${pathname}${query.size ? `?${query}` : ""}`);
  }, [params, pathname]);

  const [typed, setTyped] = useState(view.kind === "search" ? view.q : "");
  // Back and Forward change the address; the search box follows it.
  const lastQuery = useRef(typed);
  useEffect(() => {
    const q = view.kind === "search" ? view.q : "";
    if (q !== lastQuery.current) {
      lastQuery.current = q;
      setTyped(q);
    }
  }, [view]);
  const search = (q: string) => {
    setTyped(q);
    lastQuery.current = q.trim();
    const wasSearching = view.kind === "search";
    go(q.trim() ? { q: q.trim() } : {}, { replace: wasSearching, keepScroll: wasSearching && !!q.trim() });
  };

  const checkout = () => {
    setBasketOpen(false);
    go({ view: "checkout" });
  };
  const toList = () => {
    if (view.kind !== "home") go({});
    focusList();
  };
  const paying = view.kind === "checkout";

  return (
    <ProductOpener value={openProduct}>
      <Header typed={typed} onSearch={search} go={go} view={view} />
      <main className="mx-auto w-full max-w-7xl flex-1 pb-10">
        {view.kind === "home" ? <Home go={go} toList={toList} /> : null}
        {view.kind === "category" ? <CategoryPage id={view.id} go={go} /> : null}
        {view.kind === "categories" ? <CategoriesPage go={go} /> : null}
        {view.kind === "offers" ? <OffersPage go={go} /> : null}
        {view.kind === "again" ? <AgainPage go={go} /> : null}
        {view.kind === "search" ? <SearchPage q={view.q} /> : null}
        {paying ? <Checkout onBack={() => go({})} /> : null}
      </main>
      {paying ? null : <Footer go={go} />}
      <BasketDrawer onCheckout={checkout} />
      {shown ? <ProductSheet key={shown.id} product={shown} onClose={closeProduct} go={go} /> : null}
      {paying ? null : <Tabs view={view} go={go} toList={toList} />}
      {paying || shown ? null : <Assistant />}
      {notice ? (
        <p role="status" className="g-rise fixed inset-x-4 top-4 z-[60] mx-auto max-w-sm rounded-2xl bg-[#0F1F17] px-4 py-3 text-center text-sm font-medium text-white shadow-xl">
          {notice}
        </p>
      ) : null}
    </ProductOpener>
  );
}

/** "Free delivery", "Delivery AED 10", or the same from a minimum basket: "Free delivery from AED 100.00". */
function deliveryLine(shop: ReturnType<typeof useShop>["shop"], t: ReturnType<typeof useShop>["t"]): string {
  const money = (minor: number) => `${shop.currency} ${amount(minor)}`;
  const min = shop.deliveryMinOrderMinor ?? 0;
  if (min > 0) return shop.deliveryFeeMinor ? t("deliveryFeeFrom", { fee: money(shop.deliveryFeeMinor), min: money(min) }) : t("freeDeliveryFrom", { min: money(min) });
  return shop.deliveryFeeMinor ? t("deliveryFee", { fee: money(shop.deliveryFeeMinor) }) : t("freeDelivery");
}

/** What the shop promises, in a few words each. */
function useFacts(): Array<{ icon: GlyphName | "whatsapp"; text: string; href?: string }> {
  const { shop, t } = useShop();
  const whatsapp = useWhatsAppLink();
  const delivers = shop.fulfillmentTypes.includes("delivery");
  return [
    ...(delivers ? [{ icon: "truck" as const, text: deliveryLine(shop, t) }] : []),
    ...(shop.fulfillmentTypes.includes("pickup") ? [{ icon: "store" as const, text: t(delivers ? "pickupToo" : "pickup") }] : []),
    { icon: "cash" as const, text: t("cash") },
    ...(whatsapp ? [{ icon: "whatsapp" as const, text: t("orderWhatsapp"), href: whatsapp }] : [{ icon: "sparkle" as const, text: t("listFast") }]),
  ];
}

function Header({ typed, onSearch, go, view }: { typed: string; onSearch: (q: string) => void; go: Go; view: View }) {
  const { shop, lang, t, count, subtotalMinor, setBasketOpen, bought } = useShop();
  const facts = useFacts();
  const [menu, setMenu] = useState(false);
  const plain = view.kind === "checkout";
  const other = lang === "ar" ? "en" : "ar";
  const hasOffers = useMemo(() => shop.products.some((p) => discount(p) >= 3), [shop.products]);
  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menu]);
  const pick = (next: Record<string, string>) => {
    setMenu(false);
    go(next);
  };
  const language = shop.languages.includes(other) ? (
    <a href={`?lang=${other}`} lang={other} className="rounded-full px-3 py-1.5 text-[13px] font-semibold ring-1 ring-current/25 transition hover:bg-white/10">
      {t("language")}
    </a>
  ) : null;
  const box = (
    <label className="relative block">
      <span className="sr-only">{t("search")}</span>
      <Glyph name="search" size={19} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-[#0F1F17]/45" />
      <input value={typed} onChange={(e) => onSearch(e.target.value)} type="search" enterKeyHint="search" placeholder={t("search")} className="g-search h-12 w-full rounded-full bg-[#F1F4EC] pe-11 ps-11 text-[16px] text-[#0F1F17] outline-none ring-1 ring-transparent transition placeholder:text-[#0F1F17]/45 focus:bg-white focus:ring-2 focus:ring-[var(--g-primary)]" />
      {typed ? (
        <button type="button" onClick={() => onSearch("")} aria-label={t("clear")} className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#0F1F17]/50 hover:bg-[#0F1F17]/5">
          <Glyph name="close" size={16} />
        </button>
      ) : null}
    </label>
  );
  return (
    <>
      <div className="g-strip hidden text-[12.5px] font-medium text-white/90 md:block">
        <div className="mx-auto flex h-9 max-w-7xl items-center gap-6 px-6">
          {facts.map((f) =>
            f.href ? (
              <a key={f.text} href={f.href} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 hover:text-white">
                <WhatsAppMark size={15} />
                {f.text}
              </a>
            ) : (
              <span key={f.text} className="flex items-center gap-1.5">
                <Glyph name={f.icon as GlyphName} size={15} />
                {f.text}
              </span>
            ),
          )}
          {shop.profile.hours ? (
            <span className="ms-auto flex min-w-0 items-center gap-1.5" dir="auto">
              <Glyph name="clock" size={14} />
              <span className="truncate">{shop.profile.hours}</span>
            </span>
          ) : null}
          <span className={shop.profile.hours ? "" : "ms-auto"}>{language}</span>
        </div>
      </div>
      <header className="sticky top-0 z-30 bg-white shadow-[0_1px_0_rgba(15,31,23,.08)]">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 md:gap-6 md:px-6 md:py-3.5">
          <button type="button" onClick={() => onSearch("")} className="flex min-w-0 items-center gap-2.5 text-start">
            <ShopMark shop={shop} size={42} />
            <span className="min-w-0">
              <span className="g-display block truncate text-[17px] font-bold leading-tight md:text-xl">{shop.name}</span>
              <span className="block truncate text-xs text-[#0F1F17]/55 md:hidden">{facts.slice(0, 2).map((f) => f.text).join(" · ")}</span>
              {shop.theme.tagline ? <span className="hidden truncate text-xs text-[#0F1F17]/55 md:block">{shop.theme.tagline}</span> : null}
            </span>
          </button>
          {plain ? null : <div className="hidden max-w-2xl flex-1 md:block">{box}</div>}
          <div className="ms-auto flex shrink-0 items-center gap-2 md:gap-3">
            <span className="text-[#0F1F17]/70 md:hidden">{language}</span>
            {plain || bought.length === 0 ? null : (
              <button type="button" onClick={() => go({ view: "again" })} className="hidden items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold text-[#0F1F17]/75 transition hover:bg-[#0F1F17]/5 lg:flex">
                <Glyph name="again" size={18} />
                {t("buyAgain")}
              </button>
            )}
            {plain ? null : (
              <button type="button" onClick={() => setBasketOpen(true)} aria-label={`${t("basket")}: ${t("items", { n: count })}`} className="g-display relative hidden h-12 items-center gap-2.5 rounded-full bg-[var(--g-primary)] pe-5 ps-4 text-[15px] font-bold text-[var(--g-on-primary)] transition hover:brightness-110 md:flex">
                <Glyph name="basket" size={21} />
                {count > 0 ? <Price minor={subtotalMinor} /> : t("basket")}
                {count > 0 ? <span className="absolute -end-1 -top-1 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-[#FFC83D] px-1 text-[11px] font-bold text-[#3B2A00] ring-2 ring-white">{count}</span> : null}
              </button>
            )}
          </div>
        </div>
        {plain ? null : <div className="px-4 pb-2.5 md:hidden">{box}</div>}
        {plain ? null : (
          <nav className="relative hidden border-t border-[#0F1F17]/[0.07] md:block" aria-label={t("cats")}>
            <div className="mx-auto flex h-12 max-w-7xl items-center gap-1 px-6">
              <button type="button" onClick={() => setMenu((v) => !v)} aria-expanded={menu} className={`g-display flex h-9 shrink-0 items-center gap-2 rounded-full pe-3 ps-3.5 text-sm font-bold transition ${menu ? "bg-[#0F1F17] text-white" : "bg-[#0F1F17]/[0.06] text-[#0F1F17] hover:bg-[#0F1F17]/10"}`}>
                <Glyph name="grid" size={16} />
                {t("menu")}
                <Glyph name="down" size={15} className={`transition ${menu ? "rotate-180" : ""}`} />
              </button>
              <div className="g-scroll g-edge flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto pe-6 ps-2">
                {shop.categories.slice(0, 9).map((c) => (
                  <button key={c.id} type="button" onClick={() => pick({ c: c.id })} aria-current={view.kind === "category" && view.id === c.id ? "page" : undefined} className={`shrink-0 rounded-full px-3 py-1.5 text-sm font-medium transition ${view.kind === "category" && view.id === c.id ? "bg-[var(--g-primary)]/10 font-semibold text-[var(--g-primary)]" : "text-[#0F1F17]/75 hover:bg-[#0F1F17]/5 hover:text-[#0F1F17]"}`} dir="auto">
                    {c.name}
                  </button>
                ))}
              </div>
              {hasOffers ? (
                <button type="button" onClick={() => pick({ view: "offers" })} className="g-display flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#E5383B] px-3.5 text-sm font-bold text-white transition hover:brightness-110">
                  <Glyph name="percent" size={15} strokeWidth={2.2} />
                  {t("offers")}
                </button>
              ) : null}
            </div>
            {menu ? (
              <>
                <button type="button" className="fixed inset-0 top-full z-0 h-dvh cursor-default bg-[#06130C]/30" onClick={() => setMenu(false)} aria-label={t("back")} />
                <div className="g-rise absolute inset-x-0 top-full z-10 border-t border-[#0F1F17]/[0.07] bg-white shadow-[0_30px_50px_-30px_rgba(15,31,23,.5)]">
                  <ul className="mx-auto grid max-h-[70dvh] max-w-7xl grid-cols-3 gap-x-4 gap-y-1 overflow-y-auto px-6 py-5 lg:grid-cols-4">
                    {shop.categories.map((c) => (
                      <li key={c.id}>
                        <button type="button" onClick={() => pick({ c: c.id })} className="flex w-full items-center gap-3 rounded-2xl p-1.5 text-start transition hover:bg-[#0F1F17]/[0.04]">
                          <ProductImage product={{ name: c.name, imageUrl: c.imageUrl }} className="h-11 w-11 shrink-0 rounded-xl" />
                          <span className="min-w-0 flex-1 truncate text-sm font-semibold" dir="auto">
                            {c.name}
                          </span>
                          <span className="text-xs tabular-nums text-[#0F1F17]/40">{c.count}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : null}
          </nav>
        )}
      </header>
    </>
  );
}

/** On a phone, the ways around the shop sit under the thumb. */
function Tabs({ view, go, toList }: { view: View; go: Go; toList: () => void }) {
  const { t, count, subtotalMinor, setBasketOpen, shop } = useShop();
  const tab = (active: boolean) => `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition ${active ? "text-[var(--g-primary)]" : "text-[#0F1F17]/55"}`;
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-[#0F1F17]/[0.08] bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label={shop.name}>
      <div className="flex h-16 items-stretch px-1">
        <button type="button" onClick={() => go({})} className={tab(view.kind === "home")} aria-current={view.kind === "home" ? "page" : undefined}>
          <Glyph name="home" size={22} />
          <span className="truncate">{t("home")}</span>
        </button>
        <button type="button" onClick={() => go({ view: "categories" })} className={tab(view.kind === "categories" || view.kind === "category")}>
          <Glyph name="grid" size={22} />
          <span className="truncate">{t("cats")}</span>
        </button>
        <button type="button" onClick={toList} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-0.5 pb-[7px] text-[10.5px] font-bold text-[var(--g-primary)]">
          <span className="-mt-5 flex h-[52px] w-[52px] items-center justify-center rounded-full bg-[var(--g-primary)] text-[var(--g-on-primary)] shadow-[0_10px_22px_-8px_var(--g-primary)] ring-4 ring-white">
            <Glyph name="sparkle" size={24} />
          </span>
          <span className="truncate">{t("list")}</span>
        </button>
        <button type="button" onClick={() => go({ view: "offers" })} className={tab(view.kind === "offers")}>
          <Glyph name="percent" size={22} />
          <span className="truncate">{t("offers")}</span>
        </button>
        <button type="button" onClick={() => setBasketOpen(true)} className={tab(count > 0)} aria-label={`${t("basket")}: ${t("items", { n: count })}`}>
          <span className="relative">
            <Glyph name="basket" size={22} />
            {count > 0 ? <span className="g-display absolute -end-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#E5383B] px-1 text-[10px] font-bold text-white ring-2 ring-white">{count}</span> : null}
          </span>
          {count > 0 ? <Price minor={subtotalMinor} className="text-[11px] font-bold" /> : <span className="truncate">{t("basket")}</span>}
        </button>
      </div>
    </nav>
  );
}

const tile = "relative flex min-h-[148px] min-w-[80vw] flex-1 flex-col items-start overflow-hidden rounded-[26px] p-5 text-start transition hover:brightness-[1.03] sm:min-w-[340px] lg:min-h-0 lg:min-w-0";

function Home({ go, toList }: { go: Go; toList: () => void }) {
  const { shop, t, bought, product } = useShop();
  const whatsapp = useWhatsAppLink();
  const facts = useFacts();
  const offers = useMemo(() => shop.products.filter((p) => discount(p) >= 3 && !p.soldOut).sort((a, b) => discount(b) - discount(a)), [shop.products]);
  const best = offers.length ? discount(offers[0]!) : 0;
  const again = bought.flatMap((id) => product(id) ?? []);
  const inCategory = useMemo(() => {
    const map = new Map<string, ShopProduct[]>();
    for (const p of shop.products) if (p.categoryId) map.set(p.categoryId, [...(map.get(p.categoryId) ?? []), p]);
    return map;
  }, [shop.products]);
  const shelves = shop.categories.slice(0, 8);
  const spots = shop.categories.slice(8, 12);
  const shelf = (c: ShopCategory) => (
    <Shelf key={c.id} title={c.name} icon={<ProductImage product={{ name: c.name, imageUrl: c.imageUrl }} className="h-10 w-10 shrink-0 rounded-xl" />} products={(inCategory.get(c.id) ?? []).slice(0, 12)} onSeeAll={c.count > 4 ? () => go({ c: c.id }) : undefined} />
  );
  const spotlight = (pair: ShopCategory[], from: number) =>
    pair.length ? (
      <section className="mt-10 grid gap-3 px-4 md:grid-cols-2 md:px-6">
        {pair.map((c, i) => {
          const products = inCategory.get(c.id) ?? [];
          const low = products.reduce((n, p) => Math.min(n, p.priceMinor), Number.POSITIVE_INFINITY);
          return (
            <button key={c.id} type="button" onClick={() => go({ c: c.id })} className="group flex items-center justify-between gap-4 overflow-hidden rounded-[26px] p-5 text-start transition hover:brightness-[1.02] md:p-6" style={{ background: tint(from + i) }}>
              <span className="min-w-0">
                <span className="g-display block text-[22px] font-bold leading-tight md:text-[26px]" dir="auto">
                  {c.name}
                </span>
                <span className="mt-1 block text-[13px] font-medium text-[#0F1F17]/65">
                  {t("items", { n: c.count })}
                  {Number.isFinite(low) ? ` · ${t("fromPrice", { price: `${shop.currency} ${amount(low)}` })}` : ""}
                </span>
                <span className="g-display mt-4 inline-flex whitespace-nowrap items-center gap-1.5 rounded-full bg-[#0F1F17] py-2 pe-3 ps-4 text-[13px] font-bold text-white transition group-hover:gap-2.5">
                  {t("shopNow")}
                  <Glyph name="arrow" size={15} className="rtl:rotate-180" />
                </span>
              </span>
              <Thumbs products={products.slice(0, 2)} size={68} className="sm:hidden" />
              <Thumbs products={products} size={92} className="hidden sm:flex" />
            </button>
          );
        })}
      </section>
    ) : null;
  return (
    <>
      <section className="px-4 pt-4 md:px-6 md:pt-5">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)] lg:gap-4">
          <ListBox />
          <div className="g-scroll -mx-4 flex gap-3 overflow-x-auto px-4 md:-mx-6 md:px-6 lg:mx-0 lg:flex-col lg:gap-4 lg:overflow-visible lg:px-0">
            {offers.length ? (
              <button type="button" onClick={() => go({ view: "offers" })} className={`${tile} g-deal text-[#3B2A00]`}>
                <span className="g-display rounded-full bg-[#E5383B] px-2.5 py-1 text-xs font-bold text-white">{t("upTo", { n: best })}</span>
                <span className="g-display mt-3 max-w-[46%] text-[26px] font-bold leading-[1.08]">{t("offersTitle")}</span>
                <span className="g-display mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold">
                  {t("shopOffers")}
                  <Glyph name="arrow" size={16} className="rtl:rotate-180" />
                </span>
                <span className="absolute -end-1 bottom-4">
                  <Thumbs products={offers} size={74} className="lg:hidden" />
                  <Thumbs products={offers} size={86} className="hidden lg:flex" />
                </span>
              </button>
            ) : null}
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noreferrer" className={`${tile} bg-[#0D3B2A] text-white`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#25D366] text-white">
                  <WhatsAppMark size={22} />
                </span>
                <span className="g-display mt-3 text-[22px] font-bold leading-tight">{t("waTitle")}</span>
                <span className="mt-1 max-w-[30ch] text-[13.5px] leading-snug text-white/75">{t("waText")}</span>
                <span className="g-display mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold text-[#7CF0A9]">
                  {t("waOpen")}
                  <Glyph name="arrow" size={16} className="rtl:rotate-180" />
                </span>
              </a>
            ) : shop.assistant ? (
              <button type="button" onClick={openAssistant} className={`${tile} bg-[#0D3B2A] text-white`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white/12 text-[#FFC83D]">
                  <Glyph name="sparkle" size={20} />
                </span>
                <span className="g-display mt-3 text-[22px] font-bold leading-tight">{t("askTitle")}</span>
                <span className="mt-1 max-w-[30ch] text-[13.5px] leading-snug text-white/75">{t("assistantHint")}</span>
                <span className="g-display mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-bold text-[#FFC83D]">
                  {t("askOpen")}
                  <Glyph name="arrow" size={16} className="rtl:rotate-180" />
                </span>
              </button>
            ) : null}
          </div>
        </div>
        <ul className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-[20px] bg-[#0F1F17]/[0.07] ring-1 ring-[#0F1F17]/[0.07] md:grid-cols-4 lg:mt-4">
          {facts.slice(0, 4).map((f) => (
            <li key={f.text} className="flex items-center gap-2.5 bg-white px-3.5 py-3 text-[13px] font-semibold md:justify-center md:py-3.5 md:text-sm">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--g-primary)]/10 text-[var(--g-primary)]">{f.icon === "whatsapp" ? <WhatsAppMark size={17} /> : <Glyph name={f.icon} size={17} />}</span>
              <span className="min-w-0 leading-tight">{f.text}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <div className="flex items-center justify-between gap-3 px-4 md:px-6">
          <h2 className="g-display text-[21px] font-bold leading-tight md:text-2xl">{t("categories")}</h2>
          <button type="button" onClick={() => go({ view: "categories" })} className="flex shrink-0 items-center gap-1 rounded-full bg-white py-1.5 pe-2 ps-3.5 text-[13px] font-semibold text-[var(--g-primary)] ring-1 ring-[#0F1F17]/10 transition hover:ring-[var(--g-primary)]">
            {t("allCategories")}
            <Glyph name="forward" size={15} className="rtl:rotate-180" />
          </button>
        </div>
        <ul className="g-scroll mt-4 grid auto-cols-[24vw] grid-flow-col grid-rows-2 gap-x-3 gap-y-4 overflow-x-auto px-4 pb-1 sm:auto-cols-[112px] md:px-6 lg:grid-flow-row lg:auto-cols-auto lg:grid-cols-9 lg:grid-rows-none lg:overflow-visible">
          {shop.categories.slice(0, 18).map((c, i) => (
            <li key={c.id}>
              <CategoryTile category={c} index={i} onPick={() => go({ c: c.id })} />
            </li>
          ))}
        </ul>
      </section>

      {offers.length ? (
        <section className="mt-10 px-4 md:px-6">
          <div className="g-deal overflow-hidden rounded-[28px] py-5 md:py-7">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-5 md:px-7">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#E5383B] text-white">
                <Glyph name="percent" size={20} strokeWidth={2.2} />
              </span>
              <h2 className="g-display text-[22px] font-bold leading-tight text-[#3B2A00] md:text-[26px]">{t("offersTitle")}</h2>
              <span className="g-display rounded-full bg-white/70 px-2.5 py-1 text-xs font-bold text-[#B42318]">{t("saveUpTo", { n: best })}</span>
              <button type="button" onClick={() => go({ view: "offers" })} className="g-display ms-auto flex items-center gap-1 rounded-full bg-[#3B2A00] py-2 pe-2.5 ps-4 text-[13px] font-bold text-white">
                {t("seeAll")}
                <Glyph name="forward" size={15} className="rtl:rotate-180" />
              </button>
            </div>
            <Rail className="mt-4 scroll-px-5 px-5 md:scroll-px-7 md:px-7" label={t("offersTitle")}>
              {offers.slice(0, 14).map((p) => (
                <div key={p.id} className="w-[44vw] max-w-[196px] shrink-0 snap-start sm:w-[196px]">
                  <ProductCard product={p} />
                </div>
              ))}
            </Rail>
          </div>
        </section>
      ) : null}

      <Shelf title={t("buyAgain")} icon={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--g-primary)]/10 text-[var(--g-primary)]"><Glyph name="again" size={20} /></span>} products={again.slice(0, 14)} onSeeAll={again.length > 6 ? () => go({ view: "again" }) : undefined} />
      {shelves.slice(0, 3).map(shelf)}
      {spotlight(spots.slice(0, 2), 0)}
      {shelves.slice(3, 6).map(shelf)}
      {spotlight(spots.slice(2, 4), 2)}
      {shelves.slice(6).map(shelf)}

      <section className="mt-12 px-4 md:px-6">
        <div className="g-hero relative flex flex-col items-start gap-4 overflow-hidden rounded-[28px] px-6 py-7 text-white md:flex-row md:items-center md:justify-between md:px-10 md:py-9">
          <div className="relative">
            <h2 className="g-display text-[26px] font-bold leading-tight md:text-[32px]">{t("gotList")}</h2>
            <p className="mt-1 text-[15px] text-white/80">{t("gotListText")}</p>
          </div>
          <button type="button" onClick={toList} className="g-display relative flex items-center gap-2 rounded-full bg-white px-5 py-3 text-[15px] font-bold text-[#0F1F17] transition hover:scale-[1.03]">
            <Glyph name="sparkle" size={18} className="text-[var(--g-primary)]" />
            {t("pasteList")}
          </button>
        </div>
      </section>
    </>
  );
}

function CategoryTile({ category, index, onPick, count = false }: { category: ShopCategory; index: number; onPick: () => void; count?: boolean }) {
  const { t } = useShop();
  return (
    <button type="button" onClick={onPick} className="group flex w-full flex-col items-center text-center">
      <span className="block w-full overflow-hidden rounded-[24px] transition duration-200 group-hover:-translate-y-0.5 group-hover:shadow-[0_14px_26px_-16px_rgba(15,31,23,.5)]" style={{ background: tint(index) }}>
        <ProductImage product={{ name: category.name, imageUrl: category.imageUrl }} className="aspect-square w-full bg-transparent" imageClassName="p-[14%] transition duration-300 group-hover:scale-110" />
      </span>
      <span className="mt-2 line-clamp-2 text-[12.5px] font-semibold leading-tight text-[#0F1F17]" dir="auto">
        {category.name}
      </span>
      {count ? <span className="mt-0.5 text-[11.5px] text-[#0F1F17]/45">{t("items", { n: category.count })}</span> : null}
    </button>
  );
}

/** The coloured band at the top of a listing: where you are, how much is there, and something to look at. */
function Banner({ title, count, background, go, products, children }: { title: string; count: number; background: string; go: Go; products: ShopProduct[]; children?: ReactNode }) {
  const { t } = useShop();
  return (
    <div className="flex items-center justify-between gap-4 overflow-hidden rounded-[26px] px-5 py-5 md:px-8 md:py-7" style={{ background }}>
      <div className="min-w-0">
        <button type="button" onClick={() => go({})} className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#0F1F17]/60 hover:text-[#0F1F17]">
          <Glyph name="back" size={15} className="rtl:rotate-180" />
          {t("home")}
        </button>
        <h1 className="g-display mt-1.5 text-[28px] font-bold leading-[1.05] md:text-[38px]" dir="auto">
          {title}
        </h1>
        <p className="mt-1.5 text-sm font-medium text-[#0F1F17]/60">{t("items", { n: count })}</p>
        {children}
      </div>
      <div className="hidden sm:block">
        <Thumbs products={products} size={104} />
      </div>
    </div>
  );
}

type Sort = "shelf" | "low" | "high" | "name";
function sorted(products: ShopProduct[], sort: Sort): ShopProduct[] {
  if (sort === "low") return [...products].sort((a, b) => a.priceMinor - b.priceMinor);
  if (sort === "high") return [...products].sort((a, b) => b.priceMinor - a.priceMinor);
  if (sort === "name") return [...products].sort((a, b) => a.name.localeCompare(b.name));
  return products;
}

function Toolbar({ sort, onSort, offersOnly, onOffersOnly }: { sort: Sort; onSort: (s: Sort) => void; offersOnly?: boolean; onOffersOnly?: (v: boolean) => void }) {
  const { t } = useShop();
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
      {onOffersOnly ? (
        <button type="button" onClick={() => onOffersOnly(!offersOnly)} aria-pressed={offersOnly} className={`g-display flex items-center gap-1.5 rounded-full px-3.5 py-2 text-[13px] font-bold transition ${offersOnly ? "bg-[#E5383B] text-white" : "bg-white text-[#B42318] ring-1 ring-[#E5383B]/35 hover:bg-[#E5383B]/5"}`}>
          <Glyph name="percent" size={15} strokeWidth={2.2} />
          {t("offersOnly")}
        </button>
      ) : (
        <span />
      )}
      <label className="flex items-center gap-2 text-sm text-[#0F1F17]/60">
        {t("sort")}
        <select value={sort} onChange={(e) => onSort(e.target.value as Sort)} className="rounded-full bg-white py-2 pe-8 ps-3.5 text-sm font-semibold text-[#0F1F17] ring-1 ring-[#0F1F17]/12">
          <option value="shelf">{t("sortShelf")}</option>
          <option value="low">{t("sortLow")}</option>
          <option value="high">{t("sortHigh")}</option>
          <option value="name">{t("sortName")}</option>
        </select>
      </label>
    </div>
  );
}

function CategoryPage({ id, go }: { id: string; go: Go }) {
  const { shop, t } = useShop();
  const [sort, setSort] = useState<Sort>("shelf");
  const [offersOnly, setOffersOnly] = useState(false);
  const index = shop.categories.findIndex((c) => c.id === id);
  const category = shop.categories[index]!;
  const all = useMemo(() => shop.products.filter((p) => p.categoryId === id), [shop.products, id]);
  const hasOffers = all.some((p) => discount(p) >= 3);
  const products = useMemo(() => sorted(offersOnly && hasOffers ? all.filter((p) => discount(p) >= 3) : all, sort), [all, sort, offersOnly, hasOffers]);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ inline: "center", block: "nearest" });
    setOffersOnly(false);
  }, [id]);
  return (
    <div className="px-4 pt-4 md:px-6 md:pt-5 lg:grid lg:grid-cols-[236px_minmax(0,1fr)] lg:gap-7">
      <aside className="hidden lg:block">
        <nav className="g-scroll sticky top-[136px] max-h-[calc(100dvh-156px)] overflow-y-auto rounded-[22px] bg-white p-2 ring-1 ring-[#0F1F17]/[0.07]" aria-label={t("cats")}>
          <p className="g-display px-3 pb-1.5 pt-2 text-[13px] font-bold uppercase tracking-wide text-[#0F1F17]/45">{t("cats")}</p>
          {shop.categories.map((c) => (
            <button key={c.id} type="button" onClick={() => go({ c: c.id }, { replace: true })} aria-current={c.id === id ? "page" : undefined} className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-start text-[13.5px] transition ${c.id === id ? "bg-[var(--g-primary)]/10 font-bold text-[var(--g-primary)]" : "font-medium text-[#0F1F17]/75 hover:bg-[#0F1F17]/[0.04] hover:text-[#0F1F17]"}`}>
              <span className="min-w-0 truncate" dir="auto">
                {c.name}
              </span>
              <span className="text-xs tabular-nums opacity-55">{c.count}</span>
            </button>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">
        <Banner title={category.name} count={all.length} background={tint(index)} go={go} products={all} />
        <div className="g-scroll -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 md:-mx-6 md:px-6 lg:hidden">
          {shop.categories.map((c) => (
            <button key={c.id} ref={c.id === id ? active : undefined} type="button" onClick={() => go({ c: c.id }, { replace: true })} aria-current={c.id === id ? "page" : undefined} className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition ${c.id === id ? "bg-[#0F1F17] text-white" : "bg-white text-[#0F1F17]/70 ring-1 ring-[#0F1F17]/10"}`} dir="auto">
              {c.name}
            </button>
          ))}
        </div>
        <Toolbar sort={sort} onSort={setSort} offersOnly={offersOnly} onOffersOnly={hasOffers ? setOffersOnly : undefined} />
        <div className="mt-4">
          <Grid products={products} roomy />
        </div>
      </div>
    </div>
  );
}

function CategoriesPage({ go }: { go: Go }) {
  const { shop, t } = useShop();
  return (
    <div className="px-4 pt-5 md:px-6">
      <h1 className="g-display text-[28px] font-bold leading-tight md:text-[36px]">{t("allCategories")}</h1>
      <p className="mt-1 text-sm font-medium text-[#0F1F17]/55">{t("allProducts", { n: shop.products.length })}</p>
      <ul className="mt-5 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8">
        {shop.categories.map((c, i) => (
          <li key={c.id}>
            <CategoryTile category={c} index={i} onPick={() => go({ c: c.id })} count />
          </li>
        ))}
      </ul>
    </div>
  );
}

function OffersPage({ go }: { go: Go }) {
  const { shop, t } = useShop();
  const [sort, setSort] = useState<Sort>("shelf");
  const all = useMemo(() => shop.products.filter((p) => discount(p) >= 3).sort((a, b) => discount(b) - discount(a)), [shop.products]);
  const products = useMemo(() => sorted(all, sort), [all, sort]);
  return (
    <div className="px-4 pt-4 md:px-6 md:pt-5">
      <Banner title={t("offersTitle")} count={all.length} background="linear-gradient(115deg,#FFE58A,#FFC98A)" go={go} products={all}>
        {all.length ? <span className="g-display mt-3 inline-block rounded-full bg-[#E5383B] px-2.5 py-1 text-xs font-bold text-white">{t("saveUpTo", { n: discount(all[0]!) })}</span> : null}
      </Banner>
      <Toolbar sort={sort} onSort={setSort} />
      <div className="mt-4">
        <Grid products={products} />
      </div>
    </div>
  );
}

function AgainPage({ go }: { go: Go }) {
  const { t, bought, product } = useShop();
  const products = bought.flatMap((id) => product(id) ?? []);
  return (
    <div className="px-4 pt-4 md:px-6 md:pt-5">
      <Banner title={t("buyAgain")} count={products.length} background={tint(0)} go={go} products={products} />
      {products.length ? (
        <div className="mt-5">
          <Grid products={products} />
        </div>
      ) : (
        <p className="mt-4 rounded-[22px] bg-white p-6 text-sm text-[#0F1F17]/65 ring-1 ring-[#0F1F17]/[0.07]">{t("emptyAgain")}</p>
      )}
    </div>
  );
}

/** A word with its plain singular, so "tomatoes" finds "Tomato". */
const stems = (word: string) => (word.length > 3 && word.endsWith("es") ? [word, word.slice(0, -2), word.slice(0, -1)] : word.length > 3 && word.endsWith("s") ? [word, word.slice(0, -1)] : [word]);

function SearchPage({ q }: { q: string }) {
  const { shop, t } = useShop();
  const whatsapp = useWhatsAppLink();
  const index = useMemo(() => {
    const categories = new Map(shop.categories.map((c) => [c.id, c.name.toLowerCase()]));
    return shop.products.map((p) => ({ p, name: p.name.toLowerCase(), words: p.name.toLowerCase().split(/[^\p{L}\p{N}]+/u), category: categories.get(p.categoryId ?? "") ?? "" }));
  }, [shop.products, shop.categories]);
  const results = useMemo(() => {
    const terms = q.toLowerCase().split(/[^\p{L}\p{N}.]+/u).filter(Boolean).map(stems);
    if (terms.length === 0) return [];
    return index
      .map((x) => {
        let score = 0;
        for (const forms of terms) {
          const hit = forms.some((f) => x.words.some((w) => w.startsWith(f))) ? 3 : forms.some((f) => x.name.includes(f)) ? 2 : forms.some((f) => x.category.includes(f)) ? 1 : 0;
          // Every word typed has to be somewhere in the product.
          if (hit === 0) return { p: x.p, score: 0, length: 0 };
          score += hit;
        }
        return { p: x.p, score, length: x.words.length };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.length - b.length)
      .slice(0, 120)
      .map((x) => x.p);
  }, [index, q]);
  return (
    <div className="px-4 pt-5 md:px-6">
      <h1 className="g-display text-[26px] font-bold leading-tight md:text-3xl" dir="auto">
        {t(results.length ? "results" : "noResults", { q })} {results.length ? <span className="text-base font-semibold text-[#0F1F17]/40">{t("items", { n: results.length })}</span> : null}
      </h1>
      {results.length ? (
        <div className="mt-5">
          <Grid products={results} />
        </div>
      ) : (
        <div className="mt-4 rounded-[24px] bg-white p-6 text-sm text-[#0F1F17]/70 ring-1 ring-[#0F1F17]/[0.06]">
          <p>{t("noResultsHint")}</p>
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-[#128C4B] ring-1 ring-[#128C4B]/40 hover:bg-[#128C4B]/5">
              <WhatsAppMark />
              {t("whatsapp")}
            </a>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** One product, large: its photo, price, what you save, and more from the same shelf. */
/**
 * Choosing a product's size (or other options) before it goes in the basket, like the cafe menus:
 * one product, the choice made here. A required choice must be made; the price follows it.
 */
function OptionPicker({ product, onDone }: { product: ShopProduct; onDone: () => void }) {
  const { shop, addChosen, say, t } = useShop();
  const groups = product.modifierGroups ?? [];
  const [picked, setPicked] = useState<Record<string, string[]>>({});
  const [count, setCount] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const chosen = groups.flatMap((g) => g.options.filter((o) => picked[g.id]?.includes(o.id)));
  const ready = groups.every((g) => (picked[g.id]?.length ?? 0) >= g.minSelect);
  const unit = product.priceMinor + chosen.reduce((n, o) => n + o.priceDeltaMinor, 0);
  const toggle = (g: (typeof groups)[number], id: string) =>
    setPicked((p) => {
      const now = p[g.id] ?? [];
      if (g.maxSelect === 1) return { ...p, [g.id]: now.includes(id) && g.minSelect === 0 ? [] : [id] };
      return { ...p, [g.id]: now.includes(id) ? now.filter((x) => x !== id) : now.length < g.maxSelect ? [...now, id] : now };
    });
  async function add() {
    setBusy(true);
    setError(null);
    try {
      await addChosen(product.id, chosen.map((o) => o.id), count, note);
      say(t("added"));
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("wrong"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-5 space-y-4 border-t border-[#0F1F17]/[0.08] pt-4">
      {groups.map((g) => (
        <fieldset key={g.id}>
          <legend className="flex w-full items-baseline justify-between text-sm font-bold text-[#0F1F17]" dir="auto">
            <span>{g.name}</span>
            <span className="text-xs font-medium text-[#0F1F17]/50">{g.maxSelect === 1 ? t("chooseOne") : t("chooseUpTo", { n: String(g.maxSelect) })}</span>
          </legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {g.options.map((o) => {
              const on = picked[g.id]?.includes(o.id) ?? false;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => toggle(g, o.id)}
                  aria-pressed={on}
                  className={`flex min-w-[88px] flex-col items-center rounded-2xl px-4 py-2.5 text-sm font-semibold transition active:scale-[.97] ${on ? "bg-[var(--g-primary)] text-[var(--g-on-primary)]" : "bg-[#0F1F17]/[0.05] text-[#0F1F17] hover:bg-[#0F1F17]/10"}`}
                >
                  <span dir="auto">{o.name}</span>
                  <span className="mt-0.5 text-xs font-medium tabular-nums opacity-80" dir="ltr">
                    {g.maxSelect === 1 ? `${shop.currency} ${amount(product.priceMinor + o.priceDeltaMinor)}` : o.priceDeltaMinor ? `+${shop.currency} ${amount(o.priceDeltaMinor)}` : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <label className="block">
        <span className="text-sm font-bold text-[#0F1F17]">{t("noteLabel")}</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 200))}
          maxLength={200}
          rows={2}
          dir="auto"
          placeholder={t("notePlaceholder")}
          className="mt-2 w-full resize-none rounded-2xl bg-[#0F1F17]/[0.05] px-4 py-3 text-sm text-[#0F1F17] outline-none placeholder:text-[#0F1F17]/40 focus:ring-2 focus:ring-[var(--g-primary)]"
        />
      </label>
      {error ? (
        <p role="alert" className="rounded-[12px] bg-[#FDECEC] px-3.5 py-2.5 text-sm font-medium text-[#B42318]">
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-3">
        <div className="flex h-[52px] items-center rounded-2xl bg-[#0F1F17]/[0.05]">
          <button type="button" onClick={() => setCount((n) => Math.max(1, n - 1))} aria-label={t("remove")} className="flex h-full w-12 items-center justify-center">
            <Glyph name="minus" size={18} strokeWidth={2.2} />
          </button>
          <span className="g-display min-w-6 text-center font-bold tabular-nums">{count}</span>
          <button type="button" onClick={() => setCount((n) => Math.min(50, n + 1))} aria-label={t("add")} className="flex h-full w-12 items-center justify-center">
            <Glyph name="plus" size={18} strokeWidth={2.4} />
          </button>
        </div>
        <button
          type="button"
          onClick={add}
          disabled={!ready || busy || product.soldOut}
          className="g-display flex h-[52px] flex-1 items-center justify-center gap-2 rounded-2xl bg-[var(--g-primary)] font-bold text-[var(--g-on-primary)] transition hover:brightness-110 active:scale-[.97] disabled:opacity-40"
        >
          <Glyph name="basket" size={19} strokeWidth={1.9} />
          {product.soldOut ? t("soldOut") : ready ? `${t("addToBasket")} · ${shop.currency} ${amount(unit * count)}` : t("choose")}
        </button>
      </div>
    </div>
  );
}

function ProductSheet({ product, onClose, go }: { product: ShopProduct; onClose: () => void; go: Go }) {
  const { shop, t } = useShop();
  const facts = useFacts();
  // A plain product takes a special request only when the customer asks to add one.
  const [noting, setNoting] = useState(false);
  useEffect(() => setNoting(false), [product.id]);
  const index = shop.categories.findIndex((c) => c.id === product.categoryId);
  const category = shop.categories[index];
  const more = useMemo(() => shop.products.filter((p) => p.categoryId === product.categoryId && p.id !== product.id && !p.soldOut).slice(0, 4), [shop.products, product]);
  const off = discount(product);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6" role="dialog" aria-modal="true" aria-label={product.name}>
      <button type="button" className="g-fade absolute inset-0 bg-[#06130C]/60" onClick={onClose} aria-label={t("back")} />
      <div className="g-rise relative flex max-h-[92dvh] w-full max-w-[920px] flex-col overflow-hidden rounded-t-[28px] bg-white md:rounded-[28px]">
        <button type="button" onClick={onClose} className="absolute end-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0F1F17] shadow-md ring-1 ring-[#0F1F17]/10" aria-label={t("back")}>
          <Glyph name="close" size={18} />
        </button>
        <div className="overflow-y-auto">
          <div className="md:grid md:grid-cols-[1fr_1.05fr]">
            <div className="relative flex items-center justify-center px-6 py-5 md:p-10" style={{ background: tint(index < 0 ? 0 : index) }}>
              <ProductImage product={product} className="aspect-square w-full max-w-[210px] bg-transparent md:max-w-[340px]" imageClassName="p-0" />
              <OfferBadge product={product} className="absolute start-5 top-5 !px-2.5 !py-1 !text-sm" />
            </div>
            <div className="flex flex-col p-5 md:p-8">
              {category ? (
                <button
                  type="button"
                  onClick={() => go({ c: category.id })}
                  className="self-start rounded-full bg-[#0F1F17]/[0.06] px-3 py-1 text-xs font-semibold text-[#0F1F17]/70 transition hover:bg-[#0F1F17]/10"
                  dir="auto"
                >
                  {category.name}
                </button>
              ) : null}
              <h2 className="g-display mt-3 text-[24px] font-bold leading-[1.15] md:text-[30px]" dir="auto">
                {product.name}
              </h2>
              <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <Price minor={product.priceMinor} className={`text-[32px] font-bold leading-none ${off >= 3 ? "text-[#D92D20]" : ""}`} />
                {product.wasMinor ? (
                  <span className="text-base tabular-nums text-[#0F1F17]/45 line-through" dir="ltr">
                    {shop.currency} {amount(product.wasMinor)}
                  </span>
                ) : null}
              </div>
              {product.wasMinor && off >= 3 ? <p className="mt-2 self-start rounded-full bg-[#E6F4DF] px-3 py-1 text-[13px] font-semibold text-[#1B6B3A]">{t("save", { amount: `${shop.currency} ${amount(product.wasMinor - product.priceMinor)}` })}</p> : null}
              <ul className="mt-5 space-y-2 border-t border-[#0F1F17]/[0.08] pt-4 text-sm text-[#0F1F17]/75">
                {facts.slice(0, 3).map((f) => (
                  <li key={f.text} className="flex items-center gap-2.5">
                    <span className="text-[var(--g-primary)]">{f.icon === "whatsapp" ? <WhatsAppMark size={18} /> : <Glyph name={f.icon} size={18} />}</span>
                    {f.text}
                  </li>
                ))}
              </ul>
              {product.modifierGroups?.length || noting ? (
                <OptionPicker key={product.id} product={product} onDone={onClose} />
              ) : (
                <>
                  <button type="button" onClick={() => setNoting(true)} className="mt-4 inline-flex items-center gap-1.5 self-start text-sm font-semibold text-[var(--g-primary)] hover:underline">
                    <Glyph name="plus" size={15} strokeWidth={2.4} />
                    {t("addNote")}
                  </button>
                  <div className="mt-auto hidden pt-6 md:block">
                    <AddButton product={product} large label={t("addToBasket")} />
                  </div>
                </>
              )}
            </div>
          </div>
          {more.length && category ? (
            <div className="border-t border-[#0F1F17]/[0.08] bg-[#F4F6F1] p-5 md:p-8">
              <h3 className="g-display text-lg font-bold" dir="auto">
                {t("moreFrom", { category: category.name })}
              </h3>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {more.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            </div>
          ) : null}
        </div>
        {product.modifierGroups?.length || noting ? null : (
          <div className="border-t border-[#0F1F17]/[0.08] bg-white px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:hidden">
            <AddButton product={product} large label={t("addToBasket")} />
          </div>
        )}
      </div>
    </div>
  );
}

function Footer({ go }: { go: Go }) {
  const { shop, t } = useShop();
  const whatsapp = useWhatsAppLink();
  const facts = useFacts();
  return (
    <footer className="mt-12 bg-[#0C1D15] px-4 pb-28 pt-10 text-white/70 md:px-6 md:pb-10">
      <div className="mx-auto grid max-w-7xl gap-8 md:grid-cols-[1.3fr_1.6fr_1fr]">
        <div>
          <div className="flex items-center gap-3">
            <ShopMark shop={shop} size={44} />
            <p className="g-display text-lg font-bold text-white">{shop.name}</p>
          </div>
          {shop.profile.address ? (
            <p className="mt-4 flex max-w-sm items-start gap-2 text-sm" dir="auto">
              <Glyph name="pin" size={16} className="mt-0.5 shrink-0" />
              {shop.profile.address}
            </p>
          ) : null}
          {shop.profile.hours ? (
            <p className="mt-2 flex items-center gap-2 text-sm" dir="auto">
              <Glyph name="clock" size={16} className="shrink-0" />
              {shop.profile.hours}
            </p>
          ) : null}
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="g-display mt-5 inline-flex items-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-sm font-bold text-[#06220F] transition hover:brightness-110">
              <WhatsAppMark />
              {t("whatsapp")}
            </a>
          ) : null}
        </div>
        <div>
          <p className="g-display text-sm font-bold uppercase tracking-wide text-white/45">{t("cats")}</p>
          <ul className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
            {shop.categories.slice(0, 12).map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => go({ c: c.id })} className="text-start transition hover:text-white" dir="auto">
                  {c.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="g-display text-sm font-bold uppercase tracking-wide text-white/45">{t("help")}</p>
          <ul className="mt-3 space-y-2 text-sm">
            {facts.map((f) => (
              <li key={f.text} className="flex items-center gap-2">
                {f.icon === "whatsapp" ? <WhatsAppMark size={16} /> : <Glyph name={f.icon} size={16} />}
                {f.text}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mx-auto mt-9 max-w-7xl border-t border-white/10 pt-5 text-xs text-white/45">
        {t("footer")}{" "}
        <a href="https://ordr.ae" className="font-semibold text-white/75 hover:text-white">
          ordr.ae
        </a>
      </p>
    </footer>
  );
}

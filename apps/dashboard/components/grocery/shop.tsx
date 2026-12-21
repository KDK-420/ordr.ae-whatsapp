"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { amount, type PublicShop, type ShopProduct } from "@/lib/shop";
import { BasketBar, BasketDrawer, useWhatsAppLink } from "./basket";
import { Assistant } from "./chat";
import { Checkout } from "./checkout";
import { ListBox } from "./list";
import { Glyph, Grid, Price, ProductImage, Shelf, WhatsAppMark } from "./parts";
import { ShopProvider, shopStyle, useShop } from "./state";

/** The shop's colours, direction and faces around any of its pages. */
export function ShopFrame({ shop, fonts, children }: { shop: PublicShop; fonts: string; children: ReactNode }) {
  return (
    <div style={shopStyle(shop)} dir={shop.language === "ar" ? "rtl" : "ltr"} lang={shop.language} className={`grocery ${fonts} flex min-h-dvh flex-col bg-[#F5F3EA] text-[#10231A]`}>
      {children}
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

type View = { kind: "home" } | { kind: "category"; id: string } | { kind: "offers" } | { kind: "again" } | { kind: "search"; q: string } | { kind: "checkout" };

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

function ShopPages() {
  const { shop, setBasketOpen, notice } = useShop();
  const params = useSearchParams();
  const pathname = usePathname();
  const view: View = useMemo(() => {
    if (params.get("view") === "checkout") return { kind: "checkout" };
    if (params.get("view") === "offers") return { kind: "offers" };
    if (params.get("view") === "again") return { kind: "again" };
    const q = params.get("q");
    if (q) return { kind: "search", q };
    const c = params.get("c");
    if (c && shop.categories.some((x) => x.id === c)) return { kind: "category", id: c };
    return { kind: "home" };
  }, [params, shop.categories]);

  const go = useCallback(
    (next: Record<string, string>, opts: { replace?: boolean; keepScroll?: boolean } = {}) => {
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

  return (
    <>
      <Header typed={typed} onSearch={search} onHome={() => search("")} plain={view.kind === "checkout"} />
      <main className="mx-auto w-full max-w-7xl flex-1 pb-28">
        {view.kind === "home" ? <Home go={go} /> : null}
        {view.kind === "category" ? <CategoryPage id={view.id} go={go} /> : null}
        {view.kind === "offers" ? <OffersPage go={go} /> : null}
        {view.kind === "again" ? <AgainPage go={go} /> : null}
        {view.kind === "search" ? <SearchPage q={view.q} /> : null}
        {view.kind === "checkout" ? <Checkout onBack={() => go({})} /> : null}
      </main>
      {view.kind === "checkout" ? null : <Footer />}
      <BasketDrawer onCheckout={checkout} />
      {view.kind === "checkout" ? null : <BasketBar />}
      {view.kind === "checkout" ? null : <Assistant />}
      {notice ? (
        <p role="status" className="g-rise fixed inset-x-4 top-4 z-[60] mx-auto max-w-sm rounded-2xl bg-[#10231A] px-4 py-3 text-center text-sm font-medium text-white shadow-xl">
          {notice}
        </p>
      ) : null}
    </>
  );
}

function Header({ typed, onSearch, onHome, plain }: { typed: string; onSearch: (q: string) => void; onHome: () => void; plain: boolean }) {
  const { shop, lang, t, count, subtotalMinor, setBasketOpen } = useShop();
  const other = lang === "ar" ? "en" : "ar";
  const facts = [shop.fulfillmentTypes.includes("delivery") ? (shop.deliveryFeeMinor ? t("deliveryFee", { fee: `${shop.currency} ${amount(shop.deliveryFeeMinor)}` }) : t("freeDelivery")) : t("pickup"), t("cash")];
  const box = (
    <label className="relative block">
      <span className="sr-only">{t("search")}</span>
      <Glyph name="search" size={19} className="pointer-events-none absolute start-4 top-1/2 -translate-y-1/2 text-[#10231A]/45" />
      <input value={typed} onChange={(e) => onSearch(e.target.value)} type="search" enterKeyHint="search" placeholder={t("search")} className="g-search h-12 w-full rounded-full bg-white pe-11 ps-11 text-[16px] text-[#10231A] outline-none ring-1 ring-[#10231A]/10 placeholder:text-[#10231A]/40 focus:ring-2 focus:ring-[var(--g-primary)]" />
      {typed ? (
        <button type="button" onClick={() => onSearch("")} aria-label={t("clear")} className="absolute end-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-[#10231A]/50 hover:bg-[#10231A]/5">
          <Glyph name="close" size={16} />
        </button>
      ) : null}
    </label>
  );
  return (
    <header className="sticky top-0 z-30 bg-[#F5F3EA]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-3 md:gap-6 md:px-6">
        <button type="button" onClick={onHome} className="flex min-w-0 items-center gap-2.5 text-start">
          <ShopMark shop={shop} />
          <span className="min-w-0">
            <span className="g-display block truncate text-[17px] font-bold leading-tight">{shop.name}</span>
            <span className="block truncate text-xs text-[#10231A]/55">{facts.join(" · ")}</span>
          </span>
        </button>
        {plain ? null : <div className="hidden max-w-xl flex-1 md:block">{box}</div>}
        <div className="ms-auto flex shrink-0 items-center gap-2">
          {shop.languages.includes(other) ? (
            <a href={`?lang=${other}`} className="rounded-full px-3 py-2 text-sm font-semibold text-[#10231A]/70 ring-1 ring-[#10231A]/12 hover:bg-white" lang={other}>
              {t("language")}
            </a>
          ) : null}
          {plain ? null : (
            <button type="button" onClick={() => setBasketOpen(true)} aria-label={`${t("basket")}: ${t("items", { n: count })}`} className="relative flex h-11 items-center gap-2 rounded-full bg-[#10231A] px-3.5 text-white transition hover:bg-[#1B3626]">
              <Glyph name="basket" size={20} />
              {count > 0 ? (
                <>
                  <Price minor={subtotalMinor} className="hidden text-sm font-bold sm:inline" />
                  <span className="g-display flex h-5 min-w-5 items-center justify-center rounded-full bg-[#FFC83D] px-1 text-[11px] font-bold text-[#3B2A00]">{count}</span>
                </>
              ) : null}
            </button>
          )}
        </div>
      </div>
      {plain ? null : <div className="px-4 pb-3 md:hidden">{box}</div>}
    </header>
  );
}

type Go = (next: Record<string, string>, opts?: { replace?: boolean; keepScroll?: boolean }) => void;

function Home({ go }: { go: Go }) {
  const { shop, t, bought, product } = useShop();
  const [allCategories, setAllCategories] = useState(false);
  const offers = useMemo(() => shop.products.filter((p) => p.wasMinor && !p.soldOut), [shop.products]);
  const again = bought.flatMap((id) => product(id) ?? []);
  const shelves = useMemo(
    () => shop.categories.slice(0, 8).map((c) => ({ category: c, products: shop.products.filter((p) => p.categoryId === c.id).slice(0, 12) })),
    [shop.categories, shop.products],
  );
  const shown = allCategories ? shop.categories : shop.categories.slice(0, 12);
  return (
    <>
      <ListBox />
      <section className="mt-9 px-4 md:px-6">
        <div className="flex items-end justify-between gap-3">
          <h2 className="g-display text-[22px] font-bold leading-none">{t("categories")}</h2>
          {shop.categories.length > 12 ? (
            <button type="button" onClick={() => setAllCategories((v) => !v)} className="text-sm font-semibold text-[var(--g-primary)] underline-offset-4 hover:underline">
              {t(allCategories ? "back" : "allCategories")}
            </button>
          ) : null}
        </div>
        <ul className="mt-3.5 grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
          {shown.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => go({ c: c.id })} className="group flex h-full w-full flex-col items-center rounded-[20px] bg-white p-2 text-center ring-1 ring-[#10231A]/[0.07] transition hover:ring-[var(--g-primary)]">
                <ProductImage product={{ name: c.name, imageUrl: c.imageUrl }} className="aspect-[4/3] w-full rounded-[14px]" />
                <span className="mt-2 line-clamp-2 flex min-h-[2.4em] items-center px-1 text-[12.5px] font-semibold leading-tight" dir="auto">
                  {c.name}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Shelf title={t("offers")} badge={<span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#FFC83D] text-sm text-[#3B2A00]">%</span>} products={offers.slice(0, 14)} onSeeAll={offers.length > 6 ? () => go({ view: "offers" }) : undefined} seeAll={t("seeAll")} />
      <Shelf title={t("buyAgain")} products={again.slice(0, 14)} onSeeAll={again.length > 6 ? () => go({ view: "again" }) : undefined} seeAll={t("seeAll")} />
      {shelves.map(({ category, products }) => (
        <Shelf key={category.id} title={category.name} products={products} onSeeAll={category.count > products.length || category.count > 4 ? () => go({ c: category.id }) : undefined} seeAll={t("seeAll")} />
      ))}
    </>
  );
}

function PageHead({ title, count, go, children }: { title: string; count: number; go: Go; children?: ReactNode }) {
  const { t } = useShop();
  return (
    <div className="px-4 pt-2 md:px-6">
      <button type="button" onClick={() => go({})} className="inline-flex items-center gap-1 text-sm font-semibold text-[#10231A]/60 hover:text-[#10231A]">
        <Glyph name="back" size={16} className="rtl:rotate-180" />
        {t("back")}
      </button>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-3">
        <h1 className="g-display text-[30px] font-bold leading-none md:text-4xl" dir="auto">
          {title} <span className="text-base font-semibold text-[#10231A]/40">{t("items", { n: count })}</span>
        </h1>
        {children}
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

function SortPicker({ value, onChange }: { value: Sort; onChange: (s: Sort) => void }) {
  const { t } = useShop();
  return (
    <label className="flex items-center gap-2 text-sm text-[#10231A]/60">
      {t("sort")}
      <select value={value} onChange={(e) => onChange(e.target.value as Sort)} className="rounded-full bg-white py-2 pe-8 ps-3.5 text-sm font-semibold text-[#10231A] ring-1 ring-[#10231A]/12">
        <option value="shelf">{t("sortShelf")}</option>
        <option value="low">{t("sortLow")}</option>
        <option value="high">{t("sortHigh")}</option>
        <option value="name">{t("sortName")}</option>
      </select>
    </label>
  );
}

function CategoryPage({ id, go }: { id: string; go: Go }) {
  const { shop } = useShop();
  const [sort, setSort] = useState<Sort>("shelf");
  const category = shop.categories.find((c) => c.id === id)!;
  const products = useMemo(() => sorted(shop.products.filter((p) => p.categoryId === id), sort), [shop.products, id, sort]);
  const active = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    active.current?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [id]);
  return (
    <>
      <PageHead title={category.name} count={products.length} go={go}>
        <SortPicker value={sort} onChange={setSort} />
      </PageHead>
      <div className="g-scroll mt-4 flex gap-2 overflow-x-auto px-4 pb-1 md:px-6">
        {shop.categories.map((c) => (
          <button key={c.id} ref={c.id === id ? active : undefined} type="button" onClick={() => go({ c: c.id }, { replace: true })} aria-current={c.id === id ? "page" : undefined} className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition ${c.id === id ? "bg-[#10231A] text-white" : "bg-white text-[#10231A]/70 ring-1 ring-[#10231A]/10 hover:text-[#10231A]"}`} dir="auto">
            {c.name}
          </button>
        ))}
      </div>
      <div className="mt-5 px-4 md:px-6">
        <Grid products={products} />
      </div>
    </>
  );
}

function OffersPage({ go }: { go: Go }) {
  const { shop, t } = useShop();
  const [sort, setSort] = useState<Sort>("shelf");
  const products = useMemo(() => sorted(shop.products.filter((p) => p.wasMinor), sort), [shop.products, sort]);
  return (
    <>
      <PageHead title={t("offers")} count={products.length} go={go}>
        <SortPicker value={sort} onChange={setSort} />
      </PageHead>
      <div className="mt-5 px-4 md:px-6">
        <Grid products={products} />
      </div>
    </>
  );
}

function AgainPage({ go }: { go: Go }) {
  const { t, bought, product } = useShop();
  const products = bought.flatMap((id) => product(id) ?? []);
  return (
    <>
      <PageHead title={t("buyAgain")} count={products.length} go={go} />
      <div className="mt-5 px-4 md:px-6">
        <Grid products={products} />
      </div>
    </>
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
    <div className="px-4 pt-2 md:px-6">
      <h1 className="g-display text-[26px] font-bold leading-tight md:text-3xl" dir="auto">
        {t(results.length ? "results" : "noResults", { q })} {results.length ? <span className="text-base font-semibold text-[#10231A]/40">{t("items", { n: results.length })}</span> : null}
      </h1>
      {results.length ? (
        <div className="mt-5">
          <Grid products={results} />
        </div>
      ) : (
        <div className="mt-4 rounded-[24px] bg-white p-6 text-sm text-[#10231A]/70 ring-1 ring-[#10231A]/[0.06]">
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

function Footer() {
  const { shop, t } = useShop();
  const whatsapp = useWhatsAppLink();
  return (
    <footer className="mt-6 border-t border-[#10231A]/10 px-4 pb-40 pt-8 md:px-6 md:pb-24">
      <div className="mx-auto flex max-w-7xl flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="flex items-start gap-3">
          <ShopMark shop={shop} size={44} />
          <div className="text-sm text-[#10231A]/65">
            <p className="g-display text-base font-bold text-[#10231A]">{shop.name}</p>
            {shop.profile.address ? <p className="mt-1 max-w-sm" dir="auto">{shop.profile.address}</p> : null}
            {shop.profile.hours ? (
              <p className="mt-1 flex items-center gap-1.5" dir="auto">
                <Glyph name="clock" size={15} />
                {shop.profile.hours}
              </p>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col items-start gap-3 md:items-end">
          {whatsapp ? (
            <a href={whatsapp} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-[#128C4B] ring-1 ring-[#128C4B]/40 hover:bg-[#128C4B]/5">
              <WhatsAppMark />
              {t("whatsapp")}
            </a>
          ) : null}
          <p className="text-xs text-[#10231A]/45">
            {t("footer")}{" "}
            <a href="https://ordr.ae" className="font-semibold text-[#10231A]/70 hover:text-[#10231A]">
              ordr.ae
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
}

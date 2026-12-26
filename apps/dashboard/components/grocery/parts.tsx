"use client";

import { createContext, type ReactNode, type SVGProps, useContext, useRef, useState } from "react";
import { amount, type ShopProduct } from "@/lib/shop";
import { type BasketLine, useShop } from "./state";

const PATHS = {
  search: "M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm10 2-4.35-4.35",
  basket: "M5 9h14l-1.2 9.2a2 2 0 0 1-2 1.8H8.2a2 2 0 0 1-2-1.8L5 9zm3 0 3-6m5 6-3-6M3 9h18",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  close: "M6 6l12 12M18 6 6 18",
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zm7 9a7 7 0 0 1-14 0m7 7v3",
  camera: "M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zm8 9a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  sparkle: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zm7 12 .8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z",
  swap: "M7 7h13l-3-3m3 13H4l3 3M20 7l-3 3M4 17l3-3",
  pin: "M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  back: "M15 5l-7 7 7 7",
  forward: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  arrow: "M5 12h14m-6-6 6 6-6 6",
  clock: "M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zm0-14v5l3 2",
  cash: "M3 7h18v10H3V7zm9 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4m12-4v4",
  truck: "M3 6h11v10H3V6zm11 4h4l3 3v3h-7v-6zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  send: "M4 12l16-8-6 16-3-7-7-1z",
  trash: "M5 7h14M10 7V4h4v3m-7 0 1 13h8l1-13",
  chat: "M4 5h16v11H9l-5 4V5z",
  bag: "M6 8h12l1 12H5L6 8zm3 0V6a3 3 0 0 1 6 0v2",
  store: "M4 10l1.5-5h13L20 10M4 10v9h16v-9M4 10h16M9 19v-5h6v5",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4v-9z",
  grid: "M4 4h7v7H4V4zm9 0h7v7h-7V4zM4 13h7v7H4v-7zm9 0h7v7h-7v-7z",
  percent: "M19 5 5 19M7 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 10a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  again: "M4 12a8 8 0 0 1 13.7-5.6L20 8.5M20 4v4.5h-4.500M20 12a8 8 0 0 1-13.700 5.600L4 15.500M4 20v-4.500h4.500",
} as const;

export type GlyphName = keyof typeof PATHS;

export function Glyph({ name, size = 20, ...rest }: { name: GlyphName; size?: number } & Omit<SVGProps<SVGSVGElement>, "name">) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d={PATHS[name]} />
    </svg>
  );
}

export function WhatsAppMark({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3a9 9 0 0 0-7.7 13.6L3 21l4.6-1.2A9 9 0 1 0 12 3z" />
      <path d="M9.2 8.2c-.6.3-1 .9-.9 1.700.3 2.400 2.900 5 5.300 5.300.8.100 1.400-.300 1.700-.900l-1.700-1.200-.9.700c-.9-.400-1.700-1.200-2.100-2.100l.7-.900-1.200-1.700z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Soft backgrounds that category tiles and banners take in turn. */
export const TINTS = ["#E6F4DF", "#FFF0D2", "#FFE4DC", "#E2EEFF", "#F1E8FF", "#DFF5F0"] as const;
export const tint = (i: number) => TINTS[((i % TINTS.length) + TINTS.length) % TINTS.length]!;

/** How many percent off, for a product on offer. */
export const discount = (product: Pick<ShopProduct, "priceMinor" | "wasMinor">) => (product.wasMinor ? Math.round((1 - product.priceMinor / product.wasMinor) * 100) : 0);

/** Opens a product's own sheet; the shop's pages say how. */
const OpenProduct = createContext<(id: string) => void>(() => undefined);
export const ProductOpener = OpenProduct.Provider;
export const useOpenProduct = () => useContext(OpenProduct);

/** An amount with its currency set small beside it. */
export function Price({ minor, className = "" }: { minor: number; className?: string }) {
  const { shop } = useShop();
  return (
    <span className={`g-display whitespace-nowrap tabular-nums ${className}`} dir="ltr">
      <span className="me-1 text-[0.62em] font-semibold tracking-wide opacity-60">{shop.currency}</span>
      {amount(minor)}
    </span>
  );
}

/** A product photo on a soft tile; a bag mark when the shop has none or it will not load. */
export function ProductImage({ product, className = "", imageClassName = "" }: { product: Pick<ShopProduct, "imageUrl" | "name">; className?: string; imageClassName?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={`flex items-center justify-center overflow-hidden ${className.includes("bg-") ? "" : "bg-[#F5F7F2]"} ${className}`}>
      {product.imageUrl && !broken ? (
        // Photos come from wherever the shop keeps them, at whatever size: plain img, lazily.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`h-full w-full object-contain p-[9%] mix-blend-multiply ${imageClassName}`} />
      ) : (
        <Glyph name="bag" size={28} className="text-[#0F1F17]/20" />
      )}
    </div>
  );
}

/** Up to three product photos as a small fan of cards, to give a banner something to look at. */
export function Thumbs({ products, size = 84, className = "" }: { products: Array<Pick<ShopProduct, "id" | "imageUrl" | "name">>; size?: number; className?: string }) {
  const shown = products.filter((p) => p.imageUrl).slice(0, 3);
  if (shown.length === 0) return null;
  const turns = ["-rotate-6", "rotate-3", "-rotate-2"];
  return (
    <div className={`flex shrink-0 items-center ${className}`} aria-hidden="true" dir="ltr">
      {shown.map((p, i) => (
        <div key={p.id} className={`${turns[i]} ${i ? "-ms-5" : ""} overflow-hidden rounded-2xl bg-white p-1 shadow-[0_10px_24px_-12px_rgba(15,31,23,.45)] ring-1 ring-[#0F1F17]/5`} style={{ width: size, height: size, zIndex: i }}>
          <ProductImage product={p} className="h-full w-full rounded-xl bg-white" />
        </div>
      ))}
    </div>
  );
}

export function OfferBadge({ product, className = "" }: { product: ShopProduct; className?: string }) {
  const off = discount(product);
  if (off < 3) return null;
  return (
    <span className={`g-display rounded-lg bg-[#E5383B] px-1.5 py-0.5 text-[11.5px] font-bold text-white shadow-sm ${className}`} dir="ltr">
      -{off}%
    </span>
  );
}

/** Minus, count, plus in a small pill: for basket lines, where the product is already chosen. */
export function Stepper({ product, line, size = "md" }: { product: ShopProduct; line?: BasketLine; size?: "sm" | "md" }) {
  const { quantity, setQuantity: setPlain, setLine, t } = useShop();
  // A line with options is changed on its own; a plain product by its id.
  const q = line ? line.quantity : quantity(product.id);
  const setQuantity = (_id: string, n: number) => (line ? setLine(line.key, n) : setPlain(product.id, n));
  const box = size === "sm" ? "h-8 w-8" : "h-9 w-9";
  return (
    <div className="flex items-center rounded-full bg-[var(--g-primary)] text-[var(--g-on-primary)]">
      <button type="button" onClick={() => setQuantity(product.id, q - 1)} aria-label={`${t("remove")}: ${product.name}`} className={`${box} flex items-center justify-center rounded-full transition active:scale-90`}>
        <Glyph name={q <= 1 ? "trash" : "minus"} size={q <= 1 ? 15 : 17} strokeWidth={2.2} />
      </button>
      <span className="g-display min-w-5 text-center text-sm font-bold tabular-nums" aria-live="polite">
        {q}
      </span>
      <button type="button" onClick={() => setQuantity(product.id, q + 1)} aria-label={`${t("add")}: ${product.name}`} className={`${box} flex items-center justify-center rounded-full transition active:scale-90`}>
        <Glyph name="plus" size={17} strokeWidth={2.4} />
      </button>
    </div>
  );
}

/** "Add" across the card until the product is in the basket, then minus, count, plus in its place. */
export function AddButton({ product, large = false, label }: { product: ShopProduct; large?: boolean; label?: string }) {
  const { quantity, setQuantity, t } = useShop();
  const open = useOpenProduct();
  const q = quantity(product.id);
  const height = large ? "h-[52px] rounded-2xl text-base" : "h-10 rounded-xl text-[13.5px]";
  if (product.soldOut) {
    return <span className={`${height} flex w-full items-center justify-center bg-[#0F1F17]/5 font-semibold text-[#0F1F17]/45`}>{t("soldOut")}</span>;
  }
  // A product sold in sizes is chosen on its own page: one product, the size picked there, never the same item listed twice.
  if (product.modifierGroups?.length) {
    return (
      <button
        type="button"
        onClick={() => open(product.id)}
        aria-label={`${t("choose")}: ${product.name}`}
        className={`${height} g-display flex w-full items-center justify-center gap-1.5 border-[1.5px] border-[var(--g-primary)] font-bold text-[var(--g-primary)] transition hover:bg-[var(--g-primary)] hover:text-[var(--g-on-primary)] active:scale-[.97]`}
      >
        <Glyph name="plus" size={16} strokeWidth={2.6} />
        {t("choose")}
      </button>
    );
  }
  if (q === 0) {
    return (
      <button
        type="button"
        onClick={() => setQuantity(product.id, 1)}
        aria-label={`${t("add")}: ${product.name}`}
        className={`${height} g-display flex w-full items-center justify-center gap-1.5 font-bold transition active:scale-[.97] ${large ? "bg-[var(--g-primary)] text-[var(--g-on-primary)] hover:brightness-110" : "border-[1.5px] border-[var(--g-primary)] text-[var(--g-primary)] hover:bg-[var(--g-primary)] hover:text-[var(--g-on-primary)]"}`}
      >
        <Glyph name={large ? "basket" : "plus"} size={large ? 19 : 16} strokeWidth={large ? 1.9 : 2.6} />
        {label ?? t("add")}
      </button>
    );
  }
  const side = large ? "w-14" : "w-10";
  return (
    <div className={`${height} g-pop flex w-full items-center justify-between bg-[var(--g-primary)] text-[var(--g-on-primary)]`}>
      <button type="button" onClick={() => setQuantity(product.id, q - 1)} aria-label={`${t("remove")}: ${product.name}`} className={`${side} flex h-full items-center justify-center transition active:scale-90`}>
        <Glyph name={q === 1 ? "trash" : "minus"} size={q === 1 ? 16 : 18} strokeWidth={2.2} />
      </button>
      <span className="g-display font-bold tabular-nums" aria-live="polite">
        {q}
      </span>
      <button type="button" onClick={() => setQuantity(product.id, q + 1)} aria-label={`${t("add")}: ${product.name}`} className={`${side} flex h-full items-center justify-center transition active:scale-90`}>
        <Glyph name="plus" size={18} strokeWidth={2.4} />
      </button>
    </div>
  );
}

export function ProductCard({ product }: { product: ShopProduct }) {
  const { quantity } = useShop();
  const open = useOpenProduct();
  const q = quantity(product.id);
  const onOffer = discount(product) >= 3;
  return (
    <article className={`group relative flex h-full flex-col overflow-hidden rounded-[18px] bg-white transition duration-200 hover:shadow-[0_18px_34px_-20px_rgba(15,31,23,.5)] ${q > 0 ? "ring-2 ring-[var(--g-primary)]" : "ring-1 ring-[#0F1F17]/[0.08] hover:ring-[#0F1F17]/15"}`}>
      <button type="button" onClick={() => open(product.id)} className="relative block w-full text-start" aria-label={product.name}>
        <ProductImage product={product} className="aspect-square" imageClassName="transition duration-300 group-hover:scale-[1.06]" />
        <OfferBadge product={product} className="absolute start-2.5 top-2.5" />
        {q > 0 ? (
          <span className="g-display absolute end-2.5 top-2.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[var(--g-primary)] px-1.5 text-xs font-bold text-[var(--g-on-primary)]" aria-hidden="true">
            {q}
          </span>
        ) : null}
      </button>
      <div className="flex flex-1 flex-col px-3 pb-3 pt-2.5">
        <h3 className="line-clamp-2 min-h-[2.5em] text-[13.5px] font-medium leading-[1.25] text-[#0F1F17]" dir="auto">
          <button type="button" onClick={() => open(product.id)} className="text-start hover:text-[var(--g-primary)]">
            {product.name}
          </button>
        </h3>
        <div className="mt-1.5 flex flex-wrap items-baseline gap-x-2">
          <Price minor={product.priceMinor} className={`text-[17px] font-bold ${onOffer ? "text-[#D92D20]" : "text-[#0F1F17]"}`} />
          {product.wasMinor ? (
            <span className="text-xs tabular-nums text-[#0F1F17]/45 line-through" dir="ltr">
              {amount(product.wasMinor)}
            </span>
          ) : null}
        </div>
        <div className="mt-auto pt-2.5">
          <AddButton product={product} />
        </div>
      </div>
    </article>
  );
}

/** A row that scrolls sideways, with arrows to move it on a screen without touch. */
export function Rail({ children, className = "", label }: { children: ReactNode; className?: string; label?: string }) {
  const { lang, t } = useShop();
  const rail = useRef<HTMLDivElement>(null);
  const move = (direction: 1 | -1) => {
    const el = rail.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.85 * (lang === "ar" ? -1 : 1), behavior: "smooth" });
  };
  const arrow = "absolute top-[38%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#0F1F17] shadow-[0_6px_18px_-6px_rgba(15,31,23,.45)] ring-1 ring-[#0F1F17]/10 transition hover:scale-105 md:group-hover/rail:flex";
  return (
    <div className="group/rail relative" role="group" aria-label={label}>
      <button type="button" onClick={() => move(-1)} aria-label={t("previous")} className={`${arrow} start-1`}>
        <Glyph name="back" size={18} className="rtl:rotate-180" />
      </button>
      <div ref={rail} className={`g-scroll flex snap-x gap-3 overflow-x-auto pb-2 ${className}`}>
        {children}
      </div>
      <button type="button" onClick={() => move(1)} aria-label={t("next")} className={`${arrow} end-1`}>
        <Glyph name="forward" size={18} className="rtl:rotate-180" />
      </button>
    </div>
  );
}

/** A row of products that scrolls sideways, with its heading and a way to see the rest. */
export function Shelf({ title, icon, products, onSeeAll }: { title: string; icon?: ReactNode; products: ShopProduct[]; onSeeAll?: () => void }) {
  const { t } = useShop();
  if (products.length === 0) return null;
  return (
    <section className="mt-10">
      <div className="flex items-center justify-between gap-3 px-4 md:px-6">
        <h2 className="g-display flex min-w-0 items-center gap-2.5 text-[21px] font-bold leading-tight text-[#0F1F17] md:text-2xl">
          {icon}
          <span className="truncate" dir="auto">
            {title}
          </span>
        </h2>
        {onSeeAll ? (
          <button type="button" onClick={onSeeAll} className="flex shrink-0 items-center gap-1 rounded-full bg-white py-1.5 pe-2 ps-3.5 text-[13px] font-semibold text-[var(--g-primary)] ring-1 ring-[#0F1F17]/10 transition hover:ring-[var(--g-primary)]">
            {t("seeAll")}
            <Glyph name="forward" size={15} className="rtl:rotate-180" />
          </button>
        ) : null}
      </div>
      <Rail className="mt-4 scroll-px-4 px-4 md:scroll-px-6 md:px-6" label={title}>
        {products.map((p) => (
          <div key={p.id} className="w-[44vw] max-w-[196px] shrink-0 snap-start sm:w-[196px]">
            <ProductCard product={p} />
          </div>
        ))}
      </Rail>
    </section>
  );
}

export function Grid({ products, roomy = false }: { products: ShopProduct[]; roomy?: boolean }) {
  return (
    <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${roomy ? "md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5" : "md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6"}`}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

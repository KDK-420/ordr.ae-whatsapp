"use client";

import { type ReactNode, type SVGProps, useState } from "react";
import { amount, type ShopProduct } from "@/lib/shop";
import { useShop } from "./state";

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
  clock: "M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zm0-14v5l3 2",
  cash: "M3 7h18v10H3V7zm9 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4m12-4v4",
  truck: "M3 6h11v10H3V6zm11 4h4l3 3v3h-7v-6zM7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  check: "M5 12.5l4.5 4.5L19 7.5",
  send: "M4 12l16-8-6 16-3-7-7-1z",
  trash: "M5 7h14M10 7V4h4v3m-7 0 1 13h8l1-13",
  chat: "M4 5h16v11H9l-5 4V5z",
  bag: "M6 8h12l1 12H5L6 8zm3 0V6a3 3 0 0 1 6 0v2",
  store: "M4 10l1.5-5h13L20 10M4 10v9h16v-9M4 10h16M9 19v-5h6v5",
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

/** A product photo on a soft tile; a basket mark when the shop has none or it will not load. */
export function ProductImage({ product, className = "" }: { product: Pick<ShopProduct, "imageUrl" | "name">; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <div className={`flex items-center justify-center overflow-hidden bg-[#F7F5EE] ${className}`}>
      {product.imageUrl && !broken ? (
        // Photos come from wherever the shop keeps them, at whatever size: plain img, lazily.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.imageUrl} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full object-contain p-[9%] mix-blend-multiply" />
      ) : (
        <Glyph name="bag" size={28} className="text-[#10231A]/20" />
      )}
    </div>
  );
}

/** Plus on its own until the product is in the basket, then minus, count, plus. */
export function Stepper({ product, size = "md", solid = false }: { product: ShopProduct; size?: "sm" | "md"; solid?: boolean }) {
  const { quantity, setQuantity, t } = useShop();
  const q = quantity(product.id);
  const box = size === "sm" ? "h-8 w-8" : "h-9 w-9";
  if (product.soldOut) return <span className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#10231A]/60 shadow-sm">{t("soldOut")}</span>;
  if (q === 0) {
    return (
      <button
        type="button"
        onClick={() => setQuantity(product.id, 1)}
        aria-label={`${t("add")}: ${product.name}`}
        className={`${box} flex items-center justify-center rounded-full shadow-[0_3px_10px_-2px_rgba(16,35,26,.35)] transition active:scale-90 ${solid ? "bg-[var(--g-primary)] text-[var(--g-on-primary)]" : "bg-white text-[var(--g-primary)] hover:bg-[var(--g-primary)] hover:text-[var(--g-on-primary)]"}`}
      >
        <Glyph name="plus" size={18} strokeWidth={2.4} />
      </button>
    );
  }
  return (
    <div className="flex items-center rounded-full bg-[var(--g-primary)] text-[var(--g-on-primary)] shadow-[0_3px_10px_-2px_rgba(16,35,26,.35)]">
      <button type="button" onClick={() => setQuantity(product.id, q - 1)} aria-label={`${t("remove")}: ${product.name}`} className={`${box} flex items-center justify-center rounded-full transition active:scale-90`}>
        <Glyph name={q === 1 ? "trash" : "minus"} size={q === 1 ? 15 : 17} strokeWidth={2.2} />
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

export function ProductCard({ product }: { product: ShopProduct }) {
  const { quantity } = useShop();
  const off = product.wasMinor ? Math.round((1 - product.priceMinor / product.wasMinor) * 100) : 0;
  const chosen = quantity(product.id) > 0;
  return (
    <article className={`relative flex h-full flex-col rounded-[20px] bg-white p-2 transition ${chosen ? "ring-2 ring-[var(--g-primary)]" : "ring-1 ring-[#10231A]/[0.07] hover:ring-[#10231A]/15"}`}>
      <div className="relative">
        <ProductImage product={product} className="aspect-square rounded-[14px]" />
        {off >= 3 ? <span className="g-display absolute start-1.5 top-1.5 rounded-full bg-[#FFC83D] px-2 py-0.5 text-[11px] font-bold text-[#3B2A00]">-{off}%</span> : null}
        <div className="absolute bottom-1.5 end-1.5">
          <Stepper product={product} />
        </div>
      </div>
      <h3 className="mt-2 line-clamp-2 min-h-[2.5em] px-1 text-[13px] font-medium leading-[1.25] text-[#10231A]" dir="auto">
        {product.name}
      </h3>
      <div className="mt-1 flex items-baseline gap-2 px-1 pb-1">
        <Price minor={product.priceMinor} className={`text-[16px] font-bold ${off >= 3 ? "text-[#C2410C]" : "text-[#10231A]"}`} />
        {product.wasMinor ? <span className="text-xs tabular-nums text-[#10231A]/45 line-through" dir="ltr">{amount(product.wasMinor)}</span> : null}
      </div>
    </article>
  );
}

/** A row of products that scrolls sideways, with its heading and a way to see the rest. */
export function Shelf({ title, badge, products, onSeeAll, seeAll }: { title: string; badge?: ReactNode; products: ShopProduct[]; onSeeAll?: () => void; seeAll?: string }) {
  if (products.length === 0) return null;
  return (
    <section className="mt-9">
      <div className="flex items-end justify-between gap-3 px-4 md:px-6">
        <h2 className="g-display flex items-center gap-2 text-[22px] font-bold leading-none text-[#10231A]">
          {badge}
          {title}
        </h2>
        {onSeeAll ? (
          <button type="button" onClick={onSeeAll} className="shrink-0 text-sm font-semibold text-[var(--g-primary)] underline-offset-4 hover:underline">
            {seeAll}
          </button>
        ) : null}
      </div>
      <div className="g-scroll mt-3.5 flex snap-x gap-3 overflow-x-auto scroll-px-4 px-4 pb-2 md:scroll-px-6 md:px-6">
        {products.map((p) => (
          <div key={p.id} className="w-[41vw] max-w-[176px] shrink-0 snap-start sm:w-44">
            <ProductCard product={p} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function Grid({ products }: { products: ShopProduct[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

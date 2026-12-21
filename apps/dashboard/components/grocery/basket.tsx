"use client";

import { useEffect } from "react";
import { amount } from "@/lib/shop";
import { Glyph, Price, ProductImage, Stepper, WhatsAppMark } from "./parts";
import { useShop } from "./state";

/** A WhatsApp chat with the shop, opened with the basket written out so the order can go on there. */
export function useWhatsAppLink(): string | null {
  const { shop, lines, t } = useShop();
  if (!shop.whatsapp) return null;
  const text = lines.length ? [t("whatsappHello"), ...lines.map((l) => `${l.quantity} x ${l.product.name}`)].join("\n") : t("whatsappAsk", { shop: shop.name });
  return `https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(text.slice(0, 1800))}`;
}

export function Totals({ delivery }: { delivery: boolean }) {
  const { shop, subtotalMinor, t } = useShop();
  const fee = delivery ? shop.deliveryFeeMinor : 0;
  return (
    <dl className="space-y-1.5 text-sm text-[#10231A]/70">
      <div className="flex justify-between">
        <dt>{t("subtotal")}</dt>
        <dd><Price minor={subtotalMinor} className="font-semibold text-[#10231A]" /></dd>
      </div>
      {delivery ? (
        <div className="flex justify-between">
          <dt>{t("delivery")}</dt>
          <dd>{fee ? <Price minor={fee} className="font-semibold text-[#10231A]" /> : <span className="font-semibold text-[var(--g-primary)]">{t("free")}</span>}</dd>
        </div>
      ) : null}
      <div className="flex items-baseline justify-between border-t border-[#10231A]/10 pt-2.5 text-[#10231A]">
        <dt className="font-semibold">{t("total")}</dt>
        <dd><Price minor={subtotalMinor + fee} className="text-xl font-bold" /></dd>
      </div>
    </dl>
  );
}

/** The basket: a panel from the side on a wide screen, a sheet from the bottom on a phone. */
export function BasketDrawer({ onCheckout }: { onCheckout: () => void }) {
  const { shop, lines, count, basketOpen, setBasketOpen, empty, t } = useShop();
  const whatsapp = useWhatsAppLink();
  useEffect(() => {
    if (!basketOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setBasketOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [basketOpen, setBasketOpen]);
  if (!basketOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end sm:items-stretch" role="dialog" aria-modal="true" aria-label={t("yourBasket")}>
      <button type="button" className="g-fade absolute inset-0 bg-[#06130C]/55" onClick={() => setBasketOpen(false)} aria-label={t("back")} />
      <aside className="g-drawer relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#F5F3EA] sm:max-h-none sm:w-[420px] sm:rounded-none">
        <header className="flex items-center justify-between gap-4 px-5 pb-3 pt-5">
          <h2 className="g-display text-2xl font-bold text-[#10231A]">
            {t("yourBasket")}
            {count ? <span className="ms-2 text-base font-semibold text-[#10231A]/45">{t("items", { n: count })}</span> : null}
          </h2>
          <button type="button" onClick={() => setBasketOpen(false)} className="rounded-full bg-white p-2 text-[#10231A] ring-1 ring-[#10231A]/10" aria-label={t("back")}>
            <Glyph name="close" size={18} />
          </button>
        </header>
        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 pb-16 pt-10 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[var(--g-primary)] ring-1 ring-[#10231A]/10">
              <Glyph name="basket" size={28} />
            </span>
            <p className="g-display mt-4 text-lg font-bold text-[#10231A]">{t("emptyBasket")}</p>
            <p className="mt-1 text-sm text-[#10231A]/60">{t("emptyBasketHint")}</p>
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noreferrer" className="mt-6 inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-semibold text-[#128C4B] ring-1 ring-[#128C4B]/40 hover:bg-[#128C4B]/5">
                <WhatsAppMark />
                {t("whatsapp")}
              </a>
            ) : null}
          </div>
        ) : (
          <>
            <ul className="flex-1 space-y-2 overflow-y-auto px-4 pb-4">
              {lines.map(({ product, quantity }) => (
                <li key={product.id} className="flex items-center gap-3 rounded-[18px] bg-white p-2.5 ring-1 ring-[#10231A]/[0.06]">
                  <ProductImage product={product} className="h-14 w-14 shrink-0 rounded-[12px]" />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13px] font-medium leading-tight text-[#10231A]" dir="auto">{product.name}</p>
                    <p className="mt-1 text-xs tabular-nums text-[#10231A]/55" dir="ltr">
                      {shop.currency} {amount(product.priceMinor)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Price minor={product.priceMinor * quantity} className="text-sm font-bold text-[#10231A]" />
                    <Stepper product={product} size="sm" />
                  </div>
                </li>
              ))}
              <li className="pt-1 text-center">
                <button type="button" onClick={empty} className="text-xs font-medium text-[#10231A]/50 underline underline-offset-4 hover:text-[#C2262B]">
                  {t("emptyAll")}
                </button>
              </li>
            </ul>
            <footer className="border-t border-[#10231A]/10 bg-white px-5 pb-5 pt-4">
              <Totals delivery={shop.fulfillmentTypes.includes("delivery")} />
              <button type="button" onClick={onCheckout} className="g-display mt-4 flex w-full items-center justify-center rounded-full bg-[var(--g-primary)] px-6 py-3.5 text-base font-bold text-[var(--g-on-primary)] transition hover:brightness-110">
                {t("checkout")}
              </button>
              {whatsapp ? (
                <a href={whatsapp} target="_blank" rel="noreferrer" className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-[#128C4B] ring-1 ring-[#128C4B]/40 transition hover:bg-[#128C4B]/5">
                  <WhatsAppMark />
                  {t("whatsapp")}
                </a>
              ) : null}
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}

/** On a phone, the basket rides along at the bottom of the screen once something is in it. */
export function BasketBar() {
  const { count, subtotalMinor, setBasketOpen, t } = useShop();
  if (count === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
      <button type="button" onClick={() => setBasketOpen(true)} className="g-display pointer-events-auto flex w-full items-center gap-3 rounded-full bg-[var(--g-primary)] py-3 pe-5 ps-3 text-[var(--g-on-primary)] shadow-[0_14px_34px_-10px_rgba(6,19,12,.6)]">
        <span className="flex h-8 min-w-8 items-center justify-center rounded-full bg-white/20 px-2 text-sm font-bold tabular-nums">{count}</span>
        <span className="text-[15px] font-bold">{t("viewBasket")}</span>
        <Price minor={subtotalMinor} className="ms-auto text-[15px] font-bold" />
      </button>
    </div>
  );
}

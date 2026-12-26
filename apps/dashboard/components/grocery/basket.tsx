"use client";

import { useEffect } from "react";
import { amount } from "@/lib/shop";
import { discount, Glyph, OfferBadge, Price, ProductImage, Stepper, WhatsAppMark } from "./parts";
import { useShop } from "./state";

/** A WhatsApp chat with the shop, opened with the basket written out so the order can go on there. */
export function useWhatsAppLink(): string | null {
  const { shop, lines, t } = useShop();
  if (!shop.whatsapp) return null;
  const text = lines.length ? [t("whatsappHello"), ...lines.map((l) => `${l.quantity} x ${l.product.name}${l.options.length ? ` (${l.options.join(", ")})` : ""}${l.notes ? ` - ${l.notes}` : ""}`)].join("\n") : t("whatsappAsk", { shop: shop.name });
  return `https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(text.slice(0, 1800))}`;
}

/** How much is missing before this basket can be delivered, in fils; 0 when it can be (or the shop has no minimum). */
export function deliveryShortfall(minimumMinor: number | undefined, subtotalMinor: number): number {
  return minimumMinor && minimumMinor > 0 && subtotalMinor < minimumMinor ? minimumMinor - subtotalMinor : 0;
}

export function Totals({ delivery }: { delivery: boolean }) {
  const { shop, subtotalMinor, t } = useShop();
  const short = delivery ? deliveryShortfall(shop.deliveryMinOrderMinor, subtotalMinor) : 0;
  const fee = delivery && !short ? shop.deliveryFeeMinor : 0;
  const money = (minor: number) => `${shop.currency} ${amount(minor)}`;
  return (
    <dl className="space-y-1.5 text-sm text-[#0F1F17]/70">
      <div className="flex justify-between">
        <dt>{t("subtotal")}</dt>
        <dd><Price minor={subtotalMinor} className="font-semibold text-[#0F1F17]" /></dd>
      </div>
      {short ? (
        <p className="rounded-[12px] bg-[var(--g-primary)]/8 px-3 py-2 text-[13px] font-medium text-[#0F1F17]/80">
          {t(shop.fulfillmentTypes.includes("pickup") ? "deliveryShort" : "deliveryShortOnly", { min: money(shop.deliveryMinOrderMinor!), short: money(short) })}
        </p>
      ) : delivery ? (
        <div className="flex justify-between">
          <dt>{t("delivery")}</dt>
          <dd>{fee ? <Price minor={fee} className="font-semibold text-[#0F1F17]" /> : <span className="font-semibold text-[var(--g-primary)]">{t("free")}</span>}</dd>
        </div>
      ) : null}
      <div className="flex items-baseline justify-between border-t border-[#0F1F17]/10 pt-2.5 text-[#0F1F17]">
        <dt className="font-semibold">{t("total")}</dt>
        <dd><Price minor={subtotalMinor + fee} className="text-xl font-bold" /></dd>
      </div>
    </dl>
  );
}

/** The basket: a panel from the side on a wide screen, a sheet from the bottom on a phone. */
export function BasketDrawer({ onCheckout }: { onCheckout: () => void }) {
  const { shop, lines, count, basketOpen, setBasketOpen, setQuantity, quantity, empty, t } = useShop();
  const whatsapp = useWhatsAppLink();
  // A few offers that are not in the basket yet, to add with one tap.
  const extras = shop.products.filter((p) => discount(p) >= 3 && !p.soldOut && quantity(p.id) === 0).slice(0, 8);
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
      <aside className="g-drawer relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#F4F6F1] sm:max-h-none sm:w-[420px] sm:rounded-none">
        <header className="flex items-center justify-between gap-4 px-5 pb-3 pt-5">
          <h2 className="g-display text-2xl font-bold text-[#0F1F17]">
            {t("yourBasket")}
            {count ? <span className="ms-2 text-base font-semibold text-[#0F1F17]/45">{t("items", { n: count })}</span> : null}
          </h2>
          <button type="button" onClick={() => setBasketOpen(false)} className="rounded-full bg-white p-2 text-[#0F1F17] ring-1 ring-[#0F1F17]/10" aria-label={t("back")}>
            <Glyph name="close" size={18} />
          </button>
        </header>
        {lines.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center px-8 pb-16 pt-10 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-[var(--g-primary)] ring-1 ring-[#0F1F17]/10">
              <Glyph name="basket" size={28} />
            </span>
            <p className="g-display mt-4 text-lg font-bold text-[#0F1F17]">{t("emptyBasket")}</p>
            <p className="mt-1 text-sm text-[#0F1F17]/60">{t("emptyBasketHint")}</p>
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
              {lines.map((line) => (
                <li key={line.key} className="flex items-center gap-3 rounded-[18px] bg-white p-2.5 ring-1 ring-[#0F1F17]/[0.06]">
                  <ProductImage product={line.product} className="h-14 w-14 shrink-0 rounded-[12px]" />
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13px] font-medium leading-tight text-[#0F1F17]" dir="auto">{line.product.name}</p>
                    {line.options.length ? (
                      <p className="mt-0.5 text-xs font-semibold text-[var(--g-primary)]" dir="auto">
                        {line.options.join(" · ")}
                      </p>
                    ) : null}
                    {line.notes ? (
                      <p className="mt-0.5 line-clamp-2 text-xs italic text-[#0F1F17]/65" dir="auto">
                        “{line.notes}”
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs tabular-nums text-[#0F1F17]/55" dir="ltr">
                      {shop.currency} {amount(line.unitPriceMinor)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Price minor={line.unitPriceMinor * line.quantity} className="text-sm font-bold text-[#0F1F17]" />
                    <Stepper product={line.product} line={line} size="sm" />
                  </div>
                </li>
              ))}
              <li className="pt-1 text-center">
                <button type="button" onClick={empty} className="text-xs font-medium text-[#0F1F17]/50 underline underline-offset-4 hover:text-[#C2262B]">
                  {t("emptyAll")}
                </button>
              </li>
              {extras.length ? (
                <li className="pt-3">
                  <p className="g-display px-1 text-sm font-bold text-[#0F1F17]">{t("dontForget")}</p>
                  <div className="g-scroll -mx-4 mt-2 flex gap-2.5 overflow-x-auto px-4 pb-1">
                    {extras.map((p) => (
                      <div key={p.id} className="relative w-[124px] shrink-0 rounded-[16px] bg-white p-2 ring-1 ring-[#0F1F17]/[0.06]">
                        <ProductImage product={p} className="aspect-square rounded-[12px]" />
                        <OfferBadge product={p} className="absolute start-2.5 top-2.5" />
                        <p className="mt-1.5 line-clamp-2 min-h-[2.5em] text-[12px] font-medium leading-[1.25] text-[#0F1F17]" dir="auto">{p.name}</p>
                        <div className="mt-1 flex items-center justify-between gap-1">
                          <Price minor={p.priceMinor} className="text-[13px] font-bold text-[#D92D20]" />
                          <button type="button" onClick={() => setQuantity(p.id, 1)} aria-label={`${t("add")}: ${p.name}`} className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--g-primary)] text-[var(--g-on-primary)] transition active:scale-90">
                            <Glyph name="plus" size={15} strokeWidth={2.6} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </li>
              ) : null}
            </ul>
            <footer className="border-t border-[#0F1F17]/10 bg-white px-5 pb-5 pt-4">
              <Totals delivery={shop.fulfillmentTypes.includes("delivery")} />
              <div className="mt-4 flex gap-2 sm:flex-col sm:gap-2.5">
                <button type="button" onClick={onCheckout} className="g-display flex h-[52px] min-w-0 flex-1 items-center justify-center rounded-full bg-[var(--g-primary)] px-6 text-base font-bold text-[var(--g-on-primary)] transition hover:brightness-110 sm:flex-none">
                  {t("checkout")}
                </button>
                {whatsapp ? (
                  <a href={whatsapp} target="_blank" rel="noreferrer" aria-label={t("whatsapp")} className="flex h-[52px] w-[52px] shrink-0 items-center justify-center gap-2 rounded-full text-sm font-semibold text-[#128C4B] ring-1 ring-[#128C4B]/40 transition hover:bg-[#128C4B]/5 sm:h-12 sm:w-full">
                    <WhatsAppMark size={20} />
                    <span className="hidden sm:inline">{t("whatsapp")}</span>
                  </a>
                ) : null}
              </div>
            </footer>
          </>
        )}
      </aside>
    </div>
  );
}

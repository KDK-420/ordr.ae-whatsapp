"use client";

import { useEffect, useState } from "react";
import { type PublicShop, shopTrack, type TrackedOrder } from "@/lib/shop";
import { shopText, type ShopTextKey } from "@/lib/shop-text";
import { Glyph, WhatsAppMark } from "./parts";

/** One order, for the customer who placed it. The page keeps itself up to date while the order is on its way. */
export function OrderPage({ shop, base, token, initial }: { shop: PublicShop; base: string; token: string; initial: TrackedOrder }) {
  const lang = shop.language;
  const t = shopText(lang);
  const [order, setOrder] = useState(initial);
  const cancelled = order.step < 0;
  const done = order.step >= order.steps.length - 1;
  useEffect(() => {
    if (cancelled || done) return;
    const id = setInterval(() => {
      shopTrack(shop.slug, token, lang).then(setOrder, () => undefined);
    }, 15_000);
    return () => clearInterval(id);
  }, [shop.slug, token, lang, cancelled, done]);

  // The basket was spent on this order; the shop page should not show it again from this visit's memory.
  const home = `${base || "/"}${lang !== "en" ? `?lang=${lang}` : ""}`;
  const time = new Date(order.placedAt).toLocaleTimeString(lang === "ar" ? "ar-AE" : "en-GB", { hour: "2-digit", minute: "2-digit" });
  const whatsapp = shop.whatsapp ? `https://wa.me/${shop.whatsapp}?text=${encodeURIComponent(`${t("orderNumber", { n: order.number })}: `)}` : null;
  return (
    <div className="mx-auto max-w-2xl px-4 pb-20 pt-6 md:px-6 md:pt-10">
      <div className="g-hero relative overflow-hidden rounded-[28px] px-6 py-7 text-white">
        <p className="relative inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
          {t("orderNumber", { n: order.number })} · {t("placedAt", { time })}
        </p>
        <h1 className="g-display relative mt-3 text-[30px] font-bold leading-[1.05] md:text-4xl">{t(cancelled ? "orderCancelled" : done ? "orderDone" : "orderPlaced")}</h1>
        {!cancelled && !done ? <p className="relative mt-2 text-[15px] text-white/80">{t("orderNote")}</p> : null}
      </div>

      {!cancelled ? (
        <ol className="mt-7 flex" aria-label={order.statusLabel}>
          {order.steps.map((step, i) => {
            const reached = i <= order.step;
            return (
              <li key={step} className="relative flex flex-1 flex-col items-center text-center">
                {i > 0 ? <span className={`absolute end-1/2 top-4 h-0.5 w-full ${reached ? "bg-[var(--g-primary)]" : "bg-[#0F1F17]/12"}`} aria-hidden="true" /> : null}
                <span className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${reached ? "bg-[var(--g-primary)] text-[var(--g-on-primary)]" : "bg-white text-[#0F1F17]/35 ring-1 ring-[#0F1F17]/12"} ${i === order.step && !done ? "g-pulse" : ""}`}>
                  {reached ? <Glyph name="check" size={16} strokeWidth={2.6} /> : i + 1}
                </span>
                <span className={`mt-2 px-1 text-[11px] font-semibold leading-tight ${reached ? "text-[#0F1F17]" : "text-[#0F1F17]/40"}`}>{t(`step_${step}` as ShopTextKey)}</span>
              </li>
            );
          })}
        </ol>
      ) : null}

      <div className="mt-7 rounded-[24px] bg-white p-5 ring-1 ring-[#0F1F17]/[0.06]">
        <ul className="divide-y divide-[#0F1F17]/8">
          {order.items.map((line, i) => (
            <li key={i} className="flex gap-3 py-2.5 text-sm">
              <span className="g-display w-8 shrink-0 font-bold tabular-nums text-[#0F1F17]">{line.quantity}×</span>
              <span className="min-w-0 flex-1 text-[#0F1F17]" dir="auto">
                {line.title}
                {line.modifiers?.length ? <span className="text-[#0F1F17]/60"> ({line.modifiers.join(", ")})</span> : null}
                {line.notes ? <span className="block text-xs italic text-[#0F1F17]/60">“{line.notes}”</span> : null}
              </span>
              <span className="tabular-nums text-[#0F1F17]" dir="ltr">{line.lineTotal}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-3 space-y-1.5 border-t border-[#0F1F17]/10 pt-3 text-sm text-[#0F1F17]/70">
          <div className="flex justify-between">
            <dt>{t("subtotal")}</dt>
            <dd className="tabular-nums" dir="ltr">{order.subtotal}</dd>
          </div>
          {order.fulfillmentType === "delivery" ? (
            <div className="flex justify-between">
              <dt>{t("delivery")}</dt>
              <dd className="tabular-nums" dir="ltr">{order.deliveryFee ?? t("free")}</dd>
            </div>
          ) : null}
          <div className="flex items-baseline justify-between pt-1 text-[#0F1F17]">
            <dt className="font-semibold">{t("total")}</dt>
            <dd className="g-display text-xl font-bold tabular-nums" dir="ltr">{order.total}</dd>
          </div>
        </dl>
        <p className="mt-3 flex items-center gap-2 rounded-[12px] bg-[#F4F6F1] px-3 py-2.5 text-[13px] text-[#0F1F17]/70">
          <Glyph name="cash" size={17} className="shrink-0 text-[var(--g-primary)]" />
          {t(order.fulfillmentType === "delivery" ? "cashNote" : "cashPickup")}
        </p>
      </div>

      <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
        <a href={home} className="g-display flex flex-1 items-center justify-center rounded-full bg-[var(--g-primary)] px-6 py-3.5 text-[15px] font-bold text-[var(--g-on-primary)] transition hover:brightness-110">
          {t("keepShopping")}
        </a>
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noreferrer" className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-[15px] font-semibold text-[#128C4B] ring-1 ring-[#128C4B]/40 transition hover:bg-[#128C4B]/5">
            <WhatsAppMark />
            {t("messageShop")}
          </a>
        ) : null}
      </div>
    </div>
  );
}

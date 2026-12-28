"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { amount, shopCheckout } from "@/lib/shop";
import { deliveryShortfall, Totals } from "./basket";
import { Glyph, Price, ProductImage } from "./parts";
import { useShop } from "./state";

const detailsKey = (slug: string) => `ordr.shop.${slug}.details`;
const field = "mt-1.5 block w-full rounded-[14px] bg-white px-3.5 py-3 text-[16px] text-[#0F1F17] outline-none ring-1 ring-[#0F1F17]/12 placeholder:text-[#0F1F17]/35 focus:ring-2 focus:ring-[var(--g-primary)]";

/** Name, number, where to bring it, and the order is placed: cash on delivery, nothing to pay here. */
export function Checkout({ onBack }: { onBack: () => void }) {
  const { shop, base, lang, lines, subtotalMinor, asVisitor, refresh, remember, t } = useShop();
  const router = useRouter();
  const canDeliver = shop.fulfillmentTypes.includes("delivery");
  const canPickup = shop.fulfillmentTypes.includes("pickup");
  // Under the shop's minimum basket there is no delivery: pickup is chosen for them, and the delivery button waits for the rest.
  const short = canDeliver ? deliveryShortfall(shop.deliveryMinOrderMinor, subtotalMinor) : 0;
  const [fulfillment, setFulfillment] = useState<"delivery" | "pickup">(canDeliver && !(short && canPickup) ? "delivery" : "pickup");
  // Set once the customer taps a choice; until then the page follows the basket (it loads a moment after the page).
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    if (short && canPickup && fulfillment === "delivery") setFulfillment("pickup");
    else if (!short && canDeliver && !chosen && fulfillment === "pickup") setFulfillment("delivery");
  }, [short, canPickup, canDeliver, chosen, fulfillment]);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  // Off until the customer ticks it: offers are only sent to people who asked.
  const [offers, setOffers] = useState(false);
  const [pin, setPin] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);

  // Someone who ordered here before does not type their details again.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(detailsKey(shop.slug)) ?? "null") as { name?: string; phone?: string; address?: string } | null;
      if (saved?.name) setName(saved.name);
      if (saved?.phone) setPhone(saved.phone);
      if (saved?.address) setAddress(saved.address);
    } catch {
      // nothing saved
    }
  }, [shop.slug]);

  function locate() {
    if (!navigator.geolocation) {
      setError(t("pinFailed"));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPin({ latitude: p.coords.latitude, longitude: p.coords.longitude });
        setLocating(false);
        setError(null);
      },
      () => {
        setLocating(false);
        setError(t("pinFailed"));
      },
      { enableHighAccuracy: true, timeout: 12_000 },
    );
  }

  async function place(e: FormEvent) {
    e.preventDefault();
    if (placing) return;
    if (name.trim().length < 2) return setError(t("needName"));
    if (phone.replace(/\D/g, "").length < 8) return setError(t("needPhone"));
    if (fulfillment === "delivery" && !address.trim() && !pin) return setError(t("needAddress"));
    setError(null);
    setPlacing(true);
    try {
      // The last taps on the page reach the shop before the order is placed from its basket.
      await refresh();
      const bought = lines.map((l) => l.product.id);
      const placed = await asVisitor((v) =>
        shopCheckout(shop.slug, v.token, { name: name.trim(), phone: phone.trim(), fulfillment, address: fulfillment === "delivery" ? address.trim() || undefined : undefined, ...(fulfillment === "delivery" && pin ? pin : {}), notes: notes.trim() || undefined, offers: (shop.offers && offers) || undefined, language: lang }),
      );
      try {
        localStorage.setItem(detailsKey(shop.slug), JSON.stringify({ name: name.trim(), phone: phone.trim(), address: address.trim() }));
      } catch {
        // private mode
      }
      remember(bought);
      router.push(`${base}/o/${placed.token}${lang !== "en" ? `?lang=${lang}` : ""}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("wrong"));
      setPlacing(false);
    }
  }

  const fee = fulfillment === "delivery" && !short ? shop.deliveryFeeMinor : 0;
  // A shop that only delivers cannot take a basket under its minimum at all.
  const blocked = fulfillment === "delivery" && short > 0;
  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 pt-2 md:px-6">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm font-semibold text-[#0F1F17]/60 hover:text-[#0F1F17]">
        <Glyph name="back" size={16} className="rtl:rotate-180" />
        {t("keepShopping")}
      </button>
      <h1 className="g-display mt-2 text-[34px] font-bold leading-none text-[#0F1F17]">{t("checkoutTitle")}</h1>
      {lines.length === 0 ? (
        <p className="mt-6 rounded-[20px] bg-white p-5 text-sm text-[#0F1F17]/70">{t("emptyBasket")}</p>
      ) : (
        <form onSubmit={place} className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-start">
          <div className="min-w-0 space-y-6">
            {canDeliver && canPickup ? (
              <fieldset className="min-w-0">
                <legend className="text-sm font-semibold text-[#0F1F17]">{t("howGet")}</legend>
                <div className="mt-2 grid grid-cols-2 gap-2 rounded-[18px] bg-[#E6EAE1] p-1.5">
                  {(["delivery", "pickup"] as const).map((kind) => (
                    <button key={kind} type="button" onClick={() => { setChosen(true); setFulfillment(kind); }} disabled={kind === "delivery" && short > 0} aria-pressed={fulfillment === kind} className={`flex items-center justify-center gap-2 rounded-[13px] py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${fulfillment === kind ? "bg-white text-[#0F1F17] shadow-sm" : "text-[#0F1F17]/55"}`}>
                      <Glyph name={kind === "delivery" ? "truck" : "store"} size={18} />
                      {t(kind === "delivery" ? "delivery" : "pickup")}
                    </button>
                  ))}
                </div>
                {short ? (
                  <p className="mt-2 text-[13px] font-medium text-[#0F1F17]/70">
                    {t("deliveryShort", { min: `${shop.currency} ${amount(shop.deliveryMinOrderMinor!)}`, short: `${shop.currency} ${amount(short)}` })}
                  </p>
                ) : null}
              </fieldset>
            ) : null}
            <fieldset className="min-w-0 space-y-4">
              <legend className="text-sm font-semibold text-[#0F1F17]">{t("yourDetails")}</legend>
              <label className="block text-[13px] font-medium text-[#0F1F17]/70">
                {t("name")}
                <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={80} className={field} />
              </label>
              <label className="block text-[13px] font-medium text-[#0F1F17]/70">
                {t("phone")}
                <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" autoComplete="tel" dir="ltr" placeholder="05X XXX XXXX" maxLength={20} className={`${field} rtl:text-right`} />
                <span className="mt-1 block text-xs font-normal text-[#0F1F17]/50">{t("phoneHint")}</span>
              </label>
              {fulfillment === "delivery" ? (
                <div>
                  <label className="block text-[13px] font-medium text-[#0F1F17]/70">
                    {t("address")}
                    <textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={2} autoComplete="street-address" maxLength={300} placeholder={t("addressHint")} dir="auto" className={`${field} resize-none`} />
                  </label>
                  {pin ? (
                    <p className="mt-2 inline-flex items-center gap-2 rounded-full bg-[var(--g-primary)]/10 py-1.5 pe-2 ps-3 text-[13px] font-semibold text-[var(--g-primary)]">
                      <Glyph name="pin" size={16} />
                      {t("pinned")}
                      <button type="button" onClick={() => setPin(null)} className="rounded-full p-0.5 hover:bg-[var(--g-primary)]/15" aria-label={t("remove")}>
                        <Glyph name="close" size={14} />
                      </button>
                    </p>
                  ) : (
                    <button type="button" onClick={locate} disabled={locating} className="mt-2 inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-[13px] font-semibold text-[var(--g-primary)] ring-1 ring-[var(--g-primary)]/35 hover:bg-[var(--g-primary)]/5 disabled:opacity-60">
                      <Glyph name="pin" size={16} />
                      {t(locating ? "locating" : "useLocation")}
                    </button>
                  )}
                </div>
              ) : shop.profile.address ? (
                <p className="flex items-start gap-2 rounded-[14px] bg-white p-3.5 text-sm text-[#0F1F17]/75 ring-1 ring-[#0F1F17]/10">
                  <Glyph name="store" size={18} className="mt-0.5 shrink-0 text-[var(--g-primary)]" />
                  <span dir="auto">{shop.profile.address}</span>
                </p>
              ) : null}
              <label className="block text-[13px] font-medium text-[#0F1F17]/70">
                {t("notes")}
                <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} placeholder={t("notesHint")} dir="auto" className={field} />
              </label>
              {shop.offers ? (
                <label className="flex cursor-pointer items-start gap-3 rounded-[14px] bg-white p-3.5 ring-1 ring-[#0F1F17]/10">
                  <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--g-primary)]" />
                  <span>
                    <span className="block text-sm font-semibold text-[#0F1F17]">{t("offersTick")}</span>
                    <span className="mt-0.5 block text-xs text-[#0F1F17]/55">{t("offersHint")}</span>
                  </span>
                </label>
              ) : null}
            </fieldset>
            <div>
              <p className="text-sm font-semibold text-[#0F1F17]">{t("payment")}</p>
              <p className="mt-2 flex items-center gap-3 rounded-[14px] bg-white p-3.5 text-sm text-[#0F1F17]/80 ring-1 ring-[#0F1F17]/10">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--g-primary)]/10 text-[var(--g-primary)]">
                  <Glyph name="cash" size={18} />
                </span>
                {t(fulfillment === "delivery" ? "cashNote" : "cashPickup")}
              </p>
            </div>
          </div>
          <aside className="min-w-0 rounded-[24px] bg-white p-5 ring-1 ring-[#0F1F17]/[0.06] md:sticky md:top-28">
            <h2 className="g-display text-lg font-bold text-[#0F1F17]">{t("summary")}</h2>
            <ul className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pe-1">
              {lines.map(({ key, product, quantity, options, notes, unitPriceMinor }) => (
                <li key={key} className="flex items-center gap-3 text-[13px]">
                  <ProductImage product={product} className="h-10 w-10 shrink-0 rounded-[10px]" />
                  <span className="min-w-0 flex-1 truncate text-[#0F1F17]" dir="auto">
                    <span className="font-semibold tabular-nums">{quantity} ×</span> {product.name}
                    {options.length ? <span className="text-[#0F1F17]/60"> ({options.join(", ")})</span> : null}
                    {notes ? <span className="block truncate text-xs italic text-[#0F1F17]/60">“{notes}”</span> : null}
                  </span>
                  <Price minor={unitPriceMinor * quantity} className="font-semibold text-[#0F1F17]" />
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-[#0F1F17]/10 pt-4">
              <Totals delivery={fulfillment === "delivery"} />
            </div>
            {error ? (
              <p role="alert" className="mt-4 rounded-[12px] bg-[#FDECEC] px-3.5 py-2.5 text-sm font-medium text-[#B42318]">
                {error}
              </p>
            ) : null}
            <button type="submit" disabled={placing || blocked} className="g-display mt-4 flex w-full items-center justify-between gap-3 rounded-full bg-[var(--g-primary)] px-6 py-3.5 text-base font-bold text-[var(--g-on-primary)] transition enabled:hover:brightness-110 disabled:opacity-60">
              <span>{t(placing ? "placing" : "place")}</span>
              <Price minor={subtotalMinor + fee} />
            </button>
          </aside>
        </form>
      )}
    </div>
  );
}

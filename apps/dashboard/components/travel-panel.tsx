"use client";

import { type FormEvent, useState } from "react";
import type { OrderView } from "@/lib/api";
import { formatLocale, money } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { CABIN_LABEL, HELP_LABEL, SERVICE_LABEL, sendQuote, type TravelDetails } from "@/lib/travel";
import { dateKey } from "./calendar-month";

type T = (en: string, vars?: Record<string, string | number>) => string;
const field = "mt-1 block w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-sm focus:border-slate-500 focus:outline-none";
const heading = "text-xs font-semibold uppercase tracking-wide text-slate-500";

const day = (key: string): string => new Intl.DateTimeFormat(formatLocale(), { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T00:00:00Z`));

function rowsFor(d: TravelDetails, t: T): Array<[string, string | undefined]> {
  const people = [d.adults ? t("{n} adults", { n: d.adults }) : null, d.children ? t("{n} children", { n: d.children }) : null, d.infants ? t("{n} infants", { n: d.infants }) : null].filter(Boolean).join(" · ");
  const service = d.help ? `${t(SERVICE_LABEL[d.service] ?? d.service)} · ${t(HELP_LABEL[d.help] ?? d.help)}` : t(SERVICE_LABEL[d.service] ?? d.service);
  const [start, end] = d.service === "hotel" ? ["Check in", "Check out"] : d.service === "after_sale" || !d.returnOn ? ["Travel date", "Return"] : ["Depart", "Return"];
  return [
    [t("Service"), service],
    [t("Booking reference"), d.bookingReference],
    [t("Package"), d.packageName],
    [t("From"), d.from],
    [t("To"), d.to],
    [t(start!), d.departOn ? day(d.departOn) : undefined],
    [t(end!), d.returnOn ? day(d.returnOn) : undefined],
    [t("Travellers"), people || undefined],
    [t("Rooms"), d.rooms ? String(d.rooms) : undefined],
    [t("Cabin"), d.cabin ? t(CABIN_LABEL[d.cabin] ?? d.cabin) : undefined],
    [t("Nationality"), d.nationality],
    [t("Budget"), d.budget],
  ];
}

/** Needs someone now: the assistant puts "URGENT." first when a traveller is stuck or leaves within two days. */
export const isUrgent = (order: OrderView): boolean => !order.isTerminal && (order.travel?.details.notes?.startsWith("URGENT") ?? false);

/** What the traveller asked for, the price they have, and the form that sends one. */
export function TravelPanel({ order, tz, onChanged }: { order: OrderView; tz: string; onChanged: () => void }) {
  const t = useT();
  const { details, quote } = order.travel!;
  const canQuote = order.status === "requested" || order.status === "quoted";
  const today = dateKey(new Date(), tz);
  const [total, setTotal] = useState("");
  const [validUntil, setValidUntil] = useState(() => dateKey(new Date(Date.now() + 86_400_000), tz));
  const [summary, setSummary] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const amount = Number(total.replace(/,/g, "").trim());
    if (!Number.isFinite(amount) || amount <= 0) return setError(t("Enter the total price"));
    if (summary.trim().length < 3) return setError(t("Write what the price includes"));
    setBusy(true);
    setError(null);
    try {
      await sendQuote(order.id, { totalMinor: Math.round(amount * 100), summary: summary.trim(), validUntil });
      setTotal("");
      setSummary("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not send the quote"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <section className="mt-6">
        <h3 className={heading}>{t("Travel details")}</h3>
        {isUrgent(order) ? <p className="mt-2 inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{t("Urgent")}</p> : null}
        <dl className="mt-2 space-y-1.5 text-sm">
          {rowsFor(details, t).map(([k, v]) =>
            v ? (
              <div key={k} className="flex justify-between gap-4">
                <dt className="shrink-0 text-slate-500">{k}</dt>
                <dd className="text-end font-medium">
                  <bdi>{v}</bdi>
                </dd>
              </div>
            ) : null,
          )}
        </dl>
      </section>

      {quote ? (
        <section className="mt-6">
          <h3 className={heading}>{t("Quote")}</h3>
          <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
            <p className="font-semibold">{money(quote.totalMinor, quote.currency)}</p>
            <p className="mt-1 whitespace-pre-line text-slate-600" dir="auto">
              {quote.summary}
            </p>
            <p className="mt-2 text-xs text-slate-500">
              {t("Valid until")} {day(quote.validUntil)}
            </p>
          </div>
        </section>
      ) : null}

      {canQuote ? (
        <form onSubmit={submit} className="mt-6 rounded-xl border border-slate-200 p-4">
          <h3 className="text-sm font-semibold">{t(quote ? "Send a new price" : "Send a price")}</h3>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-xs text-slate-500">
              {t("Total price ({currency})", { currency: order.currency })}
              <input value={total} onChange={(e) => setTotal(e.target.value)} inputMode="decimal" className={field} />
            </label>
            <label className="text-xs text-slate-500">
              {t("Valid until")}
              <input type="date" required min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} className={field} />
            </label>
          </div>
          <label className="mt-3 block text-xs text-slate-500">
            {t("What is included")}
            <textarea value={summary} onChange={(e) => setSummary(e.target.value)} rows={4} maxLength={1500} dir="auto" placeholder={t("Airline and times, baggage, hotel, fare rules")} className={field} />
          </label>
          <p className="mt-2 text-xs text-slate-500">{t("The customer gets this text and the price in the chat, and can accept it there.")}</p>
          {error ? (
            <p role="alert" className="mt-2 text-xs text-red-600">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={busy} className="mt-3 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50">
            {busy ? "…" : t("Send quote to customer")}
          </button>
        </form>
      ) : null}
    </>
  );
}

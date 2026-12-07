"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { formatLocale, money } from "@/lib/format";
import { exportUrl, getPayments, METHOD_LABEL, type PaymentsView } from "@/lib/money";
import { Donut, METHOD_COLOR, Swatch } from "./chart";
import { Card, type T, Tile } from "./parts";

const METHODS = ["cash", "card", "online", "transfer", "other"];
/** Rows shown at first; a busy month has hundreds. */
const PAGE = 50;

/** Every payment and refund of the period: what came in, how, and from whom. */
export function Payments({ from, to, t }: { from: string; to: string; t: T }) {
  const [view, setView] = useState<PaymentsView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE);
  // Answers can arrive out of order when the period is changed quickly: only the latest is shown.
  const latest = useRef(0);

  useEffect(() => {
    const mine = ++latest.current;
    setMethod("all");
    setLimit(PAGE);
    getPayments(from, to)
      .then((data) => {
        if (mine !== latest.current) return;
        setView(data);
        setError(null);
      })
      .catch((err) => mine === latest.current && setError(err instanceof Error ? err.message : "Could not load the payments"));
  }, [from, to]);

  const byMethod = useMemo(() => {
    const sums = new Map<string, number>();
    for (const p of view?.payments ?? []) if (p.kind === "payment") sums.set(p.method, (sums.get(p.method) ?? 0) + p.amountMinor);
    return [...sums].map(([key, amount]) => ({ key, amount })).sort((a, b) => b.amount - a.amount);
  }, [view]);
  const used = useMemo(() => METHODS.filter((k) => view?.payments.some((p) => p.method === k)), [view]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (view?.payments ?? []).filter((p) => (method === "all" || p.method === method) && (!q || [p.ref, p.customerName, p.reference, p.note].some((s) => s?.toLowerCase().includes(q))));
  }, [view, method, query]);

  if (error) return <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{t(error)}</p>;
  if (!view) return <p className="text-sm text-slate-400">{t("Loading…")}</p>;

  const m = (minor: number) => money(minor, view.currency);
  const when = new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: view.timezone });
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 text-slate-600 hover:border-slate-400"}`;
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile t={t} label={t("Money received")} value={m(view.receivedMinor)} hint={view.count === 1 ? t("1 payment") : t("{n} payments", { n: view.count })} />
        <Tile t={t} label={t("Money given back")} value={m(view.refundedMinor)} hint={view.refundCount === 1 ? t("1 refund") : t("{n} refunds", { n: view.refundCount })} />
        <Tile t={t} label={t("Kept after refunds")} value={m(view.receivedMinor - view.refundedMinor)} hint={t("Received less given back")} />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] xl:grid-cols-[22rem_minmax(0,1fr)]">
        <Card title={t("How customers paid")} note={t("Money received, before refunds.")}>
          <Donut currency={view.currency} totalLabel={t("Received")} empty={t("No payments recorded in this period")} slices={byMethod.map((g) => ({ key: g.key, label: t(METHOD_LABEL[g.key] ?? g.key), amount: g.amount, color: METHOD_COLOR[g.key] }))} />
        </Card>

        <section className="rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
            <h2 className="text-sm font-semibold">{t("Payments and refunds")}</h2>
            <a href={exportUrl("payments", view.from, view.to)} download className="text-xs text-slate-600 underline underline-offset-2">
              {t("Payments (CSV)")}
            </a>
          </div>
          {view.payments.length === 0 ? (
            <p className="px-4 py-6 text-sm text-slate-500">{t("No money was recorded in this period. Record a payment from an order or booking, and it shows here.")}</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-2.5">
                {used.length > 1 ? (
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("How it was paid")}>
                    <button type="button" aria-pressed={method === "all"} onClick={() => setMethod("all")} className={chip(method === "all")}>
                      {t("All")}
                    </button>
                    {used.map((k) => (
                      <button key={k} type="button" aria-pressed={method === k} onClick={() => setMethod(k)} className={chip(method === k)}>
                        {t(METHOD_LABEL[k] ?? k)}
                      </button>
                    ))}
                  </div>
                ) : null}
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Find a customer, number or note")} aria-label={t("Find a customer, number or note")} className="min-w-40 flex-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm focus:border-slate-500 focus:outline-none" />
              </div>
              {rows.length === 0 ? (
                <p className="px-4 py-6 text-sm text-slate-500">{t("Nothing matches.")}</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {rows.slice(0, limit).map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                      <div className="min-w-0">
                        <div className="truncate font-medium">
                          <bdi>{p.ref === "Pass" || p.ref === "Class" || p.ref === "Order" ? t(p.ref) : p.ref}</bdi>
                          {p.customerName ? (
                            <>
                              {" · "}
                              <bdi>{p.customerName}</bdi>
                            </>
                          ) : null}
                          {p.kind === "refund" ? <span className="ms-2 rounded bg-red-50 px-1.5 py-0.5 text-[11px] font-medium text-red-700">{t("Refund")}</span> : null}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
                          <Swatch color={METHOD_COLOR[p.method] ?? "var(--color-slate-300)"} />
                          <span>{t(METHOD_LABEL[p.method] ?? p.method)}</span>
                          <span aria-hidden="true">·</span>
                          <bdi>{when.format(new Date(p.at))}</bdi>
                          {[p.reference, p.note].filter(Boolean).map((s) => (
                            <span key={s} className="min-w-0 truncate">
                              · <bdi>{s}</bdi>
                            </span>
                          ))}
                        </div>
                      </div>
                      <span dir="ltr" className={`shrink-0 font-medium tabular-nums ${p.kind === "refund" ? "text-red-700" : ""}`}>
                        {p.kind === "refund" ? `− ${m(p.amountMinor)}` : m(p.amountMinor)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {rows.length > limit ? (
                <div className="border-t border-slate-100 px-4 py-2.5 text-center">
                  <button type="button" onClick={() => setLimit(limit + PAGE)} className="text-sm text-slate-600 underline underline-offset-2">
                    {t("Show more ({n} left)", { n: rows.length - limit })}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}

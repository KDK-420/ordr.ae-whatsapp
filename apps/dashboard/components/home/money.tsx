"use client";

import Link from "next/link";
import { money } from "@/lib/format";
import { type Home, type HomePeriod } from "@/lib/home";
import { Card, dayText, type T, Tile } from "../financials/parts";
import { MonthsChart } from "./months";

const PERIODS: Array<{ id: HomePeriod; label: string }> = [
  { id: "day", label: "Today" },
  { id: "week", label: "This week" },
  { id: "month", label: "This month" },
];

/** The first thing the owner sees: what came in, what went out, what is left and who still owes. */
export function MoneyBlock({ home, money: m, period, onPeriod, busy, t }: { home: Home; money: NonNullable<Home["money"]>; period: HomePeriod; onPeriod: (p: HomePeriod) => void; busy: boolean; t: T }) {
  const cur = home.currency;
  const x = m.now;
  const p = m.before;
  const when = m.from === m.to ? dayText(m.to) : `${dayText(m.from)} – ${dayText(m.to)}`;
  return (
    <section aria-label={t("Money")} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{t("Money")}</h2>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">
            <bdi>{when}</bdi>
          </span>
          <div className="flex overflow-hidden rounded-md border border-slate-300 text-sm" role="group" aria-label={t("Period")}>
            {PERIODS.map((o) => (
              <button key={o.id} type="button" onClick={() => onPeriod(o.id)} aria-pressed={period === o.id} disabled={busy && period !== o.id} className={`px-3 py-1.5 ${period === o.id ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}>
                {t(o.label)}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Tile t={t} label={t("Money in")} value={money(x.inMinor, cur)} now={x.inMinor} before={p.inMinor} hint={t("Received, less refunds")} />
        <Tile t={t} label={t("Money out")} value={money(x.outMinor, cur)} now={x.outMinor} before={p.outMinor} upIsGood={false} hint={t("Expenses paid, VAT included")} />
        <Tile t={t} label={t("Left over")} value={money(x.leftMinor, cur)} now={x.leftMinor} before={p.leftMinor} hint={t("Money in less money out")} />
        <Tile t={t} label={t("Still owed")} value={money(m.owed.totalMinor, cur)} hint={m.owed.count ? t(m.owed.count === 1 ? "by 1 customer sale" : "across {n} sales", { n: m.owed.count }) : t("Nobody owes anything")} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title={t("Money in and out, last 6 months")} note={t("Each month on its own, this month so far.")}>
          <MonthsChart months={m.months} currency={cur} />
        </Card>
        <Card title={t("Who owes")} note={t("Oldest first")}>
          {m.owed.items.length === 0 ? (
            <p className="text-sm text-slate-500">{t("Nobody owes anything")}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {m.owed.items.map((o) => (
                <li key={o.key} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0">
                    <bdi className="block truncate font-medium">{o.customerName || o.ref}</bdi>
                    <span className="text-xs text-slate-500">
                      {t(o.ref)} · <bdi>{dayText(o.at.slice(0, 10))}</bdi>
                    </span>
                  </span>
                  <span dir="ltr" className="shrink-0 tabular-nums">
                    {money(o.dueMinor, cur)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <Link href="/financials" className="mt-3 inline-block text-sm text-slate-600 underline hover:text-slate-900">
            {t("All the money details")}
          </Link>
        </Card>
      </div>
    </section>
  );
}

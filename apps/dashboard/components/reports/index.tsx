"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatLocale, money } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { exportUrl, type FinancialReport, getFinancialReport, METHOD_LABEL, type ReportGroup } from "@/lib/money";
import { session } from "@/lib/session";
import { BarList, SalesChart } from "./chart";
import { Expenses } from "./expenses";

type T = ReturnType<typeof useT>;
type Preset = "today" | "yesterday" | "week" | "month" | "last_month" | "custom";
const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "custom", label: "Custom" },
];

const shift = (date: string, days: number): string => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** Today's date where the business is, not where the browser is. */
const todayIn = (timeZone: string): string => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
function rangeOf(preset: Exclude<Preset, "custom">, today: string): { from: string; to: string } {
  if (preset === "today") return { from: today, to: today };
  if (preset === "yesterday") return { from: shift(today, -1), to: shift(today, -1) };
  if (preset === "week") return { from: shift(today, -6), to: today };
  if (preset === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  const lastDay = shift(`${today.slice(0, 7)}-01`, -1);
  return { from: `${lastDay.slice(0, 7)}-01`, to: lastDay };
}
const dayText = (date: string): string => new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

/** Who a sale's place is with, in the business's own words. */
const RESOURCE_TITLE: Record<string, string> = { salon: "By staff member", sports: "By court", academy: "By coach", events: "By station" };

/** Financial reports for the owner: what was sold, collected, still owed and spent in a period. */
export function Reports() {
  const t = useT();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [timezone, setTimezone] = useState("Asia/Dubai");
  const [preset, setPreset] = useState<Preset>("month");
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [tab, setTab] = useState<"overview" | "expenses">("overview");
  const [report, setReport] = useState<FinancialReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Answers can arrive out of order when the period is changed quickly: only the latest is shown.
  const latest = useRef(0);

  useEffect(() => {
    session()
      .then((s) => {
        const tz = s.tenant?.timezone || "Asia/Dubai";
        setTimezone(tz);
        setAllowed(s.user.role === "owner" || s.user.platformAdmin);
        setRange(rangeOf("month", todayIn(tz)));
      })
      .catch(() => setAllowed(false));
  }, []);

  const load = useCallback(async (from: string, to: string) => {
    const mine = ++latest.current;
    try {
      const data = await getFinancialReport(from, to);
      if (mine !== latest.current) return;
      setReport(data);
      setError(null);
    } catch (err) {
      if (mine === latest.current) setError(err instanceof Error ? err.message : "Could not load the report");
    }
  }, []);
  useEffect(() => {
    if (allowed && range && range.from <= range.to) void load(range.from, range.to);
  }, [allowed, range, load]);

  if (allowed === null) return <p className="text-sm text-slate-400">{t("Loading…")}</p>;
  if (!allowed) return <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">{t("Reports are for the owner of the business. Ask the owner for access.")}</p>;

  const pick = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") setRange(rangeOf(p, todayIn(timezone)));
  };
  const reload = () => range && void load(range.from, range.to);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("Reports")}</h1>
          {range ? (
            <p className="text-sm text-slate-500">
              {range.from === range.to ? dayText(range.from) : `${dayText(range.from)} – ${dayText(range.to)}`}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg border border-slate-200 bg-white p-1 text-sm" role="group" aria-label={t("Period")}>
            {PRESETS.map((p) => (
              <button key={p.id} type="button" onClick={() => pick(p.id)} aria-pressed={preset === p.id} className={`rounded-md px-2.5 py-1 ${preset === p.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                {t(p.label)}
              </button>
            ))}
          </div>
          {preset === "custom" && range ? (
            <div className="flex items-center gap-1.5 text-sm">
              <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ from: e.target.value, to: range.to })} className="rounded-md border border-slate-300 px-2 py-1.5" aria-label={t("From")} />
              <span className="text-slate-400">–</span>
              <input type="date" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ from: range.from, to: e.target.value })} className="rounded-md border border-slate-300 px-2 py-1.5" aria-label={t("To")} />
            </div>
          ) : null}
        </div>
      </div>

      <div className="flex gap-1 border-b border-slate-200 text-sm" role="tablist">
        {(["overview", "expenses"] as const).map((id) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px border-b-2 px-3 py-2 ${tab === id ? "border-slate-900 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {t(id === "overview" ? "Overview" : "Expenses")}
          </button>
        ))}
      </div>

      {error ? <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{t(error)}</p> : null}
      {tab === "expenses" && range ? <Expenses from={range.from} to={range.to} currency={report?.currency ?? "AED"} today={todayIn(timezone)} onChanged={reload} /> : null}
      {tab === "overview" ? report ? <Overview r={report} t={t} /> : error ? null : <p className="text-sm text-slate-400">{t("Loading…")}</p> : null}
    </div>
  );
}

function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

function Tile({ label, value, now, before, upIsGood = true, hint, t }: { label: string; value: string; now: number; before: number; upIsGood?: boolean; hint?: string; t: T }) {
  const pct = change(now, before);
  const good = pct !== null && pct !== 0 ? pct > 0 === upIsGood : null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">
        <span dir="ltr">{value}</span>
      </div>
      <div className="mt-1 text-xs text-slate-500">
        {pct === null ? (
          (hint ?? t("Nothing to compare with in the period before"))
        ) : (
          <>
            <span className={good === null ? "" : good ? "font-medium text-green-700" : "font-medium text-red-700"}>
              {pct > 0 ? "▲" : pct < 0 ? "▼" : ""} {Math.abs(pct)}%
            </span>{" "}
            {t("against the period before")}
          </>
        )}
      </div>
    </div>
  );
}

function Card({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      {note ? <p className="mt-0.5 text-xs text-slate-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 text-sm ${strong ? "border-t border-slate-200 pt-2 font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-slate-600"}>{k}</dt>
      <dd dir="ltr" className="tabular-nums">
        {v}
      </dd>
    </div>
  );
}

function Overview({ r, t }: { r: FinancialReport; t: T }) {
  const m = (minor: number) => money(minor, r.currency);
  const groups = (rows: ReportGroup[], translate = true) => rows.map((g) => ({ key: g.key, label: translate ? t(g.label) : g.label, value: m(g.salesMinor), amount: g.salesMinor, note: g.count === 1 ? t("1 sale") : t("{n} sales", { n: g.count }) }));
  const x = r.totals;
  const p = r.previous.totals;
  const none = t("Nothing in this period");
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile t={t} label={t("Sales")} value={m(x.salesMinor)} now={x.salesMinor} before={p.salesMinor} hint={x.count === 1 ? t("1 sale") : t("{n} sales", { n: x.count })} />
        <Tile t={t} label={t("Money collected")} value={m(x.collectedMinor)} now={x.collectedMinor} before={p.collectedMinor} />
        <Tile t={t} label={t("Still unpaid")} value={m(x.unpaidMinor)} now={x.unpaidMinor} before={p.unpaidMinor} upIsGood={false} hint={t("Of this period's sales, what is owed today")} />
        <Tile t={t} label={t("Profit")} value={m(x.profitMinor)} now={x.profitMinor} before={p.profitMinor} hint={t("Sales without VAT, less refunds and expenses")} />
      </div>

      {r.byDay.length > 1 ? (
        <Card title={t("Sales by day")} note={t("Each sale counts on the day it was ordered or booked.")}>
          <SalesChart days={r.byDay} currency={r.currency} />
        </Card>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("Summary")}>
          <dl>
            <Line k={x.count === 1 ? t("1 sale") : t("{n} sales", { n: x.count })} v={m(x.salesMinor)} />
            <Line k={t("Average sale")} v={m(x.averageMinor)} />
            {x.discountMinor ? <Line k={t("Discounts given (already taken off)")} v={m(x.discountMinor)} /> : null}
            {x.deliveryFeeMinor ? <Line k={t("Delivery fees (included)")} v={m(x.deliveryFeeMinor)} /> : null}
            <Line k={t("VAT in the sales")} v={m(x.vatMinor)} />
            <Line k={t("Sales without VAT")} v={m(x.netMinor)} />
            {x.refundedMinor ? <Line k={t("Money given back, without VAT")} v={`− ${m(x.refundedMinor - x.refundVatMinor)}`} /> : null}
            <Line k={t("Expenses without VAT")} v={`− ${m(x.expensesMinor)}`} />
            <Line k={t("Profit")} v={m(x.profitMinor)} strong />
          </dl>
          <p className="mt-2 text-xs text-slate-500">
            {x.cancelled ? `${x.cancelled === 1 ? t("1 cancelled order or booking is not counted.") : t("{n} cancelled orders or bookings are not counted.", { n: x.cancelled })} ` : ""}
            {t("Profit is only as complete as the expenses you enter.")}
          </p>
        </Card>

        <Card title={t("Money collected, by how it was paid")} note={t("Counted on the day the money was received.")}>
          <BarList empty={t("No payments recorded in this period")} rows={r.byMethod.map((g) => ({ key: g.method, label: t(METHOD_LABEL[g.method] ?? g.method), value: m(g.amountMinor), amount: g.amountMinor, note: [g.count === 1 ? t("1 payment") : t("{n} payments", { n: g.count }), g.refundedMinor ? t("{amount} given back", { amount: m(g.refundedMinor) }) : null].filter(Boolean).join(", ") }))} />
          {x.refundedMinor ? <p className="mt-3 text-xs text-slate-500">{t("Refunds in this period: {amount}", { amount: m(x.refundedMinor) })}</p> : null}
        </Card>

        <Card title={t("Where sales came from")}>
          <BarList empty={none} rows={groups(r.bySource)} />
        </Card>
        <Card title={t("What was sold")}>
          <BarList empty={none} rows={groups(r.byType)} />
        </Card>

        <Card title={t("Top items")}>
          <BarList empty={none} rows={r.topItems.map((i) => ({ key: i.title, label: i.title, value: m(i.salesMinor), amount: i.salesMinor, note: `× ${i.quantity}` }))} />
        </Card>

        {r.byBranch ? (
          <Card title={t("By branch")}>
            <BarList empty={none} rows={groups(r.byBranch, false)} />
          </Card>
        ) : null}
        {r.byFulfilment ? (
          <Card title={t("Delivery, pickup or dine-in")}>
            <BarList empty={none} rows={groups(r.byFulfilment)} />
          </Card>
        ) : null}
        {r.byResource ? (
          <Card title={t(RESOURCE_TITLE[r.blueprintId] ?? "By staff member or resource")}>
            <BarList empty={none} rows={groups(r.byResource, false)} />
          </Card>
        ) : null}
        {r.classes ? (
          <Card title={t("Classes")} note={t("Private lessons are counted with orders and bookings.")}>
            <dl className="mb-3">
              <Line k={r.classes.passCount === 1 ? t("1 pass sold") : t("{n} passes sold", { n: r.classes.passCount })} v={m(r.classes.passMinor)} />
              <Line k={r.classes.singleCount === 1 ? t("1 single class") : t("{n} single classes", { n: r.classes.singleCount })} v={m(r.classes.singleMinor)} />
            </dl>
            {r.classes.byProgram.length ? <BarList empty={none} rows={groups(r.classes.byProgram, false)} /> : null}
          </Card>
        ) : null}
        {r.stays ? (
          <Card title={t("Stays")}>
            <dl className="mb-3">
              <Line k={r.stays.nights === 1 ? t("1 night sold") : t("{n} nights sold", { n: r.stays.nights })} v={m(r.stays.salesMinor)} />
              <Line k={t("Average per night")} v={m(r.stays.averageNightMinor)} />
            </dl>
            <BarList empty={none} rows={groups(r.stays.byProperty, false)} />
          </Card>
        ) : null}

        {r.expensesByCategory.length ? (
          <Card title={t("Expenses by type")}>
            <BarList empty={none} rows={r.expensesByCategory.map((g) => ({ key: g.key, label: t(g.label), value: m(g.salesMinor), amount: g.salesMinor }))} />
          </Card>
        ) : null}

        <Card title={t("VAT for the period")} note={t("A summary to check your return against, not a tax filing.")}>
          <dl>
            <Line k={t("Sales without VAT")} v={m(r.vat.taxableSalesMinor)} />
            <Line k={t("VAT charged on sales")} v={m(r.vat.onSalesMinor)} />
            {r.vat.onRefundsMinor ? <Line k={t("VAT in money given back")} v={`− ${m(r.vat.onRefundsMinor)}`} /> : null}
            <Line k={t("VAT paid on expenses")} v={`− ${m(r.vat.onExpensesMinor)}`} />
            {r.vat.dueMinor < 0 ? <Line k={t("VAT to get back")} v={m(-r.vat.dueMinor)} strong /> : <Line k={t("VAT to pay")} v={m(r.vat.dueMinor)} strong />}
          </dl>
        </Card>

        <Card title={t("Still owed")} note={t("The largest amounts not yet paid from this period's sales.")}>
          {r.unpaid.length === 0 ? (
            <p className="text-sm text-slate-400">{t("Everything sold in this period is paid.")}</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-sm">
              {r.unpaid.map((u) => (
                <li key={u.key} className="flex items-baseline justify-between gap-3 py-1.5">
                  <span className="min-w-0 truncate">
                    <bdi>{u.ref === "Pass" || u.ref === "Class" ? t(u.ref) : u.ref}</bdi>
                    {u.customerName ? (
                      <>
                        {" · "}
                        <bdi>{u.customerName}</bdi>
                      </>
                    ) : null}
                    <span className="text-xs text-slate-400">
                      {" · "}
                      <bdi>{new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: r.timezone }).format(new Date(u.at))}</bdi>
                    </span>
                  </span>
                  <span dir="ltr" className="shrink-0 font-medium tabular-nums">
                    {m(u.dueMinor)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-slate-500">{t("Download for your accountant:")}</span>
        {(["sales", "payments", "expenses"] as const).map((kind) => (
          <a key={kind} href={exportUrl(kind, r.from, r.to)} download className="rounded-md border border-slate-300 px-3 py-1.5 hover:border-slate-400">
            {t(kind === "sales" ? "Sales (CSV)" : kind === "payments" ? "Payments (CSV)" : "Expenses (CSV)")}
          </a>
        ))}
      </div>
    </div>
  );
}

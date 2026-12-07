"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useT } from "@/lib/i18n";
import { type FinancialReport, getFinancialReport } from "@/lib/money";
import { session } from "@/lib/session";
import { Accounting } from "./accounting";
import { Expenses } from "./expenses";
import { Overview } from "./overview";
import { dayText } from "./parts";
import { Payments } from "./payments";

type Preset = "today" | "yesterday" | "week" | "month" | "last_month" | "custom";
const PRESETS: Array<{ id: Preset; label: string }> = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "week", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "last_month", label: "Last month" },
  { id: "custom", label: "Custom" },
];
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "payments", label: "Payments" },
  { id: "expenses", label: "Expenses" },
  { id: "accounting", label: "Accounting" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const isTab = (id: string): id is Tab => TABS.some((x) => x.id === id);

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

/** The owner's money screens: the period at a glance, every payment, the expenses and the books. */
export function Financials() {
  const t = useT();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [timezone, setTimezone] = useState("Asia/Dubai");
  const [preset, setPreset] = useState<Preset>("month");
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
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

  // The tab is in the address (#payments), so a link or the back button lands on the same screen.
  useEffect(() => {
    const read = () => {
      const id = window.location.hash.slice(1);
      setTab(isTab(id) ? id : "overview");
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const open = (id: Tab) => {
    setTab(id);
    window.history.replaceState(null, "", id === "overview" ? window.location.pathname : `#${id}`);
  };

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
  if (!allowed) return <p className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">{t("Financials are for the owner of the business. Ask the owner for access.")}</p>;

  const pick = (p: Preset) => {
    setPreset(p);
    if (p !== "custom") setRange(rangeOf(p, todayIn(timezone)));
  };
  const reload = () => range && void load(range.from, range.to);
  const waiting = error ? null : <p className="text-sm text-slate-400">{t("Loading…")}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("Financials")}</h1>
          {range ? <p className="text-sm text-slate-500">{range.from === range.to ? dayText(range.from) : `${dayText(range.from)} – ${dayText(range.to)}`}</p> : null}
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

      <div className="flex gap-1 overflow-x-auto border-b border-slate-200 text-sm no-scrollbar" role="tablist">
        {TABS.map((x) => (
          <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} onClick={() => open(x.id)} className={`-mb-px shrink-0 border-b-2 px-3 py-2 ${tab === x.id ? "border-slate-900 font-medium" : "border-transparent text-slate-500 hover:text-slate-800"}`}>
            {t(x.label)}
          </button>
        ))}
      </div>

      {error && tab !== "payments" ? <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{t(error)}</p> : null}
      {tab === "overview" ? report ? <Overview r={report} t={t} /> : waiting : null}
      {tab === "payments" && range ? <Payments from={range.from} to={range.to} t={t} /> : null}
      {tab === "expenses" && range ? <Expenses from={range.from} to={range.to} currency={report?.currency ?? "AED"} today={todayIn(timezone)} onChanged={reload} /> : null}
      {tab === "accounting" ? report ? <Accounting r={report} t={t} /> : waiting : null}
    </div>
  );
}

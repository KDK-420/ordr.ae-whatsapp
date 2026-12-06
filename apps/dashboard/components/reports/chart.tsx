"use client";

import { useMemo, useState } from "react";
import { formatLocale, money } from "@/lib/format";
import { useT } from "@/lib/i18n";

interface Day {
  date: string;
  salesMinor: number;
  count: number;
}
interface Bar {
  key: string;
  label: string;
  salesMinor: number;
  count: number;
}

/** A round number at or above `max` for the top of the axis: 1, 2 or 5 times a power of ten. */
function niceTop(max: number): number {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}
const compact = (major: number): string => new Intl.NumberFormat(formatLocale(), { notation: major >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(major);
const utc = (date: string) => new Date(`${date}T12:00:00Z`);

/**
 * Sales per day as thin columns, one colour: the only question it answers is "which days were
 * busy". Long periods are shown by month so the columns stay readable. Hover or focus a column
 * for its figures; the same numbers are in the sales spreadsheet.
 */
export function SalesChart({ days, currency }: { days: Day[]; currency: string }) {
  const t = useT();
  const [active, setActive] = useState<number | null>(null);
  const byMonth = days.length > 62;
  const bars: Bar[] = useMemo(() => {
    const day = new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", timeZone: "UTC" });
    const full = new Intl.DateTimeFormat(formatLocale(), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    const month = new Intl.DateTimeFormat(formatLocale(), { month: "short", year: "numeric", timeZone: "UTC" });
    if (!byMonth) return days.map((d) => ({ key: d.date, label: `${full.format(utc(d.date))}|${day.format(utc(d.date))}`, salesMinor: d.salesMinor, count: d.count }));
    const months = new Map<string, Bar>();
    for (const d of days) {
      const key = d.date.slice(0, 7);
      const b = months.get(key) ?? { key, label: `${month.format(utc(`${key}-01`))}|${month.format(utc(`${key}-01`))}`, salesMinor: 0, count: 0 };
      b.salesMinor += d.salesMinor;
      b.count += d.count;
      months.set(key, b);
    }
    return [...months.values()];
  }, [days, byMonth]);

  const top = niceTop(Math.max(...bars.map((b) => b.salesMinor), 0) / 100);
  const ticks = [top, top / 2, 0];
  // About six dates along the bottom, always the first and the last.
  const step = Math.max(1, Math.ceil(bars.length / 6));
  const labelled = (i: number) => i === 0 || i === bars.length - 1 || (i % step === 0 && bars.length - 1 - i >= step / 2);
  const shown = active !== null ? bars[active] : undefined;

  return (
    <div dir="ltr" className="relative select-none">
      <div className="flex">
        <div className="flex h-44 w-10 shrink-0 flex-col justify-between pe-2 text-end text-[10px] leading-none text-slate-400" aria-hidden="true">
          {ticks.map((v) => (
            <span key={v}>{compact(v)}</span>
          ))}
        </div>
        <div className="relative h-44 min-w-0 flex-1" onMouseLeave={() => setActive(null)}>
          <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
            {ticks.map((v) => (
              <div key={v} className="border-t border-slate-200" />
            ))}
          </div>
          <ul className="absolute inset-0 flex items-end" aria-label={t("Sales by day")}>
            {bars.map((b, i) => {
              const h = (b.salesMinor / 100 / top) * 100;
              return (
                <li
                  key={b.key}
                  tabIndex={0}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  aria-label={`${b.label.split("|")[0]}: ${money(b.salesMinor, currency)}`}
                  className={`flex h-full min-w-0 flex-1 items-end justify-center px-px outline-none ${active === i ? "bg-slate-100" : ""}`}
                >
                  <div className="w-full max-w-6 rounded-t bg-brand" style={{ height: `${h}%`, minHeight: b.salesMinor > 0 ? 2 : 0 }} />
                </li>
              );
            })}
          </ul>
          {shown && active !== null ? (
            <div
              role="status"
              className="pointer-events-none absolute top-0 z-10 w-max max-w-[60%] rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
              style={active / bars.length > 0.6 ? { right: `${(1 - (active + 0.5) / bars.length) * 100}%` } : { left: `${((active + 0.5) / bars.length) * 100}%` }}
            >
              <div className="text-slate-500">{shown.label.split("|")[0]}</div>
              <div className="font-semibold tabular-nums">{money(shown.salesMinor, currency)}</div>
              <div className="text-slate-500">{shown.count === 1 ? t("1 sale") : t("{n} sales", { n: shown.count })}</div>
            </div>
          ) : null}
        </div>
      </div>
      <div className="ms-10 flex text-[10px] text-slate-400" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.key} className="relative h-4 min-w-0 flex-1">
            {labelled(i) ? <span className={`absolute top-1 whitespace-nowrap ${i === 0 ? "left-0" : i === bars.length - 1 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>{b.label.split("|")[1]}</span> : null}
          </span>
        ))}
      </div>
    </div>
  );
}

/** A ranked list with a thin bar under each row: magnitude in one colour, the value as text at the end. */
export function BarList({ rows, empty }: { rows: Array<{ key: string; label: string; value: string; amount: number; note?: string }>; empty: string }) {
  const max = Math.max(...rows.map((r) => r.amount), 0);
  if (rows.length === 0) return <p className="text-sm text-slate-400">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate">
              <bdi>{r.label}</bdi>
              {r.note ? (
                <span className="text-xs text-slate-400">
                  {" · "}
                  <bdi>{r.note}</bdi>
                </span>
              ) : null}
            </span>
            <span dir="ltr" className="shrink-0 font-medium tabular-nums">
              {r.value}
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100">
            <div className="h-1.5 rounded-full bg-brand" style={{ width: `${max > 0 ? Math.max(1, (r.amount / max) * 100) : 0}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

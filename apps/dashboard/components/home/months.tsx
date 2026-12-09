"use client";

import { useMemo, useState } from "react";
import { formatLocale, money } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { CHART_COLORS, compact, niceTop, Swatch } from "../financials/chart";

const IN = CHART_COLORS[0]!;
const OUT = CHART_COLORS[1]!;

/**
 * Money in and money out for each of the last months, two thin columns each on one axis. Hover or
 * focus a month for its figures; the same numbers are in a table for screen readers.
 */
export function MonthsChart({ months, currency }: { months: Array<{ month: string; inMinor: number; outMinor: number }>; currency: string }) {
  const t = useT();
  const [active, setActive] = useState<number | null>(null);
  const names = useMemo(() => {
    const short = new Intl.DateTimeFormat(formatLocale(), { month: "short", timeZone: "UTC" });
    const full = new Intl.DateTimeFormat(formatLocale(), { month: "long", year: "numeric", timeZone: "UTC" });
    return months.map((m) => ({ short: short.format(new Date(`${m.month}-01T12:00:00Z`)), full: full.format(new Date(`${m.month}-01T12:00:00Z`)) }));
  }, [months]);
  const top = niceTop(Math.max(...months.map((m) => Math.max(m.inMinor, m.outMinor)), 0) / 100);
  const ticks = [top, top / 2, 0];
  const height = (minor: number) => ({ height: `${(Math.max(0, minor) / 100 / top) * 100}%`, minHeight: minor > 0 ? 2 : 0 });
  const shown = active !== null ? months[active] : undefined;

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <li className="flex items-center gap-1.5">
          <Swatch color={IN} />
          {t("Money in")}
        </li>
        <li className="flex items-center gap-1.5">
          <Swatch color={OUT} />
          {t("Money out")}
        </li>
      </ul>
      <div dir="ltr" className="relative select-none">
        <div className="flex">
          <div className="flex h-56 w-10 shrink-0 flex-col justify-between pe-2 text-end text-[10px] leading-none text-slate-400" aria-hidden="true">
            {ticks.map((v) => (
              <span key={v}>{compact(v)}</span>
            ))}
          </div>
          <div className="relative h-56 min-w-0 flex-1" onMouseLeave={() => setActive(null)}>
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
              {ticks.map((v) => (
                <div key={v} className="border-t border-slate-200" />
              ))}
            </div>
            <ul className="absolute inset-0 flex items-end" aria-label={t("Money in and out, last 6 months")}>
              {months.map((m, i) => (
                <li
                  key={m.month}
                  tabIndex={0}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  aria-label={`${names[i]!.full}: ${t("Money in")} ${money(m.inMinor, currency)}, ${t("Money out")} ${money(m.outMinor, currency)}`}
                  className={`flex h-full min-w-0 flex-1 items-end justify-center gap-1 px-1 outline-none ${active === i ? "bg-slate-100" : ""}`}
                >
                  <div className="w-full max-w-6 rounded-t" style={{ ...height(m.inMinor), background: IN }} />
                  <div className="w-full max-w-6 rounded-t" style={{ ...height(m.outMinor), background: OUT }} />
                </li>
              ))}
            </ul>
            {shown && active !== null ? (
              <div
                role="status"
                className="pointer-events-none absolute top-0 z-10 w-max max-w-[70%] rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
                style={active / months.length > 0.5 ? { right: `${(1 - (active + 0.5) / months.length) * 100}%` } : { left: `${((active + 0.5) / months.length) * 100}%` }}
              >
                <div className="text-slate-500">{names[active]!.full}</div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <Swatch color={IN} />
                  <span className="font-semibold tabular-nums">{money(shown.inMinor, currency)}</span>
                  <span className="text-slate-500">{t("in")}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Swatch color={OUT} />
                  <span className="font-semibold tabular-nums">{money(shown.outMinor, currency)}</span>
                  <span className="text-slate-500">{t("out")}</span>
                </div>
              </div>
            ) : null}
          </div>
        </div>
        <div className="ms-10 flex text-[11px] text-slate-500" aria-hidden="true">
          {names.map((n, i) => (
            <span key={months[i]!.month} className="min-w-0 flex-1 pt-1 text-center">
              {n.short}
            </span>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>{t("Money in and out, last 6 months")}</caption>
        <thead>
          <tr>
            <th>{t("Month")}</th>
            <th>{t("Money in")}</th>
            <th>{t("Money out")}</th>
          </tr>
        </thead>
        <tbody>
          {months.map((m, i) => (
            <tr key={m.month}>
              <td>{names[i]!.full}</td>
              <td>{money(m.inMinor, currency)}</td>
              <td>{money(m.outMinor, currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

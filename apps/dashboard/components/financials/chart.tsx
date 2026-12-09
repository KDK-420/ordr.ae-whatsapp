"use client";

import { useMemo, useState } from "react";
import { formatLocale, money } from "@/lib/format";
import { useT } from "@/lib/i18n";

/** Chart colours in their one fixed order (see globals.css). A seventh group is never a new colour: it joins "Other". */
export const CHART_COLORS = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"];
const OTHER_COLOR = "var(--color-slate-300)";
/** A payment method keeps its colour on every chart and in every period. */
export const METHOD_COLOR: Record<string, string> = { cash: CHART_COLORS[0]!, card: CHART_COLORS[1]!, online: CHART_COLORS[2]!, transfer: CHART_COLORS[3]!, other: CHART_COLORS[4]! };

interface Day {
  date: string;
  salesMinor: number;
  count: number;
  collectedMinor: number;
}
interface Bar {
  key: string;
  label: string;
  salesMinor: number;
  count: number;
  collectedMinor: number;
}

/** A round number at or above `max` for the top of the axis: 1, 2 or 5 times a power of ten. */
export function niceTop(max: number): number {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 2, 5, 10]) if (m * pow >= max) return m * pow;
  return 10 * pow;
}
export const compact = (major: number): string => new Intl.NumberFormat(formatLocale(), { notation: major >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(major);
const utc = (date: string) => new Date(`${date}T12:00:00Z`);

export function Swatch({ color }: { color: string }) {
  return <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: color }} />;
}

/**
 * Two thin columns per day on one axis: what was sold and the money that came in. Long periods are
 * shown by month so the columns stay readable. Hover or focus a day for its figures; the same
 * numbers are in the spreadsheets.
 */
export function DayChart({ days, currency }: { days: Day[]; currency: string }) {
  const t = useT();
  const [active, setActive] = useState<number | null>(null);
  const byMonth = days.length > 62;
  const bars: Bar[] = useMemo(() => {
    const day = new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", timeZone: "UTC" });
    const full = new Intl.DateTimeFormat(formatLocale(), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    const month = new Intl.DateTimeFormat(formatLocale(), { month: "short", year: "numeric", timeZone: "UTC" });
    if (!byMonth) return days.map((d) => ({ key: d.date, label: `${full.format(utc(d.date))}|${day.format(utc(d.date))}`, salesMinor: d.salesMinor, count: d.count, collectedMinor: d.collectedMinor }));
    const months = new Map<string, Bar>();
    for (const d of days) {
      const key = d.date.slice(0, 7);
      const b = months.get(key) ?? { key, label: `${month.format(utc(`${key}-01`))}|${month.format(utc(`${key}-01`))}`, salesMinor: 0, count: 0, collectedMinor: 0 };
      b.salesMinor += d.salesMinor;
      b.count += d.count;
      b.collectedMinor += d.collectedMinor;
      months.set(key, b);
    }
    return [...months.values()];
  }, [days, byMonth]);

  const top = niceTop(Math.max(...bars.map((b) => Math.max(b.salesMinor, b.collectedMinor)), 0) / 100);
  const ticks = [top, top / 2, 0];
  // About six dates along the bottom, always the first and the last.
  const step = Math.max(1, Math.ceil(bars.length / 6));
  const labelled = (i: number) => i === 0 || i === bars.length - 1 || (i % step === 0 && bars.length - 1 - i >= step / 2);
  const shown = active !== null ? bars[active] : undefined;
  const height = (minor: number) => ({ height: `${(Math.max(0, minor) / 100 / top) * 100}%`, minHeight: minor > 0 ? 2 : 0 });

  return (
    <div>
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <li className="flex items-center gap-1.5">
          <Swatch color={CHART_COLORS[0]!} />
          {t("Sales")}
        </li>
        <li className="flex items-center gap-1.5">
          <Swatch color={CHART_COLORS[1]!} />
          {t("Money collected")}
        </li>
      </ul>
      <div dir="ltr" className="relative select-none">
        <div className="flex">
          <div className="flex h-48 w-10 shrink-0 flex-col justify-between pe-2 text-end text-[10px] leading-none text-slate-400" aria-hidden="true">
            {ticks.map((v) => (
              <span key={v}>{compact(v)}</span>
            ))}
          </div>
          <div className="relative h-48 min-w-0 flex-1" onMouseLeave={() => setActive(null)}>
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between" aria-hidden="true">
              {ticks.map((v) => (
                <div key={v} className="border-t border-slate-200" />
              ))}
            </div>
            <ul className="absolute inset-0 flex items-end" aria-label={t("Sales and money collected by day")}>
              {bars.map((b, i) => (
                <li
                  key={b.key}
                  tabIndex={0}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                  aria-label={`${b.label.split("|")[0]}: ${t("Sales")} ${money(b.salesMinor, currency)}, ${t("Money collected")} ${money(b.collectedMinor, currency)}`}
                  className={`flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] px-px outline-none ${active === i ? "bg-slate-100" : ""}`}
                >
                  <div className="w-full max-w-3 rounded-t" style={{ ...height(b.salesMinor), background: CHART_COLORS[0] }} />
                  <div className="w-full max-w-3 rounded-t" style={{ ...height(b.collectedMinor), background: CHART_COLORS[1] }} />
                </li>
              ))}
            </ul>
            {shown && active !== null ? (
              <div
                role="status"
                className="pointer-events-none absolute top-0 z-10 w-max max-w-[70%] rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md"
                style={active / bars.length > 0.6 ? { right: `${(1 - (active + 0.5) / bars.length) * 100}%` } : { left: `${((active + 0.5) / bars.length) * 100}%` }}
              >
                <div className="text-slate-500">{shown.label.split("|")[0]}</div>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <Swatch color={CHART_COLORS[0]!} />
                  <span className="font-semibold tabular-nums">{money(shown.salesMinor, currency)}</span>
                  <span className="text-slate-500">{shown.count === 1 ? t("1 sale") : t("{n} sales", { n: shown.count })}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Swatch color={CHART_COLORS[1]!} />
                  <span className="font-semibold tabular-nums">{money(shown.collectedMinor, currency)}</span>
                  <span className="text-slate-500">{t("collected")}</span>
                </div>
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
    </div>
  );
}

export interface Slice {
  key: string;
  label: string;
  amount: number;
  /** Set when the group has a colour of its own (a payment method); otherwise colours go in the order given. */
  color?: string;
  note?: string;
}

/** A point on a circle around (60, 60); the angle starts at the top and goes clockwise. */
function point(radius: number, turn: number): string {
  const a = turn * 2 * Math.PI - Math.PI / 2;
  return `${(60 + radius * Math.cos(a)).toFixed(3)} ${(60 + radius * Math.sin(a)).toFixed(3)}`;
}
const OUTER = 58;
const INNER = 37;
function wedge(from: number, to: number): string {
  const large = to - from > 0.5 ? 1 : 0;
  return `M ${point(OUTER, from)} A ${OUTER} ${OUTER} 0 ${large} 1 ${point(OUTER, to)} L ${point(INNER, to)} A ${INNER} ${INNER} 0 ${large} 0 ${point(INNER, from)} Z`;
}
const share = (amount: number, total: number): string => {
  const pct = (amount / total) * 100;
  return pct > 0 && pct < 1 ? "<1%" : `${Math.round(pct)}%`;
};

/**
 * Parts of a whole as a ring, at most six: the smallest join "Other". The list beside it names
 * every part with its amount and share, so nothing is told by colour alone. Hover or focus a part,
 * on the ring or in the list, to read it in the middle.
 */
export function Donut({ slices, currency, empty, totalLabel }: { slices: Slice[]; currency: string; empty: string; totalLabel: string }) {
  const t = useT();
  const [active, setActive] = useState<string | null>(null);
  const parts = useMemo(() => {
    const real = slices.filter((s) => s.amount > 0);
    const head = real.length > 6 ? real.slice(0, 5) : real;
    const tail = real.slice(head.length);
    const list = head.map((s, i) => ({ ...s, color: s.color ?? CHART_COLORS[i]! }));
    if (tail.length) list.push({ key: "__other", label: t("Everything else"), amount: tail.reduce((n, s) => n + s.amount, 0), color: OTHER_COLOR, note: t("{n} more", { n: tail.length }) });
    return list;
  }, [slices, t]);
  const total = parts.reduce((n, s) => n + s.amount, 0);
  if (total <= 0) return <p className="text-sm text-slate-400">{empty}</p>;

  let turn = 0;
  const arcs = parts.map((s) => {
    const from = turn;
    turn += s.amount / total;
    return { ...s, from, to: turn };
  });
  const shown = parts.find((s) => s.key === active);

  return (
    <div className="flex flex-col items-center gap-4" onMouseLeave={() => setActive(null)}>
      <div className="relative h-40 w-40 shrink-0">
        <svg viewBox="0 0 120 120" className="h-full w-full" role="img" aria-label={parts.map((s) => `${s.label} ${share(s.amount, total)}`).join(", ")}>
          {arcs.length === 1 ? (
            <circle cx="60" cy="60" r={(OUTER + INNER) / 2} fill="none" stroke={arcs[0]!.color} strokeWidth={OUTER - INNER} onMouseEnter={() => setActive(arcs[0]!.key)} />
          ) : (
            arcs.map((a) => <path key={a.key} d={wedge(a.from, a.to)} fill={a.color} stroke="var(--color-white)" strokeWidth="1.5" strokeLinejoin="round" opacity={active && active !== a.key ? 0.35 : 1} onMouseEnter={() => setActive(a.key)} />)
          )}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-9 text-center">
          <span className="max-w-full truncate text-[11px] text-slate-500">
            <bdi>{shown ? shown.label : totalLabel}</bdi>
          </span>
          <span dir="ltr" className="text-sm font-semibold tabular-nums">
            {money(shown ? shown.amount : total, currency)}
          </span>
          {shown ? <span className="text-[11px] text-slate-500">{share(shown.amount, total)}</span> : null}
        </div>
      </div>
      <ul className="w-full min-w-0 space-y-1 text-sm">
        {parts.map((s) => (
          <li key={s.key} tabIndex={0} onMouseEnter={() => setActive(s.key)} onFocus={() => setActive(s.key)} onBlur={() => setActive(null)} className={`flex items-center gap-2 rounded px-1.5 py-1 outline-none ${active === s.key ? "bg-slate-100" : ""}`}>
            <Swatch color={s.color} />
            <span className="min-w-0 flex-1 truncate">
              <bdi>{s.label}</bdi>
              {s.note ? (
                <span className="text-xs text-slate-400">
                  {" · "}
                  <bdi>{s.note}</bdi>
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-xs tabular-nums text-slate-500">{share(s.amount, total)}</span>
            <span dir="ltr" className="shrink-0 font-medium tabular-nums">
              {money(s.amount, currency)}
            </span>
          </li>
        ))}
      </ul>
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
            <div className="h-1.5 rounded-full" style={{ width: `${max > 0 ? Math.max(1, (r.amount / max) * 100) : 0}%`, background: CHART_COLORS[0] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

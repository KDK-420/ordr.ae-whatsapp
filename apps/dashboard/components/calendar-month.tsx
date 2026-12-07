"use client";

import type { OrderView } from "@/lib/api";
import type { SessionView } from "@/lib/classes";
import { formatLocale, label, STATUS_LABEL, timeOf } from "@/lib/format";
import { useT } from "@/lib/i18n";

/** Monday first: the working week of the Emirates. */
const WEEK_START = 1;
/** Bookings named in one day's box; the rest are counted. */
const MAX_NAMED = 3;

/** The small mark for a booking where there is no room for its name. */
const STATUS_DOT: Record<string, string> = {
  requested: "bg-amber-400",
  confirmed: "bg-sky-500",
  checked_in: "bg-violet-500",
  in_progress: "bg-green-600",
  completed: "bg-slate-400",
  cancelled: "bg-slate-300",
  rejected: "bg-slate-300",
  no_show: "bg-red-400",
};

/** "2026-10-20" for a Date in a zone. */
export function dateKey(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

const keyOf = (utc: number): string => new Date(utc).toISOString().slice(0, 10);

/** The same day of the month before or after, or that month's last day when it is shorter. */
export function shiftMonth(key: string, months: number): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0, 12)).getUTCDate();
  return keyOf(Date.UTC(y, m - 1 + months, Math.min(d, last), 12));
}

/** Every day shown for the month of `key`: whole weeks, so it starts and ends with days of the neighbouring months. */
export function monthDays(key: string): string[] {
  const [y, m] = key.split("-").map(Number) as [number, number];
  const lead = (new Date(Date.UTC(y, m - 1, 1, 12)).getUTCDay() - WEEK_START + 7) % 7;
  const inMonth = new Date(Date.UTC(y, m, 0, 12)).getUTCDate();
  const cells = Math.ceil((lead + inMonth) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => keyOf(Date.UTC(y, m - 1, 1 - lead + i, 12)));
}

export const monthTitle = (key: string): string => new Intl.DateTimeFormat(formatLocale(), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${key.slice(0, 7)}-01T12:00:00Z`));

/**
 * The whole month at a glance: each day lists what is booked on it. A day opens the day view,
 * a booking opens its details.
 */
export function MonthView({
  day,
  today,
  timeZone,
  late,
  bookings,
  sessions,
  statusStyle,
  onDay,
  onBooking,
}: {
  /** Any day of the month shown. */
  day: string;
  today: string;
  timeZone: string;
  /** Minutes the working day runs past midnight: what starts before that belongs to the evening before. */
  late: number;
  bookings: OrderView[];
  sessions: SessionView[];
  statusStyle: Record<string, string>;
  onDay: (key: string) => void;
  onBooking: (id: string) => void;
}) {
  const t = useT();
  const days = monthDays(day);
  const month = day.slice(0, 7);
  const byDay = new Map<string, OrderView[]>();
  for (const b of bookings) {
    if (!b.scheduledAt) continue;
    const key = dateKey(new Date(Date.parse(b.scheduledAt) - late * 60_000), timeZone);
    byDay.set(key, [...(byDay.get(key) ?? []), b]);
  }
  const classes = new Map<string, number>();
  for (const x of sessions) {
    const key = dateKey(new Date(x.startAt), timeZone);
    classes.set(key, (classes.get(key) ?? 0) + 1);
  }
  const weekdays = days.slice(0, 7).map((k) => new Intl.DateTimeFormat(formatLocale(), { weekday: "short", timeZone: "UTC" }).format(new Date(`${k}T12:00:00Z`)));
  const fullDate = (k: string) => new Intl.DateTimeFormat(formatLocale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${k}T12:00:00Z`));
  const statuses = [...new Set(bookings.map((b) => b.status))];

  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <div className="grid grid-cols-7 border-b border-slate-200 text-center text-xs font-medium text-slate-500">
          {weekdays.map((w) => (
            <div key={w} className="px-1 py-2">
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {days.map((key, i) => {
            const list = byDay.get(key) ?? [];
            const more = list.length - MAX_NAMED;
            const groups = classes.get(key) ?? 0;
            const inMonth = key.startsWith(month);
            return (
              <div key={key} className={`min-h-20 min-w-0 border-slate-100 p-1 sm:min-h-28 ${i % 7 === 6 ? "" : "border-e"} ${i >= days.length - 7 ? "" : "border-b"} ${inMonth ? "" : "bg-slate-50"}`}>
                <button type="button" onClick={() => onDay(key)} title={t("Open this day")} aria-label={`${fullDate(key)}, ${t(list.length === 1 ? "{n} booking" : "{n} bookings", { n: list.length })}`} className="flex w-full items-center justify-between rounded px-1 py-0.5 text-xs hover:bg-slate-100">
                  <span className={key === today ? "rounded-full bg-slate-900 px-1.5 font-semibold text-white" : inMonth ? "font-medium" : "text-slate-400"}>{Number(key.slice(8))}</span>
                  {list.length ? <span className="text-[11px] text-slate-400 sm:hidden">{list.length}</span> : null}
                </button>
                {/* Narrow screens: one mark per booking; the day view has the names. */}
                <div className="mt-1 flex flex-wrap gap-0.5 px-1 sm:hidden" aria-hidden="true">
                  {list.slice(0, 8).map((b) => (
                    <span key={b.id} className={`h-1.5 w-1.5 rounded-full ${STATUS_DOT[b.status] ?? "bg-slate-400"}`} />
                  ))}
                  {groups ? <span className="h-1.5 w-1.5 rounded-full bg-violet-400" /> : null}
                </div>
                <div className="mt-1 hidden space-y-1 sm:block">
                  {list.slice(0, MAX_NAMED).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => onBooking(b.id)}
                      title={[b.items[0]?.title, b.event ? [b.event.venue, b.event.emirate].filter(Boolean).join(", ") : "", t(label(STATUS_LABEL, b.status))].filter(Boolean).join(" · ")}
                      className={`block w-full truncate rounded border px-1.5 py-0.5 text-start text-[11px] leading-4 ${statusStyle[b.status] ?? "border-slate-300 bg-white"}`}
                    >
                      <span dir="ltr">{timeOf(b.scheduledAt!, timeZone)}</span> {b.customer?.name ?? b.items[0]?.title ?? t("Booking")}
                    </button>
                  ))}
                  {more > 0 ? (
                    <button type="button" onClick={() => onDay(key)} className="block w-full px-1.5 text-start text-[11px] text-slate-500 underline hover:text-slate-800">
                      {t("{n} more", { n: more })}
                    </button>
                  ) : null}
                  {groups ? (
                    <button type="button" onClick={() => onDay(key)} className="block w-full truncate rounded border border-dashed border-violet-300 bg-violet-50 px-1.5 py-0.5 text-start text-[11px] leading-4 text-violet-900">
                      {t(groups === 1 ? "{n} class" : "{n} classes", { n: groups })}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {statuses.length ? (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {statuses.map((s) => (
            <li key={s} className="flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${STATUS_DOT[s] ?? "bg-slate-400"}`} />
              {t(label(STATUS_LABEL, s))}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

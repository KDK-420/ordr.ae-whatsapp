"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, listBookings, me, type OrderView, type Resource, type StateMachine, transitionOrder } from "@/lib/api";
import { listSessions, type SessionView } from "@/lib/classes";
import { useT } from "@/lib/i18n";
import { orderWords, teamWords } from "@/lib/vertical";
import { dateKey, MonthView, monthDays, monthTitle, shiftMonth } from "./calendar-month";
import { EventBadges } from "./events/event-panel";
import { DESTRUCTIVE_EVENTS, EVENT_LABEL, formatLocale, label, localized, money, STATUS_LABEL, timeOf } from "@/lib/format";

const POLL_MS = 15000;
/** Hours shown on the day grid; bookings outside still render, clamped to the edge. */
const DAY_START = 8;
const DAY_END = 22;
const PX_PER_MIN = 1.1;

const STATUS_STYLE: Record<string, string> = {
  requested: "border-amber-300 bg-amber-50 text-amber-900",
  confirmed: "border-sky-300 bg-sky-50 text-sky-900",
  checked_in: "border-violet-300 bg-violet-50 text-violet-900",
  in_progress: "border-brand bg-green-50 text-green-900",
  completed: "border-slate-300 bg-slate-100 text-slate-500",
  cancelled: "border-slate-200 bg-slate-50 text-slate-400 line-through",
  rejected: "border-slate-200 bg-slate-50 text-slate-400 line-through",
  no_show: "border-red-200 bg-red-50 text-red-700",
};

type View = "day" | "month";
const VIEW_KEY = "ordr.calendar.view";

const toMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return h * 60 + m;
};

/**
 * How far past midnight the working day runs, in minutes: 180 when someone is open "08:00 to 03:00".
 * Such a day is drawn as one piece, so an evening that ends at 1 AM is not cut in two.
 */
function lateMinutes(resources: Resource[]): number {
  let late = 0;
  for (const r of resources) for (const ranges of Object.values(r.hours)) for (const range of ranges ?? []) if (toMin(range.end) <= toMin(range.start)) late = Math.max(late, toMin(range.end));
  return Math.ceil(late / 60) * 60;
}

/** Minutes since midnight of an instant in a zone. */
function minutesInDay(iso: string, timeZone: string): number {
  const [h, m] = timeOf(iso, timeZone).split(":").map(Number) as [number, number];
  return h * 60 + m;
}

/** UTC bounds of a local calendar day, found by probing the zone offset at noon. */
function dayBounds(key: string, timeZone: string): { from: string; to: string } {
  const noonUtc = new Date(`${key}T12:00:00Z`);
  const localNoon = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(noonUtc);
  const offsetHours = Number(localNoon) - 12;
  const start = new Date(noonUtc.getTime() - (12 + offsetHours) * 3_600_000);
  return { from: start.toISOString(), to: new Date(start.getTime() + 24 * 3_600_000).toISOString() };
}

function shiftDay(key: string, days: number): string {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
}

export function Calendar() {
  const t = useT();
  const [timeZone, setTimeZone] = useState<string>("Asia/Dubai");
  const [day, setDay] = useState<string | null>(null);
  /** One day laid out by who or what is booked, or the whole month at a glance. */
  const [view, setView] = useState<View>("day");
  /** Counts the loads, so an answer for a view that was left is thrown away. */
  const loads = useRef(0);
  const [bookings, setBookings] = useState<OrderView[]>([]);
  const [resources, setResources] = useState<Resource[]>([]);
  const [states, setStates] = useState<StateMachine | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [emptyHint, setEmptyHint] = useState(() => teamWords(null).calendarEmpty);
  /** Group classes on this day, for businesses that run them: drawn on the coach's column so their day is complete. */
  const [hasClasses, setHasClasses] = useState(false);
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [blueprintId, setBlueprintId] = useState<string | undefined>(undefined);
  /** Minutes the working day runs past midnight (0 for a business that closes the same day). */
  const [late, setLate] = useState(0);

  useEffect(() => {
    me()
      .then((s) => {
        const tz = s.tenant?.timezone || "Asia/Dubai";
        setBlueprintId(s.tenant?.blueprintId);
        setEmptyHint(teamWords(s.tenant?.blueprintId).calendarEmpty);
        setHasClasses(s.tenant?.modules.includes("classes") ?? false);
        setTimeZone(tz);
        // The view last used on this device; an events business starts on the month, where a week with one event is not an empty page.
        let stored: string | null = null;
        try {
          stored = window.localStorage.getItem(VIEW_KEY);
        } catch {
          // No storage: the default below.
        }
        setView(stored === "day" || stored === "month" ? stored : s.tenant?.blueprintId === "events" ? "month" : "day");
        setDay(dateKey(new Date(), tz));
      })
      .catch(() => setDay(dateKey(new Date(), "Asia/Dubai")));
  }, []);

  const refresh = useCallback(async () => {
    if (!day) return;
    const mine = ++loads.current;
    // The month is read as the weeks shown, first box to last.
    const shown = view === "month" ? monthDays(day) : [day];
    const [first, last] = [shown[0]!, shown[shown.length - 1]!];
    const { from } = dayBounds(first, timeZone);
    const { to } = dayBounds(last, timeZone);
    try {
      // A day that runs past midnight is read to its real end; what started before that end the night before belongs to yesterday.
      const data = await listBookings(from, late ? new Date(Date.parse(to) + late * 60_000).toISOString() : to);
      const found = hasClasses ? (await listSessions(first, last).catch(() => ({ sessions: [] }))).sessions.filter((x) => !x.cancelled) : [];
      if (mine !== loads.current) return;
      const startOf = (b: OrderView) => (b.scheduledAt ? (Date.parse(b.scheduledAt) - Date.parse(from)) / 60_000 : 0);
      setBookings(late ? data.bookings.filter((b) => startOf(b) >= late) : data.bookings);
      setSessions(found);
      setResources(data.resources);
      setLate(lateMinutes(data.resources));
      setStates(data.states);
      setTimeZone(data.timezone);
      setError(null);
    } catch (err) {
      if (mine !== loads.current) return;
      setError(err instanceof Error ? err.message : t("Could not load bookings"));
    } finally {
      if (mine === loads.current) setLoaded(true);
    }
  }, [day, view, timeZone, hasClasses, late]);

  /** Switches the view, optionally to another day. What was loaded for the other view is dropped first, so a month is never drawn into one day. */
  function show(next: View, onDay?: string) {
    if (next !== view) {
      loads.current++;
      setBookings([]);
      setSessions([]);
      setLoaded(false);
      setView(next);
      try {
        window.localStorage.setItem(VIEW_KEY, next);
      } catch {
        // Not remembered, nothing else is lost.
      }
    }
    if (onDay) setDay(onDay);
  }

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  async function apply(order: OrderView, event: string) {
    if (DESTRUCTIVE_EVENTS.has(event) && !window.confirm(order.event ? t(orderWords(blueprintId).confirmAction, { action: t(label(EVENT_LABEL, event)), n: order.number }) : `${label(EVENT_LABEL, event)} booking #${order.number}?`)) return;
    if (event === "confirm" && order.event && order.event.depositMinor > 0 && !order.event.depositPaid && !window.confirm(t("The advance payment for event #{n} has not been recorded yet. Confirm it anyway?", { n: order.number }))) return;
    setBusy(order.id);
    try {
      const updated = await transitionOrder(order.id, event);
      setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t("Could not update the booking"));
    } finally {
      setBusy(null);
    }
  }

  const columns = useMemo(() => {
    const active = resources.filter((r) => r.isActive || bookings.some((b) => b.resourceId === r.id));
    const cols = active.map((r) => ({ resource: r, bookings: bookings.filter((b) => b.resourceId === r.id) }));
    const unassigned = bookings.filter((b) => !b.resourceId || !active.some((r) => r.id === b.resourceId));
    // A class with no coach, or a coach who is not on the calendar, still has to be seen: it goes in the last column.
    const loose = sessions.some((x) => !x.coach || !active.some((r) => r.id === x.coach?.id));
    return unassigned.length || loose ? [...cols, { resource: null, bookings: unassigned }] : cols;
  }, [resources, bookings, sessions]);
  // In the month view only the month's own classes are counted, not those in the boxes of the neighbouring months.
  const places = useMemo(() => sessions.reduce((n, x) => (view === "month" && day && !dateKey(new Date(x.startAt), timeZone).startsWith(day.slice(0, 7)) ? n : n + x.booked), 0), [sessions, view, day, timeZone]);

  const dayEnd = late ? 24 + late / 60 : DAY_END;
  const hours = useMemo(() => Array.from({ length: dayEnd - DAY_START + 1 }, (_, i) => DAY_START + i), [dayEnd]);
  const gridHeight = (dayEnd - DAY_START) * 60 * PX_PER_MIN;
  const dayStartMs = day ? Date.parse(dayBounds(day, timeZone).from) : 0;
  const current = selected ? bookings.find((b) => b.id === selected) ?? null : null;
  const today = dateKey(new Date(), timeZone);
  const month = view === "month";
  const title = !day ? "" : month ? monthTitle(day) : new Intl.DateTimeFormat(formatLocale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
  const step = (by: number) => day && setDay(month ? shiftMonth(day, by) : shiftDay(day, by));
  // The month's own bookings; the boxes of the neighbouring months are shown but not counted.
  const counted = month && day ? bookings.filter((b) => b.scheduledAt && dateKey(new Date(Date.parse(b.scheduledAt) - late * 60_000), timeZone).startsWith(day.slice(0, 7))).length : bookings.length;
  const onToday = month ? day?.slice(0, 7) === today.slice(0, 7) : day === today;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h1 className="text-xl font-semibold">{t("Calendar")}</h1>
          <span className="text-sm text-slate-500">{timeZone}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex overflow-hidden rounded-md border border-slate-300 text-sm" role="group" aria-label={t("View")}>
            {(["day", "month"] as const).map((v) => (
              <button key={v} type="button" onClick={() => show(v)} aria-pressed={view === v} className={`px-3 py-1.5 ${view === v ? "bg-slate-900 text-white" : "hover:bg-slate-100"}`}>
                {t(v === "day" ? "Day" : "Month")}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => step(-1)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-400" aria-label={t(month ? "Previous month" : "Previous day")}>
            ‹
          </button>
          <button type="button" onClick={() => setDay(today)} className={`rounded-md border px-3 py-1.5 text-sm ${onToday ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 hover:border-slate-400"}`}>
            {t("Today")}
          </button>
          <button type="button" onClick={() => step(1)} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-400" aria-label={t(month ? "Next month" : "Next day")}>
            ›
          </button>
          <input type="date" value={day ?? ""} onChange={(e) => e.target.value && setDay(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
        </div>
      </div>
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="font-medium">{title}</span>
        <span className="text-slate-500">{error ? <span className="text-red-600">{error}</span> : loaded ? [t(counted === 1 ? "{n} booking" : "{n} bookings", { n: counted }), hasClasses ? t(places === 1 ? "{n} class place" : "{n} class places", { n: places }) : null].filter(Boolean).join(" · ") : t("Loading…")}</span>
      </div>

      {loaded && resources.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">
          {t(emptyHint)}
        </p>
      ) : null}

      {month && day ? (
        <MonthView day={day} today={today} timeZone={timeZone} late={late} bookings={bookings} sessions={sessions} statusStyle={STATUS_STYLE} onDay={(key) => show("day", key)} onBooking={setSelected} />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <div className="flex w-full min-w-max">
            <div className="sticky start-0 z-10 w-14 shrink-0 border-e border-slate-200 bg-white">
              <div className="h-10 border-b border-slate-200" />
              <div className="relative" style={{ height: gridHeight }}>
                {hours.map((h) => (
                  <div key={h} className="absolute end-2 -translate-y-1/2 text-[11px] text-slate-400" style={{ top: (h - DAY_START) * 60 * PX_PER_MIN }}>
                    {String(h % 24).padStart(2, "0")}:00
                  </div>
                ))}
              </div>
            </div>
            {columns.map((col) => (
              <div key={col.resource?.id ?? "unassigned"} className="w-56 min-w-56 flex-1 border-e border-slate-100 last:border-e-0">
                <div className={`flex h-10 items-center justify-between border-b border-slate-200 px-3 text-sm font-medium ${col.resource && !col.resource.isActive ? "text-slate-400" : ""}`}>
                  <span className="truncate">{col.resource ? localized(col.resource.name) : t("Unassigned")}</span>
                  <span className="text-xs font-normal text-slate-400">{col.bookings.length}</span>
                </div>
                <div className="relative" style={{ height: gridHeight }}>
                  {hours.map((h) => (
                    <div key={h} className="absolute inset-x-0 border-t border-slate-100" style={{ top: (h - DAY_START) * 60 * PX_PER_MIN }} />
                  ))}
                  {col.resource ? <OffHours resource={col.resource} day={day} dayEnd={dayEnd} /> : null}
                  {sessions
                    .filter((x) => (col.resource ? x.coach?.id === col.resource.id : !x.coach || !columns.some((c) => c.resource?.id === x.coach?.id)))
                    .map((x) => {
                      const startMin = minutesInDay(x.startAt, timeZone);
                      const minutes = Math.round((Date.parse(x.endAt) - Date.parse(x.startAt)) / 60000);
                      return (
                        <Link
                          key={x.key}
                          href={`/classes?session=${encodeURIComponent(x.key)}`}
                          title={t("Group class: open the list of participants")}
                          className="absolute inset-x-1 overflow-hidden rounded-md border border-dashed border-violet-300 bg-violet-50 px-2 py-1 text-start text-xs text-violet-900"
                          style={{ top: Math.max(0, (startMin - DAY_START * 60) * PX_PER_MIN), height: Math.max(22, minutes * PX_PER_MIN - 2) }}
                        >
                          <div className="truncate font-medium">
                            {timeOf(x.startAt, timeZone)} {localized(x.program.name)}
                          </div>
                          <div className="truncate">
                            {t("Class · {booked} of {capacity} booked", { booked: x.booked, capacity: x.capacity })}{x.waitlisted ? ` · ${t("{n} waiting", { n: x.waitlisted })}` : ""}
                          </div>
                        </Link>
                      );
                    })}
                  {col.bookings.map((b) => {
                    // Counted from the day's own midnight, so 00:30 after an evening shift sits below 23:00, not at the top.
                    const start = b.scheduledAt ? (late ? (Date.parse(b.scheduledAt) - dayStartMs) / 60_000 : minutesInDay(b.scheduledAt, timeZone)) : DAY_START * 60;
                    const top = Math.max(0, (start - DAY_START * 60) * PX_PER_MIN);
                    const height = Math.max(22, Math.min((b.durationMinutes ?? 30) * PX_PER_MIN - 2, gridHeight - top));
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSelected(b.id)}
                        className={`absolute inset-x-1 flex flex-col justify-start overflow-hidden rounded-md border px-2 py-1 text-start text-xs shadow-sm ${STATUS_STYLE[b.status] ?? "border-slate-300 bg-white"} ${selected === b.id ? "ring-2 ring-slate-900" : ""}`}
                        style={{ top, height }}
                      >
                        <div className="truncate font-medium">
                          {b.scheduledAt ? timeOf(b.scheduledAt, timeZone) : ""} {b.items[0]?.title ?? t("Booking")}
                        </div>
                        <div className="truncate">{b.customer?.name ?? (b.customer?.waId ? `+${b.customer.waId}` : t("Customer"))}</div>
                        {b.event ? (
                          <div className="truncate">
                            <bdi>{[b.event.venue, b.event.emirate].filter(Boolean).join(", ")}</bdi>
                          </div>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {current ? <BookingDetail booking={current} states={states} timeZone={timeZone} resources={resources} blueprintId={blueprintId} busy={busy} onAction={apply} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}

/** Greys out the hours a person does not work on this weekday. */
function OffHours({ resource, day, dayEnd }: { resource: Resource; day: string | null; dayEnd: number }) {
  if (!day) return null;
  const weekday = (["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const)[new Date(`${day}T12:00:00Z`).getUTCDay()]!;
  const ranges = resource.hours[weekday] ?? [];
  const gaps: Array<[number, number]> = [];
  let cursor = DAY_START * 60;
  for (const r of [...ranges].sort((a, b) => a.start.localeCompare(b.start))) {
    const s = toMin(r.start);
    // An end before the start is on the next morning.
    const e = toMin(r.end) <= s ? toMin(r.end) + 24 * 60 : toMin(r.end);
    if (s > cursor) gaps.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < dayEnd * 60) gaps.push([cursor, dayEnd * 60]);
  return (
    <>
      {gaps.map(([s, e]) => (
        <div key={s} className="absolute inset-x-0 bg-slate-100" style={{ top: (s - DAY_START * 60) * PX_PER_MIN, height: (e - s) * PX_PER_MIN }} />
      ))}
    </>
  );
}

function BookingDetail({
  booking,
  states,
  timeZone,
  resources,
  blueprintId,
  busy,
  onAction,
  onClose,
}: {
  booking: OrderView;
  states: StateMachine | null;
  timeZone: string;
  resources: Resource[];
  blueprintId?: string;
  busy: string | null;
  onAction: (o: OrderView, e: string) => void;
  onClose: () => void;
}) {
  void states;
  const t = useT();
  const resource = resources.find((r) => r.id === booking.resourceId);
  const end = booking.scheduledAt && booking.durationMinutes ? new Date(new Date(booking.scheduledAt).getTime() + booking.durationMinutes * 60_000).toISOString() : null;
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/30" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()} role="presentation">
      <div className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()} onKeyDown={() => undefined} role="presentation">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold">{booking.event ? t(orderWords(blueprintId).one, { n: booking.number }) : t("Booking #{n}", { n: booking.number })}</h2>
            <p className="text-sm text-slate-500">{t(label(STATUS_LABEL, booking.status))}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label={t("Close")}>
            ✕
          </button>
        </div>
        <dl className="mt-4 space-y-2 text-sm">
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">{t("When")}</dt>
            <dd className="text-end">
              {booking.scheduledAt ? `${new Intl.DateTimeFormat(formatLocale(), { weekday: "short", day: "numeric", month: "short", timeZone }).format(new Date(booking.scheduledAt))}, ${timeOf(booking.scheduledAt, timeZone)}` : "–"}
              {end ? ` – ${timeOf(end, timeZone)}` : ""}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">{t(booking.event ? "Station" : "With")}</dt>
            <dd>{resource ? localized(resource.name) : t("Unassigned")}</dd>
          </div>
          {booking.event ? (
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">{t("Place")}</dt>
              <dd className="text-end">
                <bdi>{[booking.event.venue, booking.event.emirate].filter(Boolean).join(", ")}</bdi>
              </dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">{t("Customer")}</dt>
            <dd className="text-end">
              {booking.customer?.name ?? t("Customer")}
              {booking.customer?.waId && !booking.customer.waId.startsWith("000") ? (
                <a href={`https://wa.me/${booking.customer.waId}`} target="_blank" rel="noreferrer" className="block text-xs text-slate-500 underline">
                  +{booking.customer.waId}
                </a>
              ) : null}
            </dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-slate-500">{t(booking.event ? "Package" : "Service")}</dt>
            <dd className="text-end">
              {booking.items.map((i) => (
                <div key={i.title}>
                  {i.title} · {money(i.lineTotalMinor, booking.currency)}
                </div>
              ))}
            </dd>
          </div>
          <div className="flex justify-between gap-4 border-t border-slate-100 pt-2 font-medium">
            <dt>{t("Total")}</dt>
            <dd>{money(booking.totalMinor, booking.currency)}</dd>
          </div>
        </dl>
        {booking.event && !booking.isTerminal ? (
          <>
            <EventBadges event={booking.event} />
            <p className="mt-2 text-xs text-slate-500">
              <Link href="/orders" className="underline">
                {t("The team and the advance payment are under Events.")}
              </Link>
            </p>
          </>
        ) : null}
        {booking.allowedEvents.length ? (
          <div className="mt-6 flex flex-wrap gap-2">
            {booking.allowedEvents.map((e) => (
              <button
                key={e}
                type="button"
                disabled={busy === booking.id}
                onClick={() => onAction(booking, e)}
                className={
                  DESTRUCTIVE_EVENTS.has(e)
                    ? "rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:border-red-400 hover:text-red-700 disabled:opacity-50"
                    : "rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
                }
              >
                {t(label(EVENT_LABEL, e))}
              </button>
            ))}
          </div>
        ) : (
          <p className="mt-6 text-sm text-slate-500">{t("This booking is {status}; nothing more to do.", { status: t(label(STATUS_LABEL, booking.status)).toLowerCase() })}</p>
        )}
      </div>
    </div>
  );
}

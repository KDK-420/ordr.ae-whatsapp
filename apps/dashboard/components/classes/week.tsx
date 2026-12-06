"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatLocale, localized, money, timeOf } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { getSessionMoney, type SessionFee } from "@/lib/money";
import { MoneyPanel } from "../money-panel";
import { ageLabel, bookSeat, cancelSeat, cancelSession, getRoster, listParticipants, listSessions, markAttendance, type ParticipantView, passLabel, type RosterSeat, type SessionView, type Timetable } from "@/lib/classes";
import { dangerBtn, Drawer, Empty, errorText, inputCls, primaryBtn, quietBtn } from "./ui";

const POLL_MS = 20000;

/** "2026-12-07" for an instant in a zone. */
const dateKey = (d: Date, timeZone: string): string => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const shift = (key: string, days: number): string => {
  const [y, m, d] = key.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days, 12)).toISOString().slice(0, 10);
};
/** The Monday on or before a date. */
const mondayOf = (key: string): string => shift(key, -((new Date(`${key}T12:00:00Z`).getUTCDay() + 6) % 7));
const dayTitle = (key: string, opts: Intl.DateTimeFormatOptions): string => new Intl.DateTimeFormat(formatLocale(), { ...opts, timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));

/** The session named in the page address, when the page was opened from a class on the Calendar. */
function sessionFromLink(): { scheduleId: string; date: string } | null {
  if (typeof window === "undefined") return null;
  const m = /^([^@]+)@(\d{4}-\d{2}-\d{2})$/.exec(new URLSearchParams(window.location.search).get("session") ?? "");
  return m ? { scheduleId: m[1]!, date: m[2]! } : null;
}

/** One week of sessions, a column per day; a session opens its list of participants. */
export function Week({ timetable }: { timetable: Timetable }) {
  const t = useT();
  const tz = timetable.timezone;
  const today = dateKey(new Date(), tz);
  // The Calendar links here with "?session=<weekly time>@<date>": start on that week with its list of participants open.
  const [linked] = useState(() => sessionFromLink());
  const [start, setStart] = useState(() => mondayOf(linked?.date ?? today));
  const [sessions, setSessions] = useState<SessionView[] | null>(null);
  const [open, setOpen] = useState<{ scheduleId: string; date: string } | null>(linked);
  const [error, setError] = useState<string | null>(null);

  // Answers can arrive out of order when the week is changed quickly: only the latest request may update the screen.
  const latest = useRef(0);
  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const loaded = (await listSessions(start, shift(start, 6))).sessions;
      if (mine !== latest.current) return;
      setSessions(loaded);
      setError(null);
    } catch (err) {
      if (mine === latest.current) setError(errorText(err, t("Could not load the sessions")));
    }
  }, [start]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => shift(start, i)), [start]);
  const thisWeek = mondayOf(today);
  const total = sessions?.filter((s) => !s.cancelled).reduce((n, s) => n + s.booked, 0) ?? 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          <span className="font-medium">
            {t("{from} to {to}", { from: dayTitle(start, { day: "numeric", month: "short" }), to: dayTitle(shift(start, 6), { day: "numeric", month: "short", year: "numeric" }) })}
          </span>
          <span className="ms-2 text-slate-500">{error ? <span className="text-red-600">{error}</span> : sessions ? t("{a}, {b}", { a: t(sessions.length === 1 ? "{n} session" : "{n} sessions", { n: sessions.length }), b: t(total === 1 ? "{n} place booked" : "{n} places booked", { n: total }) }) : t("Loading…")}</span>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setStart(shift(start, -7))} className={quietBtn} aria-label={t("Previous week")}>
            ‹
          </button>
          <button type="button" onClick={() => setStart(thisWeek)} className={start === thisWeek ? primaryBtn : quietBtn}>
            {t("This week")}
          </button>
          <button type="button" onClick={() => setStart(shift(start, 7))} className={quietBtn} aria-label={t("Next week")}>
            ›
          </button>
        </div>
      </div>

      {sessions && sessions.length === 0 && timetable.schedules.length === 0 ? <Empty>{t("No classes on the timetable yet. Add your classes and their weekly times under Timetable.")}</Empty> : null}

      <div className="grid gap-3 lg:grid-cols-7">
        {days.map((day) => {
          const list = (sessions ?? []).filter((s) => s.date === day);
          return (
            <section key={day} className={`overflow-hidden rounded-lg border bg-white ${day === today ? "border-slate-900" : "border-slate-200"} ${list.length === 0 ? "hidden lg:block" : ""}`}>
              <h2 className={`flex items-baseline justify-between border-b px-3 py-2 text-sm font-medium ${day === today ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200"}`}>
                <span>{dayTitle(day, { weekday: "short" })}</span>
                <span className={`text-xs font-normal ${day === today ? "text-slate-300" : "text-slate-400"}`}>{dayTitle(day, { day: "numeric", month: "short" })}</span>
              </h2>
              <div className="space-y-2 p-2">
                {list.length === 0 ? <p className="px-1 py-3 text-center text-xs text-slate-400">{t("No classes")}</p> : null}
                {list.map((s) => (
                  <SessionCard key={s.key} session={s} tz={tz} onOpen={() => setOpen({ scheduleId: s.scheduleId, date: s.date })} />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {open ? (
        <Roster
          scheduleId={open.scheduleId}
          date={open.date}
          timetable={timetable}
          onClose={() => setOpen(null)}
          onChanged={refresh}
        />
      ) : null}
    </div>
  );
}

function SessionCard({ session: s, tz, onOpen }: { session: SessionView; tz: string; onOpen: () => void }) {
  const t = useT();
  const full = s.seatsLeft === 0;
  const pct = Math.min(100, Math.round((s.booked / Math.max(1, s.capacity)) * 100));
  return (
    <button type="button" onClick={onOpen} className={`block w-full rounded-md border px-2.5 py-2 text-start text-xs shadow-sm transition hover:border-slate-400 ${s.cancelled ? "border-slate-200 bg-slate-50 text-slate-400" : "border-slate-200 bg-white"}`}>
      <div className="flex items-baseline justify-between gap-2">
        <span className={`font-semibold tabular-nums ${s.cancelled ? "line-through" : "text-slate-900"}`}>{timeOf(s.startAt, tz)}</span>
        {s.cancelled ? <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">{t("Cancelled")}</span> : s.hidden ? <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">{t("Hidden")}</span> : full ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">{t("Full")}</span> : null}
      </div>
      <div className={`mt-0.5 truncate text-sm font-medium ${s.cancelled ? "" : "text-slate-800"}`}>{localized(s.program.name)}</div>
      {s.coach ? <div className="truncate text-slate-500">{localized(s.coach.name)}</div> : null}
      {s.cancelled ? null : (
        <>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <div className={`h-full rounded-full ${full ? "bg-amber-500" : "bg-brand"}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 flex justify-between text-slate-500">
            <span>
              {t("{booked} of {capacity}", { booked: s.booked, capacity: s.capacity })}
            </span>
            {s.waitlisted ? <span className="text-amber-700">{t("{n} waiting", { n: s.waitlisted })}</span> : null}
          </div>
        </>
      )}
    </button>
  );
}

const SEAT_STYLE: Record<string, string> = { attended: "bg-green-100 text-green-800", no_show: "bg-red-100 text-red-700", booked: "bg-slate-100 text-slate-600", waitlisted: "bg-amber-100 text-amber-800" };
const SEAT_LABEL: Record<string, string> = { attended: "Came", no_show: "No show", booked: "Booked", waitlisted: "Waiting" };

/** Everyone in one session: tick who came, add or remove a participant, or call the session off. */
function Roster({ scheduleId, date, timetable, onClose, onChanged }: { scheduleId: string; date: string; timetable: Timetable; onClose: () => void; onChanged: () => Promise<void> }) {
  const t = useT();
  const tz = timetable.timezone;
  const [data, setData] = useState<{ session: SessionView; seats: RosterSeat[] } | null>(null);
  const [people, setPeople] = useState<ParticipantView[]>([]);
  const [fees, setFees] = useState<Record<string, SessionFee>>({});
  const [adding, setAdding] = useState("");
  const [note, setNote] = useState("");
  const [calling, setCalling] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getRoster(scheduleId, date));
      setError(null);
      // What each place without a pass owes; the roster still works if this cannot be read.
      getSessionMoney(scheduleId, date)
        .then(setFees)
        .catch(() => undefined);
    } catch (err) {
      setError(errorText(err, t("Could not load this session")));
    }
  }, [scheduleId, date]);

  useEffect(() => {
    void load();
    listParticipants()
      .then((r) => setPeople(r.participants.filter((p) => p.isActive)))
      .catch(() => undefined);
  }, [load]);

  /** Runs one change, then reloads this list and the week behind it. */
  async function run(key: string, action: () => Promise<unknown>, failed: string) {
    setBusy(key);
    try {
      await action();
      await Promise.all([load(), onChanged()]);
    } catch (err) {
      setError(errorText(err, failed));
    } finally {
      setBusy(null);
    }
  }

  const s = data?.session;
  const seated = data?.seats.filter((x) => x.booking.status !== "waitlisted") ?? [];
  const waiting = data?.seats.filter((x) => x.booking.status === "waitlisted") ?? [];
  const unreleased = data?.seats.filter((x) => x.booking.status === "booked" || x.booking.status === "waitlisted").length ?? 0;
  const inSession = new Set(data?.seats.map((x) => x.booking.participantId));
  const candidates = people.filter((p) => !inSession.has(p.id));
  const sessionYear = Number(date.slice(0, 4));
  const subtitle = s ? `${new Intl.DateTimeFormat(formatLocale(), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`))}, ${t("{from} to {to}", { from: timeOf(s.startAt, tz), to: timeOf(s.endAt, tz) })}${s.coach ? ` · ${localized(s.coach.name)}` : ""}` : undefined;

  return (
    <Drawer title={s ? localized(s.program.name) : t("Session")} subtitle={subtitle} onClose={onClose}>
      {error ? <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {!s ? (
        error ? null : (
          <p className="text-sm text-slate-500">{t("Loading…")}</p>
        )
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              {t("{booked} of {capacity} places", { booked: s.booked, capacity: s.capacity })}
            </span>
            {s.waitlisted ? <span className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-800">{t("{n} waiting", { n: s.waitlisted })}</span> : null}
            {ageLabel(s, t) ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{ageLabel(s, t)}</span> : null}
            {s.level ? <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{s.level}</span> : null}
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">{t("{amount} per session", { amount: money(s.program.priceMinor, s.program.currency) })}</span>
          </div>

          {s.cancelled ? <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">{t("This session was cancelled")}{s.note ? `: ${s.note}` : "."} {t("Everyone booked was told and got their session back.")}</p> : null}
          {s.cancelled && unreleased > 0 ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p>
                {t(unreleased === 1 ? "{n} place was not released when the session was cancelled." : "{n} places were not released when the session was cancelled.", { n: unreleased })}
              </p>
              <button type="button" disabled={busy !== null} onClick={() => run("call-off", () => cancelSession(scheduleId, date, s.note ?? ""), t("Could not release the places"))} className={`${quietBtn} mt-2 bg-white`}>
                {t(unreleased === 1 ? "Release it and tell the family" : "Release them and tell the families")}
              </button>
            </div>
          ) : null}
          {s.hidden && !s.cancelled ? <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">{t("This class is hidden from customers. It still runs for the people below, and you can add more.")}</p> : null}

          <section>
            <h3 className="mb-2 text-sm font-semibold">{t("Participants")}</h3>
            {seated.length === 0 ? <p className="text-sm text-slate-500">{t("Nobody has booked yet.")}</p> : null}
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 empty:hidden">
              {seated.map((x) => (
                <SeatRow key={x.booking.id} seat={x} sessionYear={sessionYear} busy={busy === x.booking.id} fee={fees[x.booking.id]} currency={s?.program.currency} onPaid={() => void load()}>
                  <button type="button" disabled={busy !== null} onClick={() => run(x.booking.id, () => markAttendance(x.booking.id, x.booking.status === "attended" ? "booked" : "attended"), t("Could not save attendance"))} className={`rounded-md border px-2.5 py-1 text-xs ${x.booking.status === "attended" ? "border-green-600 bg-green-600 text-white" : "border-slate-300 hover:border-slate-400"}`}>
                    {t("Came")}
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => run(x.booking.id, () => markAttendance(x.booking.id, x.booking.status === "no_show" ? "booked" : "no_show"), t("Could not save attendance"))} className={`rounded-md border px-2.5 py-1 text-xs ${x.booking.status === "no_show" ? "border-red-600 bg-red-600 text-white" : "border-slate-300 hover:border-slate-400"}`}>
                    {t("No show")}
                  </button>
                  {x.booking.status === "booked" ? (
                    <button type="button" disabled={busy !== null} onClick={() => window.confirm(t("Remove {name} from the session? Their session goes back on the pass.", { name: x.participant?.name ?? t("this participant") })) && run(x.booking.id, () => cancelSeat(x.booking.id), t("Could not remove the participant"))} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:border-red-300 hover:text-red-700">
                      {t("Remove")}
                    </button>
                  ) : null}
                </SeatRow>
              ))}
            </ul>
          </section>

          {waiting.length ? (
            <section>
              <h3 className="mb-1 text-sm font-semibold">{t("Waiting list")}</h3>
              <p className="mb-2 text-xs text-slate-500">{t("The first person moves up by themselves when a place frees, and gets a WhatsApp message.")}</p>
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                {waiting.map((x, i) => (
                  <SeatRow key={x.booking.id} seat={x} sessionYear={sessionYear} busy={busy === x.booking.id} position={i + 1}>
                    <button type="button" disabled={busy !== null} onClick={() => run(x.booking.id, () => cancelSeat(x.booking.id), t("Could not remove from the waiting list"))} className="rounded-md border border-slate-300 px-2.5 py-1 text-xs text-slate-600 hover:border-red-300 hover:text-red-700">
                      {t("Remove")}
                    </button>
                  </SeatRow>
                ))}
              </ul>
            </section>
          ) : null}

          {s.cancelled ? null : (
            <section>
              <h3 className="mb-2 text-sm font-semibold">{t("Add a participant")}</h3>
              {people.length === 0 ? (
                <p className="text-sm text-slate-500">{t("No participants on file yet. Add them under Participants, or they appear here once a parent books on WhatsApp.")}</p>
              ) : (
                <div className="flex gap-2">
                  <select value={adding} onChange={(e) => setAdding(e.target.value)} className={inputCls} aria-label={t("Participant")}>
                    <option value="">{t("Choose a participant…")}</option>
                    {candidates.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.birthYear ? ` (${sessionYear - p.birthYear})` : ""}
                        {p.customer?.name ? `, ${p.customer.name}` : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={!adding || busy !== null}
                    onClick={() =>
                      run(
                        "add",
                        async () => {
                          await bookSeat({ scheduleId, date, participantId: adding, joinWaitlist: s.seatsLeft === 0 });
                          setAdding("");
                        },
                        t("Could not add the participant"),
                      )
                    }
                    className={`${primaryBtn} shrink-0`}
                  >
                    {s.seatsLeft === 0 ? t("Add to waiting list") : t("Add")}
                  </button>
                </div>
              )}
              <p className="mt-2 text-xs text-slate-500">{t("Staff can add someone outside the age group or after booking has closed. A session comes off their pass when they have one.")}</p>
            </section>
          )}

          {s.cancelled ? null : (
            <section className="rounded-lg border border-slate-200 p-3">
              <h3 className="text-sm font-semibold">{t("Cancel this session")}</h3>
              {calling ? (
                <div className="mt-2 space-y-2">
                  <p className="text-xs text-slate-500">{t("Everyone booked or waiting gets a WhatsApp message with your note, and their session goes back on their pass. The other weeks stay on the timetable.")}</p>
                  <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} placeholder={t("Reason, for example: the hall is closed for a competition")} className={inputCls} aria-label={t("Reason")} />
                  <div className="flex gap-2">
                    <button type="button" disabled={busy !== null} onClick={() => run("call-off", () => cancelSession(scheduleId, date, note.trim()), t("Could not cancel the session")).then(() => setCalling(false))} className={dangerBtn}>
                      {seated.length + waiting.length ? t("Cancel session and tell {n}", { n: seated.length + waiting.length }) : t("Cancel session and tell no one")}
                    </button>
                    <button type="button" onClick={() => setCalling(false)} className={quietBtn}>
                      {t("Keep it")}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">{t("For a holiday, a competition or a coach who is away.")}</p>
                  <button type="button" onClick={() => setCalling(true)} className={`${dangerBtn} shrink-0`}>
                    {t("Cancel session…")}
                  </button>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </Drawer>
  );
}

function SeatRow({ seat, sessionYear, busy, position, fee, currency = "AED", onPaid, children }: { seat: RosterSeat; sessionYear: number; busy: boolean; position?: number; fee?: SessionFee; currency?: string; onPaid?: () => void; children: React.ReactNode }) {
  const t = useT();
  const [paying, setPaying] = useState(false);
  const p = seat.participant;
  const parent = seat.customer;
  return (
    <li className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-3 py-2.5 ${busy ? "opacity-60" : ""}`}>
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-medium">
          {position ? <span className="text-xs text-slate-400">{position}.</span> : null}
          <span className="truncate">{p?.name ?? t("Participant")}</span>
          {p?.birthYear ? <span className="text-xs font-normal text-slate-500">{t("age {n}", { n: sessionYear - p.birthYear })}</span> : null}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${SEAT_STYLE[seat.booking.status] ?? "bg-slate-100 text-slate-600"}`}>{t(SEAT_LABEL[seat.booking.status] ?? seat.booking.status)}</span>
        </div>
        <div className="mt-0.5 truncate text-xs text-slate-500">
          {[parent?.name, parent?.phone ? `+${parent.phone}` : null].filter(Boolean).join(" · ") || t("No contact on file")}
        </div>
        {seat.pass || !fee ? (
          <div className={`mt-0.5 text-xs ${seat.pass ? "text-slate-500" : "text-amber-700"}`}>{seat.pass ? `${seat.pass.name}: ${passLabel(seat.pass, t)}` : t("No pass: pays for the session")}</div>
        ) : (
          <div className={`mt-0.5 text-xs ${fee.dueMinor ? "text-amber-700" : fee.refundedMinor >= fee.paidMinor ? "text-slate-500" : "text-green-700"}`}>
            {fee.dueMinor
              ? t("No pass: {amount} to pay", { amount: money(fee.dueMinor, currency) })
              : fee.refundedMinor >= fee.paidMinor
                ? t("No pass: {amount} given back", { amount: money(fee.refundedMinor, currency) })
                : t("No pass: paid {amount}", { amount: money(fee.paidMinor - fee.refundedMinor, currency) })}
            {" · "}
            <button type="button" onClick={() => setPaying((v) => !v)} className="underline underline-offset-2" aria-expanded={paying}>
              {paying ? t("Hide") : t("Payment")}
            </button>
          </div>
        )}
      </div>
      <div className="flex shrink-0 gap-1.5">{children}</div>
      {paying && fee ? (
        <div className="w-full rounded-md bg-slate-50 p-2">
          <MoneyPanel target="places" id={seat.booking.id} currency={currency} compact onChanged={onPaid} />
        </div>
      ) : null}
    </li>
  );
}

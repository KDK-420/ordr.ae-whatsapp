"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import type { OrderView } from "@/lib/api";
import { ASSIGNMENT_LABEL, type Assignment, assignStaff, type EventDetail, type EventView, getEvent, inviteTeam, recordAnswer, releaseStaff, roleLabel, STAFFING_LABEL, staffingTone, updateEvent } from "@/lib/events";
import { dayOf, money, timeOf } from "@/lib/format";
import { useT } from "@/lib/i18n";

const field = "w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-slate-500 focus:outline-none";
const smallBtn = "rounded-md border border-slate-300 px-3 py-2 text-sm hover:border-slate-400 disabled:opacity-50";
const heading = "text-xs font-semibold uppercase tracking-wide text-slate-500";

type T = (en: string, vars?: Record<string, string | number>) => string;

/** "Sun 20 Dec · 18:00 to 23:00" in the business's zone. */
export function eventTimeLine(order: Pick<OrderView, "scheduledAt" | "durationMinutes">, tz: string, t: T): string | null {
  if (!order.scheduledAt) return null;
  const end = new Date(Date.parse(order.scheduledAt) + (order.durationMinutes ?? 0) * 60_000).toISOString();
  return `${dayOf(order.scheduledAt, tz)} · ${t("{from} to {to}", { from: timeOf(order.scheduledAt, tz), to: timeOf(end, tz) })}`;
}

/** The two things the office watches on every event: is the team complete, is the advance in. */
export function EventBadges({ event }: { event: EventView }) {
  const t = useT();
  return (
    <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-medium">
      {event.staffing ? <span className={`rounded px-1.5 py-0.5 ${staffingTone(event.staffing.status)}`}>{t(STAFFING_LABEL[event.staffing.status])}</span> : null}
      {event.depositMinor > 0 ? <span className={`rounded px-1.5 py-0.5 ${event.depositPaid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{t(event.depositPaid ? "Advance paid" : "Advance not paid")}</span> : null}
    </div>
  );
}

/**
 * Everything an event adds to its order in the side panel: when and where, the advance payment
 * that confirms it, and the team with who was asked, who is on it and who still has to answer.
 */
export function EventPanel({ order, tz, moneyVersion, onChanged }: { order: OrderView; tz: string; /** Changes when a payment was written down, so the advance is read again. */ moneyVersion: number; onChanged: () => void }) {
  const t = useT();
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      setDetail(await getEvent(order.id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the event"));
    }
  }, [order.id, t]);
  // The order's status and time decide what the team is told, so the panel follows them.
  useEffect(() => {
    void load();
  }, [load, moneyVersion, order.status, order.scheduledAt]);

  /** Runs one change, shows what came back, and lets the board refresh its badges. */
  async function run(key: string, action: () => Promise<EventDetail>, note?: (d: EventDetail) => string | null) {
    setBusy(key);
    try {
      const next = await action();
      setDetail(next);
      setError(note?.(next) ?? null);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("That did not work. Please try again."));
    } finally {
      setBusy(null);
    }
  }

  const event = detail?.event ?? order.event;
  if (!event) return null;
  const staffing = event.staffing;
  const closed = order.isTerminal;
  const ownerAssigns = detail?.assign === "owner";
  const when = eventTimeLine(order, tz, t);

  return (
    <>
      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h3 className={heading}>{t("Event")}</h3>
          {!closed && !editing ? (
            <button type="button" className={smallBtn} onClick={() => setEditing(true)}>
              {t("Edit")}
            </button>
          ) : null}
        </div>
        {editing ? (
          <EditEvent
            event={event}
            roles={[...new Set([...event.requirements.map((r) => r.role), ...(detail?.candidates.flatMap((c) => c.roles) ?? [])])]}
            busy={busy !== null}
            onCancel={() => setEditing(false)}
            onSave={(patch) => run("edit", () => updateEvent(order.id, patch)).then(() => setEditing(false))}
          />
        ) : (
          <dl className="mt-3 space-y-3 text-sm">
            {when ? <Line k={t("When")} v={<span dir="ltr">{when}</span>} /> : null}
            {staffing ? <Line k={t("Team on site")} v={<span dir="ltr">{t("{from} to {to}", { from: timeOf(staffing.reportAt, tz), to: timeOf(staffing.endAt, tz) })}</span>} /> : null}
            <Line k={t("Place")} v={<bdi>{[event.venue, event.emirate].filter(Boolean).join(", ")}</bdi>} />
            <Line k={t("Kind of event")} v={<bdi>{event.eventType}</bdi>} />
            {event.guests ? <Line k={t("Guests")} v={event.guests} /> : null}
          </dl>
        )}
      </section>

      <section className="mt-6">
        <h3 className={heading}>{t("Advance payment")}</h3>
        {event.depositMinor > 0 ? (
          <>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span dir="ltr" className="font-semibold">
                {money(event.depositMinor, order.currency)}
              </span>
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${event.depositPaid ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"}`}>{t(event.depositPaid ? "Advance paid" : "Advance not paid")}</span>
            </p>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              {t("Received so far")}: <span dir="ltr">{money(event.receivedMinor, order.currency)}</span>.{" "}
              {event.depositPaid ? (order.status === "requested" ? t("The advance is in: you can confirm the booking.") : "") : t("Write the money down under Payment below when it arrives, then confirm the booking.")}
            </p>
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-600">{t("No advance payment is asked for this event.")}</p>
        )}
      </section>

      <section className="mt-6">
        <div className="flex items-center justify-between gap-2">
          <h3 className={heading}>{t("Team")}</h3>
          {staffing ? <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${staffingTone(staffing.status)}`}>{t(STAFFING_LABEL[staffing.status])}</span> : null}
        </div>
        {error ? <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
        {staffing ? (
          <>
            <ul className="mt-2 flex flex-wrap gap-2 text-sm">
              {staffing.roles.map((r) => (
                <li key={r.role} className="rounded-md bg-slate-100 px-2 py-1">
                  {t(roleLabel(r.role))}{" "}
                  <span dir="ltr" className={`font-semibold ${r.accepted >= r.count ? "text-emerald-700" : ""}`}>
                    {t("{n} of {total}", { n: r.accepted, total: r.count })}
                  </span>
                  {r.invited > 0 && r.accepted < r.count ? <span className="text-xs text-slate-500"> · {t("{n} asked", { n: r.invited })}</span> : null}
                </li>
              ))}
              {staffing.roles.length === 0 ? <li className="text-slate-500">{t("This event needs no team.")}</li> : null}
            </ul>
            {staffing.status === "shortage" && !closed && !ownerAssigns ? <p className="mt-2 text-sm text-red-700">{t("Nobody is left to ask for a place that is still open. Put someone on it below, or ask the team again.")}</p> : null}
            {staffing.status === "not_started" && !closed ? <p className="mt-2 text-sm text-slate-600">{ownerAssigns ? t("Nobody is on this event yet. Put people on it below: each is told on WhatsApp and sees it on their roster.") : t("The team has not been asked yet. Your event rules ask them once the booking is confirmed; you can also ask now.")}</p> : null}

            <ul className="mt-3 divide-y divide-slate-100 text-sm">
              {sorted(staffing.assignments).map((a) => (
                <li key={a.id} className="py-2">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium">
                        <bdi>{a.staffName}</bdi> <span className="font-normal text-slate-500">· {t(roleLabel(a.role))}</span>
                      </div>
                      <div className={`text-xs ${a.status === "accepted" ? "text-emerald-700" : "text-slate-500"}`}>
                        {t(ASSIGNMENT_LABEL[a.status])}
                        {a.status === "accepted" && a.source === "manual" ? ` · ${t("put on by the office")}` : ""}
                      </div>
                      {a.status === "invited" && a.sendError ? <div className="mt-0.5 text-xs text-red-700">{t("The WhatsApp message did not go out: {reason}. Call them and record the answer here.", { reason: a.sendError })}</div> : null}
                    </div>
                    {closed ? null : (
                      <div className="flex flex-wrap gap-2">
                        {a.status === "invited" ? (
                          <>
                            <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => run(`yes:${a.id}`, () => recordAnswer(a.id, true), (d) => refusal(d, t))}>
                              {t("Said yes")}
                            </button>
                            <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => run(`no:${a.id}`, () => recordAnswer(a.id, false))}>
                              {t("Said no")}
                            </button>
                          </>
                        ) : null}
                        {a.status === "accepted" ? (
                          <button
                            type="button"
                            className={smallBtn}
                            disabled={busy !== null}
                            onClick={() => {
                              if (window.confirm(t("Take {name} off this event? They are told on WhatsApp.", { name: a.staffName }))) void run(`off:${a.id}`, () => releaseStaff(a.id, order.id));
                            }}
                          >
                            {t("Take off")}
                          </button>
                        ) : null}
                      </div>
                    )}
                  </div>
                </li>
              ))}
              {staffing.assignments.length === 0 ? <li className="py-2 text-slate-500">{t(ownerAssigns ? "Nobody is on this event yet." : "Nobody has been asked yet.")}</li> : null}
            </ul>

            {closed || staffing.status === "fully_staffed" || staffing.status === "not_needed" ? null : (
              <div className="mt-3 space-y-3">
                {ownerAssigns ? null : (
                  <button type="button" className={smallBtn} disabled={busy !== null} onClick={() => run("invite", () => inviteTeam(order.id), (d) => ((d as { invited?: number }).invited === 0 ? t("Nobody else is free to ask for this event.") : null))}>
                    {busy === "invite" ? "…" : t(staffing.status === "not_started" ? "Ask the team now" : "Ask the team again")}
                  </button>
                )}
                {detail ? <AssignForm detail={detail} busy={busy !== null} onAssign={(staffId, role) => run("assign", () => assignStaff(order.id, staffId, role))} /> : null}
              </div>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">{t("Loading…")}</p>
        )}
      </section>
    </>
  );
}

/** People on the event first, then those still to answer, then the rest. */
function sorted(rows: Assignment[]): Assignment[] {
  const rank: Record<string, number> = { accepted: 0, invited: 1, declined: 2, expired: 3, closed: 4, released: 5 };
  return [...rows].sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || a.staffName.localeCompare(b.staffName));
}

/** Why a recorded "yes" did not put the person on the event, in the office's words. */
function refusal(d: EventDetail, t: T): string | null {
  const outcome = (d as { outcome?: string }).outcome;
  if (outcome === "full") return t("That role is already complete, so they were not added.");
  if (outcome === "conflict") return t("They are on another event at that time, so they were not added.");
  if (outcome === "gone") return t("That invitation is no longer open.");
  return null;
}

function Line({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:justify-between sm:gap-4">
      <dt className="shrink-0 text-slate-500">{k}</dt>
      <dd className="sm:text-end">{v}</dd>
    </div>
  );
}

/** Puts a free person on the event by hand, under the same checks as an answer on WhatsApp. */
function AssignForm({ detail, busy, onAssign }: { detail: EventDetail; busy: boolean; onAssign: (staffId: string, role: string) => void }) {
  const t = useT();
  const open = (detail.event.staffing?.roles ?? []).filter((r) => r.accepted < r.count).map((r) => r.role);
  const [role, setRole] = useState(open[0] ?? "");
  const [staffId, setStaffId] = useState("");
  useEffect(() => {
    if (!open.includes(role)) setRole(open[0] ?? "");
  }, [open.join(","), role]);
  if (open.length === 0) return null;
  const people = detail.candidates.filter((c) => c.staff.isActive && c.roles.includes(role) && c.reason !== "on_event");
  const why = (reason?: string) => (reason === "on_leave" ? t("day off") : reason === "busy" ? t("on another event") : "");
  return (
    <div className="rounded-md border border-slate-200 p-3">
      <div className="text-xs font-medium text-slate-600">{t("Put someone on this event yourself")}</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <select aria-label={t("Role")} value={role} onChange={(e) => (setRole(e.target.value), setStaffId(""))} className={`${field} w-auto`}>
          {open.map((r) => (
            <option key={r} value={r}>
              {t(roleLabel(r))}
            </option>
          ))}
        </select>
        <select aria-label={t("Team member")} value={staffId} onChange={(e) => setStaffId(e.target.value)} className={`${field} min-w-0 flex-1`}>
          <option value="">{people.length ? t("Choose a person") : t("Nobody has this role")}</option>
          {people.map((c) => (
            <option key={c.staff.id} value={c.staff.id} disabled={!c.available}>
              {c.staff.name}
              {c.available ? "" : ` (${why(c.reason)})`}
            </option>
          ))}
        </select>
        <button type="button" disabled={busy || !staffId} onClick={() => (onAssign(staffId, role), setStaffId(""))} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50">
          {t("Put on event")}
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-500">{t("They are told on WhatsApp. Someone on a day off or on another event at that time cannot be chosen.")}</p>
    </div>
  );
}

function EditEvent({ event, roles, busy, onSave, onCancel }: { event: EventView; roles: string[]; busy: boolean; onSave: (patch: Parameters<typeof updateEvent>[1]) => void; onCancel: () => void }) {
  const t = useT();
  const [venue, setVenue] = useState(event.venue);
  const [emirate, setEmirate] = useState(event.emirate);
  const [eventType, setEventType] = useState(event.eventType);
  const [guests, setGuests] = useState(event.guests ? String(event.guests) : "");
  const [need, setNeed] = useState<Record<string, string>>(Object.fromEntries(roles.map((r) => [r, String(event.requirements.find((x) => x.role === r)?.count ?? 0)])));

  function submit(e: FormEvent) {
    e.preventDefault();
    const requirements = roles.map((role) => ({ role, count: Math.max(0, Math.min(50, Math.round(Number(need[role]) || 0))) })).filter((r) => r.count > 0);
    const people = Math.round(Number(guests) || 0);
    onSave({ venue: venue.trim(), emirate: emirate.trim(), eventType: eventType.trim(), ...(people > 0 ? { guests: people } : {}), requirements });
  }

  return (
    <form onSubmit={submit} className="mt-2 space-y-3 text-sm">
      <label className="block">
        <span className="text-xs text-slate-500">{t("Venue and area")}</span>
        <input required minLength={3} maxLength={200} value={venue} onChange={(e) => setVenue(e.target.value)} className={field} dir="auto" />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-xs text-slate-500">{t("Emirate")}</span>
          <input required maxLength={60} value={emirate} onChange={(e) => setEmirate(e.target.value)} className={field} dir="auto" />
        </label>
        <label className="block">
          <span className="text-xs text-slate-500">{t("Kind of event")}</span>
          <input required maxLength={60} value={eventType} onChange={(e) => setEventType(e.target.value)} className={field} dir="auto" />
        </label>
      </div>
      <label className="block">
        <span className="text-xs text-slate-500">{t("Guests (optional)")}</span>
        <input type="number" min={1} max={100000} value={guests} onChange={(e) => setGuests(e.target.value)} className={`${field} w-32`} dir="ltr" />
      </label>
      <fieldset>
        <legend className="text-xs text-slate-500">{t("People needed for this event")}</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {roles.map((r) => (
            <label key={r} className="flex items-center gap-1.5">
              <input type="number" min={0} max={50} value={need[r] ?? "0"} onChange={(e) => setNeed({ ...need, [r]: e.target.value })} className={`${field} w-16`} dir="ltr" aria-label={t(roleLabel(r))} />
              <span>{t(roleLabel(r))}</span>
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-slate-500">{t("Raising a number asks the team for the new places. Lowering it takes nobody off.")}</p>
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50">
          {t("Save")}
        </button>
        <button type="button" onClick={onCancel} className={smallBtn}>
          {t("Cancel")}
        </button>
      </div>
    </form>
  );
}

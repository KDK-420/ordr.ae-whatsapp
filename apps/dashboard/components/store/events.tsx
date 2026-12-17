"use client";

import { type FormEvent, useEffect, useMemo, useState } from "react";
import { storeEventDates, storeEventRequest, storeEvents, type StoreEventPackage, type StoreEventRequested, type StoreEvents, storeEventTimes } from "@/lib/suite";
import { useStore } from "./cart";

const EVENT_TYPES = ["Birthday", "Wedding", "Corporate event", "Graduation", "Baby shower", "Other"];
const field = "mt-1 w-full rounded-xl border border-si/20 bg-white px-3.5 py-3 text-sm text-si outline-none focus:border-sp";
const chip = (on: boolean) => `rounded-full border px-4 py-2 text-sm font-medium transition ${on ? "border-sp bg-sp text-white" : "border-si/20 bg-white text-si hover:border-sp"}`;

/** "Sat 19 Dec" from a plain date, with no time zone to shift it. */
const dayLabel = (date: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`));
const duration = (minutes: number) => (minutes % 60 === 0 ? `${minutes / 60} h` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`);

/** The Events tab: pick a package, a free day and time, give the details; the office confirms once the advance payment is in. */
export function StoreEventsPage() {
  const { store } = useStore();
  const [info, setInfo] = useState<StoreEvents | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pkg, setPkg] = useState<StoreEventPackage | null>(null);
  const [dates, setDates] = useState<string[] | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [times, setTimes] = useState<Array<{ startAt: string; label: string }> | null>(null);
  const [startAt, setStartAt] = useState<string | null>(null);
  const [eventType, setEventType] = useState(EVENT_TYPES[0]!);
  const [emirate, setEmirate] = useState("Dubai");
  const [venue, setVenue] = useState("");
  const [guests, setGuests] = useState("");
  const [notes, setNotes] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<StoreEventRequested | null>(null);

  useEffect(() => {
    storeEvents(store.slug)
      .then(setInfo)
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load the packages"));
  }, [store.slug]);

  function choose(p: StoreEventPackage) {
    setPkg(p);
    setDate(null);
    setStartAt(null);
    setTimes(null);
    setDates(null);
    setError(null);
    storeEventDates(store.slug, p.id)
      .then((r) => setDates(r.dates))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load the dates"));
  }

  function pickDate(d: string) {
    if (!pkg) return;
    setDate(d);
    setStartAt(null);
    setTimes(null);
    storeEventTimes(store.slug, pkg.id, d)
      .then((r) => setTimes(r.times))
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load the times"));
  }

  const ready = !!pkg && !!startAt && venue.trim().length >= 3 && name.trim().length >= 2 && phone.replace(/\D/g, "").length >= 8;
  const when = useMemo(() => (date && startAt ? `${dayLabel(date)}, ${times?.find((t) => t.startAt === startAt)?.label ?? ""}` : null), [date, startAt, times]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!pkg || !startAt || busy) return;
    setBusy(true);
    setError(null);
    try {
      const n = Number(guests);
      setDone(await storeEventRequest(store.slug, { packageId: pkg.id, startAt, eventType, emirate, venue: venue.trim(), guests: Number.isInteger(n) && n > 0 ? n : undefined, notes: notes.trim() || undefined, name: name.trim(), phone: phone.trim(), language: store.language === "ar" ? "ar" : "en" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send the request");
      // The time may have been taken while the form was open: show what is free now.
      if (pkg && date) pickDate(date);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16 text-center md:px-6">
        <h1 className="font-display text-3xl font-semibold text-si">Request #{done.number} received</h1>
        <p className="mt-3 text-si/75">
          {pkg?.name} on {when}. We hold the time for you and will message you on WhatsApp to confirm.
        </p>
        <div className="mx-auto mt-6 max-w-sm rounded-2xl border border-si/15 bg-white p-5 text-start text-sm text-si">
          <p className="flex justify-between">
            <span>Package price</span>
            <span className="font-semibold">{done.total}</span>
          </p>
          <p className="mt-2 flex justify-between">
            <span>Advance to confirm</span>
            <span className="font-semibold">{done.deposit}</span>
          </p>
          <p className="mt-3 text-xs text-si/60">Nothing is charged online. Your date is confirmed once the advance is received.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 md:px-6 md:py-14">
      <h1 className="font-display text-3xl font-semibold text-si md:text-4xl">Book us for your event</h1>
      <p className="mt-2 max-w-2xl text-si/70">Pick a package, then a day and time that is free. {info ? `We confirm your date once the ${info.depositPercent}% advance is received.` : ""}</p>
      {error ? (
        <p role="alert" className="mt-5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <section className="mt-8" aria-labelledby="ev-pkg">
        <h2 id="ev-pkg" className="text-sm font-semibold uppercase tracking-wide text-si/60">
          1. Package
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {!info ? <p className="text-sm text-si/60">Loading…</p> : null}
          {info?.packages.map((p) => (
            <button key={p.id} type="button" onClick={() => choose(p)} aria-pressed={pkg?.id === p.id} className={`rounded-2xl border p-4 text-start transition ${pkg?.id === p.id ? "border-sp bg-sp/5 ring-1 ring-sp" : "border-si/15 bg-white hover:border-sp"}`}>
              <span className="block font-semibold text-si">{p.name}</span>
              {p.description ? <span className="mt-1 block text-sm text-si/65">{p.description}</span> : null}
              <span className="mt-3 flex items-baseline justify-between text-sm">
                <span className="font-semibold text-si">{p.total}</span>
                <span className="text-si/55">{p.durationMinutes ? duration(p.durationMinutes) : ""}</span>
              </span>
              <span className="mt-1 block text-xs text-si/55">Advance {p.deposit}</span>
            </button>
          ))}
        </div>
      </section>

      {pkg ? (
        <section className="mt-10" aria-labelledby="ev-date">
          <h2 id="ev-date" className="text-sm font-semibold uppercase tracking-wide text-si/60">
            2. Day
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {dates === null ? <p className="text-sm text-si/60">Looking for free days…</p> : null}
            {dates?.length === 0 ? <p className="text-sm text-si/60">No free days in the next weeks. Message us on WhatsApp and we will find a way.</p> : null}
            {dates?.map((d) => (
              <button key={d} type="button" onClick={() => pickDate(d)} aria-pressed={date === d} className={chip(date === d)}>
                {dayLabel(d)}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {date ? (
        <section className="mt-10" aria-labelledby="ev-time">
          <h2 id="ev-time" className="text-sm font-semibold uppercase tracking-wide text-si/60">
            3. Start time
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {times === null ? <p className="text-sm text-si/60">Loading…</p> : null}
            {times?.length === 0 ? <p className="text-sm text-si/60">Nothing free that day. Pick another day.</p> : null}
            {times?.map((t) => (
              <button key={t.startAt} type="button" onClick={() => setStartAt(t.startAt)} aria-pressed={startAt === t.startAt} className={chip(startAt === t.startAt)}>
                {t.label}
              </button>
            ))}
          </div>
        </section>
      ) : null}

      {startAt && info ? (
        <form onSubmit={submit} className="mt-10 space-y-4" aria-labelledby="ev-details">
          <h2 id="ev-details" className="text-sm font-semibold uppercase tracking-wide text-si/60">
            4. Your event
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-si">
              Kind of event
              <select value={eventType} onChange={(e) => setEventType(e.target.value)} className={field}>
                {EVENT_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-si">
              Number of guests (optional)
              <input value={guests} onChange={(e) => setGuests(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" className={field} />
            </label>
            <label className="block text-sm font-medium text-si">
              Emirate
              <select value={emirate} onChange={(e) => setEmirate(e.target.value)} className={field}>
                {info.emirates.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium text-si">
              Venue and area
              <input required minLength={3} maxLength={200} value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Villa 12, Al Barsha 1" className={field} />
            </label>
            <label className="block text-sm font-medium text-si">
              Your name
              <input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" className={field} />
            </label>
            <label className="block text-sm font-medium text-si">
              WhatsApp number
              <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="050 123 4567" className={field} />
            </label>
          </div>
          <label className="block text-sm font-medium text-si">
            Anything we should know (optional)
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={3} className={field} />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-si/15 bg-white p-4 text-sm text-si">
            <span>
              <span className="font-semibold">{pkg?.name}</span> · {when}
            </span>
            <span>
              {pkg?.total} · advance {pkg?.deposit}
            </span>
          </div>
          <button type="submit" disabled={!ready || busy} className="w-full rounded-full bg-sp px-7 py-3.5 text-sm font-semibold text-white transition disabled:opacity-50 sm:w-auto">
            {busy ? "Sending…" : "Send request"}
          </button>
          <p className="text-xs text-si/55">This sends a request: nothing is charged now.</p>
        </form>
      ) : null}
    </main>
  );
}

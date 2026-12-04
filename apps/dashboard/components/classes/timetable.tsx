"use client";

import { type FormEvent, useState } from "react";
import { createOffering, type Offering, updateOffering } from "@/lib/api";
import { ageLabel, type ClassSchedule, createSchedule, DAY_NAMES, type Timetable, updateSchedule, WEEK_ORDER } from "@/lib/classes";
import { localized, money } from "@/lib/format";
import { Drawer, Empty, errorText, Field, fromMinor, inputCls, primaryBtn, quietBtn, toMinor } from "./ui";

type Editing = { kind: "class"; program: Offering | null } | { kind: "time"; program: Offering; slot: ClassSchedule | null };

/** The weekly timetable: each class with its price, and the days and times it runs. Owners edit; staff read. */
export function TimetableEditor({ timetable, owner, onChanged }: { timetable: Timetable; owner: boolean; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState<Editing | null>(null);
  const coachName = (id?: string) => (id ? localized(timetable.coaches.find((c) => c.id === id)?.name) : "");
  const done = async () => {
    setEditing(null);
    await onChanged();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-2xl text-sm text-slate-600">Each class runs every week at the times below. Customers see these on WhatsApp and book a place in one session at a time.</p>
        {owner ? (
          <button type="button" onClick={() => setEditing({ kind: "class", program: null })} className={primaryBtn}>
            New class
          </button>
        ) : null}
      </div>
      {timetable.programs.length === 0 ? <Empty>No classes yet. {owner ? "Start with New class: its name and the price of one session." : "An owner can add them here."}</Empty> : null}
      {timetable.programs.map((p) => {
        const slots = timetable.schedules.filter((s) => s.offeringId === p.id).sort((a, b) => WEEK_ORDER.indexOf(a.weekday) - WEEK_ORDER.indexOf(b.weekday) || a.startTime.localeCompare(b.startTime));
        return (
          <section key={p.id} className={`rounded-lg border border-slate-200 bg-white shadow-sm ${p.isActive ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <h2 className="font-semibold">
                  {localized(p.name)}
                  {p.isActive ? null : <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">Hidden</span>}
                </h2>
                <p className="text-sm text-slate-500">
                  {money(p.priceMinor, p.currency)} per session{p.description ? ` · ${localized(p.description)}` : ""}
                </p>
              </div>
              {owner ? (
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditing({ kind: "class", program: p })} className={quietBtn}>
                    Edit class
                  </button>
                  <button type="button" onClick={() => setEditing({ kind: "time", program: p, slot: null })} className={quietBtn}>
                    Add a time
                  </button>
                </div>
              ) : null}
            </div>
            {slots.length === 0 ? (
              <p className="px-4 py-4 text-sm text-slate-500">No weekly times yet, so customers cannot book this class.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {slots.map((s) => (
                  <li key={s.id} className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm ${s.isActive ? "" : "text-slate-400"}`}>
                    <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                      <span className="w-24 font-medium">{DAY_NAMES[s.weekday]}</span>
                      <span className="tabular-nums">
                        {s.startTime}, {s.durationMinutes} min
                      </span>
                      <span className="text-slate-500">{[`${s.capacity} places`, ageLabel(s), s.level, coachName(s.resourceId)].filter(Boolean).join(" · ")}</span>
                      {s.isActive ? null : <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">Paused</span>}
                      {s.endsOn ? <span className="text-xs text-slate-400">until {s.endsOn}</span> : null}
                    </div>
                    {owner ? (
                      <button type="button" onClick={() => setEditing({ kind: "time", program: p, slot: s })} className="text-sm text-slate-600 underline-offset-2 hover:underline">
                        Edit
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
      {editing?.kind === "class" ? <ClassForm program={editing.program} currency={timetable.currency} onClose={() => setEditing(null)} onSaved={done} /> : null}
      {editing?.kind === "time" ? <TimeForm program={editing.program} slot={editing.slot} timetable={timetable} onClose={() => setEditing(null)} onSaved={done} /> : null}
    </div>
  );
}

function ClassForm({ program, currency, onClose, onSaved }: { program: Offering | null; currency: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [en, setEn] = useState(program?.name.en ?? "");
  const [ar, setAr] = useState(program?.name.ar ?? "");
  const [about, setAbout] = useState(program?.description?.en ?? "");
  const [aboutAr, setAboutAr] = useState(program?.description?.ar ?? "");
  const [price, setPrice] = useState(program ? fromMinor(program.priceMinor) : "");
  const [duration, setDuration] = useState(String(program?.durationMinutes ?? 60));
  const [isActive, setIsActive] = useState(program?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const name = { en: en.trim(), ...(ar.trim() ? { ar: ar.trim() } : {}) };
    const description = about.trim() || aboutAr.trim() ? { ...(about.trim() ? { en: about.trim() } : {}), ...(aboutAr.trim() ? { ar: aboutAr.trim() } : {}) } : null;
    const fields = { name, description, priceMinor: toMinor(price), durationMinutes: Math.max(10, Number(duration) || 60), isActive };
    try {
      if (program) await updateOffering(program.id, fields);
      else await createOffering({ ...fields, type: "class" });
      await onSaved();
    } catch (err) {
      setError(errorText(err, "Could not save the class"));
      setBusy(false);
    }
  }

  return (
    <Drawer title={program ? "Edit class" : "New class"} subtitle="What customers see when they ask about your classes" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Name">
          <input required minLength={2} maxLength={80} value={en} onChange={(e) => setEn(e.target.value)} placeholder="Kids Foil Beginners" className={inputCls} />
        </Field>
        <Field label="Name in Arabic" hint="Shown to customers who write in Arabic. Leave empty to use the English name.">
          <input dir="rtl" maxLength={80} value={ar} onChange={(e) => setAr(e.target.value)} className={inputCls} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Price of one session (${currency})`} hint="Paid at the academy when there is no pass.">
            <input required type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Usual length (min)" hint="Each weekly time can differ.">
            <input required type="number" min={10} max={480} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label="Short description">
          <textarea rows={2} maxLength={300} value={about} onChange={(e) => setAbout(e.target.value)} placeholder="Footwork, games and first bouts for children new to fencing." className={inputCls} />
        </Field>
        <Field label="Description in Arabic">
          <textarea dir="rtl" rows={2} maxLength={300} value={aboutAr} onChange={(e) => setAboutAr(e.target.value)} className={inputCls} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Customers can see and book this class
        </label>
        {program && !isActive ? <p className="text-xs text-amber-700">A hidden class still runs for the people already booked, and staff can still add people. To stop a class and tell the families, pause its times instead.</p> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={onClose} className={quietBtn}>
            Cancel
          </button>
        </div>
      </form>
    </Drawer>
  );
}

function TimeForm({ program, slot, timetable, onClose, onSaved }: { program: Offering; slot: ClassSchedule | null; timetable: Timetable; onClose: () => void; onSaved: () => Promise<void> }) {
  const [weekday, setWeekday] = useState(String(slot?.weekday ?? 1));
  const [startTime, setStartTime] = useState(slot?.startTime ?? "17:00");
  const [duration, setDuration] = useState(String(slot?.durationMinutes ?? program.durationMinutes ?? 60));
  const [capacity, setCapacity] = useState(String(slot?.capacity ?? 12));
  const [coach, setCoach] = useState(slot?.resourceId ?? "");
  const [minAge, setMinAge] = useState(slot?.minAge !== undefined ? String(slot.minAge) : "");
  const [maxAge, setMaxAge] = useState(slot?.maxAge !== undefined ? String(slot.maxAge) : "");
  const [level, setLevel] = useState(slot?.level ?? "");
  const [endsOn, setEndsOn] = useState(slot?.endsOn ?? "");
  const [isActive, setIsActive] = useState(slot?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Math.round(Number(v))));
    const core = { weekday: Number(weekday), startTime, durationMinutes: Math.max(10, Number(duration) || 60), capacity: Math.max(1, Number(capacity) || 1), isActive };
    try {
      if (slot) {
        // Null clears a detail that was set before.
        await updateSchedule(slot.id, { ...core, resourceId: coach || null, minAge: num(minAge), maxAge: num(maxAge), level: level.trim() || null, endsOn: endsOn || null });
      } else {
        await createSchedule({ ...core, offeringId: program.id, resourceId: coach || undefined, minAge: num(minAge) ?? undefined, maxAge: num(maxAge) ?? undefined, level: level.trim() || undefined, endsOn: endsOn || undefined });
      }
      await onSaved();
    } catch (err) {
      setError(errorText(err, "Could not save this time"));
      setBusy(false);
    }
  }

  return (
    <Drawer title={slot ? "Edit weekly time" : "Add a weekly time"} subtitle={localized(program.name)} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Day">
            <select value={weekday} onChange={(e) => setWeekday(e.target.value)} className={inputCls}>
              {WEEK_ORDER.map((d) => (
                <option key={d} value={d}>
                  {DAY_NAMES[d]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Starts at">
            <input required type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Length (min)">
            <input required type="number" min={10} max={480} step={5} value={duration} onChange={(e) => setDuration(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Places">
            <input required type="number" min={1} max={500} value={capacity} onChange={(e) => setCapacity(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <Field label="Coach" hint="While the class runs, this coach is not offered for private lessons.">
          <select value={coach} onChange={(e) => setCoach(e.target.value)} className={inputCls}>
            <option value="">No coach set</option>
            {timetable.coaches
              .filter((c) => c.isActive || c.id === coach)
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {localized(c.name)}
                </option>
              ))}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Youngest age">
            <input type="number" min={0} max={120} value={minAge} onChange={(e) => setMinAge(e.target.value)} placeholder="Any" className={inputCls} />
          </Field>
          <Field label="Oldest age">
            <input type="number" min={0} max={120} value={maxAge} onChange={(e) => setMaxAge(e.target.value)} placeholder="Any" className={inputCls} />
          </Field>
          <Field label="Level">
            <input maxLength={60} value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Beginner" className={inputCls} />
          </Field>
        </div>
        <p className="-mt-2 text-xs text-slate-500">Customers booking on WhatsApp are held to the age group. Staff can add anyone.</p>
        <Field label="Last date" hint="Leave empty for a class that runs every week with no end.">
          <input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} className={inputCls} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          Running: customers can book this time
        </label>
        {slot && !isActive ? <p className="text-xs text-amber-700">Pausing hides the coming sessions. Anyone already booked or waiting is told on WhatsApp that their session is cancelled, and gets the session back on their pass.</p> : null}
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={onClose} className={quietBtn}>
            Cancel
          </button>
        </div>
      </form>
    </Drawer>
  );
}

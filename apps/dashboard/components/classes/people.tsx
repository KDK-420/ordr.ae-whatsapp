"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { addParticipant, cancelPass, issuePass, listParticipants, type ParticipantView, passLabel, type Timetable, updateParticipant } from "@/lib/classes";
import { localized, money } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { MoneyPanel } from "../money-panel";
import { Drawer, Empty, errorText, Field, inputCls, primaryBtn, quietBtn } from "./ui";

/** Everyone who takes classes, with the parent to message and what is left on their passes. */
export function People({ timetable, owner }: { timetable: Timetable; owner: boolean }) {
  const t = useT();
  const [people, setPeople] = useState<ParticipantView[] | null>(null);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setPeople((await listParticipants()).participants);
      setError(null);
    } catch (err) {
      setError(errorText(err, t("Could not load the participants")));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return (people ?? []).filter((p) => !q || p.name.toLowerCase().includes(q) || (p.customer?.name ?? "").toLowerCase().includes(q) || (digits.length >= 3 && (p.customer?.phone ?? "").includes(digits)));
  }, [people, query]);
  const year = new Date().getFullYear();
  const current = openId ? (people?.find((p) => p.id === openId) ?? null) : null;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("Search by name or phone")} aria-label={t("Search participants")} className={`${inputCls} max-w-xs`} />
        <button type="button" onClick={() => setAdding(true)} className={primaryBtn}>
          {t("Add a participant")}
        </button>
      </div>
      {error ? <p className="mb-3 text-sm text-red-600">{error}</p> : null}
      {people === null ? (
        error ? null : (
          <p className="text-sm text-slate-500">{t("Loading…")}</p>
        )
      ) : people.length === 0 ? (
        <Empty>{t("Nobody yet. Participants appear here when a parent books on WhatsApp, or add someone who signed up in person.")}</Empty>
      ) : shown.length === 0 ? (
        <Empty>{t("Nobody matches “{query}”.", { query })}</Empty>
      ) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          {shown.map((p) => {
            const live = p.passes.filter((x) => x.usable);
            return (
              <li key={p.id}>
                <button type="button" onClick={() => setOpenId(p.id)} className={`flex w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-start text-sm hover:bg-slate-50 ${p.isActive ? "" : "opacity-50"}`}>
                  <span className="min-w-0">
                    <span className="font-medium">{p.name}</span>
                    {p.birthYear ? <span className="ms-2 text-slate-500">{t("age {n}", { n: year - p.birthYear })}</span> : null}
                    {p.level ? <span className="ms-2 text-slate-500">{p.level}</span> : null}
                    {p.isActive ? null : <span className="ms-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">{t("Archived")}</span>}
                    <span className="block truncate text-xs text-slate-500">{[p.customer?.name, p.customer?.phone ? `+${p.customer.phone}` : null].filter(Boolean).join(" · ") || t("No contact on file")}</span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    {live.length === 0 ? <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs text-amber-800">{t("No pass")}</span> : null}
                    {live.map((x) => (
                      <span key={x.id} className="rounded-full bg-green-50 px-2.5 py-1 text-xs text-green-800">
                        {x.name}: {passLabel(x, t)}
                      </span>
                    ))}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {adding ? (
        <AddForm
          onClose={() => setAdding(false)}
          onSaved={async () => {
            setAdding(false);
            await load();
          }}
        />
      ) : null}
      {current ? <Person person={current} timetable={timetable} owner={owner} onClose={() => setOpenId(null)} onChanged={load} /> : null}
    </div>
  );
}

function AddForm({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [phone, setPhone] = useState("");
  const [parentName, setParentName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await addParticipant({ name: name.trim(), phone: phone.trim(), parentName: parentName.trim() || undefined, birthYear: birthYear ? Number(birthYear) : undefined });
      await onSaved();
    } catch (err) {
      setError(errorText(err, t("Could not add the participant")));
      setBusy(false);
    }
  }

  return (
    <Drawer title={t("Add a participant")} subtitle={t("For someone who signed up in person")} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t("Participant's name")}>
          <input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
        </Field>
        <Field label={t("Year of birth")} hint={t("Used to check the age group of a class.")}>
          <input type="number" min={1920} max={new Date().getFullYear()} value={birthYear} onChange={(e) => setBirthYear(e.target.value)} placeholder="2016" className={inputCls} />
        </Field>
        <Field label={t("Parent's or own WhatsApp number")} hint={t("Reminders and changes go to this number. A parent with two children uses the same number for both.")}>
          <input required type="tel" minLength={8} maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+971 50 123 4567" className={inputCls} />
        </Field>
        <Field label={t("Parent's name")}>
          <input maxLength={80} value={parentName} onChange={(e) => setParentName(e.target.value)} className={inputCls} />
        </Field>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? t("Saving…") : t("Add")}
          </button>
          <button type="button" onClick={onClose} className={quietBtn}>
            {t("Cancel")}
          </button>
        </div>
      </form>
    </Drawer>
  );
}

function Person({ person, timetable, owner, onClose, onChanged }: { person: ParticipantView; timetable: Timetable; owner: boolean; onClose: () => void; onChanged: () => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState(person.name);
  const [birthYear, setBirthYear] = useState(person.birthYear ? String(person.birthYear) : "");
  const [level, setLevel] = useState(person.level ?? "");
  const [notes, setNotes] = useState(person.notes ?? "");
  const plans = timetable.plans.filter((p) => p.isActive);
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function run(key: string, action: () => Promise<unknown>, failed: string) {
    setBusy(key);
    setSaved(false);
    try {
      await action();
      await onChanged();
      setError(null);
      if (key === "save") setSaved(true);
    } catch (err) {
      setError(errorText(err, failed));
    } finally {
      setBusy(null);
    }
  }

  const plan = plans.find((p) => p.id === planId);
  return (
    <Drawer title={person.name} subtitle={[person.customer?.name, person.customer?.phone ? `+${person.customer.phone}` : null].filter(Boolean).join(" · ") || undefined} onClose={onClose}>
      <div className="space-y-6">
        {error ? <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
        <section>
          <h3 className="mb-2 text-sm font-semibold">{t("Passes")}</h3>
          {person.passes.length === 0 ? <p className="mb-3 text-sm text-slate-500">{t("No pass yet. Without one, each session is paid at the academy.")}</p> : null}
          <ul className="mb-3 space-y-2 empty:hidden">
            {person.passes.map((x) => (
              <li key={x.id} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 text-sm ${x.usable ? "border-green-200 bg-green-50" : "border-slate-200 bg-slate-50 text-slate-500"}`}>
                <span>
                  <span className="font-medium">{x.name}</span>
                  <span className="block text-xs">
                    {x.status === "cancelled" ? t("Cancelled") : passLabel(x, t)}
                    {x.usable || x.status === "cancelled" ? "" : ` ${t("(used up or expired)")}`} · {t("sold for {amount}", { amount: money(x.pricePaidMinor, timetable.currency) })}
                  </span>
                </span>
                {owner && x.status === "active" ? (
                  <button type="button" disabled={busy !== null} onClick={() => window.confirm(t("Cancel the pass “{name}”? Sessions already booked stay booked.", { name: x.name })) && run(x.id, () => cancelPass(x.id), t("Could not cancel the pass"))} className="shrink-0 text-xs text-slate-600 underline-offset-2 hover:text-red-700 hover:underline">
                    {t("Cancel pass")}
                  </button>
                ) : null}
                {x.status === "active" && x.pricePaidMinor > 0 ? (
                  <div className="w-full border-t border-slate-200 pt-2 text-slate-900">
                    <MoneyPanel target="passes" id={x.id} currency={timetable.currency} timezone={timetable.timezone} compact />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {plans.length === 0 ? (
            <p className="text-sm text-slate-500">{t("Set up what you sell under Passes and rules, then record a sale here.")}</p>
          ) : (
            <div className="rounded-lg border border-slate-200 p-3">
              <p className="mb-2 text-sm font-medium">{t("Record a pass sale")}</p>
              <div className="flex gap-2">
                <select value={planId} onChange={(e) => setPlanId(e.target.value)} className={inputCls} aria-label={t("Pass")}>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {localized(p.name)} ({money(p.priceMinor, timetable.currency)})
                    </option>
                  ))}
                </select>
                <button type="button" disabled={!planId || busy !== null} onClick={() => run("sell", () => issuePass({ participantId: person.id, planId }), t("Could not add the pass"))} className={`${primaryBtn} shrink-0`}>
                  {t("Add pass")}
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                {plan ? `${t("{pack}, valid {days} days from today.", { pack: plan.sessions === null ? t("Unlimited sessions") : t("{n} sessions", { n: plan.sessions }), days: plan.validDays })} ` : ""}{t("Adding the pass records the sale. Then record how it was paid on the pass above.")}
              </p>
            </div>
          )}
        </section>

        <section>
          <h3 className="mb-2 text-sm font-semibold">{t("Details")}</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void run("save", () => updateParticipant(person.id, { name: name.trim(), birthYear: birthYear ? Number(birthYear) : undefined, level: level.trim(), notes: notes.trim() }), t("Could not save"));
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("Name")}>
                <input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
              </Field>
              <Field label={t("Year of birth")}>
                <input type="number" min={1920} max={new Date().getFullYear()} value={birthYear} onChange={(e) => setBirthYear(e.target.value)} className={inputCls} />
              </Field>
            </div>
            <Field label={t("Level")}>
              <input maxLength={60} value={level} onChange={(e) => setLevel(e.target.value)} placeholder={t("Beginner")} className={inputCls} />
            </Field>
            <Field label={t("Notes for coaches")} hint={t("Only staff see this.")}>
              <textarea rows={2} maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
            </Field>
            <div className="flex flex-wrap items-center gap-2">
              <button type="submit" disabled={busy !== null} className={primaryBtn}>
                {busy === "save" ? t("Saving…") : t("Save")}
              </button>
              <button type="button" disabled={busy !== null} onClick={() => run("archive", () => updateParticipant(person.id, { isActive: !person.isActive }), t("Could not update"))} className={quietBtn}>
                {person.isActive ? t("Archive") : t("Bring back")}
              </button>
              {saved ? <span className="text-sm text-green-700">{t("Saved")}</span> : null}
            </div>
          </form>
        </section>
      </div>
    </Drawer>
  );
}

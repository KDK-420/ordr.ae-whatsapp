"use client";

import { type FormEvent, useState } from "react";
import { type ClassPlan, createPlan, type Timetable, updatePlan, updatePolicy } from "@/lib/classes";
import { localized, money } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { Drawer, Empty, errorText, Field, fromMinor, inputCls, primaryBtn, quietBtn, toMinor } from "./ui";

/** What the academy sells (session packs, monthly passes) and the booking rules customers are held to. */
export function Plans({ timetable, owner, onChanged }: { timetable: Timetable; owner: boolean; onChanged: () => Promise<void> }) {
  const t = useT();
  const [editing, setEditing] = useState<ClassPlan | "new" | null>(null);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-semibold">{t("Passes you sell")}</h2>
          {owner ? (
            <button type="button" onClick={() => setEditing("new")} className={primaryBtn}>
              {t("New pass")}
            </button>
          ) : null}
        </div>
        {timetable.plans.length === 0 ? <Empty>{t("No passes yet. Add a pack of sessions or a monthly pass, then record each sale on the participant.")}</Empty> : null}
        <ul className="space-y-2">
          {timetable.plans.map((p) => (
            <li key={p.id} className={`flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm ${p.isActive ? "" : "opacity-60"}`}>
              <span>
                <span className="font-medium">{localized(p.name)}</span>
                {p.isActive ? null : <span className="ms-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">{t("Not on sale")}</span>}
                <span className="block text-slate-500">
                  {money(p.priceMinor, timetable.currency)} · {p.sessions === null ? t("unlimited sessions") : t("{n} sessions", { n: p.sessions })} · {t("valid {n} days", { n: p.validDays })}
                </span>
              </span>
              {owner ? (
                <button type="button" onClick={() => setEditing(p)} className="text-sm text-slate-600 underline-offset-2 hover:underline">
                  {t("Edit")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-slate-500">{t("Payment is taken by you, as today. The assistant tells customers these prices and passes a request to buy to your team.")}</p>
      </section>
      <Rules timetable={timetable} owner={owner} onChanged={onChanged} />
      {editing ? (
        <PlanForm
          plan={editing === "new" ? null : editing}
          currency={timetable.currency}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await onChanged();
          }}
        />
      ) : null}
    </div>
  );
}

function Rules({ timetable, owner, onChanged }: { timetable: Timetable; owner: boolean; onChanged: () => Promise<void> }) {
  const t = useT();
  const policy = timetable.policy;
  const [requirePass, setRequirePass] = useState(policy.requirePass);
  const [waitlist, setWaitlist] = useState(policy.waitlist);
  const [cutoffHours, setCutoffHours] = useState(String(policy.cancelCutoffMinutes / 60));
  const [ahead, setAhead] = useState(String(policy.bookAheadDays));
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await updatePolicy({ requirePass, waitlist, cancelCutoffMinutes: Math.max(0, Math.round((Number(cutoffHours) || 0) * 60)), bookAheadDays: Math.min(90, Math.max(1, Number(ahead) || 14)) });
      await onChanged();
      setState({ ok: true, text: t("Saved") });
    } catch (err) {
      setState({ ok: false, text: errorText(err, t("Could not save the rules")) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <h2 className="mb-3 font-semibold">{t("Booking rules")}</h2>
      <form onSubmit={submit} className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <fieldset disabled={!owner} className="space-y-4">
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={requirePass} onChange={(e) => setRequirePass(e.target.checked)} className="mt-0.5" />
            <span>
              <span className="font-medium">{t("A pass is needed to book")}</span>
              <span className="block text-xs text-slate-500">{t("Off: anyone can book and pays for the session at the academy when they have no pass.")}</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={waitlist} onChange={(e) => setWaitlist(e.target.checked)} className="mt-0.5" />
            <span>
              <span className="font-medium">{t("Waiting list on full classes")}</span>
              <span className="block text-xs text-slate-500">{t("When a place frees, the first person waiting gets it and a WhatsApp message.")}</span>
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("Free cancellation until")} hint={t("Hours before the class. Later than this, the session is not returned to the pass.")}>
              <input type="number" min={0} max={168} step="0.5" value={cutoffHours} onChange={(e) => setCutoffHours(e.target.value)} className={inputCls} />
            </Field>
            <Field label={t("Booking opens")} hint={t("Days before a class that customers can book it.")}>
              <input type="number" min={1} max={90} value={ahead} onChange={(e) => setAhead(e.target.value)} className={inputCls} />
            </Field>
          </div>
        </fieldset>
        <p className="text-xs text-slate-500">{t("Reminders go out {when} before each class.", { when: policy.reminderMinutes.map((m) => (m % 1440 === 0 ? t(m === 1440 ? "{n} day" : "{n} days", { n: m / 1440 }) : t("{n} hours", { n: m / 60 }))).join(t(" and ")) })}</p>
        {owner ? (
          <div className="flex items-center gap-3">
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy ? t("Saving…") : t("Save rules")}
            </button>
            {state ? <span className={`text-sm ${state.ok ? "text-green-700" : "text-red-600"}`}>{state.text}</span> : null}
          </div>
        ) : (
          <p className="text-xs text-slate-500">{t("Only an owner can change the rules.")}</p>
        )}
      </form>
    </section>
  );
}

function PlanForm({ plan, currency, onClose, onSaved }: { plan: ClassPlan | null; currency: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const t = useT();
  const [en, setEn] = useState(plan?.name.en ?? "");
  const [ar, setAr] = useState(plan?.name.ar ?? "");
  const [unlimited, setUnlimited] = useState(plan ? plan.sessions === null : false);
  const [sessions, setSessions] = useState(String(plan?.sessions ?? 10));
  const [validDays, setValidDays] = useState(String(plan?.validDays ?? 90));
  const [price, setPrice] = useState(plan ? fromMinor(plan.priceMinor) : "");
  const [isActive, setIsActive] = useState(plan?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const input = { name: { en: en.trim(), ...(ar.trim() ? { ar: ar.trim() } : {}) }, sessions: unlimited ? null : Math.max(1, Number(sessions) || 1), validDays: Math.max(1, Number(validDays) || 30), priceMinor: toMinor(price), isActive };
    try {
      if (plan) await updatePlan(plan.id, input);
      else await createPlan(input);
      await onSaved();
    } catch (err) {
      setError(errorText(err, t("Could not save the pass")));
      setBusy(false);
    }
  }

  return (
    <Drawer title={plan ? t("Edit pass") : t("New pass")} subtitle={t("Changes apply to passes sold from now on")} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t("Name")}>
          <input required minLength={2} maxLength={80} value={en} onChange={(e) => setEn(e.target.value)} placeholder={t("10 sessions")} className={inputCls} />
        </Field>
        <Field label={t("Name in Arabic")}>
          <input dir="rtl" maxLength={80} value={ar} onChange={(e) => setAr(e.target.value)} className={inputCls} />
        </Field>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} />
          {t("Unlimited sessions while it is valid")}
        </label>
        <div className="grid grid-cols-3 gap-3">
          {unlimited ? null : (
            <Field label={t("Sessions")}>
              <input required type="number" min={1} max={1000} value={sessions} onChange={(e) => setSessions(e.target.value)} className={inputCls} />
            </Field>
          )}
          <Field label={t("Valid for (days)")}>
            <input required type="number" min={1} max={730} value={validDays} onChange={(e) => setValidDays(e.target.value)} className={inputCls} />
          </Field>
          <Field label={t("Price ({currency})", { currency })}>
            <input required type="number" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          {t("On sale")}
        </label>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className={primaryBtn}>
            {busy ? t("Saving…") : t("Save")}
          </button>
          <button type="button" onClick={onClose} className={quietBtn}>
            {t("Cancel")}
          </button>
        </div>
      </form>
    </Drawer>
  );
}

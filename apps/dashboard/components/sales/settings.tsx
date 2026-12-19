"use client";

import { type FormEvent, type ReactNode, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { fromMinor, type SalesMe, salesMe, type SalesSettings, saveSalesSettings, toMinor } from "@/lib/sales";
import { field, ghostBtn, Label, primaryBtn } from "./ui";

const card = "rounded-xl border border-slate-200 bg-white p-5 shadow-sm";
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** A whole number between two limits, read from a number box; anything else becomes the lower limit. */
const whole = (value: string, min: number, max: number): number => Math.min(max, Math.max(min, Math.round(Number(value)) || min));
const hourLabel = (h: number): string => `${String(h).padStart(2, "0")}:00`;

function Section({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <section className={card}>
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 max-w-2xl text-sm text-slate-600">{body}</p>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function Tick({ checked, onChange, title, body, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: string; body?: string; disabled?: boolean }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input type="checkbox" className="mt-1" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-medium text-slate-900">{title}</span>
        {body && <span className="block text-xs text-slate-600">{body}</span>}
      </span>
    </label>
  );
}

/** A short list of labels (stages, reasons, sources): reorder, remove, add. */
function Labels({ values, onChange, max, min = 0, addLabel }: { values: string[]; onChange: (v: string[]) => void; max: number; min?: number; addLabel: string }) {
  const t = useT();
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim().slice(0, 40);
    if (v && !values.some((x) => x.toLowerCase() === v.toLowerCase()) && values.length < max) onChange([...values, v]);
    setDraft("");
  };
  const move = (i: number, by: number) => {
    const next = [...values];
    const item = next.splice(i, 1)[0];
    if (item !== undefined) next.splice(i + by, 0, item);
    onChange(next);
  };
  return (
    <div>
      <ul className="flex flex-wrap gap-2">
        {values.map((v, i) => (
          <li key={v} className="flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 ps-3 pe-1 text-sm">
            <span>{v}</span>
            <button type="button" className="rounded px-1 text-slate-500 hover:text-slate-900 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("Move {name} earlier", { name: v })}>‹</button>
            <button type="button" className="rounded px-1 text-slate-500 hover:text-slate-900 disabled:opacity-30" disabled={i === values.length - 1} onClick={() => move(i, 1)} aria-label={t("Move {name} later", { name: v })}>›</button>
            <button type="button" className="rounded px-1 text-slate-500 hover:text-red-700 disabled:opacity-30" disabled={values.length <= min} onClick={() => onChange(values.filter((x) => x !== v))} aria-label={t("Remove {name}", { name: v })}>×</button>
          </li>
        ))}
      </ul>
      {values.length < max && (
        <div className="mt-2 flex max-w-sm gap-2">
          <input className={field} value={draft} maxLength={40} placeholder={addLabel} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          <button type="button" className={ghostBtn} onClick={add}>{t("Add")}</button>
        </div>
      )}
    </div>
  );
}

/**
 * The company's sales rules: when a quotation needs a manager, who a customer belongs to,
 * the pipeline, what a quotation says, and when the desk sends its reminders.
 */
export function SalesSettingsForm() {
  const t = useT();
  const [me, setMe] = useState<SalesMe | null>(null);
  const [s, setS] = useState<SalesSettings | null>(null);
  const [limitOn, setLimitOn] = useState(true);
  const [totalOn, setTotalOn] = useState(false);
  const [total, setTotal] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const take = (settings: SalesSettings) => {
    setS(settings);
    setLimitOn(settings.approvals.discountAbovePercent !== null);
    setTotalOn(settings.approvals.totalAboveMinor !== null);
    setTotal(settings.approvals.totalAboveMinor !== null ? fromMinor(settings.approvals.totalAboveMinor) : "");
  };
  useEffect(() => {
    salesMe()
      .then((m) => {
        setMe(m);
        take(m.settings);
      })
      .catch((err) => setMessage({ ok: false, text: err instanceof Error ? err.message : t("Could not load settings") }));
  }, [t]);

  if (!s || !me) return message ? <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{message.text}</p> : <p className="text-sm text-slate-500">{t("Loading…")}</p>;

  const a = s.approvals;
  const q = s.quotation;
  const setA = (patch: Partial<SalesSettings["approvals"]>) => setS({ ...s, approvals: { ...a, ...patch } });
  const setQ = (patch: Partial<SalesSettings["quotation"]>) => setS({ ...s, quotation: { ...q, ...patch } });
  const canEdit = me.can.manage;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!s) return;
    setBusy(true);
    setMessage(null);
    try {
      const saved = await saveSalesSettings({
        ...s,
        approvals: { ...s.approvals, discountAbovePercent: limitOn ? s.approvals.discountAbovePercent ?? 5 : null, totalAboveMinor: totalOn && total.trim() ? toMinor(total) : null },
      });
      take(saved);
      setMessage({ ok: true, text: t("Saved. New quotations follow these rules; ones already waiting keep the reasons they were sent with.") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError && err.status === 403 ? t("Only the owner or a sales manager can change these settings.") : err instanceof Error ? err.message : t("Could not save") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="max-w-4xl space-y-5" onSubmit={save}>
      <div>
        <h1 className="text-xl font-semibold">{t("Sales rules")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">{t("How your sales desk works: approvals, who a customer belongs to, the pipeline, quotations and reminders.")}</p>
      </div>
      {!canEdit && <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{t("Only the owner or a sales manager can change these settings.")}</p>}
      <fieldset disabled={!canEdit} className="space-y-5">
        <Section title={t("Approvals")} body={t("A quotation that goes beyond these limits waits for a manager. The manager gets it on WhatsApp with Approve and Reject buttons, and can also decide on the Quotations page.")}>
          <Tick checked={a.enabled} onChange={(v) => setA({ enabled: v })} title={t("Quotations can need approval")} body={t("Switched off, every quotation can be sent without a manager.")} />
          <div className={`space-y-4 border-s-2 border-slate-100 ps-4 ${a.enabled ? "" : "pointer-events-none opacity-50"}`}>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Ask a manager when")}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Tick checked={limitOn} onChange={setLimitOn} title={t("A discount is above")} />
              <span className="flex items-center gap-2">
                <input type="number" min={0} max={100} step={0.5} dir="ltr" className={`${field} w-24`} disabled={!limitOn} value={a.discountAbovePercent ?? 5} onChange={(e) => setA({ discountAbovePercent: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} aria-label={t("Discount limit (%)")} />
                <span className="text-sm text-slate-600">%</span>
              </span>
            </div>
            <p className="-mt-2 text-xs text-slate-500">{t("This is the company limit. A person can have their own limit on the Sales team page.")}</p>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <Tick checked={totalOn} onChange={setTotalOn} title={t("The total is above")} />
              <span className="flex items-center gap-2">
                <input inputMode="decimal" dir="ltr" className={`${field} w-36`} disabled={!totalOn} value={total} onChange={(e) => setTotal(e.target.value)} aria-label={t("Total limit")} />
                <span className="text-sm text-slate-600">{me.currency}</span>
              </span>
            </div>
            <Tick checked={a.belowMinimumPrice} onChange={(v) => setA({ belowMinimumPrice: v })} title={t("A price is below the product's lowest price")} body={t("The lowest price of each product is set in the price list.")} />
            <Tick checked={a.changedTerms} onChange={(v) => setA({ changedTerms: v })} title={t("The payment or delivery terms are changed")} body={t("Compared with the standard terms below.")} />

            <p className="pt-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Who approves")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {(["managers", "managers_and_owner"] as const).map((v) => (
                <label key={v} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 ${a.approvers === v ? "border-brand bg-brand/5" : "border-slate-200"}`}>
                  <input type="radio" name="approvers" className="mt-1" checked={a.approvers === v} onChange={() => setA({ approvers: v })} />
                  <span>
                    <span className="block text-sm font-semibold">{t(v === "managers" ? "Sales managers only" : "Sales managers and the owner")}</span>
                    <span className="block text-xs text-slate-600">{t(v === "managers" ? "One approval from any sales manager is enough." : "One approval from a sales manager or from the owner is enough.")}</span>
                  </span>
                </label>
              ))}
            </div>
            <Tick checked={a.allowSelfApproval} onChange={(v) => setA({ allowSelfApproval: v })} title={t("A manager may approve their own quotation")} body={t("Switched off, a quotation is always approved by someone other than the person who prepared it. If no other manager can, it goes to the owner.")} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Label text={t("Remind the manager after (working hours)")}>
                <input type="number" min={1} max={72} dir="ltr" className={field} value={a.reminderHours} onChange={(e) => setA({ reminderHours: whole(e.target.value, 1, 72) })} />
              </Label>
              <Label text={t("Ask the other managers after (working hours)")} hint={t("The stand-in and the other managers are asked, and the person who prepared it is told.")}>
                <input type="number" min={1} max={240} dir="ltr" className={field} value={a.escalateHours} onChange={(e) => setA({ escalateHours: whole(e.target.value, 1, 240) })} />
              </Label>
            </div>
          </div>
        </Section>

        <Section title={t("Whose customer is it")} body={t("What happens when a second person brings a customer that is already in the book.")}>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["first_owner", "shared"] as const).map((v) => (
              <label key={v} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 ${s.leadRule === v ? "border-brand bg-brand/5" : "border-slate-200"}`}>
                <input type="radio" name="leadRule" className="mt-1" checked={s.leadRule === v} onChange={() => setS({ ...s, leadRule: v })} />
                <span>
                  <span className="block text-sm font-semibold">{t(v === "first_owner" ? "The first person keeps it" : "Shared")}</span>
                  <span className="block text-xs text-slate-600">{t(v === "first_owner" ? "The desk tells the second person who already has this customer. A manager can move it." : "Anyone on the team can add enquiries to any customer.")}</span>
                </span>
              </label>
            ))}
          </div>
          {s.leadRule === "first_owner" && (
            <div className="max-w-sm">
              <Label text={t("Free to take after (quiet days)")} hint={t("After this many days with no activity, another person may take the customer. 0 means never.")}>
                <input type="number" min={0} max={730} dir="ltr" className={field} value={s.leadProtectionDays} onChange={(e) => setS({ ...s, leadProtectionDays: whole(e.target.value, 0, 730) })} />
              </Label>
            </div>
          )}
        </Section>

        <Section title={t("Pipeline")} body={t("The steps an open enquiry moves through, in order. Won and Lost are always there.")}>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">{t("Stages")}</p>
            <Labels values={s.stages} min={1} max={8} addLabel={t("New stage")} onChange={(stages) => setS({ ...s, stages })} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">{t("Reasons an enquiry is lost")}</p>
            <Labels values={s.lostReasons} max={12} addLabel={t("New reason")} onChange={(lostReasons) => setS({ ...s, lostReasons })} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">{t("Where enquiries come from")}</p>
            <Labels values={s.sources} max={12} addLabel={t("New source")} onChange={(sources) => setS({ ...s, sources })} />
          </div>
          <div className="max-w-sm">
            <Label text={t("Follow up a new enquiry after (days)")} hint={t("Used when nobody sets a follow-up date.")}>
              <input type="number" min={1} max={60} dir="ltr" className={field} value={s.followUpDays} onChange={(e) => setS({ ...s, followUpDays: whole(e.target.value, 1, 60) })} />
            </Label>
          </div>
        </Section>

        <Section title={t("Quotations")} body={t("What every quotation starts with. A change to the terms on one quotation can need approval.")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Label text={t("Number prefix")} hint={t("Letters and digits, up to 6. Quotations are numbered {example}.", { example: `${q.prefix || "QT"}-2026-0001` })}>
              <input className={field} dir="ltr" maxLength={6} pattern="[A-Za-z0-9]{1,6}" required value={q.prefix} onChange={(e) => setQ({ prefix: e.target.value })} />
            </Label>
            <Label text={t("Valid for (days)")}>
              <input type="number" min={1} max={365} dir="ltr" className={field} value={q.validityDays} onChange={(e) => setQ({ validityDays: whole(e.target.value, 1, 365) })} />
            </Label>
          </div>
          <Label text={t("Standard payment terms")}>
            <input className={field} maxLength={300} value={q.paymentTerms} onChange={(e) => setQ({ paymentTerms: e.target.value })} />
          </Label>
          <Label text={t("Standard delivery terms")}>
            <input className={field} maxLength={300} value={q.deliveryTerms} onChange={(e) => setQ({ deliveryTerms: e.target.value })} />
          </Label>
          <Label text={t("Notes at the foot of every quotation")}>
            <textarea className={field} rows={3} maxLength={1000} value={q.notes} onChange={(e) => setQ({ notes: e.target.value })} />
          </Label>
          <div className="grid gap-4 sm:grid-cols-3">
            <Label text={t("Tax registration number (TRN)")}>
              <input className={field} dir="ltr" maxLength={30} value={q.trn} onChange={(e) => setQ({ trn: e.target.value })} />
            </Label>
            <Label text={t("Email on the quotation")}>
              <input className={field} dir="ltr" maxLength={120} value={q.email} onChange={(e) => setQ({ email: e.target.value })} />
            </Label>
            <Label text={t("Website on the quotation")}>
              <input className={field} dir="ltr" maxLength={120} value={q.website} onChange={(e) => setQ({ website: e.target.value })} />
            </Label>
          </div>
        </Section>

        <Section title={t("Reminders and working hours")} body={t("The desk sends reminders on WhatsApp only on working days, inside working hours ({zone}).", { zone: me.timeZone })}>
          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">{t("Working days")}</p>
            <div className="flex flex-wrap gap-2">
              {DAYS.map((d, i) => {
                const on = s.workingDays.includes(i);
                return (
                  <button key={d} type="button" aria-pressed={on} onClick={() => { const next = on ? s.workingDays.filter((x) => x !== i) : [...s.workingDays, i].sort(); if (next.length) setS({ ...s, workingDays: next }); }} className={`rounded-full border px-3 py-1 text-sm ${on ? "border-brand bg-brand/10 font-semibold text-brand" : "border-slate-300 text-slate-600"}`}>
                    {t(d)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-4">
            <Label text={t("Day starts")}>
              <select className={field} dir="ltr" value={s.workingHours.start} onChange={(e) => { const start = Number(e.target.value); setS({ ...s, workingHours: { start, end: Math.max(s.workingHours.end, start + 1) } }); }}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </select>
            </Label>
            <Label text={t("Day ends")}>
              <select className={field} dir="ltr" value={s.workingHours.end} onChange={(e) => setS({ ...s, workingHours: { ...s.workingHours, end: Number(e.target.value) } })}>
                {Array.from({ length: 24 }, (_, i) => i + 1).filter((h) => h > s.workingHours.start).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </select>
            </Label>
            <Label text={t("Morning list at")} hint={t("Each agent's follow-ups for the day.")}>
              <select className={field} dir="ltr" value={s.digestHour} onChange={(e) => setS({ ...s, digestHour: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </select>
            </Label>
            <Label text={t("Managers' summary at")} hint={t("The day's enquiries, quotations and approvals.")}>
              <select className={field} dir="ltr" value={s.summaryHour} onChange={(e) => setS({ ...s, summaryHour: Number(e.target.value) })}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
              </select>
            </Label>
          </div>
        </Section>
      </fieldset>

      {canEdit && (
        <div className="sticky bottom-0 -mx-1 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-slate-50/95 px-1 py-3 backdrop-blur">
          <button type="submit" className={primaryBtn} disabled={busy}>{busy ? t("Saving…") : t("Save")}</button>
          {message && <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-emerald-700" : "text-red-700"}`}>{message.text}</p>}
        </div>
      )}
    </form>
  );
}

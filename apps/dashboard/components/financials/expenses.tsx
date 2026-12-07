"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { formatLocale, money } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { addExpense, deleteExpense, type Expense, fromMinor, listExpenses, toMinor, updateExpense } from "@/lib/money";

/** Suggestions only: any category can be typed. */
const CATEGORIES = ["Rent", "Salaries", "Supplies", "Utilities", "Marketing", "Equipment", "Maintenance", "Fees and licences", "Other"];
const field = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none";
const dayText = (date: string): string => new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

interface Draft {
  id?: string;
  date: string;
  category: string;
  amount: string;
  vat: string;
  vendor: string;
  note: string;
}

/** What the business spent in the period, entered by the owner so the report can show a profit. */
export function Expenses({ from, to, currency, today, onChanged }: { from: string; to: string; currency: string; today: string; onChanged: () => void }) {
  const t = useT();
  const blank = useCallback((): Draft => ({ date: today >= from && today <= to ? today : to, category: "", amount: "", vat: "", vendor: "", note: "" }), [today, from, to]);
  const [rows, setRows] = useState<Expense[] | null>(null);
  const [draft, setDraft] = useState<Draft>(blank);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setRows(await listExpenses(from, to));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the expenses"));
    }
  }, [from, to, t]);
  useEffect(() => {
    void load();
    setDraft(blank());
  }, [load, blank]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const amountMinor = toMinor(draft.amount);
    const vatMinor = draft.vat.trim() ? toMinor(draft.vat) : 0;
    if (!draft.category.trim()) return setError(t("Say what the expense was for"));
    if (amountMinor === null || amountMinor <= 0) return setError(t("Enter an amount, for example 150.00"));
    if (vatMinor === null || vatMinor >= amountMinor) return setError(t("The VAT must be less than the amount"));
    setBusy(true);
    try {
      const input = { date: draft.date, category: draft.category.trim(), amountMinor, vatMinor, vendor: draft.vendor.trim() || undefined, note: draft.note.trim() || undefined };
      if (draft.id) await updateExpense(draft.id, input);
      else await addExpense(input);
      setDraft(blank());
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
    } finally {
      setBusy(false);
    }
  }

  async function remove(x: Expense) {
    if (!window.confirm(t("Delete this expense of {amount}?", { amount: money(x.amountMinor, currency) }))) return;
    try {
      await deleteExpense(x.id);
      if (draft.id === x.id) setDraft(blank());
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not delete"));
    }
  }

  const total = rows?.reduce((n, x) => n + x.amountMinor, 0) ?? 0;
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="order-2 rounded-lg border border-slate-200 bg-white lg:order-1">
        <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <h2 className="text-sm font-semibold">{t("Expenses in this period")}</h2>
          <span className="text-sm font-semibold tabular-nums">{money(total, currency)}</span>
        </div>
        {rows === null ? (
          <p className="px-4 py-6 text-sm text-slate-400">{error ?? t("Loading…")}</p>
        ) : rows.length === 0 ? (
          <p className="px-4 py-6 text-sm text-slate-500">{t("No expenses entered for this period. Add rent, salaries and supplies to see your profit.")}</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {rows.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <div className="font-medium">
                    {t(x.category)}
                    <span className="font-normal text-slate-400"> · {dayText(x.date)}</span>
                  </div>
                  <div className="truncate text-xs text-slate-500">{[x.vendor, x.note, x.vatMinor ? t("includes VAT {amount}", { amount: money(x.vatMinor, currency) }) : null].filter(Boolean).join(" · ")}</div>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  <span className="font-medium tabular-nums">{money(x.amountMinor, currency)}</span>
                  <button type="button" onClick={() => setDraft({ id: x.id, date: x.date, category: x.category, amount: fromMinor(x.amountMinor), vat: x.vatMinor ? fromMinor(x.vatMinor) : "", vendor: x.vendor ?? "", note: x.note ?? "" })} className="text-xs text-slate-600 underline underline-offset-2">
                    {t("Edit")}
                  </button>
                  <button type="button" onClick={() => void remove(x)} className="text-xs text-slate-600 underline underline-offset-2 hover:text-red-700">
                    {t("Delete")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <form onSubmit={save} className="order-1 h-fit space-y-3 rounded-lg border border-slate-200 bg-white p-4 lg:order-2">
        <h2 className="text-sm font-semibold">{draft.id ? t("Change the expense") : t("Add an expense")}</h2>
        <label className="block text-sm">
          {t("Date")}
          <input type="date" required value={draft.date} onChange={(e) => set({ date: e.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm">
          {t("What it was for")}
          <input list="expense-categories" required maxLength={40} value={draft.category} onChange={(e) => set({ category: e.target.value })} placeholder={t("Rent, salaries, supplies…")} className={`${field} mt-1`} />
          <datalist id="expense-categories">
            {CATEGORIES.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            {t("Amount paid ({currency})", { currency })}
            <input required inputMode="decimal" value={draft.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="0.00" className={`${field} mt-1`} />
          </label>
          <label className="block text-sm">
            {t("VAT inside it")}
            <input inputMode="decimal" value={draft.vat} onChange={(e) => set({ vat: e.target.value })} placeholder="0.00" className={`${field} mt-1`} />
          </label>
        </div>
        <label className="block text-sm">
          {t("Paid to (optional)")}
          <input maxLength={80} value={draft.vendor} onChange={(e) => set({ vendor: e.target.value })} className={`${field} mt-1`} />
        </label>
        <label className="block text-sm">
          {t("Note (optional)")}
          <input maxLength={200} value={draft.note} onChange={(e) => set({ note: e.target.value })} className={`${field} mt-1`} />
        </label>
        {error && rows !== null ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50">
            {draft.id ? t("Save changes") : t("Add expense")}
          </button>
          {draft.id ? (
            <button type="button" onClick={() => setDraft(blank())} className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:border-slate-400">
              {t("Cancel")}
            </button>
          ) : null}
        </div>
        <p className="text-xs text-slate-500">{t("Enter the VAT only when the supplier charged it; it is taken off the VAT you owe.")}</p>
      </form>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { money, when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { useIsOwner } from "@/lib/session";
import { DESK_METHODS, fromMinor, getMoney, METHOD_LABEL, type MoneyTarget, type MoneyView, type PaymentMethod, recordPayment, recordRefund, toMinor } from "@/lib/money";

const field = "rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-slate-500 focus:outline-none";

/**
 * What a sale has been paid, and the form to write a payment down (any staff) or a refund
 * (owners). It records what happened at the desk: it does not charge or refund a card.
 */
export function MoneyPanel({ target, id, currency, timezone = "Asia/Dubai", onChanged, compact = false, firstPartMinor }: { target: MoneyTarget; id: string; currency: string; timezone?: string; onChanged?: (view: MoneyView) => void; compact?: boolean; /** An advance asked before the rest: offered as the amount while it has not fully arrived. */ firstPartMinor?: number }) {
  const t = useT();
  // Giving money back is the owner's to record; the API refuses anyone else.
  const canRefund = useIsOwner();
  const [view, setView] = useState<MoneyView | null>(null);
  const [mode, setMode] = useState<"payment" | "refund">("payment");
  // After a refund nothing is owed, but staff may still need to take the money again.
  const [again, setAgain] = useState(false);
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const v = await getMoney(target, id);
      setView(v);
      const advanceLeft = firstPartMinor ? Math.min(firstPartMinor - v.paidMinor + v.refundedMinor, v.dueMinor) : 0;
      setAmount(advanceLeft > 0 ? fromMinor(advanceLeft) : v.dueMinor ? fromMinor(v.dueMinor) : "");
      setMode("payment");
      setAgain(false);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the payments"));
    }
  }, [target, id, t, firstPartMinor]);
  useEffect(() => {
    setView(null);
    void load();
  }, [load]);

  async function submit() {
    if (!view) return;
    const minor = toMinor(amount);
    const limit = mode === "payment" ? view.payableMinor : view.refundableMinor;
    if (minor === null || minor <= 0) return setError(t("Enter an amount, for example 150.00"));
    if (minor > limit) return setError(mode === "payment" ? t("That is more than what is still owed") : t("That is more than what was received"));
    setBusy(true);
    try {
      const next = await (mode === "payment" ? recordPayment : recordRefund)(target, id, { method, amountMinor: minor, reference: reference.trim() || undefined });
      setView(next);
      setAmount(next.dueMinor ? fromMinor(next.dueMinor) : "");
      setReference("");
      setMode("payment");
      setAgain(false);
      setError(null);
      onChanged?.(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
    } finally {
      setBusy(false);
    }
  }

  if (!view) return <p className="text-sm text-slate-400">{error ?? t("Loading…")}</p>;
  const allBack = view.paidMinor > 0 && view.refundedMinor >= view.paidMinor;
  const state = view.totalMinor === 0 ? null : allBack ? "refunded" : view.dueMinor === 0 ? "paid" : view.paidMinor > 0 ? "part" : "unpaid";
  const showForm = mode === "refund" ? view.refundableMinor > 0 : view.dueMinor > 0 || (again && view.payableMinor > 0);
  return (
    <div className="@container text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {state ? (
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${state === "paid" ? "bg-green-100 text-green-800" : state === "part" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>
            {state === "paid" ? t("Paid") : state === "part" ? t("Part paid") : state === "refunded" ? t("Refunded") : t("Not paid")}
          </span>
        ) : null}
        <span className="text-slate-600">
          {t("Received {amount}", { amount: money(view.paidMinor, currency) })}
          {view.refundedMinor ? ` · ${t("{amount} given back", { amount: money(view.refundedMinor, currency) })}` : ""}
          {view.dueMinor ? ` · ${t("Still owed {amount}", { amount: money(view.dueMinor, currency) })}` : ""}
        </span>
      </div>

      {view.entries.length && !compact ? (
        <ul className="mt-2 space-y-1 text-xs text-slate-600">
          {view.entries.map((e) => (
            <li key={e.id} className="flex justify-between gap-3">
              <span>
                {e.kind === "refund" ? `${t("Refund")} · ` : ""}
                {t(METHOD_LABEL[e.method] ?? e.method)}
                {e.reference ? ` · ${e.reference}` : ""}
                <span className="text-slate-400"> · {when(e.createdAt, timezone)}</span>
              </span>
              <span className="whitespace-nowrap tabular-nums">
                {e.kind === "refund" ? "−" : ""}
                {money(e.amountMinor, currency)}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {showForm ? (
        <div className={compact ? "mt-3 flex flex-wrap items-end gap-2" : "mt-4 grid items-end gap-3 @min-[19rem]:grid-cols-2 [&_input]:h-10 [&_select]:h-10"}>
          <label className="text-xs text-slate-500">
            {mode === "payment" ? t("Paid by") : t("Given back by")}
            <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={`${field} mt-1 block ${compact ? "" : "w-full"}`}>
              {DESK_METHODS.map((m) => (
                <option key={m} value={m}>
                  {t(METHOD_LABEL[m]!)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-slate-500">
            {t("Amount ({currency})", { currency })}
            <input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" className={`${field} mt-1 block ${compact ? "w-28" : "w-full"}`} />
          </label>
          {compact ? null : (
            <label className="min-w-0 text-xs text-slate-500">
              {t("Reference (optional)")}
              <input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={80} className={`${field} mt-1 block w-full`} />
            </label>
          )}
          <button type="button" disabled={busy} onClick={() => void submit()} className={`rounded-md px-3 py-1.5 text-sm font-medium disabled:opacity-50 ${compact ? "" : "min-h-10"} ${mode === "payment" ? "bg-slate-900 text-white hover:bg-slate-800" : "border border-red-200 text-red-700 hover:bg-red-50"}`}>
            {mode === "payment" ? t("Record payment") : t("Record refund")}
          </button>
        </div>
      ) : null}
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}

      {mode === "payment" && !again && view.dueMinor === 0 && view.payableMinor > 0 ? (
        <button
          type="button"
          onClick={() => {
            setAgain(true);
            setAmount(fromMinor(view.payableMinor));
            setError(null);
          }}
          className="me-3 mt-3 text-xs text-slate-600 underline underline-offset-2"
        >
          {t("Record another payment")}
        </button>
      ) : null}
      {canRefund && view.refundableMinor > 0 ? (
        mode === "payment" ? (
          <button
            type="button"
            onClick={() => {
              setMode("refund");
              setAmount(fromMinor(view.refundableMinor));
              setError(null);
            }}
            className="mt-3 text-xs text-slate-600 underline underline-offset-2 hover:text-red-700"
          >
            {t("Record a refund")}
          </button>
        ) : (
          <p className="mt-2 text-xs text-slate-500">
            {t("This only records the refund. Give the money back to the customer yourself.")}{" "}
            <button
              type="button"
              onClick={() => {
                setMode("payment");
                setAmount(view.dueMinor ? fromMinor(view.dueMinor) : "");
                setError(null);
              }}
              className="underline underline-offset-2"
            >
              {t("Cancel")}
            </button>
          </p>
        )
      ) : null}
    </div>
  );
}

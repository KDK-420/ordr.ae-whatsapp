"use client";

import { type FormEvent, useEffect, useState } from "react";
import { ApiError, getConversationSettings, updateConversationSettings } from "@/lib/api";
import { useT } from "@/lib/i18n";

const inputCls = "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand";

/** The day's sales, sent to the owner on WhatsApp once a day. */
export default function DailySummaryPage() {
  const t = useT();
  const [loaded, setLoaded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [time, setTime] = useState("21:00");
  const [numbers, setNumbers] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getConversationSettings()
      .then((s) => {
        setEnabled(s.dailySummary.enabled);
        setTime(s.dailySummary.time);
        setNumbers(s.dailySummary.numbers.map((n) => `+${n}`).join("\n"));
        setLoaded(true);
      })
      .catch((err) => setMessage({ ok: false, text: err instanceof Error ? err.message : t("Could not load settings") }));
  }, [t]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const list = numbers.split("\n").map((n) => n.trim()).filter(Boolean);
    if (enabled && list.length === 0) return setMessage({ ok: false, text: t("Add at least one WhatsApp number to send the summary to.") });
    if (list.length > 3) return setMessage({ ok: false, text: t("At most 3 numbers.") });
    setBusy(true);
    setMessage(null);
    try {
      const s = await updateConversationSettings({ dailySummary: { enabled, time, numbers: list } });
      setNumbers(s.dailySummary.numbers.map((n) => `+${n}`).join("\n"));
      setMessage({ ok: true, text: s.dailySummary.enabled ? t("Saved. The summary is sent every day at {time}.", { time: s.dailySummary.time }) : t("Saved. The summary is off.") });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError && err.status === 403 ? t("Only owners can change these settings.") : err instanceof Error ? err.message : t("Could not save") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-xl">
      <h1 className="text-xl font-semibold">{t("Daily summary")}</h1>
      <p className="mt-1 text-sm text-slate-600">{t("Get the day's sales, money collected and what is still unpaid on WhatsApp, once a day.")}</p>
      <form onSubmit={save} className="mt-5 space-y-4 rounded-lg border border-slate-200 bg-white p-5">
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="h-4 w-4" />
          {t("Send me a daily summary")}
        </label>
        <label className="block text-sm font-medium">
          {t("Time to send it")}
          <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={`${inputCls} block max-w-[10rem]`} />
          <span className="mt-1 block text-xs font-normal text-slate-500">{t("In your business's local time. It covers the day so far.")}</span>
        </label>
        <label className="block text-sm font-medium">
          {t("WhatsApp numbers to send it to")}
          <textarea value={numbers} onChange={(e) => setNumbers(e.target.value)} rows={3} placeholder={t("One number per line, e.g.\n+971 50 123 4567")} inputMode="tel" className={inputCls} />
          <span className="mt-1 block text-xs font-normal text-slate-500">{t("Up to 3 numbers in international format. The message comes from your business number. If that number has not messaged your business in the last 24 hours, it uses the \"ordr_daily_summary\" template, which must be approved under WhatsApp templates.")}</span>
        </label>
        {message ? <p className={`text-sm ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p> : null}
        <button type="submit" disabled={busy || !loaded} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
          {busy ? t("Saving…") : t("Save")}
        </button>
      </form>
    </div>
  );
}

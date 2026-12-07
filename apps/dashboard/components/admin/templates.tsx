"use client";

import { useCallback, useEffect, useState } from "react";
import { getTenantTemplates, sendTenantTemplates, type TenantTemplates } from "@/lib/api";

const primary = "shrink-0 whitespace-nowrap rounded-md bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";

/** What each template is for, in the words of the screens that use it. */
const PURPOSE: Record<string, string> = {
  order_status: "Order status for the customer",
  booking_reminder: "Booking reminder for the customer",
  handoff_alert: "Alert to the office when a chat needs a person",
  class_update: "Class change for the customer",
  daily_summary: "Daily summary for the owner",
  staff_invite: "Invitation to the team, with Yes and No buttons",
  staff_update: "Reminder or change for the team",
};
const LANGUAGE: Record<string, string> = { en: "English", ar: "Arabic" };

const STATUS: Record<string, { label: string; cls: string }> = {
  approved: { label: "Approved", cls: "bg-green-100 text-green-800" },
  pending: { label: "Waiting for Meta", cls: "bg-amber-100 text-amber-800" },
  draft: { label: "Not sent yet", cls: "bg-slate-100 text-slate-700" },
  rejected: { label: "Refused", cls: "bg-red-100 text-red-800" },
  paused: { label: "Paused by Meta", cls: "bg-red-100 text-red-800" },
  disabled: { label: "Switched off by Meta", cls: "bg-red-100 text-red-800" },
};

/**
 * A merchant's WhatsApp templates and where each stands with Meta. They are sent on their own
 * when a number is assigned and looked at again every few minutes; the button does both now.
 */
export function TemplatesPanel({ tenant, onClose, onChanged }: { tenant: { id: string; name: string }; onClose: () => void; onChanged: () => void }) {
  const [data, setData] = useState<TenantTemplates | null>(null);
  const [busy, setBusy] = useState<"load" | "send" | null>("load");
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (what: "load" | "send") => {
      setBusy(what);
      setError(null);
      try {
        const result = await (what === "send" ? sendTenantTemplates(tenant.id) : getTenantTemplates(tenant.id));
        setData(result);
        if (result.error) setError(result.error);
        if (what === "send") onChanged();
      } catch (err) {
        setError(err instanceof Error && err.message ? err.message : "That did not work. Try again.");
      } finally {
        setBusy(null);
      }
    },
    [tenant.id, onChanged],
  );

  useEffect(() => {
    void run("load");
  }, [run]);

  const names = [...new Set((data?.templates ?? []).map((t) => t.name))];

  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/40" onClick={onClose} onKeyDown={() => undefined} role="presentation">
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()} onKeyDown={() => undefined} role="dialog" aria-label="WhatsApp templates">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">WhatsApp templates</h2>
            <p className="text-sm text-slate-500">{tenant.name}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            ✕
          </button>
        </div>

        <p className="mb-3 text-sm text-slate-600">
          A message to someone who has not written in the last 24 hours must use a template Meta has approved. Templates are sent to Meta on their own when a number is assigned, and their review is checked every few minutes. Review usually takes a few
          minutes.
        </p>

        {error ? (
          <p role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <button type="button" className={primary} disabled={busy !== null || data?.connected === false} onClick={() => void run("send")}>
          {busy === "send" ? "Asking Meta…" : "Send to Meta and check now"}
        </button>
        {data?.connected === false ? <p className="mt-2 text-sm text-slate-500">This merchant has no WhatsApp number yet. Assign one in the number pool and the templates are sent.</p> : null}

        <div className="mt-5 space-y-3">
          {busy === "load" && !data ? <p className="text-sm text-slate-500">Loading…</p> : null}
          {data && names.length === 0 && data.connected ? <p className="text-sm text-slate-500">Nothing has been sent to Meta yet.</p> : null}
          {names.map((name) => {
            const rows = data!.templates.filter((t) => t.name === name);
            return (
              <section key={name} className="rounded-lg border border-slate-200 p-4">
                <h3 className="text-sm font-semibold">{PURPOSE[rows[0]!.purpose] ?? rows[0]!.purpose}</h3>
                <p className="text-xs text-slate-400">{name}</p>
                <ul className="mt-2 space-y-2">
                  {rows.map((t) => {
                    const s = STATUS[t.status] ?? { label: t.status, cls: "bg-slate-100 text-slate-700" };
                    return (
                      <li key={t.language} className="text-sm">
                        <div className="flex items-center justify-between gap-3">
                          <span>{LANGUAGE[t.language] ?? t.language}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>
                        </div>
                        {t.rejectedReason && t.status !== "approved" && t.status !== "pending" ? <p className="mt-1 break-words text-xs text-red-700">Meta said: {t.rejectedReason}</p> : null}
                      </li>
                    );
                  })}
                </ul>
                <p dir="auto" className="mt-2 whitespace-pre-line rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  {rows[0]!.body}
                </p>
                {rows[0]!.buttons?.length ? (
                  <div className="mt-2 flex flex-wrap gap-2" aria-label="Buttons">
                    {rows[0]!.buttons.map((b) => (
                      <span key={b} className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-brand">
                        {b}
                      </span>
                    ))}
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

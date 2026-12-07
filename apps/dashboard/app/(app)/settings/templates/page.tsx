"use client";

import { useCallback, useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { listTemplates, type MessageTemplate, submitTemplates, syncTemplates, type TemplateList } from "@/lib/api";

const STATUS_STYLE: Record<MessageTemplate["status"], string> = {
  approved: "bg-green-100 text-green-800",
  pending: "bg-amber-100 text-amber-800",
  rejected: "bg-red-100 text-red-800",
  draft: "bg-slate-100 text-slate-700",
  paused: "bg-amber-100 text-amber-800",
  disabled: "bg-slate-200 text-slate-600",
};

const STATUS_LABEL: Record<MessageTemplate["status"], string> = { approved: "Approved", pending: "Pending", rejected: "Rejected", draft: "Draft", paused: "Paused", disabled: "Disabled" };

export default function TemplatesPage() {
  const t = useT();
  const [data, setData] = useState<TemplateList | null>(null);
  const [busy, setBusy] = useState<"submit" | "sync" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await listTemplates());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load templates"));
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function run(kind: "submit" | "sync") {
    setBusy(kind);
    setError(null);
    try {
      await (kind === "submit" ? submitTemplates() : syncTemplates());
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Request failed"));
    } finally {
      setBusy(null);
    }
  }

  const templates = data?.templates ?? [];
  const missing = data ? data.languages.filter((l) => !templates.some((x) => x.language === l)) : [];

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold">{t("WhatsApp templates")}</h1>
      <p className="mt-2 text-sm text-slate-600">
        {t("WhatsApp lets a business message a customer freely for 24 hours after the customer's last message. After that only templates approved by Meta may be sent. The order status template below keeps customers informed either way. Meta usually reviews templates within minutes, sometimes up to a day.")}
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy !== null}
          onClick={() => run("submit")}
          className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50"
        >
          {busy === "submit" ? t("Submitting…") : missing.length ? t("Submit templates for review") : t("Resubmit missing or rejected")}
        </button>
        <button
          type="button"
          disabled={busy !== null || templates.length === 0}
          onClick={() => run("sync")}
          className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:border-slate-400 disabled:opacity-50"
        >
          {busy === "sync" ? t("Checking…") : t("Check review status")}
        </button>
      </div>
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

      <div className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-start text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">{t("Template")}</th>
              <th className="px-4 py-2">{t("Language")}</th>
              <th className="px-4 py-2">{t("Status")}</th>
              <th className="px-4 py-2">{t("Body")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {templates.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-slate-400">
                  {data ? t("No templates submitted yet.") : t("Loading…")}
                </td>
              </tr>
            ) : null}
            {templates.map((tpl) => (
              <tr key={tpl.id}>
                <td className="px-4 py-3 font-medium">{tpl.name}</td>
                <td className="px-4 py-3">{tpl.language}</td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[tpl.status]}`}>{t(STATUS_LABEL[tpl.status])}</span>
                  {tpl.rejectedReason && tpl.status !== "approved" && tpl.status !== "pending" ? <div className="mt-1 text-xs text-red-600">{tpl.rejectedReason}</div> : null}
                </td>
                <td className="px-4 py-3 text-slate-600" dir="auto">
                  {tpl.body}
                  {tpl.buttons?.length ? (
                    <div className="mt-2 flex flex-wrap gap-2" aria-label={t("Buttons")}>
                      {tpl.buttons.map((b) => (
                        <span key={b} className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-brand">
                          {b}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data && missing.length ? (
        <p className="mt-3 text-xs text-slate-500">{t("Not submitted yet for: {languages}.", { languages: missing.join(", ") })}</p>
      ) : null}
    </div>
  );
}

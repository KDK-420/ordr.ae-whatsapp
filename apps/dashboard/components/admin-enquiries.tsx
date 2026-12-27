"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, getWebsiteEnquiries, setWebsiteEnquiryHandled, type WebsiteEnquiry } from "@/lib/api";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
/** wa.me wants digits only, with the country code. A local 05… number is taken as a UAE mobile. */
const waNumber = (phone: string) => {
  const digits = phone.replace(/\D/g, "");
  return digits.startsWith("00") ? digits.slice(2) : digits.startsWith("0") ? `971${digits.slice(1)}` : digits;
};

/**
 * What visitors sent from the form on the marketing website, for platform operators. Newest first;
 * ticking one off only records who dealt with it, nothing is sent to the visitor.
 */
export function AdminEnquiries() {
  const [rows, setRows] = useState<WebsiteEnquiry[] | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setRows((await getWebsiteEnquiries()).enquiries);
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Could not load");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  const tick = async (row: WebsiteEnquiry) => {
    try {
      const saved = await setWebsiteEnquiryHandled(row.id, !row.handledAt);
      setRows((list) => (list ?? []).map((r) => (r.id === saved.id ? saved : r)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    }
  };

  if (forbidden) {
    return (
      <div className="max-w-2xl">
        <h1 className="text-xl font-semibold">Website enquiries</h1>
        <p className="mt-2 text-sm text-slate-600">This page is for platform operators only.</p>
      </div>
    );
  }

  const open = (rows ?? []).filter((r) => !r.handledAt);
  const visible = showDone ? (rows ?? []) : open;
  return (
    <div className="max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Website enquiries</h1>
          <p className="mt-1 text-sm text-slate-600">Sent from the form on ordr.ae. {rows ? `${open.length} waiting for a reply.` : ""}</p>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
          Show the ones already dealt with
        </label>
      </div>
      {error ? <p role="alert" className="mt-4 rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p> : null}
      {rows === null && !error ? <p className="mt-6 text-sm text-slate-500">Loading…</p> : null}
      {rows && visible.length === 0 ? <p className="mt-6 rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-600">{rows.length === 0 ? "No enquiries yet." : "Nothing waiting. Every enquiry has been dealt with."}</p> : null}
      <ul className="mt-6 space-y-3">
        {visible.map((row) => (
          <li key={row.id} className={`rounded-lg border bg-white p-4 ${row.handledAt ? "border-slate-200 opacity-70" : "border-slate-300"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-semibold" dir="auto">
                  {row.company}
                </p>
                <p className="text-sm text-slate-600" dir="auto">
                  {row.name} · {row.businessType} · {row.city}
                </p>
              </div>
              <p className="shrink-0 text-xs text-slate-500">{when(row.createdAt)}</p>
            </div>
            {row.message ? (
              <p className="mt-3 whitespace-pre-line text-sm text-slate-800" dir="auto">
                {row.message}
              </p>
            ) : null}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <a href={`tel:${row.phone.replace(/[^\d+]/g, "")}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline" dir="ltr">
                {row.phone}
              </a>
              {row.email ? (
                <a href={`mailto:${row.email}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline" dir="ltr">
                  {row.email}
                </a>
              ) : null}
              <a href={`https://wa.me/${waNumber(row.phone)}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand-dark underline-offset-2 hover:underline">
                Reply on WhatsApp
              </a>
              {row.page ? (
                <a href={`https://${row.page}`} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-slate-500 underline-offset-2 hover:underline" dir="ltr">
                  {row.page}
                </a>
              ) : null}
              <button type="button" onClick={() => void tick(row)} className="ms-auto rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold hover:bg-slate-50">
                {row.handledAt ? "Open again" : "Mark as dealt with"}
              </button>
            </div>
            {row.handledAt ? (
              <p className="mt-2 text-xs text-slate-500">
                Dealt with by {row.handledBy ?? "the team"}, {when(row.handledAt)}.
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}

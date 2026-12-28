"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { type AuditEntry, listAudit, when } from "@/lib/admin";
import { adminButton, adminInput, adminSelect, ErrorNote } from "./shell";

const AREAS: Array<{ value: string; label: string }> = [
  { value: "", label: "Everything" },
  { value: "auth.", label: "Sign-ins" },
  { value: "merchant.", label: "Merchants" },
  { value: "number.", label: "WhatsApp numbers" },
  { value: "operator.", label: "Team" },
  { value: "support.", label: "Changes made in support sessions" },
  { value: "account.", label: "Own account" },
];
const PAGE = 50;

/** The record of what operators did: who, what, on which merchant, when and from where. It cannot be edited. */
export function ActivityPage() {
  return (
    <Suspense fallback={null}>
      <Activity />
    </Suspense>
  );
}

function Activity() {
  const tenantId = useSearchParams().get("tenantId") ?? "";
  const [area, setArea] = useState("");
  const [rows, setRows] = useState<AuditEntry[] | null>(null);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (before?: string) => {
      try {
        const { entries } = await listAudit({ tenantId, action: area, before, limit: PAGE });
        setRows((old) => (before && old ? [...old, ...entries] : entries));
        setMore(entries.length === PAGE);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load");
      }
    },
    [tenantId, area],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Activity</h1>
        <p className="mt-1 text-sm text-slate-600">Every sign-in and every change made in the admin area, newest first. Passwords, tokens and codes are never kept.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <select aria-label="Show" value={area} onChange={(e) => setArea(e.target.value)} className={adminSelect}>
          {AREAS.map((a) => (
            <option key={a.value} value={a.value}>
              {a.label}
            </option>
          ))}
        </select>
        {tenantId ? (
          <span className="rounded-full bg-slate-200 px-3 py-1 text-xs">
            One merchant only ·{" "}
            <Link href="/admin/activity" className="underline underline-offset-2">
              show all
            </Link>
          </span>
        ) : null}
      </div>
      <ErrorNote message={error} onClose={() => setError(null)} />

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2 text-start">When</th>
              <th className="px-4 py-2 text-start">Who</th>
              <th className="px-4 py-2 text-start">What</th>
              <th className="px-4 py-2 text-start">Merchant</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows?.map((e) => (
              <tr key={e.id} className="align-top">
                <td className="whitespace-nowrap px-4 py-2.5 text-xs text-slate-500">{when(e.at)}</td>
                <td className="px-4 py-2.5 text-xs">{e.operatorEmail}</td>
                <td className="px-4 py-2.5">
                  <div className={e.ok ? "" : "text-red-700"}>{e.summary}</div>
                  {open === e.id ? (
                    <pre className="mt-2 max-w-xl overflow-x-auto rounded bg-slate-50 p-2 text-xs text-slate-700">{JSON.stringify({ action: e.action, target: e.targetId ?? undefined, from: e.ip ?? undefined, details: e.detail }, null, 2)}</pre>
                  ) : null}
                </td>
                <td className="px-4 py-2.5 text-xs">
                  {e.tenantId ? (
                    <Link href={`/admin/merchants/${encodeURIComponent(e.tenantId)}`} className="font-mono underline underline-offset-2">
                      open
                    </Link>
                  ) : null}
                </td>
                <td className="px-4 py-2.5 text-end text-xs">
                  <button type="button" onClick={() => setOpen(open === e.id ? null : e.id)} aria-expanded={open === e.id} className="text-slate-500 underline underline-offset-2 hover:text-slate-900">
                    {open === e.id ? "Hide" : "Details"}
                  </button>
                </td>
              </tr>
            ))}
            {rows && rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  Nothing recorded
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      {more && rows?.length ? (
        <button type="button" onClick={() => load(rows[rows.length - 1]!.at)} className={adminButton}>
          Show older
        </button>
      ) : null}
    </div>
  );
}

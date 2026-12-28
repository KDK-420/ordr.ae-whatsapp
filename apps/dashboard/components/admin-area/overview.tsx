"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { type AuditEntry, listAudit, listMerchants, listOperators, type MerchantLine, type Operator, when } from "@/lib/admin";
import { getAdminOverview } from "@/lib/api";
import { Card, ErrorNote, useOperator } from "./shell";

function Stat({ label, value, note, href }: { label: string; value: string | number; note?: string; href?: string }) {
  const body = (
    <>
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-3xl font-semibold tabular-nums">{value}</div>
      {note ? <div className="mt-1 text-xs text-slate-500">{note}</div> : null}
    </>
  );
  const cls = "block rounded-lg border border-slate-200 bg-white px-5 py-4";
  return href ? (
    <Link href={href} className={`${cls} hover:border-slate-300`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** The first page: how many merchants and numbers there are, what needs somebody, and what happened lately. */
export function AdminOverviewPage() {
  const { operator, can } = useOperator();
  const [merchants, setMerchants] = useState<MerchantLine[] | null>(null);
  const [numbers, setNumbers] = useState<{ total: number; free: number } | null>(null);
  const [team, setTeam] = useState<Operator[] | null>(null);
  const [recent, setRecent] = useState<AuditEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fail = (err: unknown) => setError(err instanceof Error ? err.message : "Could not load");
    if (can("merchants.read")) listMerchants().then((r) => setMerchants(r.merchants)).catch(fail);
    if (can("numbers.read")) getAdminOverview().then((o) => setNumbers({ total: o.numbers.length, free: o.numbers.filter((n) => !n.tenantId).length })).catch(fail);
    if (can("operators.manage")) listOperators().then((r) => setTeam(r.operators)).catch(fail);
    if (can("audit.read")) listAudit({ limit: 8 }).then((r) => setRecent(r.entries)).catch(fail);
    // Asked once, for the operator who opened the page.
  }, []);

  const live = merchants?.filter((m) => m.status !== "archived") ?? [];
  const attention = [
    ...live.filter((m) => m.status === "suspended").map((m) => ({ m, why: "Suspended" })),
    ...live.filter((m) => m.status === "active" && m.owners.length === 0).map((m) => ({ m, why: "No owner who can sign in" })),
    ...live.filter((m) => m.status === "active" && !m.number && !m.isDemo).map((m) => ({ m, why: "No WhatsApp number" })),
  ];
  const noTwoStep = team?.filter((o) => o.isActive && !o.twoStep) ?? [];

  return (
    <div className="max-w-6xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Hello, {operator.name.split(" ")[0]}</h1>
        <p className="mt-1 text-sm text-slate-600">The platform at a glance.</p>
      </div>
      <ErrorNote message={error} onClose={() => setError(null)} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {merchants ? <Stat label="Active merchants" value={merchants.filter((m) => m.status === "active").length} note={`${merchants.filter((m) => m.isDemo && m.status === "active").length} of them demos`} href="/admin/merchants" /> : null}
        {merchants ? <Stat label="Suspended" value={merchants.filter((m) => m.status === "suspended").length} note={`${merchants.filter((m) => m.status === "archived").length} archived`} href="/admin/merchants" /> : null}
        {numbers ? <Stat label="WhatsApp numbers" value={numbers.total} note={`${numbers.free} free to assign`} href="/admin/numbers" /> : null}
        {team ? <Stat label="Team" value={team.filter((o) => o.isActive).length} note={noTwoStep.length ? `${noTwoStep.length} have not set two-step up yet` : "All with two-step sign-in"} href="/admin/team" /> : null}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {merchants ? (
          <Card title="Needs attention">
            {attention.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing right now.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {attention.slice(0, 12).map(({ m, why }) => (
                  <li key={`${m.id}-${why}`} className="flex items-center justify-between gap-3 py-2">
                    <Link href={`/admin/merchants/${encodeURIComponent(m.id)}`} className="min-w-0 truncate font-medium underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600">
                      {m.name}
                    </Link>
                    <span className="shrink-0 text-xs text-slate-500">{why}</span>
                  </li>
                ))}
              </ul>
            )}
            {attention.length > 12 ? <p className="mt-2 text-xs text-slate-500">And {attention.length - 12} more on the Merchants page.</p> : null}
          </Card>
        ) : null}
        {recent ? (
          <Card title="Latest activity" action={<Link href="/admin/activity" className="text-sm text-slate-600 underline underline-offset-2">All activity</Link>}>
            {recent.length === 0 ? (
              <p className="text-sm text-slate-500">Nothing recorded yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {recent.map((e) => (
                  <li key={e.id} className="py-2">
                    <div className={e.ok ? "" : "text-red-700"}>{e.summary}</div>
                    <div className="text-xs text-slate-500">
                      {e.operatorEmail} · {when(e.at)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        ) : null}
      </div>
    </div>
  );
}

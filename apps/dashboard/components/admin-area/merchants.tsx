"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { type AccountStatus, day, listMerchants, type MerchantLine, STATUS_LABELS } from "@/lib/admin";
import { type AdminOverview, type CreateTenantResult, getAdminOverview, PRODUCT_GROUP_LABELS, PRODUCT_GROUPS, type ProductGroup } from "@/lib/api";
import { companySignInUrl } from "@/lib/hosts";
import { NewTenantDrawer } from "../admin-console";
import { adminInput, adminSelect, adminPrimary, ErrorNote, Reveal, StatusChip, useOperator } from "./shell";

/** Every merchant on the platform, to find one and open its page, or to add a new one. */
export function MerchantsPage() {
  const { can } = useOperator();
  const [rows, setRows] = useState<MerchantLine[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<AccountStatus | "all" | "open">("open");
  const [type, setType] = useState("all");
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [created, setCreated] = useState<CreateTenantResult | null>(null);

  const refresh = useCallback(async () => {
    try {
      setRows((await listMerchants()).merchants);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // The business types in use, under their product group. The filter value is "group:<group>" for a whole group, or one type's id.
  const types = useMemo(() => {
    const seen = new Map<string, { id: string; name: string; group: ProductGroup }>();
    for (const r of rows ?? []) seen.set(r.blueprintId, { id: r.blueprintId, name: r.blueprintName, group: r.group });
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);
  const counts = useMemo(() => {
    const open = (rows ?? []).filter((r) => r.status !== "archived");
    return PRODUCT_GROUPS.map((group) => ({ group, merchants: open.filter((r) => r.group === group).length }));
  }, [rows]);
  const visible = (rows ?? []).filter((m) => {
    if (status === "open" ? m.status === "archived" : status !== "all" && m.status !== status) return false;
    if (type.startsWith("group:") ? m.group !== type.slice(6) : type !== "all" && m.blueprintId !== type) return false;
    const q = search.trim().toLowerCase();
    return !q || `${m.name} ${m.slug} ${m.number ?? ""} ${m.owners.map((o) => `${o.email} ${o.name}`).join(" ")}`.toLowerCase().includes(q);
  });

  async function startNew() {
    try {
      setOverview(await getAdminOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load");
    }
  }

  return (
    <div className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Merchants</h1>
          <p className="mt-1 text-sm text-slate-600">{rows ? `${visible.length} of ${rows.length} shown` : "Loading…"}</p>
        </div>
        {can("merchants.write") ? (
          <button type="button" onClick={startNew} className={adminPrimary}>
            New merchant
          </button>
        ) : null}
      </div>
      <ErrorNote message={error} onClose={() => setError(null)} />
      {created ? (
        <Reveal
          title={`${created.tenant.name} is ready${created.channel ? ` on ${created.channel.displayPhone}` : ""}`}
          email={created.owner.email}
          password={created.owner.temporaryPassword}
          link={companySignInUrl(created.tenant.slug, window.location)}
          onClose={() => setCreated(null)}
        />
      ) : null}

      {rows ? (
        <div className="flex flex-wrap gap-2">
          {counts.map(({ group, merchants }) => {
            const on = type === `group:${group}`;
            return (
              <button key={group} type="button" aria-pressed={on} onClick={() => setType(on ? "all" : `group:${group}`)} className={`rounded-lg border px-4 py-2 text-start text-sm ${on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"}`}>
                <span className="font-semibold">{PRODUCT_GROUP_LABELS[group]}</span>
                <span className={`ms-2 tabular-nums ${on ? "text-slate-300" : "text-slate-500"}`}>{merchants}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <input type="search" aria-label="Find a merchant" placeholder="Search name, address, owner or number" value={search} onChange={(e) => setSearch(e.target.value)} className={`${adminInput} max-w-sm`} />
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className={adminSelect}>
          <option value="open">Active and suspended</option>
          <option value="all">All, with archived</option>
          {(Object.keys(STATUS_LABELS) as AccountStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]} only
            </option>
          ))}
        </select>
        <select aria-label="Business type" value={type} onChange={(e) => setType(e.target.value)} className={adminSelect}>
          <option value="all">All types</option>
          {PRODUCT_GROUPS.map((group) => (
            <optgroup key={group} label={PRODUCT_GROUP_LABELS[group]}>
              <option value={`group:${group}`}>All {PRODUCT_GROUP_LABELS[group].toLowerCase()}</option>
              {types
                .filter((t) => t.group === group)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2 text-start">Merchant</th>
              <th className="px-4 py-2 text-start">Type</th>
              <th className="px-4 py-2 text-start">Status</th>
              <th className="px-4 py-2 text-start">WhatsApp number</th>
              <th className="px-4 py-2 text-start">Owner</th>
              <th className="px-4 py-2 text-end">Logins</th>
              <th className="px-4 py-2 text-start">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {visible.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <Link href={`/admin/merchants/${encodeURIComponent(m.id)}`} className="font-medium underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600">
                    {m.name}
                  </Link>
                  {m.isDemo ? <span className="ms-2 rounded bg-sky-50 px-1.5 py-0.5 text-[11px] font-medium text-sky-700">Demo</span> : null}
                  <div className="text-xs text-slate-400">{m.slug}.ordr.ae</div>
                </td>
                <td className="px-4 py-3">
                  {m.blueprintName}
                  <div className={`text-xs ${m.group === "enterprise" ? "font-medium text-indigo-700" : "text-slate-400"}`}>{PRODUCT_GROUP_LABELS[m.group]}</div>
                </td>
                <td className="px-4 py-3">
                  <StatusChip status={m.status} />
                </td>
                <td className="whitespace-nowrap px-4 py-3">{m.number ?? <span className="text-slate-400">none</span>}</td>
                <td className="px-4 py-3 text-xs">{m.owners.length ? m.owners.map((o) => <div key={o.email}>{o.email}</div>) : <span className="text-slate-400">no owner</span>}</td>
                <td className="px-4 py-3 text-end tabular-nums">{m.users}</td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-500">{day(m.createdAt)}</td>
              </tr>
            ))}
            {rows && visible.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                  {rows.length === 0 ? "No merchants yet" : "No merchant matches"}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {overview ? (
        <NewTenantDrawer
          overview={overview}
          onClose={() => setOverview(null)}
          onCreated={async (r: CreateTenantResult) => {
            setOverview(null);
            setCreated(r);
            await refresh();
          }}
        />
      ) : null}
    </div>
  );
}

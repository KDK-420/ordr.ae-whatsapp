"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { type AdminOverview, ApiError, getAdminOverview } from "@/lib/api";
import { MODULE_LABELS, type SuiteModule } from "@/lib/suite";
import { TenantSuiteDrawer } from "./admin-suite";

/** Businesses that can run a store: restaurants and cafes, and events businesses that may add a shop. */
const STORE_TYPES = new Set(["restaurant", "events"]);

/**
 * Store setup, for platform operators: which apps each store has, its look and logo, the example
 * shop and ready-made menus. Kept apart from the Admin page so that page stays about merchants and numbers.
 */
export function AdminStores() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; name: string; slug: string; blueprintId?: string } | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await getAdminOverview());
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Could not load");
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (forbidden) {
    return (
      <div className="max-w-2xl">
        <h1 className="text-xl font-semibold">Store setup</h1>
        <p className="mt-2 text-sm text-slate-600">This page is for platform operators only.</p>
      </div>
    );
  }

  const stores = (data?.tenants ?? []).filter((t) => STORE_TYPES.has(t.tenant.blueprintId));
  return (
    <div className="max-w-6xl">
      <Link href="/admin" className="text-sm text-slate-500 hover:text-slate-800">
        ← Admin
      </Link>
      <h1 className="mt-2 text-xl font-semibold">Store setup</h1>
      <p className="mt-1 text-sm text-slate-600">Restaurants, cafes and events businesses: their apps, look and logo, and menus. Other businesses have no store.</p>
      {error ? (
        <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stores.map((t) => {
          const modules = Array.isArray(t.tenant.settings?.modules) ? (t.tenant.settings.modules as SuiteModule[]) : null;
          const host = `${t.tenant.slug}.ordr.ae`;
          return (
            <div key={t.tenant.id} className="flex flex-col rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="truncate font-semibold">{t.tenant.name}</h2>
                  <p className="text-xs capitalize text-slate-500">{t.tenant.blueprintId}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${modules ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-600"}`}>{modules ? "Store on" : "No store yet"}</span>
              </div>
              <p className="mt-3 text-xs text-slate-500">{modules ? modules.map((m) => MODULE_LABELS[m] ?? m).join(" · ") : "WhatsApp only"}</p>
              <a href={`https://${host}`} target="_blank" rel="noreferrer" className="mt-1 truncate font-mono text-xs text-slate-500 underline hover:text-slate-800">
                {host}
              </a>
              <button type="button" onClick={() => setOpen(t.tenant)} className="mt-4 self-start rounded-md bg-brand px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-brand-dark">
                {modules ? "Set up" : t.tenant.blueprintId === "events" ? "Add a shop" : "Set up"}
              </button>
            </div>
          );
        })}
        {data && stores.length === 0 ? <p className="text-sm text-slate-400">No restaurants or events businesses yet.</p> : null}
      </div>

      {open ? (
        <TenantSuiteDrawer
          tenant={open}
          onClose={() => {
            setOpen(null);
            void refresh();
          }}
        />
      ) : null}
    </div>
  );
}

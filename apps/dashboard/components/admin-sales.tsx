"use client";

import { useEffect, useRef, useState } from "react";
import { money } from "@/lib/format";
import { getMerchantSales, type MerchantSales } from "@/lib/money";

const monthOf = (d: Date): string => d.toISOString().slice(0, 7);
/** The first and last day of a "YYYY-MM" month. */
function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  return { from: `${month}-01`, to: new Date(Date.UTC(y!, m!, 0)).toISOString().slice(0, 10) };
}

/** What every merchant sold, collected and is still owed in a month, for the platform admin. */
export function AdminSales() {
  const [month, setMonth] = useState(() => monthOf(new Date()));
  const [data, setData] = useState<MerchantSales | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    if (!/^\d{4}-\d{2}$/.test(month)) return;
    const mine = ++latest.current;
    const { from, to } = monthRange(month);
    getMerchantSales(from, to)
      .then((d) => {
        if (mine !== latest.current) return;
        setData(d);
        setError(null);
      })
      .catch((err) => mine === latest.current && setError(err instanceof Error ? err.message : "Could not load sales"));
  }, [month]);

  const rows = data ? [...data.tenants].sort((a, b) => b.totals.salesMinor - a.totals.salesMinor) : [];
  // Totals only make sense within one currency.
  const currencies = [...new Set(rows.map((r) => r.currency))];
  const sum = (currency: string, pick: (r: (typeof rows)[number]) => number) => rows.filter((r) => r.currency === currency).reduce((n, r) => n + pick(r), 0);
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Sales by merchant</h2>
        <input type="month" value={month} max={monthOf(new Date())} onChange={(e) => e.target.value && setMonth(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" aria-label="Month" />
      </div>
      <p className="mb-3 text-sm text-slate-600">What each merchant sold through ordr in the month, including VAT. A sale counts on the day it was ordered or booked; cancelled ones are left out.</p>
      {error ? <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-start text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2 text-start font-medium">Merchant</th>
              <th className="px-4 py-2 text-end font-medium">Sales</th>
              <th className="px-4 py-2 text-end font-medium">Count</th>
              <th className="px-4 py-2 text-end font-medium">Collected</th>
              <th className="px-4 py-2 text-end font-medium">Unpaid</th>
              <th className="px-4 py-2 text-end font-medium">Refunded</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => (
              <tr key={r.tenantId}>
                <td className="px-4 py-2">
                  <div className="font-medium">{r.name}</div>
                  <div className="text-xs text-slate-500">
                    {r.slug} · {r.blueprintId}
                  </div>
                </td>
                <td className="px-4 py-2 text-end tabular-nums">{money(r.totals.salesMinor, r.currency)}</td>
                <td className="px-4 py-2 text-end tabular-nums">{r.totals.count}</td>
                <td className="px-4 py-2 text-end tabular-nums">{money(r.totals.collectedMinor, r.currency)}</td>
                <td className="px-4 py-2 text-end tabular-nums">{money(r.totals.unpaidMinor, r.currency)}</td>
                <td className="px-4 py-2 text-end tabular-nums">{money(r.totals.refundedMinor, r.currency)}</td>
              </tr>
            ))}
            {data && rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  No merchants yet
                </td>
              </tr>
            ) : null}
            {!data && !error ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                  Loading…
                </td>
              </tr>
            ) : null}
          </tbody>
          {rows.length > 1 ? (
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
              {currencies.map((c) => (
                <tr key={c}>
                  <td className="px-4 py-2">Total{currencies.length > 1 ? ` (${c})` : ""}</td>
                  <td className="px-4 py-2 text-end tabular-nums">{money(sum(c, (r) => r.totals.salesMinor), c)}</td>
                  <td className="px-4 py-2 text-end tabular-nums">{sum(c, (r) => r.totals.count)}</td>
                  <td className="px-4 py-2 text-end tabular-nums">{money(sum(c, (r) => r.totals.collectedMinor), c)}</td>
                  <td className="px-4 py-2 text-end tabular-nums">{money(sum(c, (r) => r.totals.unpaidMinor), c)}</td>
                  <td className="px-4 py-2 text-end tabular-nums">{money(sum(c, (r) => r.totals.refundedMinor), c)}</td>
                </tr>
              ))}
            </tfoot>
          ) : null}
        </table>
      </div>
    </section>
  );
}

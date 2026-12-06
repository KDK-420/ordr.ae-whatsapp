"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAdminUsage, type TenantUsage, type UsageReport } from "@/lib/api";

const aed = (n: number): string => n.toLocaleString("en-AE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const count = (n: number): string => n.toLocaleString("en-AE");
const monthTitle = (month: string): string => new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-01T12:00:00Z`));
function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1, 12)).toISOString().slice(0, 7);
}

/** What each business used in a month and what it cost the platform: the meter for plans sold by number of chats. */
export function AdminUsage() {
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [report, setReport] = useState<UsageReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Answers can arrive out of order when the month is changed quickly: only the latest one is shown.
  const latest = useRef(0);

  const load = useCallback(async (m?: string) => {
    const mine = ++latest.current;
    try {
      const data = await getAdminUsage(m);
      if (mine !== latest.current) return;
      setReport(data);
      setMonth(data.month);
      setError(null);
    } catch (err) {
      if (mine === latest.current) setError(err instanceof Error ? err.message : "Could not load the usage report");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const go = (m: string) => {
    setMonth(m);
    void load(m);
  };
  const understated = report?.tenants.reduce((n, t) => n + t.ai.repliesWithoutCacheCount, 0) ?? 0;
  const notPriced = report?.tenants.reduce((n, t) => n + t.ai.repliesNotPriced, 0) ?? 0;

  return (
    <section>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Usage and cost{month ? ` · ${monthTitle(month)}` : ""}</h2>
        <div className="flex items-center gap-2">
          <button type="button" disabled={!month} onClick={() => month && go(shiftMonth(month, -1))} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-400 disabled:opacity-50" aria-label="Previous month">
            ‹
          </button>
          <input type="month" value={month ?? ""} onChange={(e) => e.target.value && go(e.target.value)} className="rounded-md border border-slate-300 px-2 py-1.5 text-sm" aria-label="Month" />
          <button type="button" disabled={!month} onClick={() => month && go(shiftMonth(month, 1))} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:border-slate-400 disabled:opacity-50" aria-label="Next month">
            ›
          </button>
        </div>
      </div>
      <p className="mb-3 text-sm text-slate-600">
        A chat is one customer's conversation: it starts with a message from them and lasts 24 hours. Costs are what you pay, in AED: the assistant's tokens at Anthropic's prices and WhatsApp messages at Meta's rates.
      </p>
      {error ? <p className="mb-2 text-sm text-red-600">{error}</p> : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">Merchant</th>
              <th className="px-4 py-2 text-right">Chats</th>
              <th className="px-4 py-2 text-right">Assistant replies</th>
              <th className="px-4 py-2 text-right">WhatsApp messages</th>
              <th className="px-4 py-2 text-right">AI cost</th>
              <th className="px-4 py-2 text-right">Meta cost</th>
              <th className="px-4 py-2 text-right">Total</th>
              <th className="px-4 py-2 text-right">Per chat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {report ? null : (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-slate-400">
                  {error ? "No report" : "Loading…"}
                </td>
              </tr>
            )}
            {report?.tenants.map((t) => (
              <UsageRow key={t.tenantId} t={t} />
            ))}
          </tbody>
          {report && report.tenants.length > 1 ? (
            <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold">
              <tr>
                <td className="px-4 py-3">All merchants</td>
                <td className="px-4 py-3 text-right tabular-nums">{count(report.totals.chats.total)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{count(report.totals.replies)}</td>
                <td className="px-4 py-3"></td>
                <td className="px-4 py-3 text-right tabular-nums">{aed(report.totals.cost.ai)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{aed(report.totals.cost.meta)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{aed(report.totals.cost.total)}</td>
                <td className="px-4 py-3 text-right tabular-nums">{report.totals.cost.perChat === null ? "" : aed(report.totals.cost.perChat)}</td>
              </tr>
            </tfoot>
          ) : null}
        </table>
      </div>

      {report ? (
        <div className="mt-2 space-y-1 text-xs text-slate-500">
          <p>
            Rates used: USD 1 = AED {report.rates.usdToAed}; WhatsApp free-form message AED {report.rates.serviceRateAed} after the first {count(report.rates.freeServiceMessages)} per number each month; template message AED {report.rates.templateRateAed}. Voice
            note transcription and replies drafted for staff are not included.
          </p>
          {understated ? (
            <p className="text-amber-700">
              {count(understated)} {understated === 1 ? "reply was" : "replies were"} recorded before cached tokens were kept: the AI cost of this month is understated.
            </p>
          ) : null}
          {notPriced ? (
            <p className="text-amber-700">
              {count(notPriced)} {notPriced === 1 ? "reply ran" : "replies ran"} on a model with no price in the table and {notPriced === 1 ? "is" : "are"} not costed.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function UsageRow({ t }: { t: TenantUsage }) {
  const idle = t.chats.total === 0 && t.cost.total === 0 && t.ai.replies === 0;
  return (
    <tr className={idle ? "text-slate-400" : ""}>
      <td className="px-4 py-3 font-medium">
        {t.name}
        <div className="text-xs font-normal text-slate-400">
          {t.slug} · <span className="capitalize">{t.blueprintId}</span>
        </div>
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {count(t.chats.total)}
        {t.chats.web ? <div className="text-xs text-slate-400">{count(t.chats.web)} on the web</div> : null}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {count(t.ai.replies)}
        {t.ai.models.length ? <div className="text-xs text-slate-400">{t.ai.models.join(", ")}</div> : null}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">
        {count(t.messages.service + t.messages.template)}
        {t.messages.serviceBilled + t.messages.template ? <div className="text-xs text-slate-400">{count(t.messages.serviceBilled + t.messages.template)} charged</div> : null}
      </td>
      <td className="px-4 py-3 text-right tabular-nums">{aed(t.cost.ai)}</td>
      <td className="px-4 py-3 text-right tabular-nums">{aed(t.cost.meta)}</td>
      <td className="px-4 py-3 text-right font-medium tabular-nums">{aed(t.cost.total)}</td>
      <td className="px-4 py-3 text-right tabular-nums">{t.cost.perChat === null ? "" : aed(t.cost.perChat)}</td>
    </tr>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { accuracyText, CONFIDENCE_LABEL, getReport, localZone, percent, type Report, reportExportUrl, SOURCE_LABEL, type Tally } from "@/lib/desk";
import { Badge, ghostBtn, Stat } from "@/components/sales/ui";

/** Where every line read so far stands: one bar, each part labelled with its count, so colour is never the only cue. */
function Outcome({ tally }: { tally: Tally }) {
  const t = useT();
  const waiting = tally.lines - tally.reviewed;
  const parts = [
    { key: "correct", label: "Matched, confirmed correct", n: tally.correct, bar: "bg-emerald-600" },
    { key: "wrong", label: "Matched, found wrong", n: tally.wrong, bar: "bg-red-600" },
    { key: "kept", label: "Flagged, suggestion was right", n: tally.flaggedKept, bar: "bg-amber-400" },
    { key: "fixed", label: "Flagged, decided by a person", n: tally.flaggedFixed, bar: "bg-amber-600" },
    { key: "waiting", label: "Not checked yet", n: waiting, bar: "bg-slate-300" },
  ];
  if (!tally.lines) return null;
  return (
    <div>
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.filter((p) => p.n).map((p) => `${t(p.label)}: ${p.n}`).join(", ")}>
        {parts.filter((p) => p.n > 0).map((p) => (
          <span key={p.key} className={`${p.bar} h-full`} style={{ width: `${(p.n / tally.lines) * 100}%` }} title={`${t(p.label)}: ${p.n}`} />
        ))}
      </div>
      <ul className="mt-3 grid gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center gap-2 text-slate-700">
            <span aria-hidden="true" className={`h-2.5 w-2.5 shrink-0 rounded-sm ${p.bar}`} />
            <span className="min-w-0 flex-1 truncate">{t(p.label)}</span>
            <span className="font-semibold tabular-nums text-slate-900">{p.n}</span>
            <span className="w-10 text-end text-xs tabular-nums text-slate-500">{percent(p.n, tally.lines)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const cell = "px-3 py-2 tabular-nums";
const seconds = (n: number): string => (n < 1 ? "under 1" : n.toFixed(1));
function TallyRow({ name, tally }: { name: React.ReactNode; tally: Tally }) {
  return (
    <tr>
      <th scope="row" className="px-3 py-2 text-start font-medium text-slate-900">{name}</th>
      <td className={cell}>{tally.lines}</td>
      <td className={cell}>{tally.matched}</td>
      <td className={cell}>{tally.flagged}</td>
      <td className={cell}>{tally.correct}</td>
      <td className={cell}>{tally.wrong}</td>
      <td className={`${cell} font-semibold`}>{accuracyText(tally.accuracy)}</td>
    </tr>
  );
}
const HEAD = ["Lines", "Matched", "Flagged", "Correct", "Wrong", "Accuracy"];

/**
 * The accuracy report: of the lines read from the company's own orders, how many were matched,
 * how many were left for a person, and how many matched lines a person found wrong.
 */
export function DeskReport() {
  const t = useT();
  const [data, setData] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getReport()
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : t("Could not load the report")));
  }, [t]);

  const total = data?.total;
  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("Accuracy report")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{t("How the reading held up on your own orders. A line counts as wrong only when a person checked it and had to change or remove it.")}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <button type="button" className={ghostBtn} onClick={() => window.print()}>{t("Print")}</button>
          <a href={reportExportUrl} className={ghostBtn}>{t("Download every line (CSV)")}</a>
        </div>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {data === null || !total ? (
        !error && <p className="mt-6 text-sm text-slate-500">{t("Loading…")}</p>
      ) : total.orders === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-base font-semibold text-slate-900">{t("Nothing to report yet")}</p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-slate-600">{t("Read some of your past orders on the order desk and check their lines. The report fills in as you go.")}</p>
          <Link href="/desk" className={`${ghostBtn} mt-4 inline-block`}>{t("Go to the order desk")}</Link>
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label={t("Orders read")} value={total.orders} sub={t("{n} fully checked", { n: data.reviewedOrders })} />
            <Stat label={t("Lines read")} value={total.lines} sub={t("{n} checked by a person", { n: total.reviewed })} />
            <Stat label={t("Matched")} value={total.matched} sub={t("{p} of lines read", { p: percent(total.matched, total.lines) })} tone="green" />
            <Stat label={t("Flagged")} value={total.flagged} sub={t("{p} of lines read", { p: percent(total.flagged, total.lines) })} tone="amber" />
            <Stat label={t("Found wrong")} value={total.wrong + total.missed} sub={t("{wrong} wrong, {missed} missed", { wrong: total.wrong, missed: total.missed })} />
            <Stat label={t("Accuracy")} value={accuracyText(total.accuracy)} sub={t("of matches checked")} />
          </div>

          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold">{t("Where every line stands")}</h2>
            <p className="mb-3 mt-0.5 text-xs text-slate-500">{t("{n} lines read from {orders} orders.", { n: total.lines, orders: total.orders })} {total.missed > 0 ? t("{n} more lines were missed by the reader and added by a person.", { n: total.missed }) : ""}</p>
            <Outcome tally={total} />
            {total.wrong > 0 && (
              <p className="mt-3 text-sm text-slate-700">
                {t("What was wrong on matched lines:")} {[["product", "the product"], ["quantity", "the quantity"], ["unit", "the unit"], ["notOrdered", "not part of the order"]].filter(([k]) => data.wrongKinds[k as keyof Report["wrongKinds"]] > 0).map(([k, label]) => `${t(label!)} (${data.wrongKinds[k as keyof Report["wrongKinds"]]})`).join(", ")}.
              </p>
            )}
            {data.readSeconds && <p className="mt-2 text-sm text-slate-700">{t("Time to a draft: {median} s typically, {slowest} s at the slowest.", { median: seconds(data.readSeconds.median), slowest: seconds(data.readSeconds.slowest) })}</p>}
          </section>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">{t("By how the order arrived")}</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500"><tr><th scope="col" className="px-3 py-2 text-start font-medium">{t("Received as")}</th>{HEAD.map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{t(h)}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">{data.bySource.map((s) => <TallyRow key={s.source} name={t(SOURCE_LABEL[s.source])} tally={s} />)}</tbody>
                </table>
              </div>
            </section>
            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">{t("By the confidence shown")}</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500"><tr><th scope="col" className="px-3 py-2 text-start font-medium">{t("Confidence")}</th>{HEAD.map((h) => <th key={h} scope="col" className="px-3 py-2 text-start font-medium">{t(h)}</th>)}</tr></thead>
                  <tbody className="divide-y divide-slate-100">{data.byConfidence.map((c) => <TallyRow key={c.confidence} name={t(CONFIDENCE_LABEL[c.confidence])} tally={c} />)}</tbody>
                </table>
              </div>
            </section>
          </div>

          <section className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">{t("Order by order")}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>{["Order", "Customer", "Received as", "Status", ...HEAD, "Missed", "Read"].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 text-start font-medium">{t(h)}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.orders.map((o) => (
                    <tr key={o.id}>
                      <td className="px-3 py-2"><Link href={`/desk/orders/${o.id}`} className="font-semibold text-brand hover:underline">#{o.number}</Link></td>
                      <td className="max-w-[12rem] truncate px-3 py-2">{o.customer ? <bdi>{o.customer}</bdi> : "–"}</td>
                      <td className="px-3 py-2">{t(SOURCE_LABEL[o.source])}</td>
                      <td className="whitespace-nowrap px-3 py-2">{o.status === "reviewed" ? <Badge tone="green">{t("Checked")}</Badge> : <Badge tone="amber">{t("Being checked")}</Badge>}</td>
                      <td className={cell}>{o.lines}</td>
                      <td className={cell}>{o.matched}</td>
                      <td className={cell}>{o.flagged}</td>
                      <td className={cell}>{o.correct}</td>
                      <td className={cell}>{o.wrong}</td>
                      <td className={`${cell} font-semibold`}>{accuracyText(o.accuracy)}</td>
                      <td className={cell}>{o.missed}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-slate-500">{when(o.createdAt, localZone())}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="mt-5 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700 shadow-sm">
            <h2 className="text-sm font-semibold text-slate-900">{t("How to read this")}</h2>
            <ul className="mt-2 list-disc space-y-1 ps-5">
              <li>{t("Matched: the reader chose a product, quantity and unit and raised no flag.")}</li>
              <li>{t("Flagged: the reader left the product, quantity or unit for a person, with its reason. A flag is not an error.")}</li>
              <li>{t("Found wrong: a matched line that a person had to change or remove, or a line of the order the reader did not see.")}</li>
              <li>{t("Accuracy: of the matched lines a person has checked, the share that were right.")}</li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
}

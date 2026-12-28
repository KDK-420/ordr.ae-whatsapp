"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { accuracyText, createOrder, type DeskSource, fileToBase64, getOverview, localZone, loadSampleProducts, MAX_FILE_BYTES, type Overview, percent, SOURCE_LABEL } from "@/lib/desk";
import { Badge, field, ghostBtn, primaryBtn, smallBtn, Stat } from "@/components/sales/ui";

const NOTICE_KEY = "ordr.desk.notice";

/**
 * The order desk: read a customer's order as it arrived (pasted WhatsApp text, a PDF, an Excel
 * sheet) into a draft against the company's product list, and the orders read so far.
 */
export function OrderDesk() {
  const t = useT();
  const router = useRouter();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<DeskSource>("text");
  const [text, setText] = useState("");
  const [customer, setCustomer] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const picker = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await getOverview());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the order desk"));
    }
  }, [t]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  // While an order is being read, count the seconds: a draft should be there well within a minute.
  useEffect(() => {
    if (!busy) return;
    setSeconds(0);
    const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);

  function choose(e: ChangeEvent<HTMLInputElement>) {
    const chosen = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!chosen) return;
    const limit = tab === "pdf" ? MAX_FILE_BYTES.pdf : MAX_FILE_BYTES.sheet;
    if (chosen.size > limit) return setError(t("This file is too large. The limit is {n} MB.", { n: limit / 1024 / 1024 }));
    setError(null);
    setFile(chosen);
  }

  async function read() {
    setBusy(true);
    setError(null);
    try {
      const name = customer.trim() || null;
      const res = tab === "text" ? await createOrder({ source: "text", text, customer: name }) : await createOrder({ source: tab, filename: file!.name, data: await fileToBase64(file!), customer: name });
      if (res.notice) window.sessionStorage.setItem(NOTICE_KEY, JSON.stringify({ id: res.order.id, text: res.notice }));
      router.push(`/desk/orders/${res.order.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not read this order"));
      setBusy(false);
    }
  }

  async function sample() {
    setBusy(true);
    try {
      await loadSampleProducts();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the sample list"));
    } finally {
      setBusy(false);
    }
  }

  const tally = data?.tally;
  const ready = tab === "text" ? text.trim().length >= 3 : !!file;
  const tabs: Array<{ id: DeskSource; label: string }> = [
    { id: "text", label: "Paste text" },
    { id: "pdf", label: "PDF" },
    { id: "excel", label: "Excel or CSV" },
  ];

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("Order desk")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{t("Bring in a customer's order as it arrived. It is read into a draft against your product list; anything unclear is left for you to decide, with the original beside it.")}</p>
        </div>
        <Link href="/desk/report" className={ghostBtn}>{t("Accuracy report")}</Link>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}

      {data === null ? (
        <p className="mt-6 text-sm text-slate-500">{t("Loading…")}</p>
      ) : data.products === 0 ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-base font-semibold text-slate-900">{t("Start with your product list")}</p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-slate-600">{t("Orders are matched to your own products, so the list comes first: an Excel or CSV file with the code, name, pack size and unit of each product.")}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link href="/desk/products" className={primaryBtn}>{t("Import your product list")}</Link>
            <button type="button" className={ghostBtn} disabled={busy} onClick={sample}>{t("Try with a sample list")}</button>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <Stat label={t("Products in your list")} value={data.products.toLocaleString("en")} />
            <Stat label={t("Orders read")} value={tally!.orders} />
            <Stat label={t("Lines matched")} value={tally!.matched} sub={t("{p} of lines read", { p: percent(tally!.matched, tally!.lines) })} tone="green" />
            <Stat label={t("Lines flagged")} value={tally!.flagged} sub={t("left for a person")} tone="amber" />
            <Stat label={t("Found wrong")} value={tally!.wrong + tally!.missed} sub={t("after checking")} />
            <Stat label={t("Accuracy")} value={accuracyText(tally!.accuracy)} sub={t("of matches checked")} />
          </div>

          <section className="mt-5 rounded-xl border border-slate-200 bg-white shadow-sm" aria-label={t("Read a new order")}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold">{t("Read a new order")}</h2>
              <div role="tablist" className="flex rounded-lg bg-slate-100 p-0.5 text-sm">
                {tabs.map((x) => (
                  <button key={x.id} type="button" role="tab" aria-selected={tab === x.id} disabled={busy} onClick={() => { setTab(x.id); setFile(null); setError(null); }} className={`rounded-md px-3 py-1.5 font-medium ${tab === x.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                    {t(x.label)}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4 p-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
              <div className="min-w-0">
                {tab === "text" ? (
                  <>
                    <textarea value={text} onChange={(e) => setText(e.target.value)} dir="auto" rows={9} disabled={busy} placeholder={t("Paste the WhatsApp message or email here, exactly as the customer sent it. English, Arabic or both.")} className={`${field} font-mono leading-relaxed`} aria-label={t("The order")} />
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{t("Try a sample:")}</span>
                      {data.samples.map((s) => (
                        <button key={s.name} type="button" className={smallBtn} disabled={busy} onClick={() => { setText(s.text); setCustomer(s.customer); }}>{t(s.name)}</button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="grid min-h-48 place-items-center rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
                    <div>
                      <p className="text-sm font-medium text-slate-900">{file ? file.name : t(tab === "pdf" ? "Choose the order PDF" : "Choose the order sheet")}</p>
                      <p className="mt-1 text-xs text-slate-500">{file ? `${Math.max(1, Math.round(file.size / 1024)).toLocaleString("en")} KB` : t(tab === "pdf" ? "A purchase order as the customer sent it. Up to 4 MB." : "An .xlsx or .csv file as the customer sent it. Up to 5 MB.")}</p>
                      <button type="button" className={`${ghostBtn} mt-3`} disabled={busy} onClick={() => picker.current?.click()}>{t(file ? "Choose another file" : "Choose a file")}</button>
                      <input ref={picker} type="file" hidden accept={tab === "pdf" ? "application/pdf,.pdf" : ".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"} onChange={choose} />
                      {tab === "pdf" && !data.assistant && <p className="mx-auto mt-3 max-w-sm text-xs text-amber-800">{t("The assistant is not switched on for this account, and a PDF needs it. Paste the order as text instead.")}</p>}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-3">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium text-slate-700">{t("Customer")}</span>
                  <input value={customer} onChange={(e) => setCustomer(e.target.value)} dir="auto" maxLength={120} disabled={busy} placeholder={t("Optional")} className={field} />
                </label>
                <button type="button" className={primaryBtn} disabled={busy || !ready} onClick={read}>{busy ? t("Reading… {n} s", { n: seconds }) : t("Read this order")}</button>
                <p className="text-xs leading-relaxed text-slate-500">{t(data.assistant ? "The assistant reads the order and chooses among your products. Unclear lines are flagged, never guessed." : "The assistant is not switched on for this account, so orders are read by simple rules. They handle clear typed orders and sheets.")}</p>
              </div>
            </div>
          </section>

          <section className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">{t("Orders read")}</h2>
            {data.orders.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-600">{t("No orders yet. Paste one above, or try a sample.")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>
                      {["Order", "Customer", "Received as", "Lines", "Matched", "Flagged", "Status", "Read"].map((h) => (
                        <th key={h} scope="col" className="px-4 py-2 text-start font-medium">{t(h)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.orders.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5"><Link href={`/desk/orders/${o.id}`} className="font-semibold text-brand hover:underline">#{o.number}</Link></td>
                        <td className="max-w-[14rem] truncate px-4 py-2.5">{o.customer ? <bdi>{o.customer}</bdi> : <span className="text-slate-400">–</span>}</td>
                        <td className="px-4 py-2.5">{t(SOURCE_LABEL[o.source])}</td>
                        <td className="px-4 py-2.5 tabular-nums">{o.lineCount}</td>
                        <td className="px-4 py-2.5 tabular-nums">{o.tally.matched}</td>
                        <td className="px-4 py-2.5 tabular-nums">{o.tally.flagged}</td>
                        <td className="px-4 py-2.5">{o.status === "reviewed" ? <Badge tone="green">{t("Checked")}</Badge> : <Badge tone="amber">{t("{n} to check", { n: o.waiting })}</Badge>}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-slate-500">{when(o.createdAt, localZone())}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** The message a reader left for the person who opens the order it just read; shown once. */
export function takeNotice(orderId: string): string | null {
  try {
    const raw = window.sessionStorage.getItem(NOTICE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { id: string; text: string };
    if (saved.id !== orderId) return null;
    window.sessionStorage.removeItem(NOTICE_KEY);
    return saved.text;
  } catch {
    return null;
  }
}

"use client";

import { type ChangeEvent, useCallback, useEffect, useRef, useState } from "react";
import { me as whoAmI } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { clearProducts, type DeskProduct, type Field, fileToBase64, type ImportPreview, importProducts, listProducts, loadSampleProducts, MAX_FILE_BYTES } from "@/lib/desk";
import { dangerBtn, Dialog, field, ghostBtn, primaryBtn, smallBtn, smallField } from "@/components/sales/ui";

const FIELDS: Array<{ key: Field; label: string; hint: string }> = [
  { key: "code", label: "Product code", hint: "As in your ERP" },
  { key: "name", label: "Name", hint: "Needed" },
  { key: "pack", label: "Pack size", hint: "12 x 1 L, 50 kg" },
  { key: "unit", label: "Unit", hint: "Carton, bag, piece" },
  { key: "keywords", label: "Other names", hint: "Arabic name, nicknames" },
];
const SAMPLE_CSV = "Code,Name,Pack size,Unit,Other names\r\nFB-1002,Basmati Rice Long Grain,20 kg,bag,أرز بسمتي\r\nFB-1080,Drinking Water,24 x 500 ml,carton,ماء صغير\r\n";

/** The company's own product list: what every order is matched to. Imported from Excel or CSV. */
export function DeskProducts() {
  const t = useT();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [data, setData] = useState<{ total: number; pageSize: number; products: DeskProduct[] } | null>(null);
  const [owner, setOwner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState<{ filename: string; data: string } | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [replace, setReplace] = useState(false);
  const [emptying, setEmptying] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await listProducts(q, page));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the product list"));
    }
  }, [q, page, t]);
  useEffect(() => {
    const timer = setTimeout(() => void refresh(), q ? 200 : 0);
    return () => clearTimeout(timer);
  }, [refresh, q]);
  useEffect(() => {
    whoAmI().then((s) => setOwner(s.user.role === "owner")).catch(() => undefined);
  }, []);

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setDone(null);
    if (file.size > MAX_FILE_BYTES.sheet) return setError(t("This file is too large. The limit is {n} MB.", { n: MAX_FILE_BYTES.sheet / 1024 / 1024 }));
    setBusy(true);
    try {
      const next = { filename: file.name, data: await fileToBase64(file) };
      setPreview(await importProducts({ ...next, dryRun: true }));
      setUpload(next);
      setReplace(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not read this file"));
    } finally {
      setBusy(false);
    }
  }

  async function remap(key: Field, column: number) {
    if (!upload || !preview) return;
    setBusy(true);
    try {
      setPreview(await importProducts({ ...upload, mapping: { ...preview.mapping, [key]: column }, dryRun: true, replace }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not read this file"));
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!upload || !preview) return;
    setBusy(true);
    try {
      const res = await importProducts({ ...upload, mapping: preview.mapping, replace });
      setDone(t("{created} products added, {updated} updated.", { created: res.created, updated: res.updated }));
      setUpload(null);
      setPreview(null);
      setPage(0);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not import"));
    } finally {
      setBusy(false);
    }
  }

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setDone(null);
    try {
      await action();
      setPage(0);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
    } finally {
      setBusy(false);
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const empty = data !== null && data.total === 0 && !q;
  const sampleLink = `data:text/csv;charset=utf-8,${encodeURIComponent(`\ufeff${SAMPLE_CSV}`)}`;

  return (
    <div className="max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("Product list")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{t("Your own products, with the codes your ERP uses. Every order is matched to this list, so a draft always names a product you sell.")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primaryBtn} disabled={busy} onClick={() => picker.current?.click()}>{t("Import from Excel or CSV")}</button>
          <input ref={picker} type="file" hidden accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={choose} />
        </div>
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {done && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{done}</p>}

      {empty ? (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <p className="text-base font-semibold text-slate-900">{t("No products yet")}</p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-slate-600">{t("Export your item list from your ERP as Excel or CSV and import it here. It needs a name for each product; the code, pack size and unit make the matching exact.")}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className={primaryBtn} disabled={busy} onClick={() => picker.current?.click()}>{t("Choose a file")}</button>
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => act(loadSampleProducts)}>{t("Try with a sample list")}</button>
            <a href={sampleLink} download="product-list-example.csv" className={ghostBtn}>{t("Download an example file")}</a>
          </div>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <input value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} dir="auto" placeholder={t("Search by code or name")} className={`${field} max-w-sm`} aria-label={t("Search products")} />
            <p className="text-sm text-slate-600">{data ? t("{n} products", { n: data.total.toLocaleString("en") }) : ""}</p>
          </div>
          <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    {["Code", "Name", "Pack size", "Unit", "Other names"].map((h) => (
                      <th key={h} scope="col" className="px-4 py-2 text-start font-medium">{t(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data === null ? (
                    <tr><td colSpan={5} className="px-4 py-4 text-slate-500">{t("Loading…")}</td></tr>
                  ) : data.products.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-6 text-center text-slate-600">{t("Nothing in your product list fits.")}</td></tr>
                  ) : (
                    data.products.map((p) => (
                      <tr key={p.id}>
                        <td className="whitespace-nowrap px-4 py-2 font-mono text-xs text-slate-600">{p.code}</td>
                        <td className="px-4 py-2 font-medium text-slate-900" dir="auto">{p.name}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-slate-700">{p.pack ?? ""}</td>
                        <td className="whitespace-nowrap px-4 py-2 text-slate-700">{p.unit ?? ""}</td>
                        <td className="max-w-[16rem] truncate px-4 py-2 text-slate-500" dir="auto">{p.keywords ?? ""}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <button type="button" className={smallBtn} disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>{t("Previous")}</button>
              <span>{t("Page {n} of {all}", { n: page + 1, all: pages })}</span>
              <button type="button" className={smallBtn} disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>{t("Next")}</button>
            </div>
            {owner && <button type="button" className="text-xs font-medium text-red-700 hover:underline" onClick={() => setEmptying(true)}>{t("Empty the product list")}</button>}
          </div>
        </>
      )}

      {upload && preview && (
        <Dialog title={t("Import products from {file}", { file: upload.filename })} onClose={() => { setUpload(null); setPreview(null); }} wide>
          <p className="text-sm text-slate-600">{t("Check which column is which. The first rows are shown below as they would be imported.")}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 md:grid-cols-3">
            {FIELDS.map((f) => (
              <label key={f.key} className="block text-sm">
                <span className="mb-1 block font-medium text-slate-700">{t(f.label)}</span>
                <select value={preview.mapping[f.key]} disabled={busy} onChange={(e) => remap(f.key, Number(e.target.value))} className={smallField}>
                  <option value={-1}>{t(f.key === "code" ? "Not in this file (use the name)" : "Not in this file")}</option>
                  {preview.columns.map((c, i) => (
                    <option key={i} value={i}>{c}</option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-slate-500">{t(f.hint)}</span>
              </label>
            ))}
          </div>
          {preview.mapping.name < 0 ? (
            <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">{t("Choose which column holds the product name.")}</p>
          ) : (
            <>
              <div className="mt-4 overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[520px] text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-500">
                    <tr>{FIELDS.map((f) => <th key={f.key} scope="col" className="px-3 py-1.5 text-start font-medium">{t(f.label)}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preview.sample.map((r, i) => (
                      <tr key={i}>
                        <td className="px-3 py-1.5 font-mono text-xs">{r.code}</td>
                        <td className="px-3 py-1.5" dir="auto">{r.name}</td>
                        <td className="px-3 py-1.5">{r.pack ?? ""}</td>
                        <td className="px-3 py-1.5">{r.unit ?? ""}</td>
                        <td className="px-3 py-1.5" dir="auto">{r.keywords ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-sm text-slate-800">
                {t("{rows} rows: {created} new products, {updated} already in the list and updated.", { rows: preview.rows.toLocaleString("en"), created: preview.created.toLocaleString("en"), updated: preview.updated.toLocaleString("en") })}
                {preview.rows - preview.created - preview.updated > 0 ? ` ${preview.rows - preview.created - preview.updated === 1 ? t("1 row cannot be imported.") : t("{n} rows cannot be imported.", { n: preview.rows - preview.created - preview.updated })}` : ""}
              </p>
              {preview.skipped.length > 0 && (
                <ul className="mt-2 max-h-28 overflow-y-auto rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                  {preview.skipped.map((s) => (
                    <li key={s.row}>{t("Row {n}: {why}", { n: s.row, why: s.reason })}</li>
                  ))}
                </ul>
              )}
              {preview.truncated && <p className="mt-2 text-xs text-amber-800">{t("This file is longer than one import takes. Import the rest as a second file.")}</p>}
            </>
          )}
          <label className="mt-4 flex items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" checked={replace} disabled={busy} onChange={(e) => setReplace(e.target.checked)} className="mt-0.5" />
            <span>{t("Replace the whole list with this file. Products that are not in the file are removed.")}</span>
          </label>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className={ghostBtn} onClick={() => { setUpload(null); setPreview(null); }}>{t("Cancel")}</button>
            <button type="button" className={primaryBtn} disabled={busy || preview.mapping.name < 0 || preview.created + preview.updated === 0} onClick={run}>{busy ? t("Working…") : t("Import {n} products", { n: (preview.created + preview.updated).toLocaleString("en") })}</button>
          </div>
        </Dialog>
      )}

      {emptying && (
        <Dialog title={t("Empty the product list?")} onClose={() => setEmptying(false)}>
          <p className="text-sm text-slate-700">{t("Every product is removed. Orders already read keep the products named on their lines. New orders cannot be read until a list is imported again.")}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ghostBtn} onClick={() => setEmptying(false)}>{t("Keep the list")}</button>
            <button type="button" className={dangerBtn} disabled={busy} onClick={async () => { await act(clearProducts); setEmptying(false); }}>{t("Empty the list")}</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

"use client";

import QRCode from "qrcode";
import { useEffect, useMemo, useState } from "react";
import { me } from "@/lib/api";
import { useT } from "@/lib/i18n";

const MAX_TABLES = 100;

/** The labels to print: "1-12" style counts become T1..T12, or a typed list is used as written. */
function labelsFrom(count: number, custom: string): string[] {
  const typed = custom
    .split(/[,\n]/)
    .map((l) => l.trim())
    .filter((l) => /^[\p{L}\p{N} ._-]{1,20}$/u.test(l));
  if (typed.length) return [...new Set(typed)].slice(0, MAX_TABLES);
  return Array.from({ length: Math.min(Math.max(count, 0), MAX_TABLES) }, (_, i) => `T${i + 1}`);
}

/** Staff print one QR code per table. Scanning it opens the menu already set to that table. */
export default function TablesPage() {
  const t = useT();
  const [slug, setSlug] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [count, setCount] = useState(10);
  const [custom, setCustom] = useState("");
  const [codes, setCodes] = useState<Record<string, string>>({});
  const labels = useMemo(() => labelsFrom(count, custom), [count, custom]);

  useEffect(() => {
    me()
      .then((s) => {
        setSlug(s.tenant?.slug ?? null);
        setName(s.tenant?.name ?? "");
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!slug) return;
    let live = true;
    void (async () => {
      const next: Record<string, string> = {};
      for (const label of labels) {
        next[label] = await QRCode.toDataURL(`https://${slug}.ordr.ae/menu?table=${encodeURIComponent(label)}`, { margin: 1, width: 420, errorCorrectionLevel: "M" });
      }
      if (live) setCodes(next);
    })();
    return () => {
      live = false;
    };
  }, [slug, labels]);

  return (
    <div>
      <div className="print:hidden">
        <h1 className="text-xl font-semibold">{t("Table QR codes")}</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-600">
          {t("Print one code per table. A guest scans it, sees the menu, orders and the order comes to that table. They pay at the table when they are done.")}
        </p>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="text-sm">
            <span className="block text-slate-600">{t("Number of tables")}</span>
            <input type="number" min={1} max={MAX_TABLES} value={count} onChange={(e) => setCount(Number(e.target.value) || 0)} className="mt-1 w-28 rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <label className="min-w-64 flex-1 text-sm">
            <span className="block text-slate-600">{t("Or your own names, separated by commas (for example Patio 1, Patio 2, Bar)")}</span>
            <input value={custom} onChange={(e) => setCustom(e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2" />
          </label>
          <button type="button" onClick={() => window.print()} disabled={!labels.length} className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">
            {t("Print")}
          </button>
        </div>
      </div>
      <div className="mt-6 grid grid-cols-2 gap-4 print:mt-0 print:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
        {labels.map((label) => (
          <figure key={label} className="break-inside-avoid rounded-xl border border-slate-200 bg-white p-4 text-center print:border-slate-400">
            <figcaption className="text-xs font-semibold uppercase tracking-wide text-slate-500">{name}</figcaption>
            {codes[label] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={codes[label]} alt={`${t("Table")} ${label}`} className="mx-auto my-2 h-auto w-full max-w-52" />
            ) : (
              <div className="mx-auto my-2 aspect-square w-full max-w-52 rounded bg-slate-100" />
            )}
            <p className="text-2xl font-extrabold">{label}</p>
            <p className="text-xs text-slate-500">{t("Scan to order")}</p>
          </figure>
        ))}
      </div>
    </div>
  );
}

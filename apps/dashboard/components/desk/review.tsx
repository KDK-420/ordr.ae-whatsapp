"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { addLine, type Confidence, CONFIDENCE_LABEL, confirmUnflagged, deleteOrder, type DeskLine, type DeskOrder, fileUrl, finishOrder, FLAG_LABEL, getOrder, localZone, productLine, type ProductRef, reopenOrder, reviewLine, searchProducts, SOURCE_LABEL } from "@/lib/desk";
import { Badge, dangerBtn, Dialog, ghostBtn, primaryBtn, smallBtn, smallField } from "@/components/sales/ui";
import { takeNotice } from "./orders";

const CONFIDENCE_TONE: Record<Confidence, "green" | "amber" | "red"> = { high: "green", medium: "amber", low: "red" };
const show = (n: number | null): string => (n === null ? "?" : String(n));

/** A box to find one product in the list by code or words. */
function ProductPicker({ value, onChange, autoFocus }: { value: ProductRef | null; onChange: (p: ProductRef | null) => void; autoFocus?: boolean }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProductRef[] | null>(null);
  useEffect(() => {
    if (!q.trim()) return setHits(null);
    let live = true;
    const timer = setTimeout(() => {
      searchProducts(q)
        .then((r) => live && setHits(r.products))
        .catch(() => live && setHits([]));
    }, 180);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [q]);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-300 bg-slate-50 px-2 py-1.5 text-sm">
        <span className="min-w-0">
          <span className="font-mono text-xs text-slate-500">{value.code}</span> <span className="font-medium text-slate-900">{productLine(value)}</span>
        </span>
        <button type="button" className="shrink-0 text-xs font-medium text-brand hover:underline" onClick={() => onChange(null)}>{t("Change")}</button>
      </div>
    );
  }
  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} dir="auto" autoFocus={autoFocus} placeholder={t("Search your products by code or name")} className={smallField} aria-label={t("Search products")} />
      {hits && (
        <ul className="mt-1 max-h-56 overflow-y-auto rounded-md border border-slate-200 bg-white text-sm shadow-sm">
          {hits.length === 0 ? (
            <li className="px-3 py-2 text-slate-500">{t("Nothing in your product list fits.")}</li>
          ) : (
            hits.map((p) => (
              <li key={p.id}>
                <button type="button" className="block w-full px-3 py-1.5 text-start hover:bg-slate-50" onClick={() => { onChange(p); setQ(""); setHits(null); }}>
                  <span className="font-mono text-xs text-slate-500">{p.code}</span> <span className="text-slate-900">{productLine(p)}</span>
                  {p.unit && <span className="text-xs text-slate-500"> · {p.unit}</span>}
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/** The form to correct a line, or to add one the reader missed. */
function LineForm({ start, withWritten, busy, onSave, onCancel }: { start: { product: ProductRef | null; quantity: number | null; unit: string | null }; withWritten?: boolean; busy: boolean; onSave: (v: { product: ProductRef; quantity: number; unit: string | null; asWritten: string }) => void; onCancel: () => void }) {
  const t = useT();
  const [product, setProduct] = useState<ProductRef | null>(start.product);
  const [quantity, setQuantity] = useState(start.quantity === null ? "" : String(start.quantity));
  const [unit, setUnit] = useState(start.unit ?? "");
  const [written, setWritten] = useState("");
  const n = Number(quantity);
  const ok = !!product && quantity.trim() !== "" && Number.isFinite(n) && n > 0;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (ok) onSave({ product: product!, quantity: n, unit: unit.trim() || null, asWritten: written.trim() });
  }
  return (
    <form onSubmit={submit} className="grid gap-2">
      {withWritten && (
        <label className="block text-xs font-medium text-slate-600">
          {t("What the order says (optional)")}
          <input value={written} onChange={(e) => setWritten(e.target.value)} dir="auto" maxLength={300} className={`${smallField} mt-1`} />
        </label>
      )}
      <div>
        <span className="mb-1 block text-xs font-medium text-slate-600">{t("Product")}</span>
        <ProductPicker value={product} onChange={(p) => { setProduct(p); if (p && !unit.trim() && p.unit) setUnit(p.unit.toLowerCase()); }} autoFocus={!start.product} />
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="block w-24 text-xs font-medium text-slate-600">
          {t("Quantity")}
          <input value={quantity} onChange={(e) => setQuantity(e.target.value)} inputMode="decimal" className={`${smallField} mt-1`} />
        </label>
        <label className="block w-28 text-xs font-medium text-slate-600">
          {t("Unit")}
          <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={30} className={`${smallField} mt-1`} />
        </label>
        <button type="submit" className={`${primaryBtn} !px-3 !py-1.5`} disabled={busy || !ok}>{t("Save")}</button>
        <button type="button" className={`${ghostBtn} !py-1.5`} onClick={onCancel}>{t("Cancel")}</button>
      </div>
    </form>
  );
}

/** The original order, as it arrived. Lines the reader took an order line from are marked, so nothing is skipped unseen. */
function Original({ order, active }: { order: DeskOrder; active: DeskLine | null }) {
  const t = useT();
  const marks = useMemo(() => order.lines.filter((l) => l.origin === "reader" && l.asWritten), [order.lines]);
  const toneFor = (text: string): "flag" | "match" | null => {
    const from = marks.filter((l) => text.includes(l.asWritten) || l.asWritten.includes(text.trim()));
    if (!from.length || !text.trim()) return null;
    return from.some((l) => l.flags.length) ? "flag" : "match";
  };
  const isActive = (text: string): boolean => !!active?.asWritten && !!text.trim() && (text.includes(active.asWritten) || active.asWritten.includes(text.trim()));
  const dot = (tone: "flag" | "match" | null) => <span aria-hidden="true" className={`mt-[0.55em] h-1.5 w-1.5 shrink-0 rounded-full ${tone === "flag" ? "bg-amber-500" : tone === "match" ? "bg-emerald-500" : "bg-transparent"}`} />;

  if (order.source === "pdf") {
    return (
      <div className="flex h-full min-h-[24rem] flex-col">
        <object data={fileUrl(order.id)} type="application/pdf" className="min-h-0 w-full flex-1 rounded-lg border border-slate-200 bg-slate-50" aria-label={t("The original PDF")}>
          <p className="p-4 text-sm text-slate-600">{t("This browser cannot show the PDF here.")}</p>
        </object>
        <a href={fileUrl(order.id)} target="_blank" rel="noreferrer" className="mt-2 text-sm font-medium text-brand hover:underline">{t("Open the PDF in a new tab")}</a>
      </div>
    );
  }
  if (order.cells) {
    return (
      <div className="overflow-auto rounded-lg border border-slate-200">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-slate-100">
            {order.cells.map((row, r) => {
              const joined = row.filter(Boolean).join(" | ");
              return (
                <tr key={r} className={isActive(joined) ? "bg-amber-100" : ""}>
                  <td className="w-4 ps-2 align-top">{dot(toneFor(joined))}</td>
                  {row.map((cell, c) => (
                    <td key={c} dir="auto" className="whitespace-nowrap px-2 py-1.5 text-slate-800">{cell}</td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div dir="auto" className="rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[13px] leading-relaxed text-slate-800">
      {(order.text ?? "").split("\n").map((line, i) => (
        <div key={i} className={`flex gap-2 rounded px-1 ${isActive(line) ? "bg-amber-100" : ""}`}>
          {dot(toneFor(line))}
          <span className="min-w-0 whitespace-pre-wrap break-words">{line || "\u00a0"}</span>
        </div>
      ))}
    </div>
  );
}

/**
 * The check: the order as it arrived on one side, the draft on the other. Each line is confirmed,
 * corrected or removed by a person; what they decide is what the accuracy report counts.
 */
export function OrderReview({ id }: { id: string }) {
  const t = useT();
  const router = useRouter();
  const [order, setOrder] = useState<DeskOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    setNotice(takeNotice(id));
    getOrder(id)
      .then((r) => setOrder(r.order))
      .catch((err) => setError(err instanceof Error ? err.message : t("Could not load this order")));
  }, [id, t]);

  const run = useCallback(
    async (action: () => Promise<{ order: DeskOrder }>): Promise<boolean> => {
      setBusy(true);
      try {
        setOrder((await action()).order);
        setError(null);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : t("Could not save"));
        return false;
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  if (!order) {
    return (
      <div className="max-w-6xl">
        <Link href="/desk" className="text-sm font-medium text-brand hover:underline">← {t("Order desk")}</Link>
        {error ? <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p> : <p className="mt-4 text-sm text-slate-500">{t("Loading…")}</p>}
      </div>
    );
  }

  const done = order.status === "reviewed";
  const readerLines = order.lines.filter((l) => l.origin === "reader");
  const decided = order.lines.length - order.waiting;
  const unflaggedWaiting = order.lines.filter((l) => l.review === "pending" && !l.flags.length).length;
  const active = order.lines.find((l) => l.id === (editing ?? hover)) ?? null;

  return (
    <div className="max-w-7xl">
      <Link href="/desk" className="text-sm font-medium text-brand hover:underline">← {t("Order desk")}</Link>
      <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold">
            <span>{t("Order #{n}", { n: order.number })}</span>
            {order.customer && <span dir="auto" className="truncate font-normal text-slate-600">· {order.customer}</span>}
            {done ? <Badge tone="green">{t("Checked")}</Badge> : <Badge tone="amber">{t("{n} to check", { n: order.waiting })}</Badge>}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t("Received as {kind}", { kind: t(SOURCE_LABEL[order.source]) })}
            {order.filename ? ` (${order.filename})` : ""} · {t(order.reader === "assistant" ? "read by the assistant in {n} s" : "read by the simple rules in {n} s", { n: Math.max(1, Math.round(order.readMs / 1000)) })} · {when(order.createdAt, localZone())}
            {done && order.reviewedByName ? ` · ${t("checked by {name}", { name: order.reviewedByName })}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {done ? (
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => run(() => reopenOrder(order.id))}>{t("Reopen the check")}</button>
          ) : (
            <>
              {unflaggedWaiting > 0 && <button type="button" className={ghostBtn} disabled={busy} onClick={() => run(() => confirmUnflagged(order.id))}>{t("Mark the {n} unflagged lines correct", { n: unflaggedWaiting })}</button>}
              <button type="button" className={primaryBtn} disabled={busy || order.waiting > 0} title={order.waiting > 0 ? t("Decide every line first") : undefined} onClick={() => run(() => finishOrder(order.id))}>{t("Finish the check")}</button>
            </>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">{notice}</p>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="min-w-0 lg:sticky lg:top-4 lg:max-h-[calc(100dvh-2rem)] lg:self-start lg:overflow-y-auto" aria-label={t("The original order")}>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold">{t("The original order")}</h2>
            <p className="mb-3 mt-0.5 text-xs text-slate-500">{t("Exactly as it arrived. A green dot marks a line that was matched, an amber one a line left for you.")}</p>
            <Original order={order} active={active} />
          </div>
        </section>

        <section className="min-w-0" aria-label={t("The draft order")}>
          <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold">{t("The draft order")}</h2>
              <p className="text-xs text-slate-500">{t("{done} of {all} lines decided · {matched} matched, {flagged} flagged", { done: decided, all: order.lines.length, matched: order.tally.matched, flagged: order.tally.flagged })}</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {order.lines.map((line, i) => {
                const value = line.final ?? line.draft;
                const removed = line.review === "removed";
                const edge = removed ? "border-s-slate-300" : line.review === "confirmed" ? "border-s-emerald-500" : line.review === "changed" ? "border-s-sky-500" : line.flags.length ? "border-s-amber-400" : "border-s-transparent";
                return (
                  <li key={line.id} onMouseEnter={() => setHover(line.id)} onMouseLeave={() => setHover(null)} className={`border-s-4 px-4 py-3 ${edge} ${removed ? "bg-slate-50" : ""}`}>
                    <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                      <span className="w-5 shrink-0 pt-0.5 text-xs tabular-nums text-slate-400">{i + 1}</span>
                      <div className="min-w-0 flex-1 basis-64">
                        <p dir="auto" className="font-mono text-xs text-slate-500">{line.origin === "reviewer" ? line.asWritten || t("Added by hand") : line.asWritten}</p>
                        {editing === line.id ? (
                          <div className="mt-2">
                            <LineForm
                              start={value}
                              busy={busy}
                              onCancel={() => setEditing(null)}
                              onSave={async (v) => {
                                if (await run(() => reviewLine(order.id, line.id, { action: "change", productId: v.product.id, quantity: v.quantity, unit: v.unit }))) setEditing(null);
                              }}
                            />
                          </div>
                        ) : (
                          <p className={`mt-1 text-sm ${removed ? "text-slate-400 line-through" : "text-slate-900"}`}>
                            {value.product ? (
                              <>
                                <span className="font-mono text-xs text-slate-500">{value.product.code}</span> <span className="font-semibold">{value.product.name}</span>
                                {value.product.pack && <span className="text-slate-500"> · {value.product.pack}</span>}
                              </>
                            ) : (
                              <span className="font-semibold text-amber-800">{t("No product chosen")}</span>
                            )}
                          </p>
                        )}
                      </div>
                      {editing !== line.id && (
                        <>
                          <p className={`w-28 shrink-0 text-sm tabular-nums ${removed ? "text-slate-400 line-through" : "text-slate-900"}`}>
                            <span className={`text-base font-semibold ${value.quantity === null ? "text-amber-700" : ""}`}>{show(value.quantity)}</span> <span className="text-slate-600">{value.unit ?? ""}</span>
                          </p>
                          <div className="flex w-24 shrink-0 flex-col items-start gap-1">
                            {line.origin === "reviewer" ? <Badge tone="blue">{t("Added")}</Badge> : <Badge tone={CONFIDENCE_TONE[line.confidence]}>{t(CONFIDENCE_LABEL[line.confidence])}</Badge>}
                            {line.review === "confirmed" && <span className="text-xs font-medium text-emerald-700">✓ {t("Correct")}</span>}
                            {line.review === "changed" && line.origin === "reader" && <span className="text-xs font-medium text-sky-700">{t("Corrected")}</span>}
                            {removed && <span className="text-xs font-medium text-slate-500">{t("Not in the order")}</span>}
                          </div>
                        </>
                      )}
                    </div>
                    {editing !== line.id && (
                      <>
                          {!done && (
                            <div className="ms-9 mt-2 flex flex-wrap items-center gap-1.5">
                              {line.review === "pending" ? (
                                <>
                                  {value.product && value.quantity !== null && <button type="button" className={`${smallBtn} !border-emerald-300 !text-emerald-800`} disabled={busy} onClick={() => run(() => reviewLine(order.id, line.id, { action: "confirm" }))}>{t("Correct")}</button>}
                                  <button type="button" className={smallBtn} disabled={busy} onClick={() => setEditing(line.id)}>{t("Fix")}</button>
                                  <button type="button" className={smallBtn} disabled={busy} title={t("This is not a line of the order")} onClick={() => run(() => reviewLine(order.id, line.id, { action: "remove" }))}>{t("Remove")}</button>
                                </>
                              ) : line.origin === "reviewer" ? (
                                <button type="button" className={smallBtn} disabled={busy} onClick={() => run(() => reviewLine(order.id, line.id, { action: "remove" }))}>{t("Remove")}</button>
                              ) : (
                                <>
                                  {!removed && <button type="button" className={smallBtn} disabled={busy} onClick={() => setEditing(line.id)}>{t("Fix")}</button>}
                                  <button type="button" className={smallBtn} disabled={busy} onClick={() => run(() => reviewLine(order.id, line.id, { action: "reset" }))}>{t("Undo")}</button>
                                </>
                              )}
                            </div>
                          )}
                      </>
                    )}
                    {line.flags.length > 0 && line.review === "pending" && editing !== line.id && (
                      <div className="ms-9 mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                        <p>
                          <span className="font-semibold">{line.flags.map((f) => t(FLAG_LABEL[f])).join(" · ")}.</span> {line.note && <bdi lang="en">{line.note}</bdi>}
                        </p>
                        {!done && line.alternatives.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {[...(line.draft.product ? [line.draft.product] : []), ...line.alternatives].slice(0, 5).map((p) => (
                              <button key={p.id} type="button" disabled={busy} onClick={() => run(() => reviewLine(order.id, line.id, { action: "change", productId: p.id }))} className="rounded-md border border-amber-300 bg-white px-2 py-1 text-start text-xs text-slate-800 hover:border-amber-500 disabled:opacity-50">
                                <span className="font-mono text-slate-500">{p.code}</span> {productLine(p)}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    {line.flags.length === 0 && line.note && line.review === "pending" && editing !== line.id && <p className="ms-9 mt-1 text-xs text-slate-500"><bdi lang="en">{line.note}</bdi></p>}
                  </li>
                );
              })}
            </ul>
            {!done && (
              <div className="border-t border-slate-200 px-4 py-3">
                {adding ? (
                  <div className="max-w-xl">
                    <p className="mb-2 text-sm font-semibold">{t("Add a line the reader missed")}</p>
                    <LineForm
                      start={{ product: null, quantity: null, unit: null }}
                      withWritten
                      busy={busy}
                      onCancel={() => setAdding(false)}
                      onSave={async (v) => {
                        if (await run(() => addLine(order.id, { productId: v.product.id, quantity: v.quantity, unit: v.unit, asWritten: v.asWritten || null }))) setAdding(false);
                      }}
                    />
                  </div>
                ) : (
                  <button type="button" className={smallBtn} onClick={() => setAdding(true)}>+ {t("Add a line the reader missed")}</button>
                )}
              </div>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <p>{t("{n} lines read from the order.", { n: readerLines.length })} {t("What you decide here is what the accuracy report counts.")}</p>
            <button type="button" className="font-medium text-red-700 hover:underline" onClick={() => setRemoving(true)}>{t("Delete this order")}</button>
          </div>
        </section>
      </div>

      {removing && (
        <Dialog title={t("Delete this order?")} onClose={() => setRemoving(false)}>
          <p className="text-sm text-slate-700">{t("The order, its original and its lines are removed, and it no longer counts in the accuracy report. This cannot be undone.")}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={ghostBtn} onClick={() => setRemoving(false)}>{t("Keep it")}</button>
            <button
              type="button"
              className={dangerBtn}
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await deleteOrder(order.id);
                  router.replace("/desk");
                } catch (err) {
                  setError(err instanceof Error ? err.message : t("Could not delete"));
                  setRemoving(false);
                  setBusy(false);
                }
              }}
            >
              {t("Delete the order")}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

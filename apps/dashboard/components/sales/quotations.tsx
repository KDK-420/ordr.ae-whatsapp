"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { age, dayOf, formatLocale, money, when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import {
  type AccountRow,
  acceptOffer,
  closeQuotation,
  decideQuotation,
  draftQuotation,
  editQuotation,
  exportUrl,
  fromMinor,
  getAccount,
  getQuotation,
  type LineInput,
  listAccounts,
  listProducts,
  listQuotations,
  type Product,
  QUOTATION_LABEL,
  QUOTATION_TONE,
  type Quotation,
  type QuotationInput,
  type QuotationLine,
  quotationPdfUrl,
  reviseQuotation,
  type SalesMe,
  salesMe,
  sendQuotation,
  submitQuotation,
  toMinor,
  withdrawQuotation,
} from "@/lib/sales";
import { Avatar, BackToList, Badge, Card, dangerBtn, Desk, Dialog, Empty, ErrorNote, Fact, field, ghostBtn, isNarrow, Label, ListPane, MainPane, PaneHeader, primaryBtn, Row, Search, SidePane, smallBtn, smallField, useQuery, Views } from "./ui";

type Translate = (en: string, vars?: Record<string, string | number>) => string;
type ViewId = "waiting" | "open" | "sent" | "closed" | "all";
type Notice = { tone: "green" | "amber"; text: string };
type Decision = Parameters<typeof decideQuotation>[1];
type AccountDetail = Awaited<ReturnType<typeof getAccount>>;

/** The saved views of the list. The labels are English: `Views` translates them. */
const VIEWS: Array<{ id: ViewId; label: string }> = [
  { id: "waiting", label: "Waiting for me" },
  { id: "open", label: "All open" },
  { id: "sent", label: "Sent" },
  { id: "closed", label: "Closed" },
  { id: "all", label: "All" },
];
const VIEW_FILTER: Record<ViewId, Parameters<typeof listQuotations>[0]> = {
  waiting: { waiting: true },
  open: { status: "draft,awaiting_approval,approved,changes_offered,rejected" },
  sent: { status: "sent" },
  closed: { status: "won,lost,expired,withdrawn" },
  all: {},
};
/** Approvals arrive from WhatsApp, so the list and the open quotation are read again this often. */
const POLL_MS = 20_000;
const MAX_LINES = 60;
const MAX_QUANTITY = 10_000_000;

const round2 = (n: number): number => Math.round(n * 100) / 100;
const percent = (n: number): string => String(round2(n));
/** An amount without its currency, for table cells whose caption names the currency once. */
const amount = (minor: number): string => (minor / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const quantityText = (n: number): string => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
/** A figure or a number like QT-0007 inside a sentence: kept left to right as one piece, so Arabic text around it does not reorder it. */
const ltr = (s: string): string => `\u2066${s}\u2069`;
/** The server writes its refusals for people, in lower case: shown as a sentence. */
const sentence = (s: string): string => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
const messageOf = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? sentence(err.message) : fallback);
/** "Sara, Omar and Lina" in the language of the screen. */
const namesOf = (names: string[]): string => {
  try {
    return new Intl.ListFormat(formatLocale(), { style: "long", type: "conjunction" }).format(names);
  } catch {
    return names.join(", ");
  }
};
const sameWords = (a: string, b: string): boolean => a.trim().toLowerCase().replace(/\s+/g, " ") === b.trim().toLowerCase().replace(/\s+/g, " ");
/** "2026-12-30" (a calendar day) or a full timestamp, as "Wed 30 Dec". */
const dateOf = (value: string, timeZone: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(value) ? dayOf(`${value}T12:00:00Z`, "UTC") : dayOf(value, timeZone));

/** The value as it is now, for code that runs after a wait: reading it does not make an effect run again when it changes. */
function useLatest<T>(value: T): { readonly current: T } {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  });
  return ref;
}

const numHead = "whitespace-nowrap px-3 py-2 text-end font-medium rtl:text-start";
const numCell = "whitespace-nowrap px-3 py-2 text-end tabular-nums";

type EditorSeed = { kind: "new"; accountId?: string; enquiryId?: string } | { kind: "edit"; quotation: Quotation };

/**
 * Quotations of the Sales Desk: the list on the left, the opened quotation with its approval in
 * the middle, its facts in cards on the right. The server decides what is allowed; this screen
 * shows the buttons that apply and the server's own words when it refuses.
 */
export function Quotations() {
  const t = useT();
  // The translator changes with the language and the theme; the loaders below must not run again for that.
  const say = useLatest(t);
  const query = useQuery();
  const id = query.get("id");
  const { ready: queryReady, get: queryGet, set: querySet } = query;

  const [me, setMe] = useState<SalesMe | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [view, setView] = useState<ViewId | null>(null);
  const [rows, setRows] = useState<Quotation[] | null>(null);
  const [waitingCount, setWaitingCount] = useState(0);
  const [search, setSearch] = useState("");
  const [listError, setListError] = useState<string | null>(null);
  const [quotation, setQuotation] = useState<Quotation | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState<EditorSeed | null>(null);
  const [losing, setLosing] = useState(false);

  // Who is looking, the price list (for product codes) and what waits for them, which picks the first view.
  useEffect(() => {
    let live = true;
    salesMe()
      .then((m) => {
        if (live) setMe(m);
      })
      .catch((err: unknown) => {
        if (live) setListError(messageOf(err, say.current("Could not load the quotations")));
      });
    listProducts()
      .then((p) => {
        if (live) setProducts(p);
      })
      .catch(() => undefined);
    listQuotations({ waiting: true })
      .then((w) => {
        if (!live) return;
        setWaitingCount(w.length);
        setView((v) => v ?? (w.length > 0 ? "waiting" : "open"));
      })
      .catch(() => {
        if (live) setView((v) => v ?? "open");
      });
    return () => {
      live = false;
    };
  }, [say]);

  // Only the latest answer counts: a slow one for a view or a quotation that was left is dropped.
  const listSeq = useRef(0);
  const loadList = useCallback(
    async (v: ViewId, quiet: boolean) => {
      const seq = ++listSeq.current;
      try {
        const [list, waiting] = await Promise.all([listQuotations(VIEW_FILTER[v]), v === "waiting" ? Promise.resolve(null) : listQuotations({ waiting: true })]);
        if (seq !== listSeq.current) return;
        setRows(list);
        setWaitingCount((waiting ?? list).length);
        setListError(null);
      } catch (err) {
        if (seq === listSeq.current && !quiet) setListError(messageOf(err, say.current("Could not load the quotations")));
      }
    },
    [say],
  );

  useEffect(() => {
    if (!view) return;
    setRows(null);
    void loadList(view, false);
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") void loadList(view, true);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [view, loadList]);

  const openSeq = useRef(0);
  const loadQuotation = useCallback(
    async (quotationId: string, quiet: boolean) => {
      const seq = ++openSeq.current;
      try {
        const q = await getQuotation(quotationId);
        if (seq !== openSeq.current) return;
        setQuotation(q);
        setLoadError(null);
      } catch (err) {
        if (seq !== openSeq.current || quiet) return;
        setQuotation(null);
        setLoadError(messageOf(err, say.current("Could not load the quotation")));
      }
    },
    [say],
  );

  useEffect(() => {
    setError(null);
    setNotice(null);
    setLosing(false);
    setLoadError(null);
    if (!id) {
      openSeq.current++;
      setQuotation(null);
      return;
    }
    setQuotation((q) => (q?.id === id ? q : null));
    void loadQuotation(id, false);
    const timer = setInterval(() => {
      if (document.visibilityState !== "hidden") void loadQuotation(id, true);
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [id, loadQuotation]);

  // A link like ?new=1&account=...&enquiry=... opens the editor ready for that customer, once.
  const seeded = useRef(false);
  useEffect(() => {
    if (!queryReady || seeded.current) return;
    seeded.current = true;
    if (queryGet("new") !== "1") return;
    setEditor({ kind: "new", accountId: queryGet("account") || undefined, enquiryId: queryGet("enquiry") || undefined });
    querySet({ new: null, account: null, enquiry: null });
  }, [queryReady, queryGet, querySet]);

  /** Runs one change, then reads the list and the quotation again. A refusal is shown as the server wrote it. */
  async function run<R>(action: () => Promise<R>): Promise<R | undefined> {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      return await action();
    } catch (err) {
      setError(messageOf(err, t("Could not save")));
      return undefined;
    } finally {
      await Promise.all([view ? loadList(view, true) : null, id ? loadQuotation(id, true) : null]);
      setBusy(false);
    }
  }

  /** A new draft belongs to the open quotations: show that view when another one is on screen. */
  const showOpen = () => {
    if (view !== "open" && view !== "all") setView("open");
  };

  const q = quotation && quotation.id === id ? quotation : null;

  async function submit() {
    if (!q) return;
    const res = await run(() => submitQuotation(q.id));
    if (!res) return;
    if (res.reasons.length === 0) return setNotice({ tone: "green", text: t("Approved. It can be sent now.") });
    if (res.asked.length === 0 && res.notReached.length === 0) return setNotice({ tone: "amber", text: t("No manager could be reached on WhatsApp. It is waiting on this screen.") });
    const parts: string[] = [];
    if (res.asked.length > 0) parts.push(t("Sent for approval to {names}.", { names: namesOf(res.asked) }));
    if (res.notReached.length > 0) parts.push(t("Could not reach {names} on WhatsApp.", { names: namesOf(res.notReached) }));
    if (res.asked.length === 0) parts.push(t("It is waiting on this screen."));
    setNotice({ tone: res.notReached.length > 0 ? "amber" : "green", text: parts.join(" ") });
  }

  async function revise() {
    if (!q) return;
    if (!window.confirm(t("Revise {number}? A new draft is made and this one is withdrawn.", { number: ltr(q.number) }))) return;
    const next = await run(() => reviseQuotation(q.id));
    if (!next) return;
    showOpen();
    querySet({ id: next.id });
  }

  async function withdraw() {
    if (!q) return;
    if (!window.confirm(t("Withdraw {number}? It cannot be sent or changed after that.", { number: ltr(q.number) }))) return;
    await run(() => withdrawQuotation(q.id));
  }

  async function lose(reason: string) {
    if (!q) return;
    setLosing(false);
    await run(() => closeQuotation(q.id, { outcome: "lost", reason }));
  }

  function saved(savedId: string) {
    const wasNew = editor?.kind === "new";
    setEditor(null);
    setError(null);
    setNotice(null);
    if (wasNew && view !== "open" && view !== "all") setView("open");
    else if (view) void loadList(view, true);
    if (savedId === id) void loadQuotation(savedId, false);
    else querySet({ id: savedId });
  }

  const needle = search.trim().toLowerCase();
  const shown = useMemo(() => (rows === null ? null : needle ? rows.filter((r) => r.number.toLowerCase().includes(needle) || r.accountName.toLowerCase().includes(needle)) : rows), [rows, needle]);
  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const timeZone = me?.timeZone ?? "Asia/Dubai";
  // Only an owner or a sales manager is ever asked to approve, so only they get that view.
  const mayApprove = me?.actor.role === "owner" || me?.actor.role === "manager";
  const currentView: ViewId = view ?? "open";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Desk>
        <ListPane hidden={!!id}>
          <PaneHeader
            title={t("Quotations")}
            count={shown?.length}
            actions={
              <>
                {me?.can.seeAll ? (
                  <a href={exportUrl("quotations")} download className={smallBtn}>
                    {t("Export")}
                  </a>
                ) : null}
                <button type="button" disabled={!me} onClick={() => setEditor({ kind: "new" })} className={primaryBtn}>
                  {t("New")}
                </button>
              </>
            }
          />
          <Views views={VIEWS.filter((v) => v.id !== "waiting" || mayApprove).map((v) => (v.id === "waiting" ? { ...v, count: waitingCount } : v))} value={currentView} onChange={setView} />
          <Search value={search} onChange={setSearch} placeholder={t("Search by number or customer")} />
          <ErrorNote>{listError}</ErrorNote>
          {shown === null ? (
            listError ? null : <p className="px-4 py-6 text-sm text-slate-500">{t("Loading…")}</p>
          ) : shown.length === 0 ? (
            <Empty
              title={needle ? t("Nothing matches your search.") : currentView === "waiting" ? t("Nothing is waiting for you.") : t("No quotations here yet.")}
              body={needle ? undefined : currentView === "waiting" ? t("Quotations that need your approval show here.") : undefined}
            />
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {shown.map((r) => (
                <Row
                  key={r.id}
                  active={r.id === id}
                  onClick={() => querySet({ id: r.id })}
                  name={r.accountName}
                  title={<bdi dir="ltr">{r.number}</bdi>}
                  line={r.accountName}
                  right={
                    <span dir="ltr" className="tabular-nums">
                      {money(r.totalMinor, r.currency)}
                    </span>
                  }
                  badge={<Badge tone={QUOTATION_TONE[r.status]}>{t(QUOTATION_LABEL[r.status])}</Badge>}
                />
              ))}
            </ul>
          )}
        </ListPane>

        <MainPane hidden={!id}>
          {!id ? (
            <Empty title={t("Choose a quotation")} body={t("Open one from the list to see its lines, its approval and what can be done next.")} />
          ) : !q ? (
            <>
              <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-3">
                <BackToList onClick={() => querySet({ id: null })} />
                <p className="text-sm text-slate-500">{loadError ? t("Quotation") : t("Loading…")}</p>
              </div>
              <ErrorNote>{loadError}</ErrorNote>
            </>
          ) : (
            <>
              <header className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-3">
                <BackToList onClick={() => querySet({ id: null })} />
                <Avatar name={q.accountName} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold text-slate-900">
                      <bdi dir="ltr">{q.number}</bdi>
                    </h2>
                    <Badge tone={QUOTATION_TONE[q.status]}>{t(QUOTATION_LABEL[q.status])}</Badge>
                  </div>
                  <p className="mt-0.5 flex min-w-0 items-center gap-2 text-sm">
                    <Link href={`/sales/customers?id=${encodeURIComponent(q.accountId)}`} className="truncate font-medium text-brand hover:underline">
                      {q.accountName}
                    </Link>
                    {q.enquiryId ? (
                      <Link
                        href={`/sales?id=${encodeURIComponent(q.enquiryId)}`}
                        aria-label={q.enquiryNumber !== undefined ? t("Enquiry #{n}", { n: q.enquiryNumber }) : undefined}
                        className="shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
                      >
                        {q.enquiryNumber !== undefined ? <bdi dir="ltr">#{q.enquiryNumber}</bdi> : t("Enquiry")}
                      </Link>
                    ) : null}
                  </p>
                </div>
                <p className="hidden shrink-0 text-end sm:block">
                  <span className="block text-[11px] font-medium uppercase tracking-wide text-slate-500">{t("Total")}</span>
                  <span dir="ltr" className="block text-sm font-semibold tabular-nums text-slate-900">
                    {money(q.totalMinor, q.currency)}
                  </span>
                </p>
              </header>
              <ErrorNote>{error}</ErrorNote>
              {notice ? (
                <p role="status" className={`shrink-0 border-b px-4 py-2 text-sm ${notice.tone === "amber" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
                  {notice.text}
                </p>
              ) : null}

              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="space-y-4 p-4">
                  <ApprovalBox
                    key={`${q.id}:${q.status}`}
                    q={q}
                    busy={busy}
                    onDecide={async (input) => (await run(() => decideQuotation(q.id, input))) !== undefined}
                    onAccept={() => void run(() => acceptOffer(q.id))}
                    onEdit={() => setEditor({ kind: "edit", quotation: q })}
                  />
                  <LinesTable q={q} products={productsById} />
                  <Totals q={q} />
                </div>
                <div className="border-t border-slate-200 min-[1400px]:hidden">
                  <DetailCards q={q} timeZone={timeZone} />
                </div>
              </div>

              <ActionBar
                q={q}
                busy={busy}
                onEdit={() => setEditor({ kind: "edit", quotation: q })}
                onSubmit={() => void submit()}
                onSend={() => void run(() => sendQuotation(q.id))}
                onRevise={() => void revise()}
                onWon={() => void run(() => closeQuotation(q.id, { outcome: "won" }))}
                onLost={() => setLosing(true)}
                onWithdraw={() => void withdraw()}
              />
            </>
          )}
        </MainPane>

        {q ? (
          <SidePane>
            <DetailCards q={q} timeZone={timeZone} />
          </SidePane>
        ) : null}
      </Desk>

      {editor && me ? <Editor key={editor.kind === "edit" ? editor.quotation.id : "new"} me={me} seed={editor} onClose={() => setEditor(null)} onSaved={saved} /> : null}
      {losing && q ? <LostDialog reasons={me?.settings.lostReasons ?? []} onClose={() => setLosing(false)} onSave={(reason) => void lose(reason)} /> : null}
    </div>
  );
}

/** What stands between the quotation and the customer: a manager's decision, their offer, their refusal. */
function ApprovalBox({ q, busy, onDecide, onAccept, onEdit }: { q: Quotation; busy: boolean; onDecide: (input: Decision) => Promise<boolean>; onAccept: () => void; onEdit: () => void }) {
  const t = useT();
  const [mode, setMode] = useState<"offer" | "reject" | null>(null);
  const [offer, setOffer] = useState("");
  const [note, setNote] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const a = q.approval;

  const open = (next: "offer" | "reject" | null) => {
    setMode(next);
    setNote("");
    setOffer("");
    setProblem(null);
  };

  async function sendOffer(e: FormEvent) {
    e.preventDefault();
    const typed = western(offer).trim();
    const value = typed === "" ? Number.NaN : Number(typed);
    if (!(value >= 0 && value < 100)) return setProblem(t("Enter the largest discount you would approve, as a percentage."));
    if (value >= q.maxDiscountPercent) return setProblem(t("Offer less than the quotation's largest discount, {n}%.", { n: percent(q.maxDiscountPercent) }));
    setProblem(null);
    await onDecide({ decision: "offer", discountPercent: round2(value), note: note.trim() || undefined });
  }

  async function sendReject(e: FormEvent) {
    e.preventDefault();
    if (!note.trim()) return setProblem(t("Say why, so the person who prepared it knows what to change."));
    setProblem(null);
    await onDecide({ decision: "reject", note: note.trim() });
  }

  if (q.status === "awaiting_approval") {
    return (
      <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <h3 className="text-sm font-semibold">{t("Waiting for approval")}</h3>
        {a ? <p className="mt-0.5 text-sm">{t("Asked by {name}, {age}", { name: a.requestedByName, age: age(a.requestedAt, Date.now(), t) })}</p> : null}
        {a && a.reasons.length > 0 ? (
          <ul className="mt-2 list-disc space-y-1 ps-5 text-sm">
            {a.reasons.map((reason, i) => (
              <li key={i}>{reason}</li>
            ))}
          </ul>
        ) : null}

        {!q.canDecide ? (
          q.decideBlocked ? <p className="mt-3 text-sm text-amber-800">{sentence(q.decideBlocked)}</p> : null
        ) : mode === null ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void onDecide({ decision: "approve" })} className={primaryBtn}>
              {t("Approve")}
            </button>
            {q.maxDiscountPercent > 0 ? (
              <button type="button" disabled={busy} onClick={() => open("offer")} className={ghostBtn}>
                {t("Offer a lower discount")}
              </button>
            ) : null}
            <button type="button" disabled={busy} onClick={() => open("reject")} className={dangerBtn}>
              {t("Reject")}
            </button>
          </div>
        ) : mode === "offer" ? (
          <form onSubmit={(e) => void sendOffer(e)} className="mt-3 space-y-3 rounded-lg border border-amber-200 bg-white p-3">
            <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <label className="block text-xs font-medium text-slate-700">
                {t("Largest discount you would approve (%)")}
                <input autoFocus required dir="ltr" inputMode="decimal" value={offer} onChange={(e) => setOffer(e.target.value)} className={`${smallField} mt-1 tabular-nums`} />
              </label>
              <label className="block text-xs font-medium text-slate-700">
                {t("Note (optional)")}
                <input maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={`${smallField} mt-1`} />
              </label>
            </div>
            <p className="text-xs text-slate-600">{t("The quotation's largest discount is {n}%.", { n: percent(q.maxDiscountPercent) })}</p>
            {problem ? (
              <p role="alert" className="text-xs font-medium text-red-700">
                {problem}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={primaryBtn}>
                {t("Send the offer")}
              </button>
              <button type="button" disabled={busy} onClick={() => open(null)} className={ghostBtn}>
                {t("Cancel")}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void sendReject(e)} className="mt-3 space-y-3 rounded-lg border border-amber-200 bg-white p-3">
            <label className="block text-xs font-medium text-slate-700">
              {t("Why is it rejected?")}
              <textarea autoFocus required rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} className={`${smallField} mt-1`} />
            </label>
            {problem ? (
              <p role="alert" className="text-xs font-medium text-red-700">
                {problem}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={busy} className={dangerBtn}>
                {t("Reject")}
              </button>
              <button type="button" disabled={busy} onClick={() => open(null)} className={ghostBtn}>
                {t("Cancel")}
              </button>
            </div>
          </form>
        )}
      </section>
    );
  }

  if (q.status === "changes_offered" && a) {
    return (
      <section className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <h3 className="text-sm font-semibold">{t("{name} would approve up to {n}% discount", { name: a.decidedByName ?? t("A manager"), n: percent(a.offeredDiscountPercent ?? 0) })}</h3>
        {a.note ? <p className="mt-1 whitespace-pre-wrap break-words text-sm">{a.note}</p> : null}
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={onAccept} className={primaryBtn}>
            {t("Accept the offer")}
          </button>
          <button type="button" disabled={busy} onClick={onEdit} className={ghostBtn}>
            {t("Change the quotation")}
          </button>
        </div>
      </section>
    );
  }

  if (q.status === "rejected" && a) {
    return (
      <section role="status" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
        <p className="whitespace-pre-wrap break-words font-medium">{a.note ? t("Rejected by {name}: {note}", { name: a.decidedByName ?? t("A manager"), note: a.note }) : t("Rejected by {name}", { name: a.decidedByName ?? t("A manager") })}</p>
      </section>
    );
  }

  if (a?.state === "approved" && a.decidedByName) {
    return <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800">{t("Approved by {name}", { name: a.decidedByName })}</p>;
  }
  return null;
}

/** The lines as the customer will see them, with what was taken off the list price. */
function LinesTable({ q, products }: { q: Quotation; products: Map<string, Product> }) {
  const t = useT();
  return (
    <div>
      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="bg-slate-50 text-xs text-slate-600">
              <th scope="col" className="px-3 py-2 text-start font-medium">
                {t("Description")}
              </th>
              <th scope="col" className={numHead}>
                {t("Quantity")}
              </th>
              <th scope="col" className={numHead}>
                {t("Price")}
              </th>
              <th scope="col" className={numHead}>
                {t("Line total")}
              </th>
            </tr>
          </thead>
          <tbody>
            {q.lines.map((line, i) => (
              <LineRow key={i} line={line} code={line.offeringId ? products.get(line.offeringId)?.code : undefined} currency={q.currency} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-xs text-slate-500">{t("Prices in {currency}, before VAT.", { currency: q.currency })}</p>
    </div>
  );
}

function LineRow({ line, code, currency }: { line: QuotationLine; code?: string; currency: string }) {
  const t = useT();
  const below = line.minPriceMinor !== undefined && line.unitPriceMinor < line.minPriceMinor;
  // The description of a product from the price list usually ends with its code already.
  const facts = [code && !line.description.includes(code) ? code : null, line.unit ?? null].filter((x): x is string => !!x);
  return (
    <tr className={`border-t border-slate-100 align-top ${below ? "bg-amber-50" : ""}`}>
      <td className="px-3 py-2 text-start">
        <span className="block break-words text-slate-900">{line.description}</span>
        {facts.length > 0 ? <span className="mt-0.5 block text-xs text-slate-500">{facts.join(" · ")}</span> : null}
        {below && line.minPriceMinor !== undefined ? <span className="mt-0.5 block text-xs font-medium text-amber-800">{t("below the lowest price")} ({ltr(money(line.minPriceMinor, currency))})</span> : null}
      </td>
      <td dir="ltr" className={numCell}>
        {quantityText(line.quantity)}
      </td>
      {/* The offered price, with what was taken off the list price under it: four columns fit the pane without scrolling. */}
      <td className={`${numCell} ${below ? "font-semibold text-amber-800" : "text-slate-900"}`}>
        <span dir="ltr" className="block">{amount(line.unitPriceMinor)}</span>
        {line.discountPercent > 0 ? <span className="mt-0.5 block whitespace-nowrap text-xs font-normal text-slate-500">{t("{n}% off {price}", { n: percent(line.discountPercent), price: amount(line.listPriceMinor) })}</span> : null}
      </td>
      <td dir="ltr" className={`${numCell} font-medium text-slate-900`}>
        {amount(line.lineTotalMinor)}
      </td>
    </tr>
  );
}

function Totals({ q }: { q: Quotation }) {
  const t = useT();
  return (
    <div>
      <dl className="ms-auto w-full max-w-xs space-y-1.5 text-sm">
        <TotalLine label={t("Subtotal")} value={money(q.subtotalMinor, q.currency)} />
        <TotalLine label={t("VAT ({rate}%)", { rate: percent(q.vatRate * 100) })} value={money(q.vatMinor, q.currency)} />
        <TotalLine strong label={t("Total")} value={money(q.totalMinor, q.currency)} />
      </dl>
      {q.discountMinor > 0 ? <p className="mt-2 text-end text-xs text-slate-500">{t("List value {x}, discount {y}", { x: ltr(money(q.subtotalMinor + q.discountMinor, q.currency)), y: ltr(money(q.discountMinor, q.currency)) })}</p> : null}
    </div>
  );
}

function TotalLine({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${strong ? "border-t border-slate-200 pt-1.5 text-base font-semibold text-slate-900" : ""}`}>
      <dt className={strong ? "" : "text-slate-600"}>{label}</dt>
      <dd dir="ltr" className="tabular-nums">
        {value}
      </dd>
    </div>
  );
}

/** The buttons that apply to the quotation as it stands, always in reach under the pane. */
function ActionBar({ q, busy, onEdit, onSubmit, onSend, onRevise, onWon, onLost, onWithdraw }: { q: Quotation; busy: boolean; onEdit: () => void; onSubmit: () => void; onSend: () => void; onRevise: () => void; onWon: () => void; onLost: () => void; onWithdraw: () => void }) {
  const t = useT();
  const s = q.status;
  const canEdit = s === "draft" || s === "rejected" || s === "changes_offered";
  const canRevise = s === "awaiting_approval" || s === "approved" || s === "sent" || s === "rejected" || s === "expired";
  const canWithdraw = s === "draft" || s === "awaiting_approval" || s === "approved" || s === "changes_offered" || s === "rejected";
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 bg-white px-4 py-3">
      {canEdit ? (
        <button type="button" disabled={busy} onClick={onEdit} className={ghostBtn}>
          {t("Edit")}
        </button>
      ) : null}
      {s === "draft" ? (
        <button type="button" disabled={busy} onClick={onSubmit} className={primaryBtn}>
          {t("Submit")}
        </button>
      ) : null}
      <a href={quotationPdfUrl(q.id)} target="_blank" rel="noreferrer" className={ghostBtn}>
        {t("PDF")}
      </a>
      {s === "approved" ? (
        <button type="button" disabled={busy} onClick={onSend} className={primaryBtn}>
          {t("Mark as sent")}
        </button>
      ) : null}
      {canRevise ? (
        <button type="button" disabled={busy} onClick={onRevise} className={ghostBtn}>
          {t("Revise")}
        </button>
      ) : null}
      {s === "sent" ? (
        <>
          <button type="button" disabled={busy} onClick={onWon} className={primaryBtn}>
            {t("Won")}
          </button>
          <button type="button" disabled={busy} onClick={onLost} className={ghostBtn}>
            {t("Lost")}
          </button>
        </>
      ) : null}
      {canWithdraw ? (
        <button type="button" disabled={busy} onClick={onWithdraw} className={`${dangerBtn} ms-auto`}>
          {t("Withdraw")}
        </button>
      ) : null}
    </div>
  );
}

/** The facts of a quotation in cards: on the right on wide screens, under the lines on narrower ones. */
function DetailCards({ q, timeZone }: { q: Quotation; timeZone: string }) {
  const t = useT();
  const a = q.approval;
  return (
    <>
      <Card title={t("Details")}>
        <dl className="grid grid-cols-2 gap-3">
          <Fact label={t("Customer")}>
            <Link href={`/sales/customers?id=${encodeURIComponent(q.accountId)}`} className="font-medium text-brand hover:underline">
              {q.accountName}
            </Link>
          </Fact>
          <Fact label={t("Contact")}>{q.contactName}</Fact>
          <Fact label={t("Prepared by")}>{q.createdByName}</Fact>
          <Fact label={t("Assigned to")}>{q.ownerName}</Fact>
          <Fact label={t("Created")}>{when(q.createdAt, timeZone)}</Fact>
          <Fact label={t("Valid until")}>{dateOf(q.validUntil, timeZone)}</Fact>
          <Fact label={t("Sent on")}>{q.sentAt ? when(q.sentAt, timeZone) : null}</Fact>
        </dl>
      </Card>
      <Card title={t("Terms")}>
        <dl className="space-y-3">
          <Fact label={t("Payment terms")}>{q.paymentTerms ? <span className="whitespace-pre-wrap">{q.paymentTerms}</span> : null}</Fact>
          <Fact label={t("Delivery terms")}>{q.deliveryTerms ? <span className="whitespace-pre-wrap">{q.deliveryTerms}</span> : null}</Fact>
          <Fact label={t("Notes")}>{q.notes ? <span className="whitespace-pre-wrap">{q.notes}</span> : null}</Fact>
        </dl>
      </Card>
      {a ? (
        <Card title={t("Approval")}>
          <dl className="space-y-3">
            <Fact label={t("Reasons")}>
              {a.reasons.length > 0 ? (
                <ul className="list-disc space-y-1 ps-4">
                  {a.reasons.map((reason, i) => (
                    <li key={i}>{reason}</li>
                  ))}
                </ul>
              ) : null}
            </Fact>
            <Fact label={t("Asked by")}>
              <PersonAt name={a.requestedByName} at={when(a.requestedAt, timeZone)} />
            </Fact>
            <Fact label={t("Decided by")}>{a.decidedByName ? <PersonAt name={a.decidedByName} at={a.decidedAt ? when(a.decidedAt, timeZone) : undefined} /> : null}</Fact>
            {a.offeredDiscountPercent !== undefined ? (
              <Fact label={t("Largest discount offered")}>
                <bdi dir="ltr">{percent(a.offeredDiscountPercent)}%</bdi>
              </Fact>
            ) : null}
            <Fact label={t("Note")}>{a.note ? <span className="whitespace-pre-wrap">{a.note}</span> : null}</Fact>
          </dl>
        </Card>
      ) : null}
    </>
  );
}

function PersonAt({ name, at }: { name: string; at?: string }): ReactNode {
  return (
    <>
      <bdi>{name}</bdi>
      {at ? <span className="block text-xs text-slate-500">{at}</span> : null}
    </>
  );
}

const ANOTHER = "__another__";

/** Why a quotation was lost: one of the company's reasons, or another in a few words. */
function LostDialog({ reasons, onClose, onSave }: { reasons: string[]; onClose: () => void; onSave: (reason: string) => void }) {
  const t = useT();
  const [choice, setChoice] = useState(reasons[0] ?? ANOTHER);
  const [text, setText] = useState("");
  const reason = choice === ANOTHER ? text.trim() : choice;
  return (
    <Dialog title={t("Mark as lost")} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) onSave(reason);
        }}
        className="space-y-4"
      >
        {reasons.length > 0 ? (
          <Label text={t("Why was it lost?")}>
            <select value={choice} onChange={(e) => setChoice(e.target.value)} className={field}>
              {reasons.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
              <option value={ANOTHER}>{t("Another reason")}</option>
            </select>
          </Label>
        ) : null}
        {choice === ANOTHER ? (
          <Label text={reasons.length > 0 ? t("The reason") : t("Why was it lost?")}>
            <input autoFocus={!isNarrow()} required maxLength={200} value={text} onChange={(e) => setText(e.target.value)} className={field} />
          </Label>
        ) : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={ghostBtn}>
            {t("Cancel")}
          </button>
          <button type="submit" disabled={!reason} className={primaryBtn}>
            {t("Mark as lost")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// The editor: a new quotation, or a change to one that has not gone anywhere yet
// ---------------------------------------------------------------------------

const OTHER = "other";

interface RowDraft {
  key: number;
  /** "" until one is chosen, a product's id, or OTHER for a line written by hand. */
  product: string;
  description: string;
  unit: string;
  quantity: string;
  discount: string;
  price: string;
}

interface Form {
  contactId: string;
  enquiryId: string;
  rows: RowDraft[];
  paymentTerms: string;
  deliveryTerms: string;
  validityDays: string;
  notes: string;
}

let rowKey = 0;
const blankRow = (hasProducts: boolean): RowDraft => ({ key: ++rowKey, product: hasProducts ? "" : OTHER, description: "", unit: "", quantity: "1", discount: "", price: "" });

/** Digits and separators typed on an Arabic keyboard, as the Western ones the figures are read in. */
const western = (typed: string): string =>
  typed
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, ",");
/** A typed figure as a number; NaN when it is empty or not one. */
const numberOf = (typed: string): number => {
  const text = western(typed).replace(/,/g, "").trim();
  return text === "" ? Number.NaN : Number(text);
};
const minorOf = (typed: string): number | null => toMinor(western(typed));

/** A line of the quotation as a row of the editor: by its discount when that is a tidy figure that gives the same price, otherwise by its price. */
function rowOf(line: QuotationLine, products: Map<string, Product>): RowDraft {
  const product = line.offeringId ? products.get(line.offeringId) : undefined;
  const base = { key: ++rowKey, quantity: String(line.quantity) };
  // A product that left the price list can only stay as a line written by hand.
  if (!product) return { ...base, product: OTHER, description: line.description, unit: line.unit ?? "", discount: "", price: fromMinor(line.unitPriceMinor) };
  const atList = line.unitPriceMinor === product.priceMinor;
  // A discount like 10% or 12.5% was most likely typed as one; 9.99% is what a typed price works out to.
  const tidy = Math.abs(line.discountPercent * 10 - Math.round(line.discountPercent * 10)) < 1e-9;
  const byDiscount = !atList && line.discountPercent > 0 && tidy && Math.round(product.priceMinor * (1 - line.discountPercent / 100)) === line.unitPriceMinor;
  return { ...base, product: product.id, description: "", unit: "", discount: byDiscount ? String(line.discountPercent) : "", price: atList || byDiscount ? "" : fromMinor(line.unitPriceMinor) };
}

interface Priced {
  unitMinor: number | null;
  discountPercent: number;
  totalMinor: number | null;
  below: boolean;
}

/** A preview of one row, worked out the way the server will: the price typed, or the discount off the list price, or the list price. */
function priceRow(row: RowDraft, product: Product | undefined): Priced {
  const list = product ? product.priceMinor : null;
  let unit: number | null;
  if (row.price.trim()) unit = minorOf(row.price);
  else if (list !== null && row.discount.trim()) {
    const d = numberOf(row.discount);
    unit = Number.isFinite(d) ? Math.round(list * (1 - Math.min(100, Math.max(0, d)) / 100)) : null;
  } else unit = list;
  const quantity = numberOf(row.quantity);
  const discountPercent = list !== null && list > 0 && unit !== null && unit < list ? round2((1 - unit / list) * 100) : 0;
  const totalMinor = unit !== null && quantity > 0 ? Math.round(round2(quantity) * unit) : null;
  return { unitMinor: unit, discountPercent, totalMinor, below: product?.minPriceMinor !== undefined && unit !== null && unit < product.minPriceMinor };
}

/** A row nobody filled in: left out when saving, not complained about. */
const isBlank = (row: RowDraft): boolean => (row.product === "" ? !row.discount.trim() && !row.price.trim() : row.product === OTHER && !row.description.trim() && !row.price.trim());

/** The rows as the server takes them: a price or a discount per line, never both. */
function linesOf(rows: RowDraft[], products: Map<string, Product>, t: Translate): { lines: LineInput[] } | { problem: string } {
  const lines: LineInput[] = [];
  for (const [i, row] of rows.entries()) {
    if (isBlank(row)) continue;
    const n = i + 1;
    const quantity = numberOf(row.quantity);
    if (row.product === "") return { problem: t("Line {n}: choose a product.", { n }) };
    if (!(quantity > 0) || quantity > MAX_QUANTITY) return { problem: t("Line {n}: enter a quantity above zero.", { n }) };
    if (row.product === OTHER || !products.has(row.product)) {
      if (!row.description.trim()) return { problem: t("Line {n}: write a description.", { n }) };
      const price = minorOf(row.price);
      if (price === null) return { problem: t("Line {n}: enter the price per unit.", { n }) };
      lines.push({ description: row.description.trim(), unit: row.unit.trim() || undefined, quantity, unitPriceMinor: price });
      continue;
    }
    if (row.price.trim()) {
      const price = minorOf(row.price);
      if (price === null) return { problem: t("Line {n}: enter the price per unit.", { n }) };
      lines.push({ offeringId: row.product, quantity, unitPriceMinor: price });
    } else if (row.discount.trim()) {
      const discount = numberOf(row.discount);
      if (!(discount >= 0 && discount <= 100)) return { problem: t("Line {n}: the discount is a percentage from 0 to 100.", { n }) };
      lines.push({ offeringId: row.product, quantity, discountPercent: discount });
    } else lines.push({ offeringId: row.product, quantity });
  }
  if (lines.length === 0) return { problem: t("Add at least one line.") };
  return { lines };
}

/** Days from today to the day a quotation is valid until, so saving a change keeps that day. */
function daysLeft(validUntil: string, timeZone: string): number | null {
  const day = /^\d{4}-\d{2}-\d{2}/.exec(validUntil)?.[0];
  if (!day) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
  const days = Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${parts.year}-${parts.month}-${parts.day}T00:00:00Z`)) / 86_400_000);
  return days >= 1 && days <= 365 ? days : null;
}

/** Products under their categories, in the order of the price list; the ones without a category first. */
function grouped(products: Product[]): Array<{ category: string; products: Product[] }> {
  const groups = new Map<string, Product[]>();
  for (const p of products) groups.set(p.category ?? "", [...(groups.get(p.category ?? "") ?? []), p]);
  return [...groups.entries()].sort(([a], [b]) => (a === "" ? -1 : b === "" ? 1 : 0)).map(([category, list]) => ({ category, products: list }));
}

/** Reads the price list as it is now, then shows the form. */
function Editor({ me, seed, onClose, onSaved }: { me: SalesMe; seed: EditorSeed; onClose: () => void; onSaved: (id: string) => void }) {
  const t = useT();
  const say = useLatest(t);
  const [products, setProducts] = useState<Product[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    listProducts()
      .then((p) => {
        if (live) setProducts(p);
      })
      .catch((err: unknown) => {
        if (live) setFailed(messageOf(err, say.current("Could not load the price list")));
      });
    return () => {
      live = false;
    };
  }, [say]);

  if (!products) {
    return (
      <Dialog wide title={seed.kind === "new" ? t("New quotation") : t("Edit {number}", { number: ltr(seed.quotation.number) })} onClose={onClose}>
        {failed ? (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {failed}
          </p>
        ) : (
          <p className="py-6 text-sm text-slate-500">{t("Loading…")}</p>
        )}
      </Dialog>
    );
  }
  return <EditorForm me={me} seed={seed} products={products} onClose={onClose} onSaved={onSaved} />;
}

function EditorForm({ me, seed, products, onClose, onSaved }: { me: SalesMe; seed: EditorSeed; products: Product[]; onClose: () => void; onSaved: (id: string) => void }) {
  const t = useT();
  const say = useLatest(t);
  const editing = seed.kind === "edit" ? seed.quotation : null;
  const currency = editing?.currency ?? me.currency;
  const vatRate = editing?.vatRate ?? me.vatRate;
  const standard = me.settings.quotation;
  const rules = me.settings.approvals;
  // The person's own limit when they have one, as the server applies it.
  const limit = me.discountLimitPercent;
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const groups = useMemo(() => grouped(products), [products]);

  const [form, setForm] = useState<Form>(() =>
    editing
      ? {
          contactId: editing.contactId ?? "",
          enquiryId: editing.enquiryId ?? "",
          rows: editing.lines.length > 0 ? editing.lines.map((line) => rowOf(line, byId)) : [blankRow(products.length > 0)],
          paymentTerms: editing.paymentTerms,
          deliveryTerms: editing.deliveryTerms,
          validityDays: String(daysLeft(editing.validUntil, me.timeZone) ?? standard.validityDays),
          notes: editing.notes ?? "",
        }
      : { contactId: "", enquiryId: seed.kind === "new" ? (seed.enquiryId ?? "") : "", rows: [blankRow(products.length > 0)], paymentTerms: standard.paymentTerms, deliveryTerms: standard.deliveryTerms, validityDays: String(standard.validityDays), notes: "" },
  );
  const [accountId, setAccountId] = useState<string | null>(editing?.accountId ?? (seed.kind === "new" ? (seed.accountId ?? null) : null));
  const [accountName, setAccountName] = useState(editing?.accountName ?? "");
  const [detail, setDetail] = useState<AccountDetail | null>(null);
  const [find, setFind] = useState("");
  const [matches, setMatches] = useState<AccountRow[] | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = (patch: Partial<Form>) => {
    setDirty(true);
    setForm((f) => ({ ...f, ...patch }));
  };
  const changeRow = (key: number, patch: Partial<RowDraft>) => {
    setDirty(true);
    setForm((f) => ({ ...f, rows: f.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
  };

  // The customer's people and open enquiries, to choose from.
  useEffect(() => {
    setDetail(null);
    if (!accountId) return;
    let live = true;
    getAccount(accountId)
      .then((d) => {
        if (!live) return;
        setDetail(d);
        setAccountName(d.account.name);
        // A contact or an enquiry of another customer cannot go on a new quotation.
        if (!editing) setForm((f) => ({ ...f, contactId: d.contacts.some((c) => c.id === f.contactId) ? f.contactId : "", enquiryId: d.enquiries.some((e) => e.id === f.enquiryId) ? f.enquiryId : "" }));
      })
      .catch((err: unknown) => {
        if (!live) return;
        setError(messageOf(err, say.current("Could not load the customer")));
        if (!editing) setAccountId(null);
      });
    return () => {
      live = false;
    };
  }, [accountId, editing, say]);

  // Customers that match what is typed, a moment after the typing stops.
  useEffect(() => {
    const text = find.trim();
    if (accountId || !text) {
      setMatches(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      listAccounts({ q: text })
        .then((list) => {
          if (live) setMatches(list.slice(0, 8));
        })
        .catch((err: unknown) => {
          if (live) setError(messageOf(err, say.current("Could not search the customers")));
        });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [find, accountId, say]);

  const priced = form.rows.map((row) => priceRow(row, byId.get(row.product)));
  const subtotalMinor = priced.reduce((sum, p) => sum + (p.totalMinor ?? 0), 0);
  const vatMinor = Math.round(subtotalMinor * vatRate);
  const largestDiscount = priced.reduce((max, p) => Math.max(max, p.discountPercent), 0);
  const overLimit = rules.enabled && limit !== null && largestDiscount > limit;
  const differs = (typed: string, usual: string) => typed.trim() !== "" && !sameWords(typed, usual);
  const termsChanged = rules.enabled && rules.changedTerms && (differs(form.paymentTerms, standard.paymentTerms) || differs(form.deliveryTerms, standard.deliveryTerms));
  const contacts = detail?.contacts ?? [];
  const enquiries = (detail?.enquiries ?? []).filter((e) => e.status === "open" || e.id === form.enquiryId);

  const close = () => {
    if (busy) return;
    if (dirty && !window.confirm(t("Close without saving? What you entered will be lost."))) return;
    onClose();
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!accountId) return setError(t("Choose a customer."));
    const built = linesOf(form.rows, byId, t);
    if ("problem" in built) return setError(built.problem);
    const days = numberOf(form.validityDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) return setError(t("Valid for: enter a number of days from 1 to 365."));
    const terms = { lines: built.lines, paymentTerms: form.paymentTerms.trim(), deliveryTerms: form.deliveryTerms.trim(), validityDays: days, notes: form.notes.trim() };
    setBusy(true);
    setError(null);
    try {
      if (editing) {
        await editQuotation(editing.id, { ...terms, ...(form.contactId ? { contactId: form.contactId } : {}) });
        onSaved(editing.id);
      } else {
        const input: QuotationInput = { accountId, ...terms, ...(form.contactId ? { contactId: form.contactId } : {}), ...(form.enquiryId ? { enquiryId: form.enquiryId } : {}) };
        onSaved((await draftQuotation(input)).id);
      }
    } catch (err) {
      setError(messageOf(err, t("Could not save")));
      setBusy(false);
    }
  }

  const heading = "text-sm font-semibold text-slate-900";
  const columns = "md:grid-cols-[minmax(0,1fr)_4.5rem_5rem_6.5rem_7rem_2rem]";
  const phoneLabel = "mb-0.5 block text-[11px] font-medium text-slate-500 md:hidden";
  const figure = `${smallField} text-end tabular-nums`;

  return (
    <Dialog wide title={editing ? t("Edit {number}", { number: ltr(editing.number) }) : t("New quotation")} onClose={close}>
      <form onSubmit={(e) => void save(e)} className="space-y-6">
        <section className="space-y-3">
          <h3 className={heading}>{t("Customer")}</h3>
          {accountId ? (
            <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <Avatar name={accountName || "?"} size="sm" />
              <p className="min-w-0 flex-1 truncate text-sm font-medium text-slate-900">{accountName || t("Loading…")}</p>
              {!editing ? (
                <button
                  type="button"
                  onClick={() => {
                    setDirty(true);
                    setAccountId(null);
                    setAccountName("");
                    setForm((f) => ({ ...f, contactId: "", enquiryId: "" }));
                  }}
                  className={smallBtn}
                >
                  {t("Change")}
                </button>
              ) : null}
            </div>
          ) : (
            <div>
              <input
                type="search"
                autoFocus={!isNarrow()}
                value={find}
                onChange={(e) => setFind(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                placeholder={t("Search customers by name")}
                aria-label={t("Search customers by name")}
                className={field}
              />
              {matches === null ? (
                <p className="mt-1 text-xs text-slate-500">{find.trim() ? t("Searching…") : t("Type a few letters of the customer's name, then choose it.")}</p>
              ) : matches.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">{t("No customer with that name. Add them under Customers first.")}</p>
              ) : (
                <ul className="mt-2 overflow-hidden rounded-lg border border-slate-200">
                  {matches.map((m) => (
                    <li key={m.id} className="border-b border-slate-100 last:border-b-0">
                      <button
                        type="button"
                        onClick={() => {
                          setDirty(true);
                          setAccountId(m.id);
                          setAccountName(m.name);
                          setFind("");
                        }}
                        className="flex w-full items-center gap-3 px-3 py-2 text-start hover:bg-slate-50"
                      >
                        <Avatar name={m.name} size="sm" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-slate-900">{m.name}</span>
                          {m.city || m.mainContact?.name ? <span className="block truncate text-xs text-slate-500">{[m.city, m.mainContact?.name].filter(Boolean).join(" · ")}</span> : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {accountId ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Label text={t("Contact")}>
                <select value={form.contactId} onChange={(e) => change({ contactId: e.target.value })} className={field}>
                  {/* The server keeps a contact once one is set, so "no contact" is only offered while there is none. */}
                  {!editing?.contactId ? <option value="">{t("No contact")}</option> : null}
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title ? `${c.name} · ${c.title}` : c.name}
                    </option>
                  ))}
                  {editing?.contactId && !contacts.some((c) => c.id === editing.contactId) ? <option value={editing.contactId}>{editing.contactName ?? t("Contact")}</option> : null}
                </select>
              </Label>
              {editing ? (
                editing.enquiryNumber !== undefined ? (
                  <div className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700">{t("For enquiry")}</span>
                    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-slate-700">
                      <bdi dir="ltr">#{editing.enquiryNumber}</bdi>
                    </p>
                  </div>
                ) : null
              ) : (
                <Label text={t("For enquiry")}>
                  <select value={form.enquiryId} onChange={(e) => change({ enquiryId: e.target.value })} className={field}>
                    <option value="">{t("No enquiry")}</option>
                    {enquiries.map((e) => (
                      <option key={e.id} value={e.id}>
                        {`#${e.number} · ${e.title}`}
                      </option>
                    ))}
                  </select>
                </Label>
              )}
            </div>
          ) : null}
        </section>

        <section className="space-y-2">
          <h3 className={heading}>{t("Lines")}</h3>
          {products.length === 0 ? <p className="text-xs text-slate-500">{t("The price list is empty, so each line is written by hand.")}</p> : null}
          <div aria-hidden="true" className={`hidden gap-2 px-3 text-xs font-medium text-slate-600 md:grid ${columns}`}>
            <span>{t("Product")}</span>
            <span>{t("Quantity")}</span>
            <span>{t("Discount %")}</span>
            <span>{t("Price per unit")}</span>
            <span className="text-end">{t("Line total")}</span>
            <span />
          </div>
          <ul className="space-y-2">
            {form.rows.map((row, i) => {
              const n = i + 1;
              const product = byId.get(row.product);
              const p = priced[i];
              const other = row.product === OTHER;
              return (
                <li key={row.key} className={`grid grid-cols-6 gap-2 rounded-lg border p-3 md:items-start ${columns} ${p?.below ? "border-amber-200 bg-amber-50" : "border-slate-200"}`}>
                  <div className="col-span-6 min-w-0 space-y-2 md:col-span-1">
                    <select
                      value={row.product}
                      aria-label={t("Product on line {n}", { n })}
                      onChange={(e) => changeRow(row.key, e.target.value === OTHER ? { product: OTHER, discount: "" } : { product: e.target.value, price: "", description: "", unit: "" })}
                      className={smallField}
                    >
                      <option value="">{t("Choose a product")}</option>
                      {groups.map((g) =>
                        g.category ? (
                          <optgroup key={g.category} label={g.category}>
                            {g.products.map((item) => (
                              <option key={item.id} value={item.id}>
                                {item.code ? `${item.code} · ${item.name}` : item.name}
                              </option>
                            ))}
                          </optgroup>
                        ) : (
                          g.products.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.code ? `${item.code} · ${item.name}` : item.name}
                            </option>
                          ))
                        ),
                      )}
                      <option value={OTHER}>{t("Other (not on the price list)")}</option>
                    </select>
                    {other ? (
                      <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
                        <input maxLength={200} value={row.description} onChange={(e) => changeRow(row.key, { description: e.target.value })} placeholder={t("Description")} aria-label={t("Description of line {n}", { n })} className={smallField} />
                        <input maxLength={20} value={row.unit} onChange={(e) => changeRow(row.key, { unit: e.target.value })} placeholder={t("Unit")} aria-label={t("Unit of line {n}", { n })} className={smallField} />
                      </div>
                    ) : null}
                  </div>
                  <div className="col-span-2 md:col-span-1">
                    <span aria-hidden="true" className={phoneLabel}>
                      {t("Quantity")}
                    </span>
                    <input dir="ltr" inputMode="decimal" value={row.quantity} onChange={(e) => changeRow(row.key, { quantity: e.target.value })} aria-label={t("Quantity of line {n}", { n })} className={figure} />
                  </div>
                  <div className="col-span-2 md:col-span-1">
                    <span aria-hidden="true" className={phoneLabel}>
                      {t("Discount %")}
                    </span>
                    <input dir="ltr" inputMode="decimal" disabled={other} value={row.discount} onChange={(e) => changeRow(row.key, { discount: e.target.value, price: "" })} aria-label={t("Discount % of line {n}", { n })} className={`${figure} disabled:bg-slate-50 disabled:opacity-60`} />
                  </div>
                  <div className="col-span-2 md:col-span-1">
                    <span aria-hidden="true" className={phoneLabel}>
                      {t("Price per unit")}
                    </span>
                    <input dir="ltr" inputMode="decimal" value={row.price} onChange={(e) => changeRow(row.key, { price: e.target.value, discount: "" })} placeholder={product ? fromMinor(product.priceMinor) : undefined} aria-label={t("Price per unit of line {n}", { n })} className={figure} />
                  </div>
                  <div className="col-span-5 flex items-center justify-between gap-2 md:col-span-1 md:block md:py-1.5 md:text-end">
                    <span aria-hidden="true" className="text-[11px] font-medium text-slate-500 md:hidden">
                      {t("Line total")}
                    </span>
                    <span dir="ltr" className="text-sm font-medium tabular-nums text-slate-900">
                      {p && p.totalMinor !== null ? amount(p.totalMinor) : "-"}
                    </span>
                  </div>
                  <div className="col-span-1 flex justify-end">
                    {form.rows.length > 1 ? (
                      <button
                        type="button"
                        aria-label={t("Remove line {n}", { n })}
                        onClick={() => {
                          setDirty(true);
                          setForm((f) => ({ ...f, rows: f.rows.filter((r) => r.key !== row.key) }));
                        }}
                        className="grid h-8 w-8 place-items-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-red-700"
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                          <path d="M6 6l12 12M18 6 6 18" />
                        </svg>
                      </button>
                    ) : null}
                  </div>
                  {product ? (
                    <p className="col-span-full text-xs text-slate-500">
                      {t("List price {price}", { price: ltr(money(product.priceMinor, currency)) })}
                      {product.unit ? ` · ${product.unit}` : ""}
                      {product.minPriceMinor !== undefined ? ` · ${t("Lowest price {price}", { price: ltr(money(product.minPriceMinor, currency)) })}` : ""}
                      {p && p.unitMinor !== null && p.discountPercent > 0 ? ` · ${t("{n}% off: {price} per unit", { n: percent(p.discountPercent), price: ltr(money(p.unitMinor, currency)) })}` : ""}
                      {p?.below ? <span className="ms-1.5 font-semibold text-amber-800">{t("below the lowest price")}</span> : null}
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" disabled={form.rows.length >= MAX_LINES} onClick={() => change({ rows: [...form.rows, blankRow(products.length > 0)] })} className={smallBtn}>
              {t("Add a line")}
            </button>
            <p className="text-xs text-slate-500">{form.rows.length >= MAX_LINES ? t("A quotation can have up to {n} lines.", { n: MAX_LINES }) : t("Prices in {currency}, before VAT.", { currency })}</p>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className={heading}>{t("Terms")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Label text={t("Payment terms")}>
              <input maxLength={300} value={form.paymentTerms} onChange={(e) => change({ paymentTerms: e.target.value })} className={field} />
            </Label>
            <Label text={t("Delivery terms")}>
              <input maxLength={300} value={form.deliveryTerms} onChange={(e) => change({ deliveryTerms: e.target.value })} className={field} />
            </Label>
          </div>
          {termsChanged ? <p className="text-xs text-slate-500">{t("Changed terms need a manager's approval.")}</p> : null}
          <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)]">
            <Label text={t("Valid for (days)")}>
              <input required dir="ltr" inputMode="numeric" value={form.validityDays} onChange={(e) => change({ validityDays: e.target.value })} className={`${field} tabular-nums`} />
            </Label>
            <Label text={t("Notes")}>
              <textarea rows={2} maxLength={1000} value={form.notes} onChange={(e) => change({ notes: e.target.value })} className={field} />
            </Label>
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-slate-50 p-4">
          <dl className="ms-auto w-full max-w-xs space-y-1.5 text-sm">
            <TotalLine label={t("Subtotal")} value={money(subtotalMinor, currency)} />
            <TotalLine label={t("VAT ({rate}%)", { rate: percent(vatRate * 100) })} value={money(vatMinor, currency)} />
            <TotalLine strong label={t("Total")} value={money(subtotalMinor + vatMinor, currency)} />
          </dl>
          {overLimit && limit !== null ? <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">{t("Above {n}%: this will need a manager's approval.", { n: percent(limit) })}</p> : null}
          {editing && editing.status !== "draft" ? <p className="mt-3 text-xs text-slate-500">{t("Saving makes it a draft again. Submit it when it is ready.")}</p> : null}
        </section>

        <div className="sticky bottom-0 -mx-5 -mb-4 space-y-2 border-t border-slate-200 bg-white px-5 py-3">
          {error ? (
            <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end gap-2">
            <button type="button" disabled={busy} onClick={close} className={ghostBtn}>
              {t("Cancel")}
            </button>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {editing ? t("Save changes") : t("Save as draft")}
            </button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

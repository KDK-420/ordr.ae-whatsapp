"use client";

import Link from "next/link";
import { type DragEvent, type FormEvent, useCallback, useEffect, useState } from "react";
import { age, dayOf, money, when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { type AccountRow, addNote, closeEnquiry, createEnquiry, type EnquiryPatch, fromMinor, getEnquiry, getOverview, getSalesTeam, listAccounts, listEnquiries, type Overview, QUOTATION_LABEL, QUOTATION_TONE, reopenEnquiry, type SalesEnquiry, type SalesMe, type SalesMember, salesMe, toMinor, updateEnquiry, shownPhone } from "@/lib/sales";
import { Avatar, BackToList, Badge, Card, Desk, Dialog, Empty, ErrorNote, Fact, field, ghostBtn, Label, ListPane, MainPane, PaneHeader, primaryBtn, Row, Search, SidePane, smallBtn, smallField, Stat, TimelineItem, useQuery, Views } from "./ui";

type View = "open" | "mine" | "due" | "won" | "lost";
type Detail = Awaited<ReturnType<typeof getEnquiry>>;
const POLL_MS = 30_000;

/** The calendar day of a moment in the company's time zone, as 2026-12-20: what "today" means for a follow-up. */
const dateKey = (iso: string | undefined, tz: string): string => (iso ? new Date(iso).toLocaleDateString("en-CA", { timeZone: tz }) : "");
/** Due today or earlier, by the company's calendar: the same rule as the count on the desk's front page. */
const isDue = (e: SalesEnquiry, tz: string): boolean => e.status === "open" && !!e.nextFollowUpAt && dateKey(e.nextFollowUpAt, tz) <= dateKey(new Date().toISOString(), tz);

/**
 * The desk's front page: every enquiry as a list or as a board by stage. Opening one shows its
 * history in the middle, with a place to write a note, and what is known about it on the right.
 */
export function Enquiries() {
  const t = useT();
  const query = useQuery();
  const [me, setMe] = useState<SalesMe | null>(null);
  const [team, setTeam] = useState<SalesMember[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [rows, setRows] = useState<SalesEnquiry[] | null>(null);
  const [view, setView] = useState<View>("open");
  const [mode, setMode] = useState<"list" | "board">("list");
  const [search, setSearch] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [closing, setClosing] = useState<"won" | "lost" | null>(null);
  const openId = query.get("id");

  const refresh = useCallback(async () => {
    try {
      const [list, figures] = await Promise.all([listEnquiries(), getOverview()]);
      setRows(list);
      setOverview(figures);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the enquiries"));
    }
  }, [t]);

  const loadDetail = useCallback(
    async (id: string) => {
      try {
        setDetail(await getEnquiry(id));
      } catch (err) {
        setDetail(null);
        setError(err instanceof Error ? err.message : t("Could not open the enquiry"));
      }
    },
    [t],
  );

  useEffect(() => {
    salesMe().then(setMe).catch((err: unknown) => setError(err instanceof Error ? err.message : t("Could not load the desk")));
    getSalesTeam().then(setTeam).catch(() => undefined);
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh, t]);

  useEffect(() => {
    if (openId) void loadDetail(openId);
    else setDetail(null);
  }, [openId, loadDetail]);

  /** Runs one change, then reads the list and the open enquiry again; a refusal is shown as it came. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      await refresh();
      if (openId) await loadDetail(openId);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const all = rows ?? [];
  const mineId = me?.actor.memberId;
  const tz = me?.timeZone ?? "Asia/Dubai";
  const due = (e: SalesEnquiry) => isDue(e, tz);
  const inView = (e: SalesEnquiry): boolean => (view === "open" ? e.status === "open" : view === "mine" ? e.status === "open" && e.ownerId === mineId : view === "due" ? due(e) : e.status === view);
  const words = search.trim().toLowerCase();
  const shown = all
    .filter(inView)
    .filter((e) => !words || `${e.accountName} ${e.title} ${e.project ?? ""} #${e.number}`.toLowerCase().includes(words))
    .sort((a, b) => (view === "due" ? (a.nextFollowUpAt ?? "").localeCompare(b.nextFollowUpAt ?? "") : b.updatedAt.localeCompare(a.updatedAt)));
  const views: Array<{ id: View; label: string; count?: number }> = [{ id: "open", label: "All open", count: all.filter((e) => e.status === "open").length }, ...(mineId ? [{ id: "mine" as const, label: "Assigned to me", count: all.filter((e) => e.status === "open" && e.ownerId === mineId).length }] : []), { id: "due", label: "Due", count: all.filter(due).length }, { id: "won", label: "Won" }, { id: "lost", label: "Lost" }];

  const currency = me?.currency ?? overview?.currency ?? "AED";
  const stages = me?.settings.stages ?? [];
  const open = (id: string | null) => {
    query.set({ id });
    if (id) setMode("list");
  };
  const e = detail?.enquiry;

  const modeSwitch = (
    <div className="flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label={t("Show as")}>
      {(["list", "board"] as const).map((m) => (
        <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} className={`rounded-md px-2.5 py-1 text-xs font-medium ${mode === m ? "bg-brand/10 text-brand" : "text-slate-600 hover:text-slate-900"}`}>
          {t(m === "list" ? "List" : "Board")}
        </button>
      ))}
    </div>
  );

  const details = e && me && (
    <>
      <Card title={t("Pipeline")}>
        <div className="space-y-3">
          {e.status === "open" ? (
            <Label text={t("Stage")}>
              <select className={smallField} value={e.stage} disabled={busy} onChange={(ev) => void run(() => updateEnquiry(e.id, { stage: ev.target.value }))}>
                {[...new Set([...stages, e.stage])].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Label>
          ) : (
            <Fact label={t("Outcome")}>
              <Badge tone={e.status === "won" ? "green" : "red"}>{t(e.status === "won" ? "Won" : "Lost")}</Badge>
              {e.lostReason ? <span className="ms-2 text-sm text-slate-600">{e.lostReason}</span> : null}
            </Fact>
          )}
          <SavedField label={t("Expected value ({currency})", { currency })} value={fromMinor(e.valueMinor)} inputMode="decimal" disabled={busy} onSave={(v) => run(() => updateEnquiry(e.id, { valueMinor: v.trim() === "" ? null : toMinor(v) }))} />
          <Label text={t("Priority")}>
            <select className={smallField} value={e.priority} disabled={busy} onChange={(ev) => void run(() => updateEnquiry(e.id, { priority: ev.target.value as EnquiryPatch["priority"] }))}>
              <option value="low">{t("Low")}</option>
              <option value="normal">{t("Normal")}</option>
              <option value="high">{t("High")}</option>
            </select>
          </Label>
          <Label text={t("Assigned to")}>
            {me.can.seeAll ? (
              <select className={smallField} value={e.ownerId ?? ""} disabled={busy} onChange={(ev) => void run(() => updateEnquiry(e.id, { ownerId: ev.target.value || null }))}>
                <option value="">{t("Unassigned")}</option>
                {team.filter((m) => m.isActive || m.id === e.ownerId).map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
              </select>
            ) : (
              <p className="text-sm text-slate-900">{e.ownerName ?? t("Unassigned")}</p>
            )}
          </Label>
          {e.status === "open" && (
            <>
              <Label text={t("Next follow-up")}>
                <input type="date" className={smallField} value={dateKey(e.nextFollowUpAt, tz)} disabled={busy} onChange={(ev) => void run(() => updateEnquiry(e.id, { nextFollowUpAt: ev.target.value ? new Date(`${ev.target.value}T09:00`).toISOString() : null }))} />
              </Label>
              <SavedField label={t("What to do then")} value={e.followUpNote ?? ""} disabled={busy} onSave={(v) => run(() => updateEnquiry(e.id, { followUpNote: v.trim() || null }))} />
            </>
          )}
        </div>
      </Card>
      <Card title={t("Basic information")}>
        <dl className="space-y-3">
          <Fact label={t("Customer")}>
            <Link href={`/sales/customers?id=${e.accountId}`} className="font-medium text-brand hover:underline">{e.accountName}</Link>
          </Fact>
          <Fact label={t("Contact")}>
            {e.contactName}
            {detail.contacts.find((c) => c.id === e.contactId)?.phones[0] ? <span className="mx-2 inline-block text-slate-600" dir="ltr">{shownPhone(detail.contacts.find((c) => c.id === e.contactId)!.phones[0]!)}</span> : null}
          </Fact>
          <Fact label={t("Project")}>{e.project}</Fact>
          <Fact label={t("Location")}>{e.location}</Fact>
          <Fact label={t("Source")}>{e.source}</Fact>
          <Fact label={t("Details")}>{e.details}</Fact>
          <Fact label={t("Created")}>{when(e.createdAt, tz)}</Fact>
        </dl>
      </Card>
      <Card title={t("Quotations")} action={<Link href={`/sales/quotations?new=1&account=${e.accountId}&enquiry=${e.id}`} className={smallBtn}>{t("New")}</Link>}>
        {detail.quotations.length === 0 ? (
          <p className="text-sm text-slate-500">{t("No quotation yet.")}</p>
        ) : (
          <ul className="space-y-2">
            {detail.quotations.map((q) => (
              <li key={q.id}>
                <Link href={`/sales/quotations?id=${q.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm hover:border-slate-300">
                  <span className="min-w-0">
                    <span className="block font-medium text-slate-900">{q.number}</span>
                    <span className="block text-xs text-slate-600" dir="ltr">{money(q.totalMinor, q.currency)}</span>
                  </span>
                  <Badge tone={QUOTATION_TONE[q.status]}>{t(QUOTATION_LABEL[q.status])}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {overview && (
        <div className="mb-4 hidden shrink-0 grid-cols-4 gap-3 px-0 md:grid">
          <Stat label={t("Open enquiries")} value={overview.openEnquiries} sub={money(overview.openValueMinor, overview.currency)} />
          <Stat label={t("Follow-ups due")} value={overview.followUpsDue} tone={overview.followUpsDue > 0 ? "amber" : undefined} sub={t("today or earlier")} />
          <Stat label={t("Waiting for approval")} value={overview.awaitingApproval} tone={overview.awaitingApproval > 0 ? "amber" : undefined} sub={t("{n} sent to customers", { n: overview.quotationsOut })} />
          <Stat label={t("Won this month")} value={overview.wonThisMonth} tone="green" sub={`${money(overview.wonValueMinor, overview.currency)} · ${t("{n} lost", { n: overview.lostThisMonth })}`} />
        </div>
      )}
      <Desk>
        {mode === "board" ? (
          <section className="flex min-h-0 min-w-0 flex-1 flex-col">
            <PaneHeader title={t("Enquiries")} count={all.filter((x) => x.status === "open").length} actions={<>{modeSwitch}<button type="button" className={primaryBtn} onClick={() => setAdding(true)}>{t("New")}</button></>} />
            <ErrorNote>{error}</ErrorNote>
            <Board stages={stages} rows={all.filter((x) => x.status === "open")} currency={currency} tz={tz} onOpen={open} onMove={(id, stage) => void run(() => updateEnquiry(id, { stage }))} />
          </section>
        ) : (
          <>
            <ListPane hidden={!!openId}>
              <PaneHeader title={t("Enquiries")} count={shown.length} actions={<>{modeSwitch}<button type="button" className={primaryBtn} onClick={() => setAdding(true)}>{t("New")}</button></>} />
              <Views views={views} value={view} onChange={setView} />
              <Search value={search} onChange={setSearch} placeholder={t("Search customer, enquiry or number")} />
              <ErrorNote>{error}</ErrorNote>
              {rows === null ? (
                <p className="p-4 text-sm text-slate-500">{t("Loading…")}</p>
              ) : shown.length === 0 ? (
                <Empty title={t(all.length === 0 ? "No enquiries yet" : "Nothing in this view")} body={all.length === 0 ? t("Your team adds them by sending a visiting card or a message on WhatsApp, or you can add one here.") : undefined} />
              ) : (
                <ul className="min-h-0 flex-1 overflow-y-auto">
                  {shown.map((x) => (
                    <Row
                      key={x.id}
                      active={x.id === openId}
                      onClick={() => open(x.id)}
                      name={x.accountName}
                      title={<><span className="text-slate-500">#{x.number}</span> {x.accountName}</>}
                      line={x.title}
                      right={x.nextFollowUpAt && x.status === "open" ? <span className={isDue(x, tz) ? "font-semibold text-red-600" : ""}>{dayOf(x.nextFollowUpAt, tz)}</span> : age(x.updatedAt, Date.now(), t)}
                      badge={<Badge tone={x.status === "won" ? "green" : x.status === "lost" ? "red" : x.priority === "high" ? "amber" : "slate"}>{x.status === "open" ? x.stage : t(x.status === "won" ? "Won" : "Lost")}</Badge>}
                    />
                  ))}
                </ul>
              )}
            </ListPane>
            <MainPane hidden={!openId}>
              {!e || !me ? (
                <Empty title={t("Open an enquiry")} body={t("Pick one from the list to see its history, its quotations and what to do next.")} />
              ) : (
                <>
                  <div className="shrink-0 border-b border-slate-200 px-4 py-3">
                   <div className="flex items-center gap-3">
                    <BackToList onClick={() => open(null)} />
                    <Avatar name={e.accountName} size="lg" />
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate text-base font-semibold text-slate-900"><span className="text-slate-500">#{e.number}</span> {e.title}</h2>
                      <p className="truncate text-sm text-slate-600">
                        <Link href={`/sales/customers?id=${e.accountId}`} className="hover:text-brand hover:underline">{e.accountName}</Link>
                        {e.valueMinor ? <span dir="ltr"> · {money(e.valueMinor, e.currency)}</span> : null}
                        {e.ownerName ? ` · ${e.ownerName}` : ""}
                      </p>
                    </div>
                   </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {e.status === "open" ? (
                        <>
                          <Link href={`/sales/quotations?new=1&account=${e.accountId}&enquiry=${e.id}`} className={primaryBtn}>{t("New quotation")}</Link>
                          <button type="button" className={ghostBtn} disabled={busy} onClick={() => setClosing("won")}>{t("Mark as won")}</button>
                          <button type="button" className={ghostBtn} disabled={busy} onClick={() => setClosing("lost")}>{t("Mark as lost")}</button>
                        </>
                      ) : (
                        <button type="button" className={ghostBtn} disabled={busy} onClick={() => void run(() => reopenEnquiry(e.id))}>{t("Reopen")}</button>
                      )}
                    </div>
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    <div className="px-4 py-4">
                      <Composer disabled={busy} onSave={(kind, text) => run(() => addNote({ enquiryId: e.id, kind, text }))} />
                      {detail.activities.length === 0 ? (
                        <p className="mt-4 text-sm text-slate-500">{t("Nothing has happened on this enquiry yet.")}</p>
                      ) : (
                        <ul className="mt-5 space-y-3">
                          {detail.activities.map((a) => (
                            <TimelineItem key={a.id} kind={a.kind} text={a.text} who={a.actorName} when={when(a.at, tz)} />
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="border-t border-slate-200 min-[1400px]:hidden">{details}</div>
                  </div>
                </>
              )}
            </MainPane>
            {e && me && <SidePane>{details}</SidePane>}
          </>
        )}
      </Desk>
      {adding && me && <NewEnquiry me={me} onClose={() => setAdding(false)} onMade={async (id) => { setAdding(false); await refresh(); open(id); }} />}
      {closing && e && me && <CloseDialog outcome={closing} enquiry={e} reasons={me.settings.lostReasons} currency={currency} onClose={() => setClosing(null)} onSave={async (input) => { if (await run(() => closeEnquiry(e.id, { outcome: closing, ...input }))) setClosing(null); }} />}
    </div>
  );
}

/** A field that saves when the person leaves it or presses Enter, and only when it changed. */
function SavedField({ label, value, onSave, disabled, inputMode }: { label: string; value: string; onSave: (v: string) => unknown; disabled?: boolean; inputMode?: "decimal" }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <Label text={label}>
      <input className={smallField} value={text} inputMode={inputMode} dir={inputMode ? "ltr" : undefined} disabled={disabled} onChange={(e) => setText(e.target.value)} onBlur={() => text !== value && void onSave(text)} onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()} />
    </Label>
  );
}

/** Where a note, a call or a visit is written down. */
export function Composer({ onSave, disabled }: { onSave: (kind: "note" | "call" | "visit", text: string) => Promise<boolean>; disabled?: boolean }) {
  const t = useT();
  const [kind, setKind] = useState<"note" | "call" | "visit">("note");
  const [text, setText] = useState("");
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (text.trim() && (await onSave(kind, text.trim()))) setText("");
  }
  return (
    <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-1 border-b border-slate-200 px-2 pt-2" role="tablist">
        {(["note", "call", "visit"] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => setKind(k)} className={`-mb-px rounded-t-md border-b-2 px-3 py-1.5 text-xs font-semibold ${kind === k ? "border-brand text-brand" : "border-transparent text-slate-500 hover:text-slate-900"}`}>
            {t(k === "note" ? "Note" : k === "call" ? "Call" : "Visit")}
          </button>
        ))}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} maxLength={2000} placeholder={t(kind === "note" ? "Write a note for the team…" : kind === "call" ? "What was said on the call?" : "What happened on the visit?")} aria-label={t("Note")} className="block w-full resize-y bg-transparent px-3 py-2 text-sm outline-none" />
      <div className="flex justify-end px-2 pb-2">
        <button type="submit" className={primaryBtn} disabled={disabled || !text.trim()}>{t("Save")}</button>
      </div>
    </form>
  );
}

/** The open enquiries in a column per stage. A card is dragged to another column to move it. */
function Board({ stages, rows, currency, tz, onOpen, onMove }: { stages: string[]; rows: SalesEnquiry[]; currency: string; tz: string; onOpen: (id: string) => void; onMove: (id: string, stage: string) => void }) {
  const t = useT();
  const [over, setOver] = useState<string | null>(null);
  // An enquiry in a stage the company has since removed still shows, in a column of its own.
  const columns = [...new Set([...stages, ...rows.map((r) => r.stage)])];
  const drop = (ev: DragEvent, stage: string) => {
    ev.preventDefault();
    setOver(null);
    const id = ev.dataTransfer.getData("text/plain");
    if (id && rows.find((r) => r.id === id)?.stage !== stage) onMove(id, stage);
  };
  return (
    <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto bg-slate-50 p-3">
      {columns.map((stage) => {
        const cards = rows.filter((r) => r.stage === stage).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return (
          <section key={stage} aria-label={stage} onDragOver={(ev) => { ev.preventDefault(); setOver(stage); }} onDragLeave={() => setOver((s) => (s === stage ? null : s))} onDrop={(ev) => drop(ev, stage)} className={`flex min-h-0 w-72 shrink-0 flex-col rounded-xl border bg-slate-100/60 ${over === stage ? "border-brand" : "border-slate-200"}`}>
            <header className="flex shrink-0 items-center justify-between gap-2 px-3 py-2.5">
              <h2 className="truncate text-sm font-semibold text-slate-900">{stage}</h2>
              <span className="shrink-0 text-xs text-slate-600" dir="ltr">{cards.length} · {money(cards.reduce((sum, c) => sum + (c.valueMinor ?? 0), 0), currency)}</span>
            </header>
            <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2">
              {cards.map((c) => (
                <li key={c.id} draggable onDragStart={(ev) => ev.dataTransfer.setData("text/plain", c.id)}>
                  <button type="button" onClick={() => onOpen(c.id)} className="block w-full cursor-grab rounded-lg border border-slate-200 bg-white p-3 text-start shadow-sm transition hover:border-slate-300 active:cursor-grabbing">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold text-slate-900">{c.accountName}</span>
                      {c.priority === "high" && <Badge tone="amber">{t("High")}</Badge>}
                    </span>
                    <span className="mt-1 line-clamp-2 text-xs text-slate-600">#{c.number} {c.title}</span>
                    <span className="mt-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900" dir="ltr">{c.valueMinor ? money(c.valueMinor, c.currency) : ""}</span>
                      <span className="flex items-center gap-1.5 text-slate-500">
                        {c.nextFollowUpAt ? <span className={isDue(c, tz) ? "font-semibold text-red-600" : ""}>{dayOf(c.nextFollowUpAt, tz)}</span> : null}
                        {c.ownerName ? <Avatar name={c.ownerName} size="sm" /> : null}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {cards.length === 0 && <li className="px-2 py-6 text-center text-xs text-slate-500">{t("Nothing here")}</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function CloseDialog({ outcome, enquiry, reasons, currency, onClose, onSave }: { outcome: "won" | "lost"; enquiry: SalesEnquiry; reasons: string[]; currency: string; onClose: () => void; onSave: (input: { reason?: string; valueMinor?: number }) => void }) {
  const t = useT();
  const [reason, setReason] = useState(reasons[0] ?? "");
  const [value, setValue] = useState(fromMinor(enquiry.valueMinor));
  return (
    <Dialog title={t(outcome === "won" ? "Mark as won" : "Mark as lost")} onClose={onClose}>
      <form className="space-y-4" onSubmit={(ev) => { ev.preventDefault(); onSave(outcome === "won" ? { valueMinor: toMinor(value) ?? undefined } : { reason: reason || undefined }); }}>
        <p className="text-sm text-slate-600">#{enquiry.number} {enquiry.title}</p>
        {outcome === "won" ? (
          <Label text={t("Order value ({currency})", { currency })}>
            <input className={field} inputMode="decimal" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} />
          </Label>
        ) : (
          <Label text={t("Why was it lost?")}>
            <select className={field} value={reason} onChange={(e) => setReason(e.target.value)}>
              {reasons.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </Label>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostBtn} onClick={onClose}>{t("Cancel")}</button>
          <button type="submit" className={primaryBtn}>{t("Save")}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** A new enquiry for a customer that is already in the book. A new customer starts on the Customers page, where the duplicate check is. */
function NewEnquiry({ me, onClose, onMade }: { me: SalesMe; onClose: () => void; onMade: (id: string) => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const [found, setFound] = useState<AccountRow[]>([]);
  const [account, setAccount] = useState<AccountRow | null>(null);
  const [title, setTitle] = useState("");
  const [project, setProject] = useState("");
  const [value, setValue] = useState("");
  const [details, setDetails] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (account) return;
    const timer = setTimeout(() => {
      listAccounts({ q: q.trim() || undefined }).then((rows) => setFound(rows.slice(0, 8))).catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [q, account]);

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!account) return setError(t("Choose the customer first."));
    setBusy(true);
    try {
      const made = await createEnquiry({ accountId: account.id, title: title.trim(), project: project.trim() || undefined, details: details.trim() || undefined, valueMinor: toMinor(value) ?? undefined, followUpAt: followUp ? new Date(`${followUp}T09:00`).toISOString() : undefined });
      onMade(made.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog title={t("New enquiry")} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {account ? (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="flex min-w-0 items-center gap-2">
              <Avatar name={account.name} size="sm" />
              <span className="truncate text-sm font-medium">{account.name}</span>
            </span>
            <button type="button" className={smallBtn} onClick={() => setAccount(null)}>{t("Change")}</button>
          </div>
        ) : (
          <div>
            <Label text={t("Customer")}>
              <input className={field} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Type a company name")} autoFocus />
            </Label>
            <ul className="mt-2 max-h-48 overflow-y-auto rounded-lg border border-slate-200">
              {found.map((a) => (
                <li key={a.id}>
                  <button type="button" onClick={() => setAccount(a)} className="flex w-full items-center gap-2 border-b border-slate-100 px-3 py-2 text-start text-sm hover:bg-slate-50">
                    <Avatar name={a.name} size="sm" />
                    <span className="min-w-0 flex-1 truncate">{a.name}</span>
                    <span className="shrink-0 text-xs text-slate-500">{a.city}</span>
                  </button>
                </li>
              ))}
              {found.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">{t("No customer with that name.")}</li>}
            </ul>
            <p className="mt-2 text-xs text-slate-500">
              {t("Not in the book yet?")} <Link href="/sales/customers?new=1" className="font-medium text-brand hover:underline">{t("Add a new customer")}</Link>
            </p>
          </div>
        )}
        <Label text={t("What do they want?")}>
          <input className={field} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} placeholder={t("e.g. 400 bags of tile adhesive for the Marina tower")} />
        </Label>
        <div className="grid gap-4 sm:grid-cols-2">
          <Label text={t("Project")}>
            <input className={field} value={project} onChange={(e) => setProject(e.target.value)} maxLength={160} />
          </Label>
          <Label text={t("Expected value ({currency})", { currency: me.currency })}>
            <input className={field} inputMode="decimal" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} />
          </Label>
        </div>
        <Label text={t("Details")}>
          <textarea className={field} rows={3} value={details} onChange={(e) => setDetails(e.target.value)} maxLength={1500} />
        </Label>
        <Label text={t("Next follow-up")} hint={t("Left empty, it is due in {n} days.", { n: me.settings.followUpDays })}>
          <input type="date" className={field} value={followUp} onChange={(e) => setFollowUp(e.target.value)} />
        </Label>
        <div className="flex justify-end gap-2">
          <button type="button" className={ghostBtn} onClick={onClose}>{t("Cancel")}</button>
          <button type="submit" className={primaryBtn} disabled={busy || !title.trim()}>{t("Save")}</button>
        </div>
      </form>
    </Dialog>
  );
}

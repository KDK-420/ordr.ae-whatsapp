"use client";

import Link from "next/link";
import { type FormEvent, type ReactNode, type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { age, dayOf, money, when } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { type AccountRow, addContact, addNote, captureLead, createEnquiry, type DuplicateMatch, exportUrl, fileUrl, findDuplicates, getAccount, getSalesTeam, listAccounts, QUOTATION_LABEL, QUOTATION_TONE, removeContact, type SalesAccount, type SalesContact, type SalesMe, type SalesMember, salesMe, shownPhone, toMinor, updateAccount, updateContact } from "@/lib/sales";
import { ImportDialog } from "./import";
import { Avatar, BackToList, Badge, Card, dangerBtn, Desk, Dialog, Empty, ErrorNote, Fact, field, ghostBtn, Label, ListPane, MainPane, PaneHeader, primaryBtn, Row, Search, SidePane, smallBtn, smallField, TimelineItem, useQuery, Views } from "./ui";

type View = "all" | "mine" | "unassigned" | "archived";
type Tab = "history" | "enquiries" | "quotations";
type NoteKind = "note" | "call" | "visit";
type Detail = Awaited<ReturnType<typeof getAccount>>;
type Lead = Parameters<typeof captureLead>[0];
/** Runs one change and reads the screen again. A refusal goes to `report`: the page, or the dialog the change was made in. */
type Run = (action: () => Promise<unknown>, report?: (message: string | null) => void) => Promise<boolean>;
type Open = { kind: "new" } | { kind: "import" } | { kind: "company" } | { kind: "enquiry" } | { kind: "contact"; contact: SalesContact | null } | null;

/** Tags are typed in one field, with commas (Latin or Arabic) between them. */
const tagsOf = (typed: string): string[] => [...new Set(typed.split(/[,،;]/).map((tag) => tag.trim().slice(0, 30)).filter(Boolean))].slice(0, 12);

/**
 * The customer book: every company the team deals with on the left, one customer's history,
 * enquiries and quotations in the middle, and what is known about it on the right. A new
 * customer is checked against the book while it is typed, so one company is not entered twice.
 */
export function Customers() {
  const t = useT();
  const query = useQuery();
  const [me, setMe] = useState<SalesMe | null>(null);
  const [team, setTeam] = useState<SalesMember[]>([]);
  const [rows, setRows] = useState<AccountRow[] | null>(null);
  const [view, setView] = useState<View>("all");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [tab, setTab] = useState<Tab>("history");
  const [listError, setListError] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Open>(null);
  const [menu, setMenu] = useState(false);
  const openId = query.get("id");
  const setQuery = query.set;
  // "Add a new customer" on the Enquiries page lands here with ?new=1: open the form straight away.
  const wantsNew = query.get("new") === "1";
  useEffect(() => {
    if (!wantsNew) return;
    setDialog({ kind: "new" });
    setQuery({ new: null });
  }, [wantsNew, setQuery]);
  /** The newest list request wins; the customer asked for last is the one shown. */
  const listRequest = useRef(0);
  const wanted = useRef<string | null>(null);
  const loaded = useRef<string | null>(null);
  const noteBox = useRef<HTMLTextAreaElement>(null);

  const loadList = useCallback(async () => {
    const request = ++listRequest.current;
    try {
      const found = await listAccounts({ q: q || undefined, mine: view === "mine", archived: view === "archived" });
      if (request !== listRequest.current) return;
      setRows(found);
      setListError(null);
    } catch (err) {
      if (request !== listRequest.current) return;
      setListError(err instanceof Error ? err.message : t("Could not load the customers"));
    }
  }, [q, view, t]);

  const loadDetail = useCallback(
    async (id: string) => {
      try {
        const found = await getAccount(id);
        if (wanted.current !== id) return;
        loaded.current = id;
        setDetail(found);
      } catch (err) {
        if (wanted.current !== id) return;
        const message = err instanceof Error ? err.message : t("Could not open the customer");
        if (loaded.current === id) return setError(message);
        // It is gone, or it is not this person's to see: back to the list, which says why.
        setOpenError(message);
        setQuery({ id: null });
      }
    },
    [t, setQuery],
  );

  useEffect(() => {
    salesMe()
      .then(setMe)
      .catch((err: unknown) => setListError(err instanceof Error ? err.message : t("Could not load the desk")));
    getSalesTeam()
      .then(setTeam)
      .catch(() => undefined);
  }, [t]);

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    wanted.current = openId;
    if (openId) void loadDetail(openId);
    else {
      loaded.current = null;
      setDetail(null);
    }
  }, [openId, loadDetail]);

  useEffect(() => {
    if (!menu) return;
    const close = (ev: KeyboardEvent) => ev.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menu]);

  const run: Run = async (action, report = setError) => {
    setBusy(true);
    report(null);
    try {
      await action();
      await Promise.all([loadList(), wanted.current ? loadDetail(wanted.current) : undefined]);
      return true;
    } catch (err) {
      report(err instanceof Error ? err.message : t("Could not save"));
      return false;
    } finally {
      setBusy(false);
    }
  };

  function open(id: string | null) {
    setError(null);
    setOpenError(null);
    setTab("history");
    setQuery({ id });
  }
  function changeView(next: View) {
    // The rows of the view before are not the rows of this one.
    setRows(null);
    setView(next);
  }
  function writeNote() {
    setTab("history");
    // The box is drawn with the History tab: wait for it before putting the cursor in.
    setTimeout(() => noteBox.current?.focus(), 0);
  }

  const shown = (rows ?? []).filter((r) => (view === "unassigned" ? !r.ownerId : view === "archived" ? !!r.archivedAt : true)).sort((x, y) => y.lastActivityAt.localeCompare(x.lastActivityAt));
  const views: Array<{ id: View; label: string }> = [{ id: "all", label: "All" }, ...(me?.actor.memberId ? [{ id: "mine" as const, label: "Mine" }] : []), { id: "unassigned", label: "Unassigned" }, { id: "archived", label: "Archived" }];
  const tz = me?.timeZone ?? "Asia/Dubai";
  const current = detail && detail.account.id === openId ? detail : null;
  const a = current?.account;
  const newButton = (
    <button type="button" className={primaryBtn} onClick={() => setDialog({ kind: "new" })}>
      {t("New")}
    </button>
  );

  const details = current && a && me && (
    <>
      <Card title={t("Company details")} action={<button type="button" className={smallBtn} onClick={() => setDialog({ kind: "company" })}>{t("Edit")}</button>}>
        <dl className="space-y-3">
          <Fact label={t("Type")}>{t(a.type === "company" ? "Company" : "Individual")}</Fact>
          <Fact label={t("Industry")}>{a.industry}</Fact>
          <Fact label={t("City")}>{a.city}</Fact>
          <Fact label={t("Address")}>{a.address}</Fact>
          <Fact label={t("Website")}>
            {a.domain ? (
              <a href={`https://${a.domain}`} target="_blank" rel="noreferrer" dir="ltr" className="text-brand hover:underline">
                {a.domain}
              </a>
            ) : null}
          </Fact>
          <Fact label={t("Tax number (TRN)")}>{a.trn ? <span dir="ltr">{a.trn}</span> : null}</Fact>
          <Fact label={t("Source")}>{a.source}</Fact>
          <Fact label={t("Tags")}>
            {a.tags.length > 0 ? (
              <span className="flex flex-wrap gap-1.5">
                {a.tags.map((tag) => (
                  <span key={tag} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                    {tag}
                  </span>
                ))}
              </span>
            ) : null}
          </Fact>
          <Fact label={t("Notes")}>{a.notes ? <span className="whitespace-pre-wrap">{a.notes}</span> : null}</Fact>
        </dl>
      </Card>
      <Card title={t("Assigned to")}>
        {me.can.seeAll ? (
          <select aria-label={t("Assigned to")} className={smallField} value={a.ownerId ?? ""} disabled={busy} onChange={(ev) => void run(() => updateAccount(a.id, { ownerId: ev.target.value || null }))}>
            <option value="">{t("Unassigned")}</option>
            {team
              .filter((m) => m.isActive || m.id === a.ownerId)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            {a.ownerId && !team.some((m) => m.id === a.ownerId) ? <option value={a.ownerId}>{a.ownerName ?? t("Someone on the team")}</option> : null}
          </select>
        ) : (
          <p className="text-sm text-slate-900">{a.ownerName ?? t("Unassigned")}</p>
        )}
      </Card>
      <Card title={t("Contacts")} action={<button type="button" className={smallBtn} onClick={() => setDialog({ kind: "contact", contact: null })}>{t("Add")}</button>}>
        {current.contacts.length === 0 ? (
          <p className="text-sm text-slate-500">{t("No contact person yet.")}</p>
        ) : (
          <ul className="space-y-3">
            {current.contacts.map((c) => (
              <li key={c.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                <div className="flex items-start gap-2.5">
                  <Avatar name={c.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-medium text-slate-900">
                      <bdi>{c.name}</bdi>
                    </p>
                    {c.title ? <p className="break-words text-xs text-slate-600">{c.title}</p> : null}
                  </div>
                </div>
                <div className="mt-2 space-y-0.5">
                  {c.phones.map((p) => (
                    <p key={p}>
                      <a href={`tel:${shownPhone(p)}`} dir="ltr" className="text-slate-900 hover:text-brand hover:underline">
                        {shownPhone(p)}
                      </a>
                    </p>
                  ))}
                  {c.email ? (
                    <p className="break-all">
                      <a href={`mailto:${c.email}`} dir="ltr" className="text-brand hover:underline">
                        {c.email}
                      </a>
                    </p>
                  ) : null}
                  {c.notes ? <p className="whitespace-pre-wrap break-words pt-1 text-xs text-slate-600">{c.notes}</p> : null}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {c.cardFileId ? (
                    <a href={fileUrl(c.cardFileId)} target="_blank" rel="noreferrer" className={smallBtn}>
                      {t("Visiting card")}
                    </a>
                  ) : null}
                  <button type="button" className={smallBtn} disabled={busy} aria-label={t("Edit {name}", { name: c.name })} onClick={() => setDialog({ kind: "contact", contact: c })}>
                    {t("Edit")}
                  </button>
                  <button
                    type="button"
                    className={`${smallBtn} text-red-700`}
                    disabled={busy}
                    aria-label={t("Remove {name}", { name: c.name })}
                    onClick={() => {
                      if (window.confirm(t("Remove {name} from this customer?", { name: c.name }))) void run(() => removeContact(a.id, c.id));
                    }}
                  >
                    {t("Remove")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {me.can.seeAll && (
        <Card title={t("Archive")}>
          <p className="mb-3 text-sm text-slate-600">{t(a.archivedAt ? "This customer is archived: it is out of the lists, with its history kept." : "An archived customer leaves the lists and keeps its history. It can be restored at any time.")}</p>
          {a.archivedAt ? (
            <button type="button" className={ghostBtn} disabled={busy} onClick={() => void run(() => updateAccount(a.id, { archived: false }))}>
              {t("Restore customer")}
            </button>
          ) : (
            <button
              type="button"
              className={dangerBtn}
              disabled={busy}
              onClick={() => {
                if (window.confirm(t("Archive {name}?", { name: a.name }))) void run(() => updateAccount(a.id, { archived: true }));
              }}
            >
              {t("Archive customer")}
            </button>
          )}
        </Card>
      )}
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Desk>
        {/* On phones the list is the screen until a customer is opened: `hidden` only applies below the md width. */}
        <ListPane hidden={!!openId}>
          <PaneHeader
            title={t("Customers")}
            count={rows === null ? undefined : shown.length}
            actions={
              <>
                {me?.can.seeAll && (
                  <div className="relative">
                    <button type="button" aria-label={t("More actions")} aria-haspopup="true" aria-expanded={menu} onClick={() => setMenu(!menu)} className="grid h-9 w-9 place-items-center rounded-lg border border-slate-300 bg-white text-slate-600 hover:border-slate-400">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                        <circle cx="5" cy="12" r="1.8" />
                        <circle cx="12" cy="12" r="1.8" />
                        <circle cx="19" cy="12" r="1.8" />
                      </svg>
                    </button>
                    {menu && (
                      <>
                        <button type="button" tabIndex={-1} aria-hidden="true" className="fixed inset-0 z-10 cursor-default" onClick={() => setMenu(false)} />
                        <div className="absolute end-0 top-full z-20 mt-1 flex w-32 flex-col gap-1.5 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                          <button
                            type="button"
                            className={`${smallBtn} text-start`}
                            onClick={() => {
                              setMenu(false);
                              setDialog({ kind: "import" });
                            }}
                          >
                            {t("Import")}
                          </button>
                          <a href={exportUrl("customers")} className={`${smallBtn} text-start`} onClick={() => setMenu(false)}>
                            {t("Export")}
                          </a>
                        </div>
                      </>
                    )}
                  </div>
                )}
                {newButton}
              </>
            }
          />
          <Views views={views} value={view} onChange={changeView} />
          <Search value={search} onChange={setSearch} placeholder={t("Search company, city, website or tag")} />
          <ErrorNote>{listError ?? openError}</ErrorNote>
          {rows === null ? (
            <p className="p-4 text-sm text-slate-500">{listError ? "" : t("Loading…")}</p>
          ) : shown.length === 0 ? (
            q ? (
              <Empty title={t("No customer matches this search")} />
            ) : view === "all" ? (
              <Empty title={t("No customers yet")} body={t("Add the first one here. Each new customer is checked against the book, so no company is entered twice.")} action={newButton} />
            ) : (
              <Empty title={t("Nothing in this view")} />
            )
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto">
              {shown.map((r) => (
                <Row
                  key={r.id}
                  active={r.id === openId}
                  onClick={() => open(r.id)}
                  name={r.name}
                  title={r.name}
                  line={[r.mainContact?.name, r.city].filter(Boolean).join(" · ")}
                  right={age(r.lastActivityAt, Date.now(), t)}
                  badge={
                    r.openEnquiries > 0 ? (
                      <Badge tone="blue">
                        {r.openEnquiries}
                        <span className="sr-only"> {t("open enquiries")}</span>
                      </Badge>
                    ) : undefined
                  }
                />
              ))}
            </ul>
          )}
        </ListPane>

        <MainPane hidden={!openId}>
          {!openId ? (
            <Empty title={t("Open a customer")} body={t("Pick one from the list to see its history, its enquiries and its quotations.")} />
          ) : !current || !a || !me ? (
            <div className="flex shrink-0 items-center gap-3 border-b border-slate-200 px-4 py-3">
              <BackToList onClick={() => open(null)} />
              <p className="text-sm text-slate-500">{t("Loading…")}</p>
            </div>
          ) : (
            <>
              <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-3">
                <BackToList onClick={() => open(null)} />
                <Avatar name={a.name} size="lg" />
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <span className="truncate">{a.name}</span>
                    {a.archivedAt ? <Badge>{t("Archived")}</Badge> : null}
                  </h2>
                  <p className="truncate text-sm text-slate-600">
                    {a.ownerName ?? t("Unassigned")}
                    {a.city ? ` · ${a.city}` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={primaryBtn} onClick={() => setDialog({ kind: "enquiry" })}>
                    {t("New enquiry")}
                  </button>
                  <Link href={`/sales/quotations?new=1&account=${a.id}`} className={ghostBtn}>
                    {t("New quotation")}
                  </Link>
                  <button type="button" className={ghostBtn} onClick={writeNote}>
                    {t("Add note")}
                  </button>
                </div>
              </div>
              <ErrorNote>{error}</ErrorNote>
              <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-3" role="tablist">
                {(
                  [
                    ["history", t("History"), undefined],
                    ["enquiries", t("Enquiries"), current.enquiries.length],
                    ["quotations", t("Quotations"), current.quotations.length],
                  ] as const
                ).map(([id, label, n]) => (
                  <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)} className={`-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium ${tab === id ? "border-brand text-brand" : "border-transparent text-slate-600 hover:text-slate-900"}`}>
                    {label}
                    {n ? <span className="rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600">{n}</span> : null}
                  </button>
                ))}
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="px-4 py-4" role="tabpanel">
                  {tab === "history" ? (
                    <>
                      <Composer boxRef={noteBox} disabled={busy} onSave={(kind, text) => run(() => addNote({ accountId: a.id, kind, text }))} />
                      {current.activities.length === 0 ? (
                        <p className="mt-4 text-sm text-slate-500">{t("Nothing has happened with this customer yet.")}</p>
                      ) : (
                        <div className="mt-5">
                          <ul className="space-y-3">
                            {[...current.activities]
                              .sort((x, y) => y.at.localeCompare(x.at))
                              .map((act) => (
                                <TimelineItem key={act.id} kind={act.kind} text={act.text} who={act.actorName} when={when(act.at, tz)} />
                              ))}
                          </ul>
                        </div>
                      )}
                    </>
                  ) : tab === "enquiries" ? (
                    current.enquiries.length === 0 ? (
                      <Hollow text={t("No enquiries from this customer yet.")}>
                        <button type="button" className={ghostBtn} onClick={() => setDialog({ kind: "enquiry" })}>
                          {t("New enquiry")}
                        </button>
                      </Hollow>
                    ) : (
                      <ul className="space-y-2">
                        {[...current.enquiries]
                          .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
                          .map((e) => (
                            <li key={e.id}>
                              <Link href={`/sales?id=${e.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-sm hover:border-slate-300">
                                <span className="min-w-0">
                                  <span className="block truncate font-medium text-slate-900">
                                    <span className="text-slate-500">#{e.number}</span> {e.title}
                                  </span>
                                  <span className="block truncate text-xs text-slate-600">
                                    {e.valueMinor ? <span dir="ltr">{money(e.valueMinor, e.currency)}</span> : null}
                                    {e.valueMinor ? " · " : ""}
                                    {e.ownerName ?? t("Unassigned")}
                                  </span>
                                </span>
                                <Badge tone={e.status === "won" ? "green" : e.status === "lost" ? "red" : "slate"}>{e.status === "open" ? e.stage : t(e.status === "won" ? "Won" : "Lost")}</Badge>
                              </Link>
                            </li>
                          ))}
                      </ul>
                    )
                  ) : current.quotations.length === 0 ? (
                    <Hollow text={t("No quotations for this customer yet.")}>
                      <Link href={`/sales/quotations?new=1&account=${a.id}`} className={ghostBtn}>
                        {t("New quotation")}
                      </Link>
                    </Hollow>
                  ) : (
                    <ul className="space-y-2">
                      {[...current.quotations]
                        .sort((x, y) => y.createdAt.localeCompare(x.createdAt))
                        .map((quote) => (
                          <li key={quote.id}>
                            <Link href={`/sales/quotations?id=${quote.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5 text-sm hover:border-slate-300">
                              <span className="min-w-0">
                                <span className="block truncate font-medium text-slate-900" dir="ltr">
                                  {quote.number}
                                </span>
                                <span className="block truncate text-xs text-slate-600">
                                  <span dir="ltr">{money(quote.totalMinor, quote.currency)}</span> · {dayOf(quote.createdAt, tz)}
                                </span>
                              </span>
                              <Badge tone={QUOTATION_TONE[quote.status]}>{t(QUOTATION_LABEL[quote.status])}</Badge>
                            </Link>
                          </li>
                        ))}
                    </ul>
                  )}
                </div>
                {/* Where there is no room for the panel on the right, its cards come under the history. */}
                <div className="border-t border-slate-200 min-[1400px]:hidden">{details}</div>
              </div>
            </>
          )}
        </MainPane>
        {details ? <SidePane>{details}</SidePane> : null}
      </Desk>

      {dialog?.kind === "new" && me && (
        <NewCustomer
          me={me}
          busy={busy}
          run={run}
          onClose={() => setDialog(null)}
          onMade={(id) => {
            setDialog(null);
            open(id);
          }}
        />
      )}
      {dialog?.kind === "import" && <ImportDialog kind="customers" onClose={() => setDialog(null)} onDone={() => void loadList()} />}
      {dialog?.kind === "company" && a && me && <CompanyDialog account={a} sources={me.settings.sources} busy={busy} run={run} onClose={() => setDialog(null)} />}
      {dialog?.kind === "contact" && a && <ContactDialog accountId={a.id} contact={dialog.contact} busy={busy} run={run} onClose={() => setDialog(null)} />}
      {dialog?.kind === "enquiry" && current && a && me && (
        <EnquiryDialog
          account={a}
          contacts={current.contacts}
          currency={me.currency}
          busy={busy}
          run={run}
          onClose={() => setDialog(null)}
          onMade={() => {
            setDialog(null);
            setTab("enquiries");
          }}
        />
      )}
    </div>
  );
}

/** What a tab says when it has nothing to list, with the way to add the first. */
function Hollow({ text, children }: { text: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center">
      <p className="text-sm text-slate-600">{text}</p>
      <div className="mt-3">{children}</div>
    </div>
  );
}

/** A refusal shown inside the dialog it belongs to, where the person is looking. */
function Problem({ children }: { children: string | null }) {
  return children ? (
    <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      {children}
    </p>
  ) : null;
}

/** A named group of fields inside a form. */
function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="rounded-lg border border-slate-200 px-3 pb-3 pt-1">
      <legend className="px-1 text-sm font-semibold text-slate-900">
        {title}
        {hint ? <span className="ms-2 text-xs font-normal text-slate-500">{hint}</span> : null}
      </legend>
      <div className="grid gap-3 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** Where a note, a call or a visit is written down. */
function Composer({ boxRef, disabled, onSave }: { boxRef: RefObject<HTMLTextAreaElement | null>; disabled: boolean; onSave: (kind: NoteKind, text: string) => Promise<boolean> }) {
  const t = useT();
  const [kind, setKind] = useState<NoteKind>("note");
  const [text, setText] = useState("");
  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (text.trim() && (await onSave(kind, text.trim()))) setText("");
  }
  return (
    <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex gap-1 px-2 pt-2" role="group" aria-label={t("What to write down")}>
        {(
          [
            ["note", t("Note")],
            ["call", t("Call")],
            ["visit", t("Visit")],
          ] as const
        ).map(([id, label]) => (
          <button key={id} type="button" aria-pressed={kind === id} onClick={() => setKind(id)} className={`rounded-full px-3 py-1 text-xs font-semibold ${kind === id ? "bg-brand/10 text-brand" : "text-slate-600 hover:bg-slate-100"}`}>
            {label}
          </button>
        ))}
      </div>
      <textarea ref={boxRef} value={text} onChange={(ev) => setText(ev.target.value)} rows={2} maxLength={2000} placeholder={t(kind === "note" ? "Write a note for the team…" : kind === "call" ? "What was said on the call?" : "What happened on the visit?")} aria-label={t(kind === "note" ? "Note" : kind === "call" ? "Call" : "Visit")} className="block w-full resize-y bg-transparent px-3 py-2 text-sm outline-none" />
      <div className="flex justify-end px-2 pb-2">
        <button type="submit" className={primaryBtn} disabled={disabled || !text.trim()}>
          {t("Save")}
        </button>
      </div>
    </form>
  );
}

interface LeadDraft {
  company: string;
  website: string;
  trn: string;
  city: string;
  industry: string;
  source: string;
  contactName: string;
  contactTitle: string;
  phone: string;
  email: string;
  enquiryTitle: string;
  enquiryValue: string;
  enquiryDetails: string;
}
const EMPTY_LEAD: LeadDraft = { company: "", website: "", trn: "", city: "", industry: "", source: "", contactName: "", contactTitle: "", phone: "", email: "", enquiryTitle: "", enquiryValue: "", enquiryDetails: "" };

/**
 * A new customer, with its first contact person and what they asked for. While the company,
 * website, tax number, phone or email is typed, the book is searched for the same customer:
 * one that is already there gets the person and the enquiry added to it instead.
 */
function NewCustomer({ me, busy, run, onClose, onMade }: { me: SalesMe; busy: boolean; run: Run; onClose: () => void; onMade: (accountId: string) => void }) {
  const t = useT();
  const [d, setD] = useState<LeadDraft>(EMPTY_LEAD);
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);
  const [anyway, setAnyway] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<LeadDraft>) => setD((old) => ({ ...old, ...patch }));
  const { company, website, trn, phone, email } = d;

  useEffect(() => {
    const facts = { company: company.trim() || undefined, website: website.trim() || undefined, trn: trn.trim() || undefined, phones: phone.trim() ? [phone.trim()] : undefined, email: email.trim() || undefined };
    if (!facts.company && !facts.website && !facts.trn && !facts.phones && !facts.email) {
      setMatches([]);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      findDuplicates(facts)
        .then((found) => {
          if (live) setMatches(found);
        })
        // The check runs again when the customer is saved, so a failed look-up here costs nothing.
        .catch(() => undefined);
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [company, website, trn, phone, email]);

  const same = matches.some((m) => m.strength === "same");
  const blocked = same && !(me.can.seeAll && anyway);

  /** Saves as a new customer, or, with a match chosen, adds the person and the enquiry to that customer. */
  async function save(match?: DuplicateMatch) {
    const person = d.contactName.trim();
    const wanted = d.enquiryTitle.trim();
    if (!match && blocked) return;
    if (!match && !d.company.trim() && !person) return setError(t("Enter a company name or a person's name."));
    if (!person && (d.contactTitle.trim() || d.phone.trim() || d.email.trim())) return setError(t("Enter the contact person's name."));
    if (!wanted && (d.enquiryValue.trim() || d.enquiryDetails.trim())) return setError(t("Say what they want, or clear the enquiry fields."));
    const valueMinor = d.enquiryValue.trim() ? toMinor(d.enquiryValue) : undefined;
    if (valueMinor === null) return setError(t("The expected value must be a number."));
    if (match && !person && !wanted) {
      // Nothing to add: a customer this person can see is simply opened.
      if (match.claim === "own" || match.claim === "open") return onMade(match.accountId);
      return setError(t("Enter a contact person or an enquiry to add to this customer."));
    }
    const input: Lead = {
      ...(match
        ? { accountId: match.accountId }
        : { company: d.company.trim() || undefined, website: d.website.trim() || undefined, trn: d.trn.trim() || undefined, city: d.city.trim() || undefined, industry: d.industry.trim() || undefined, allowDuplicate: same && me.can.seeAll && anyway ? true : undefined }),
      source: d.source || undefined,
      contact: person ? { name: person, title: d.contactTitle.trim() || undefined, phones: d.phone.trim() ? [d.phone.trim()] : undefined, email: d.email.trim() || undefined } : undefined,
      enquiry: wanted ? { title: wanted, details: d.enquiryDetails.trim() || undefined, valueMinor } : undefined,
    };
    const made: { id?: string } = {};
    const saved = await run(async () => {
      made.id = (await captureLead(input)).account.id;
    }, setError);
    if (saved && made.id) onMade(made.id);
  }

  return (
    <Dialog title={t("New customer")} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(ev) => {
          ev.preventDefault();
          void save();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label text={t("Company name")}>
              <input className={field} value={d.company} maxLength={160} autoFocus onChange={(ev) => set({ company: ev.target.value })} />
            </Label>
          </div>
          <Label text={t("Website")}>
            <input className={field} value={d.website} maxLength={200} dir="ltr" inputMode="url" placeholder="example.com" onChange={(ev) => set({ website: ev.target.value })} />
          </Label>
          <Label text={t("Tax number (TRN)")}>
            <input className={field} value={d.trn} maxLength={30} dir="ltr" inputMode="numeric" onChange={(ev) => set({ trn: ev.target.value })} />
          </Label>
          <Label text={t("City")}>
            <input className={field} value={d.city} maxLength={80} onChange={(ev) => set({ city: ev.target.value })} />
          </Label>
          <Label text={t("Industry")}>
            <input className={field} value={d.industry} maxLength={80} onChange={(ev) => set({ industry: ev.target.value })} />
          </Label>
          <Label text={t("Source")}>
            <select className={field} value={d.source} onChange={(ev) => set({ source: ev.target.value })}>
              <option value="">{t("Not set")}</option>
              {me.settings.sources.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Label>
        </div>

        <Group title={t("Contact person")}>
          <Label text={t("Name")}>
            <input className={field} value={d.contactName} maxLength={120} onChange={(ev) => set({ contactName: ev.target.value })} />
          </Label>
          <Label text={t("Job title")}>
            <input className={field} value={d.contactTitle} maxLength={120} onChange={(ev) => set({ contactTitle: ev.target.value })} />
          </Label>
          <Label text={t("Phone")}>
            <input className={field} value={d.phone} maxLength={40} dir="ltr" inputMode="tel" placeholder="+971 50 123 4567" onChange={(ev) => set({ phone: ev.target.value })} />
          </Label>
          <Label text={t("Email")}>
            <input className={field} type="email" value={d.email} maxLength={160} dir="ltr" onChange={(ev) => set({ email: ev.target.value })} />
          </Label>
        </Group>

        <Group title={t("Enquiry")} hint={t("Optional")}>
          <Label text={t("What they want")}>
            <input className={field} value={d.enquiryTitle} maxLength={160} onChange={(ev) => set({ enquiryTitle: ev.target.value })} />
          </Label>
          <Label text={t("Expected value ({currency})", { currency: me.currency })}>
            <input className={field} value={d.enquiryValue} maxLength={20} dir="ltr" inputMode="decimal" onChange={(ev) => set({ enquiryValue: ev.target.value })} />
          </Label>
          <div className="sm:col-span-2">
            <Label text={t("Details")}>
              <textarea className={field} rows={2} value={d.enquiryDetails} maxLength={1500} onChange={(ev) => set({ enquiryDetails: ev.target.value })} />
            </Label>
          </div>
        </Group>

        {/* Stays in view while the form scrolls: a match found while typing must not sit below the fold. */}
        <div className="sticky -bottom-4 -mx-5 space-y-3 border-t border-slate-200 bg-white px-5 pb-4 pt-3">
        <div aria-live="polite" className="max-h-56 space-y-2 overflow-y-auto">
          {matches.map((m) => {
            const kept = m.claim === "protected";
            const owner = m.ownerName ?? t("a colleague");
            return (
              <div key={m.accountId} className={`rounded-lg border px-3 py-2.5 text-sm ${m.strength === "same" ? "border-red-200 bg-red-50 text-red-700" : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                <p className="font-semibold">{t(m.strength === "same" ? "Already in the book: {name}" : "Possibly the same: {name}", { name: m.name })}</p>
                <p className="mt-0.5 break-words text-xs">
                  {m.reasons.join(" · ")}
                  {m.reasons.length > 0 ? " · " : ""}
                  {m.ownerName ? t("With {owner}", { owner: m.ownerName }) : t("Unassigned")}
                </p>
                {kept ? <p className="mt-1 text-xs font-medium">{t("It stays with {owner}.", { owner })}</p> : null}
                {m.claim === "take_over" && me.actor.memberId ? <p className="mt-1 text-xs font-medium">{t("It has been quiet for a while: adding to it moves it to you.")}</p> : null}
                <button type="button" className={`${smallBtn} mt-2`} disabled={busy || (kept && !me.can.seeAll)} onClick={() => void save(m)}>
                  {t("Add to this customer instead")}
                </button>
              </div>
            );
          })}
        </div>
        {same && me.can.seeAll ? (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" className="h-4 w-4" checked={anyway} onChange={(ev) => setAnyway(ev.target.checked)} />
            {t("Save as a new customer anyway")}
          </label>
        ) : null}
        <Problem>{error}</Problem>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={ghostBtn} onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className={primaryBtn} disabled={busy || blocked}>
            {t("Save as new customer")}
          </button>
        </div>
        </div>
      </form>
    </Dialog>
  );
}

/** The company's own details. Who owns it and whether it is archived are changed in their own cards. */
function CompanyDialog({ account, sources, busy, run, onClose }: { account: SalesAccount; sources: string[]; busy: boolean; run: Run; onClose: () => void }) {
  const t = useT();
  const [d, setD] = useState(() => ({ name: account.name, type: account.type, industry: account.industry ?? "", city: account.city ?? "", address: account.address ?? "", domain: account.domain ?? "", trn: account.trn ?? "", source: account.source ?? "", tags: account.tags.join(", "), notes: account.notes ?? "" }));
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof d>) => setD((old) => ({ ...old, ...patch }));
  async function save(ev: FormEvent) {
    ev.preventDefault();
    const input = { name: d.name.trim(), type: d.type, industry: d.industry.trim() || null, city: d.city.trim() || null, address: d.address.trim() || null, domain: d.domain.trim() || null, trn: d.trn.trim() || null, source: d.source || null, tags: tagsOf(d.tags), notes: d.notes.trim() || null };
    if (await run(() => updateAccount(account.id, input), setError)) onClose();
  }
  return (
    <Dialog title={t("Company details")} onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label text={t("Company name")}>
              <input className={field} required minLength={2} maxLength={160} value={d.name} onChange={(ev) => set({ name: ev.target.value })} />
            </Label>
          </div>
          <Label text={t("Type")}>
            <select className={field} value={d.type} onChange={(ev) => set({ type: ev.target.value === "individual" ? "individual" : "company" })}>
              <option value="company">{t("Company")}</option>
              <option value="individual">{t("Individual")}</option>
            </select>
          </Label>
          <Label text={t("Industry")}>
            <input className={field} maxLength={80} value={d.industry} onChange={(ev) => set({ industry: ev.target.value })} />
          </Label>
          <Label text={t("City")}>
            <input className={field} maxLength={80} value={d.city} onChange={(ev) => set({ city: ev.target.value })} />
          </Label>
          <Label text={t("Website")}>
            <input className={field} maxLength={200} dir="ltr" inputMode="url" placeholder="example.com" value={d.domain} onChange={(ev) => set({ domain: ev.target.value })} />
          </Label>
          <div className="sm:col-span-2">
            <Label text={t("Address")}>
              <input className={field} maxLength={300} value={d.address} onChange={(ev) => set({ address: ev.target.value })} />
            </Label>
          </div>
          <Label text={t("Tax number (TRN)")}>
            <input className={field} maxLength={30} dir="ltr" inputMode="numeric" value={d.trn} onChange={(ev) => set({ trn: ev.target.value })} />
          </Label>
          <Label text={t("Source")}>
            <select className={field} value={d.source} onChange={(ev) => set({ source: ev.target.value })}>
              <option value="">{t("Not set")}</option>
              {[...new Set([...sources, ...(account.source ? [account.source] : [])])].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Label>
          <div className="sm:col-span-2">
            <Label text={t("Tags")} hint={t("Separate tags with commas.")}>
              <input className={field} maxLength={400} value={d.tags} onChange={(ev) => set({ tags: ev.target.value })} />
            </Label>
          </div>
          <div className="sm:col-span-2">
            <Label text={t("Notes")}>
              <textarea className={field} rows={3} maxLength={2000} value={d.notes} onChange={(ev) => set({ notes: ev.target.value })} />
            </Label>
          </div>
        </div>
        <Problem>{error}</Problem>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={ghostBtn} onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className={primaryBtn} disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** A person at the customer: added, or changed. */
function ContactDialog({ accountId, contact, busy, run, onClose }: { accountId: string; contact: SalesContact | null; busy: boolean; run: Run; onClose: () => void }) {
  const t = useT();
  const [d, setD] = useState(() => ({ name: contact?.name ?? "", title: contact?.title ?? "", phone: contact?.phones[0] ? shownPhone(contact.phones[0]) : "", phone2: contact?.phones[1] ? shownPhone(contact.phones[1]) : "", email: contact?.email ?? "", notes: contact?.notes ?? "" }));
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof d>) => setD((old) => ({ ...old, ...patch }));
  async function save(ev: FormEvent) {
    ev.preventDefault();
    // The form shows two numbers; any others the person has are kept as they are.
    const phones = [d.phone.trim(), d.phone2.trim(), ...(contact?.phones.slice(2) ?? [])].filter(Boolean);
    const input = { name: d.name.trim(), title: d.title.trim() || null, phones, email: d.email.trim() || null, notes: d.notes.trim() || null };
    if (await run(() => (contact ? updateContact(accountId, contact.id, input) : addContact(accountId, input)), setError)) onClose();
  }
  return (
    <Dialog title={t(contact ? "Edit contact" : "Add a contact")} onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text={t("Name")}>
            <input className={field} required maxLength={120} autoFocus value={d.name} onChange={(ev) => set({ name: ev.target.value })} />
          </Label>
          <Label text={t("Job title")}>
            <input className={field} maxLength={120} value={d.title} onChange={(ev) => set({ title: ev.target.value })} />
          </Label>
          <Label text={t("Phone")}>
            <input className={field} maxLength={40} dir="ltr" inputMode="tel" placeholder="+971 50 123 4567" value={d.phone} onChange={(ev) => set({ phone: ev.target.value })} />
          </Label>
          <Label text={t("Second phone")}>
            <input className={field} maxLength={40} dir="ltr" inputMode="tel" value={d.phone2} onChange={(ev) => set({ phone2: ev.target.value })} />
          </Label>
          <div className="sm:col-span-2">
            <Label text={t("Email")}>
              <input className={field} type="email" maxLength={160} dir="ltr" value={d.email} onChange={(ev) => set({ email: ev.target.value })} />
            </Label>
          </div>
          <div className="sm:col-span-2">
            <Label text={t("Notes")}>
              <textarea className={field} rows={2} maxLength={1000} value={d.notes} onChange={(ev) => set({ notes: ev.target.value })} />
            </Label>
          </div>
        </div>
        <Problem>{error}</Problem>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={ghostBtn} onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className={primaryBtn} disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** A new enquiry from the customer that is open. */
function EnquiryDialog({ account, contacts, currency, busy, run, onClose, onMade }: { account: SalesAccount; contacts: SalesContact[]; currency: string; busy: boolean; run: Run; onClose: () => void; onMade: () => void }) {
  const t = useT();
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const [details, setDetails] = useState("");
  const [contactId, setContactId] = useState(contacts[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  async function save(ev: FormEvent) {
    ev.preventDefault();
    const valueMinor = value.trim() ? toMinor(value) : undefined;
    if (valueMinor === null) return setError(t("The expected value must be a number."));
    if (await run(() => createEnquiry({ accountId: account.id, contactId: contactId || undefined, title: title.trim(), details: details.trim() || undefined, valueMinor }), setError)) onMade();
  }
  return (
    <Dialog title={t("New enquiry")} onClose={onClose}>
      <form className="space-y-4" onSubmit={save}>
        <p className="text-sm text-slate-600">
          <bdi>{account.name}</bdi>
        </p>
        <Label text={t("What they want")}>
          <input className={field} required maxLength={160} autoFocus value={title} onChange={(ev) => setTitle(ev.target.value)} />
        </Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <Label text={t("Expected value ({currency})", { currency })}>
            <input className={field} maxLength={20} dir="ltr" inputMode="decimal" value={value} onChange={(ev) => setValue(ev.target.value)} />
          </Label>
          {contacts.length > 0 && (
            <Label text={t("Contact person")}>
              <select className={field} value={contactId} onChange={(ev) => setContactId(ev.target.value)}>
                <option value="">{t("Not set")}</option>
                {contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Label>
          )}
        </div>
        <Label text={t("Details")}>
          <textarea className={field} rows={3} maxLength={1500} value={details} onChange={(ev) => setDetails(ev.target.value)} />
        </Label>
        <Problem>{error}</Problem>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={ghostBtn} onClick={onClose}>
            {t("Cancel")}
          </button>
          <button type="submit" className={primaryBtn} disabled={busy}>
            {t("Save")}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

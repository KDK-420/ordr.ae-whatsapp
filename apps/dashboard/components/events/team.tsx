"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, me } from "@/lib/api";
import { addLeave, createLogin, createStaff, getTeam, removeLogin, resetLogin, removeLeave, removeStaff, roleLabel, type StaffInput, type StaffLeave, type StaffMember, type TeamView, type UpcomingAssignment, updateStaff } from "@/lib/events";
import { dayOf, timeOf } from "@/lib/format";
import { useT } from "@/lib/i18n";

const field = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand";
const smallBtn = "rounded-md border border-slate-300 px-2 py-1 text-xs hover:border-slate-400 disabled:opacity-50";
const primaryBtn = "rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";

/** Numbers that start with 000 are made up for demos: messages to them stay inside the platform. */
const isDemoNumber = (phone: string): boolean => phone.startsWith("000");
const shownPhone = (phone: string): string => (isDemoNumber(phone) ? phone : `+${phone}`);
/** "2026-12-20" as "Sun 20 Dec", read as a plain calendar day. */
const dateLabel = (key: string): string => dayOf(`${key}T12:00:00Z`, "UTC");

interface Draft {
  name: string;
  phone: string;
  roles: string[];
  language: "" | "en" | "ar";
  notes: string;
}
const EMPTY: Draft = { name: "", phone: "", roles: [], language: "", notes: "" };
const draftOf = (s: StaffMember): Draft => ({ name: s.name, phone: shownPhone(s.phone), roles: s.roles, language: s.language === "ar" || s.language === "en" ? s.language : "", notes: s.notes ?? "" });
const inputOf = (d: Draft): StaffInput => ({ name: d.name.trim(), phone: d.phone.trim(), roles: d.roles, language: d.language || null, notes: d.notes.trim() || null });

/**
 * The people who work events: who they are, what they can do, their days off and what they are
 * on next. They never sign in here: they are asked on WhatsApp and answer there.
 */
export function Team() {
  const t = useT();
  const [view, setView] = useState<TeamView | null>(null);
  const [tz, setTz] = useState("Asia/Dubai");
  const [owner, setOwner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setView(await getTeam());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the team"));
    }
  }, [t]);

  useEffect(() => {
    void refresh();
    me()
      .then((s) => {
        setOwner(s.user.role === "owner");
        if (s.tenant?.timezone) setTz(s.tenant.timezone);
      })
      .catch(() => undefined);
  }, [refresh]);

  /** Runs one change and reads the team again; a refusal is shown as it came. */
  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      await refresh();
      return true;
    } catch (err) {
      setError(err instanceof ApiError && err.status === 403 ? t("Only owners can change the team.") : err instanceof Error ? err.message : t("Could not save"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: FormEvent) {
    e.preventDefault();
    if (draft.roles.length === 0) return setError(t("Choose at least one role."));
    if (await run(() => createStaff(inputOf(draft)))) setDraft(EMPTY);
  }

  const roles = view?.roles ?? [];
  const demoCount = view?.staff.filter((s) => isDemoNumber(s.phone)).length ?? 0;

  return (
    <div className="max-w-3xl">
      <h1 className="text-xl font-semibold">{t("Team")}</h1>
      <p className="mt-1 text-sm text-slate-600">
        {view?.assign === "invite"
          ? t("The people who work your events. When an event comes in they are asked on WhatsApp, and the first to say yes get the places. They do not sign in here.")
          : t("The people who work your events. You put them on each event yourself and they are told on WhatsApp. Give a person a login and they see their own roster, with the events they are on.")}
      </p>

      {demoCount > 0 ? (
        <p className="mt-4 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {t("{n} people here are examples with made-up numbers, so nothing is sent to a real phone. Replace them with your own team before you take real events.", { n: demoCount })}
        </p>
      ) : null}

      {owner ? (
        <form onSubmit={add} className="mt-5 rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-semibold">{t("Add a team member")}</h2>
          <StaffFields draft={draft} roles={roles} onChange={setDraft} />
          <button type="submit" disabled={busy} className={`${primaryBtn} mt-3`}>
            {t("Add")}
          </button>
        </form>
      ) : null}
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

      {view && view.staff.length === 0 ? <p className="mt-6 text-sm text-slate-500">{t("Nobody on the team yet. Add the people who work your events, so they can be asked when one comes in.")}</p> : null}

      <ul className="mt-5 space-y-3">
        {(view?.staff ?? []).map((s) => (
          <Member
            key={s.id}
            staff={s}
            roles={roles}
            tz={tz}
            owner={owner}
            busy={busy}
            editing={editing === s.id}
            leave={view?.leave.filter((l) => l.staffId === s.id) ?? []}
            assignments={view?.assignments.filter((a) => a.staffId === s.id) ?? []}
            ownerAssigns={view?.assign !== "invite"}
            onEdit={(on) => setEditing(on ? s.id : null)}
            run={run}
          />
        ))}
      </ul>
    </div>
  );
}

/** Name, WhatsApp number, what the person can do and the language they are written to in. */
function StaffFields({ draft, roles, onChange }: { draft: Draft; roles: string[]; onChange: (d: Draft) => void }) {
  const t = useT();
  // A role the person already has stays selectable even when it was taken off the business's list.
  const all = useMemo(() => [...new Set([...roles, ...draft.roles])], [roles, draft.roles]);
  const toggle = (role: string) => onChange({ ...draft, roles: draft.roles.includes(role) ? draft.roles.filter((r) => r !== role) : [...draft.roles, role] });
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <label className="block text-xs font-medium text-slate-600">
        {t("Name")}
        <input required minLength={2} maxLength={80} value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} className={`${field} mt-1`} />
      </label>
      <label className="block text-xs font-medium text-slate-600">
        {t("WhatsApp number")}
        <input required dir="ltr" inputMode="tel" placeholder="+971 50 123 4567" value={draft.phone} onChange={(e) => onChange({ ...draft, phone: e.target.value })} className={`${field} mt-1`} />
      </label>
      <fieldset className="sm:col-span-2">
        <legend className="text-xs font-medium text-slate-600">{t("Can work as")}</legend>
        <div className="mt-1 flex flex-wrap gap-2">
          {all.map((role) => (
            <label key={role} className={`flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm ${draft.roles.includes(role) ? "border-brand bg-brand/10" : "border-slate-300"}`}>
              <input type="checkbox" checked={draft.roles.includes(role)} onChange={() => toggle(role)} className="h-3.5 w-3.5" />
              {t(roleLabel(role))}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block text-xs font-medium text-slate-600">
        {t("Messages in")}
        <select value={draft.language} onChange={(e) => onChange({ ...draft, language: e.target.value as Draft["language"] })} className={`${field} mt-1`}>
          <option value="">{t("The business's language")}</option>
          <option value="en">{t("English")}</option>
          <option value="ar">{t("Arabic")}</option>
        </select>
      </label>
      <label className="block text-xs font-medium text-slate-600">
        {t("Note (only the office sees it)")}
        <input maxLength={300} value={draft.notes} onChange={(e) => onChange({ ...draft, notes: e.target.value })} className={`${field} mt-1`} />
      </label>
    </div>
  );
}

function Member({
  staff,
  roles,
  tz,
  owner,
  busy,
  editing,
  leave,
  assignments,
  ownerAssigns,
  onEdit,
  run,
}: {
  staff: StaffMember;
  roles: string[];
  tz: string;
  owner: boolean;
  busy: boolean;
  editing: boolean;
  leave: StaffLeave[];
  assignments: UpcomingAssignment[];
  ownerAssigns: boolean;
  onEdit: (on: boolean) => void;
  run: (action: () => Promise<unknown>) => Promise<boolean>;
}) {
  const t = useT();
  const [draft, setDraft] = useState<Draft>(() => draftOf(staff));
  const [off, setOff] = useState<{ fromDate: string; toDate: string; note: string } | null>(null);

  useEffect(() => {
    if (editing) setDraft(draftOf(staff));
  }, [editing, staff]);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (await run(() => updateStaff(staff.id, inputOf(draft)))) onEdit(false);
  }
  async function saveOff(e: FormEvent) {
    e.preventDefault();
    if (!off) return;
    if (await run(() => addLeave(staff.id, { fromDate: off.fromDate, toDate: off.toDate || off.fromDate, note: off.note.trim() || undefined }))) setOff(null);
  }
  function remove() {
    if (!window.confirm(t("Remove {name} from the team?", { name: staff.name }))) return;
    void run(() => removeStaff(staff.id));
  }

  const sorted = [...assignments].sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt));

  return (
    <li className={`rounded-lg border border-slate-200 bg-white p-4 ${staff.isActive ? "" : "opacity-70"}`}>
      {editing ? (
        <form onSubmit={save}>
          <StaffFields draft={draft} roles={roles} onChange={setDraft} />
          <div className="mt-3 flex gap-2">
            <button type="submit" disabled={busy} className={primaryBtn}>
              {t("Save")}
            </button>
            <button type="button" onClick={() => onEdit(false)} className="rounded-md border border-slate-300 px-4 py-2 text-sm">
              {t("Cancel")}
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">
                <bdi>{staff.name}</bdi>
              </span>
              {staff.isActive ? null : <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">{t("Not active")}</span>}
              {isDemoNumber(staff.phone) ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">{t("Example")}</span> : null}
            </div>
            <div className="mt-0.5 text-sm text-slate-600">
              <span dir="ltr">{shownPhone(staff.phone)}</span>
              {staff.language ? <span> · {t(staff.language === "ar" ? "Arabic" : "English")}</span> : null}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {staff.roles.map((r) => (
                <span key={r} className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-700">
                  {t(roleLabel(r))}
                </span>
              ))}
            </div>
            {staff.notes ? <p className="mt-2 text-xs text-slate-500">{staff.notes}</p> : null}
          </div>
          {owner ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={busy} onClick={() => onEdit(true)} className={smallBtn}>
                {t("Edit")}
              </button>
              <button type="button" disabled={busy} onClick={() => void run(() => updateStaff(staff.id, { isActive: !staff.isActive }))} className={smallBtn}>
                {t(staff.isActive ? "Stop asking" : "Ask again")}
              </button>
              <button type="button" disabled={busy} onClick={remove} className={`${smallBtn} text-red-600`}>
                {t("Remove")}
              </button>
            </div>
          ) : null}
        </div>
      )}

      {owner ? <LoginBox staff={staff} busy={busy} run={run} /> : null}

      <div className="mt-4 grid gap-4 border-t border-slate-100 pt-3 sm:grid-cols-2">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Coming events")}</h3>
          {sorted.length === 0 ? <p className="mt-1 text-sm text-slate-500">{t("Nothing coming up.")}</p> : null}
          <ul className="mt-1 space-y-1.5 text-sm">
            {sorted.map((a) => (
              <li key={a.id}>
                <div className="font-medium">
                  <span dir="ltr">
                    {dayOf(a.scheduledAt, tz)} · {timeOf(a.scheduledAt, tz)}
                  </span>
                  <span className="text-slate-500"> · {t("Event #{n}", { n: a.orderNumber })}</span>
                </div>
                <div className="text-xs text-slate-600">
                  {t(roleLabel(a.role))} · <bdi>{[a.venue, a.emirate].filter(Boolean).join(", ")}</bdi>
                </div>
                <div className={`text-xs ${a.status === "accepted" ? "text-emerald-700" : "text-amber-700"}`}>{t(a.status === "accepted" ? (ownerAssigns ? "On the event" : "Said yes") : "Asked, no answer yet")}</div>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Days off")}</h3>
          {leave.length === 0 && !off ? <p className="mt-1 text-sm text-slate-500">{t("No days off noted.")}</p> : null}
          <ul className="mt-1 space-y-1 text-sm">
            {leave.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2">
                <span>
                  <span dir="ltr">{l.fromDate === l.toDate ? dateLabel(l.fromDate) : `${dateLabel(l.fromDate)} – ${dateLabel(l.toDate)}`}</span>
                  {l.note ? <span className="text-slate-500"> · {l.note}</span> : null}
                </span>
                <button type="button" disabled={busy} onClick={() => void run(() => removeLeave(l.id))} className="text-xs text-slate-500 underline hover:text-slate-800">
                  {t("Remove")}
                </button>
              </li>
            ))}
          </ul>
          {off ? (
            <form onSubmit={saveOff} className="mt-2 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="block text-xs text-slate-600">
                  {t("First day")}
                  <input type="date" required value={off.fromDate} onChange={(e) => setOff({ ...off, fromDate: e.target.value, toDate: off.toDate && off.toDate >= e.target.value ? off.toDate : e.target.value })} className={`${field} mt-1`} />
                </label>
                <label className="block text-xs text-slate-600">
                  {t("Last day")}
                  <input type="date" required min={off.fromDate} value={off.toDate} onChange={(e) => setOff({ ...off, toDate: e.target.value })} className={`${field} mt-1`} />
                </label>
              </div>
              <input maxLength={200} placeholder={t("Reason (optional)")} value={off.note} onChange={(e) => setOff({ ...off, note: e.target.value })} className={field} />
              <div className="flex gap-2">
                <button type="submit" disabled={busy} className={smallBtn}>
                  {t("Save days off")}
                </button>
                <button type="button" onClick={() => setOff(null)} className={smallBtn}>
                  {t("Cancel")}
                </button>
              </div>
            </form>
          ) : (
            <button type="button" onClick={() => setOff({ fromDate: "", toDate: "", note: "" })} className={`${smallBtn} mt-2`}>
              {t("Add days off")}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * The person's dashboard login: it opens only their roster. The temporary password is shown once,
 * for the owner to pass on.
 */
function LoginBox({ staff, busy, run }: { staff: StaffMember; busy: boolean; run: (action: () => Promise<unknown>) => Promise<boolean> }) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [secret, setSecret] = useState<{ email?: string; password: string } | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    let made: { email: string; temporaryPassword: string } | null = null;
    if (await run(async () => (made = await createLogin(staff.id, email.trim())))) {
      if (made) setSecret({ email: (made as { email: string }).email, password: (made as { temporaryPassword: string }).temporaryPassword });
      setEmail("");
    }
  }
  async function reset() {
    let made: { temporaryPassword: string } | null = null;
    if (await run(async () => (made = await resetLogin(staff.id)))) if (made) setSecret({ email: staff.loginEmail, password: (made as { temporaryPassword: string }).temporaryPassword });
  }

  return (
    <div className="mt-4 border-t border-slate-100 pt-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Login")}</h3>
      {staff.userId ? (
        <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
          <span>
            {t("Signs in with")} <bdi dir="ltr">{staff.loginEmail}</bdi>
          </span>
          <button type="button" disabled={busy} onClick={() => void reset()} className={smallBtn}>
            {t("New password")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (window.confirm(t("Take away {name}'s login?", { name: staff.name }))) {
                setSecret(null);
                void run(() => removeLogin(staff.id));
              }
            }}
            className={`${smallBtn} text-red-600`}
          >
            {t("Remove login")}
          </button>
        </div>
      ) : (
        <form onSubmit={create} className="mt-1 flex flex-wrap items-center gap-2">
          <input type="email" required dir="ltr" placeholder={t("Their email")} value={email} onChange={(e) => setEmail(e.target.value)} className={`${field} max-w-xs`} />
          <button type="submit" disabled={busy} className={smallBtn}>
            {t("Create login")}
          </button>
        </form>
      )}
      {secret ? (
        <p role="status" className="mt-2 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          {t("Give them this password now. It is not shown again.")} <bdi dir="ltr" className="font-mono font-semibold">{secret.password}</bdi>
          {secret.email ? (
            <span>
              {" "}
              · <bdi dir="ltr">{secret.email}</bdi>
            </span>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { me as whoAmI } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { addMember, createMemberLogin, getSalesTeam, removeMember, removeMemberLogin, ROLE_LABEL, type SalesMe, type SalesMember, type SalesMemberInput, type SalesRole, salesMe, shownPhone, updateMember } from "@/lib/sales";
import { Avatar, Badge, dangerBtn, Dialog, field, ghostBtn, Label, primaryBtn, smallBtn } from "./ui";

interface Draft {
  name: string;
  phone: string;
  role: SalesRole;
  limit: string;
  language: "" | "en" | "ar";
  isActive: boolean;
  standInId: string;
  awayFrom: string;
  awayTo: string;
}
const EMPTY: Draft = { name: "", phone: "", role: "agent", limit: "", language: "", isActive: true, standInId: "", awayFrom: "", awayTo: "" };
const draftOf = (m: SalesMember): Draft => ({ name: m.name, phone: shownPhone(m.phone), role: m.role, limit: m.discountLimitPercent === null ? "" : String(m.discountLimitPercent), language: m.language === "ar" || m.language === "en" ? m.language : "", isActive: m.isActive, standInId: m.standInId ?? "", awayFrom: m.awayFrom ?? "", awayTo: m.awayTo ?? "" });
const inputOf = (d: Draft): SalesMemberInput => ({ name: d.name.trim(), phone: d.phone.trim(), role: d.role, discountLimitPercent: d.limit.trim() === "" ? null : Number(d.limit), language: d.language || null, isActive: d.isActive, standInId: d.role === "manager" && d.standInId ? d.standInId : null, awayFrom: d.awayFrom || null, awayTo: d.awayTo || null });

const ROLE_HELP: Record<SalesRole, string> = {
  agent: "Sends visiting cards and enquiries on WhatsApp, prepares quotations, sees their own customers.",
  manager: "Sees everything and approves quotations that go beyond the limits.",
  coordinator: "Office staff: sees everything and prepares quotations, does not approve.",
};

/**
 * The sales team: the people whose WhatsApp numbers the desk answers. Anyone not on this list
 * who writes to the number gets one polite line and nothing else.
 */
export function SalesTeam() {
  const t = useT();
  const [team, setTeam] = useState<SalesMember[] | null>(null);
  const [me, setMe] = useState<SalesMe | null>(null);
  const [owner, setOwner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<SalesMember | "new" | null>(null);
  const [login, setLogin] = useState<SalesMember | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTeam(await getSalesTeam());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the team"));
    }
  }, [t]);

  useEffect(() => {
    void refresh();
    salesMe().then(setMe).catch(() => undefined);
    whoAmI().then((s) => setOwner(s.user.role === "owner")).catch(() => undefined);
  }, [refresh]);

  async function run(action: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      await refresh();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const canManage = me?.can.manage ?? false;
  const managers = (team ?? []).filter((m) => m.role === "manager" && m.isActive);
  const limit = me?.settings.approvals.discountAbovePercent;
  const today = new Date().toLocaleDateString("en-CA");
  const away = (m: SalesMember) => !!m.awayFrom && m.awayFrom <= today && today <= (m.awayTo ?? m.awayFrom);

  return (
    <div className="max-w-5xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">{t("Sales team")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">{t("The people who use your sales number on WhatsApp. The desk answers only the numbers on this list; anyone else gets one polite line.")}</p>
        </div>
        {canManage && <button type="button" className={primaryBtn} onClick={() => setEditing("new")}>{t("Add a person")}</button>}
      </div>
      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {me && managers.length === 0 && team && team.length > 0 && me.settings.approvals.enabled && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{t("There is no sales manager on the team. Until you add one, quotations that need approval wait for the owner on the Quotations page.")}</p>
      )}

      <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {team === null ? (
          <p className="p-5 text-sm text-slate-500">{t("Loading…")}</p>
        ) : team.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-semibold text-slate-900">{t("Nobody on the team yet")}</p>
            <p className="mt-1 text-sm text-slate-600">{t("Add your sales agents and at least one manager, with the WhatsApp numbers they will write from.")}</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {team.map((m) => (
              <li key={m.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 ${m.isActive ? "" : "opacity-60"}`}>
                <Avatar name={m.name} />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                    <span className="truncate">{m.name}</span>
                    <Badge tone={m.role === "manager" ? "green" : m.role === "coordinator" ? "blue" : "slate"}>{t(ROLE_LABEL[m.role])}</Badge>
                    {!m.isActive && <Badge tone="red">{t("Switched off")}</Badge>}
                    {away(m) && <Badge tone="amber">{t("Away")}</Badge>}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600">
                    <span dir="ltr">{shownPhone(m.phone)}</span>
                    {m.phone.startsWith("000") ? ` · ${t("example number")}` : ""}
                    {m.loginEmail ? <> · <span dir="ltr">{m.loginEmail}</span></> : ""}
                  </p>
                </div>
                <p className="basis-40 text-xs text-slate-600">
                  {m.role === "agent" || m.role === "coordinator" ? (m.discountLimitPercent !== null ? t("Own discount limit {n}%", { n: m.discountLimitPercent }) : limit !== null && limit !== undefined ? t("Company limit {n}%", { n: limit }) : t("No discount limit")) : m.awayFrom ? t("Away {from} to {to}", { from: m.awayFrom, to: m.awayTo ?? m.awayFrom }) : t("Approves quotations")}
                </p>
                {canManage && (
                  <div className="flex shrink-0 gap-2">
                    {owner && <button type="button" className={smallBtn} disabled={busy} onClick={() => setLogin(m)}>{t(m.userId ? "Login" : "Give a login")}</button>}
                    <button type="button" className={smallBtn} disabled={busy} onClick={() => setEditing(m)}>{t("Edit")}</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-6 grid gap-3 md:grid-cols-3">
        {(["agent", "manager", "coordinator"] as const).map((r) => (
          <div key={r} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold">{t(ROLE_LABEL[r])}</h2>
            <p className="mt-1 text-sm text-slate-600">{t(ROLE_HELP[r])}</p>
          </div>
        ))}
      </div>

      {editing && (
        <MemberDialog
          member={editing === "new" ? null : editing}
          managers={managers}
          busy={busy}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            if (await run(() => (editing === "new" ? addMember(input) : updateMember(editing.id, input)))) setEditing(null);
          }}
          onRemove={editing === "new" ? undefined : async () => { if (window.confirm(t("Remove {name} from the team?", { name: editing.name })) && (await run(() => removeMember(editing.id)))) setEditing(null); }}
        />
      )}
      {login && <LoginDialog member={login} onClose={() => { setLogin(null); void refresh(); }} />}
    </div>
  );
}

function MemberDialog({ member, managers, busy, onClose, onSave, onRemove }: { member: SalesMember | null; managers: SalesMember[]; busy: boolean; onClose: () => void; onSave: (input: SalesMemberInput) => void; onRemove?: () => void }) {
  const t = useT();
  const [d, setD] = useState<Draft>(member ? draftOf(member) : EMPTY);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }));
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    onSave(inputOf(d));
  };
  return (
    <Dialog title={member ? t("Edit {name}", { name: member.name }) : t("Add a person")} onClose={onClose}>
      <form className="space-y-4" onSubmit={submit}>
        <Label text={t("Name")}>
          <input className={field} value={d.name} onChange={(e) => set("name", e.target.value)} required minLength={2} maxLength={80} />
        </Label>
        <Label text={t("WhatsApp number")} hint={t("With the country code, e.g. +971 50 123 4567. This is the number they will write to the desk from.")}>
          <input className={field} dir="ltr" inputMode="tel" value={d.phone} onChange={(e) => set("phone", e.target.value)} required />
        </Label>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">{t("Role")}</legend>
          <div className="space-y-2">
            {(["agent", "manager", "coordinator"] as const).map((r) => (
              <label key={r} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 ${d.role === r ? "border-brand bg-brand/5" : "border-slate-200"}`}>
                <input type="radio" name="role" className="mt-1" checked={d.role === r} onChange={() => set("role", r)} />
                <span>
                  <span className="block text-sm font-semibold">{t(ROLE_LABEL[r])}</span>
                  <span className="block text-xs text-slate-600">{t(ROLE_HELP[r])}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        {d.role !== "manager" && (
          <Label text={t("Own discount limit (%)")} hint={t("The largest discount this person may quote without approval. Leave empty to use the company limit.")}>
            <input className={field} dir="ltr" inputMode="decimal" value={d.limit} onChange={(e) => set("limit", e.target.value)} />
          </Label>
        )}
        {d.role === "manager" && (
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-sm font-medium text-slate-700">{t("When away")}</p>
            <p className="mt-0.5 text-xs text-slate-500">{t("Between these dates approvals go to the stand-in instead.")}</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Label text={t("From")}>
                <input type="date" className={field} value={d.awayFrom} onChange={(e) => set("awayFrom", e.target.value)} />
              </Label>
              <Label text={t("To")}>
                <input type="date" className={field} value={d.awayTo} onChange={(e) => set("awayTo", e.target.value)} />
              </Label>
            </div>
            <div className="mt-3">
              <Label text={t("Stand-in")}>
                <select className={field} value={d.standInId} onChange={(e) => set("standInId", e.target.value)}>
                  <option value="">{t("Nobody")}</option>
                  {managers.filter((m) => m.id !== member?.id).map((m) => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </Label>
            </div>
          </div>
        )}
        <Label text={t("Language of messages")}>
          <select className={field} value={d.language} onChange={(e) => set("language", e.target.value as Draft["language"])}>
            <option value="">{t("The company's language")}</option>
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
        </Label>
        {member && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={d.isActive} onChange={(e) => set("isActive", e.target.checked)} />
            {t("Active: the desk answers this number")}
          </label>
        )}
        <div className="flex flex-wrap justify-between gap-2">
          {onRemove ? <button type="button" className={dangerBtn} disabled={busy} onClick={onRemove}>{t("Remove")}</button> : <span />}
          <div className="flex gap-2">
            <button type="button" className={ghostBtn} onClick={onClose}>{t("Cancel")}</button>
            <button type="submit" className={primaryBtn} disabled={busy}>{t("Save")}</button>
          </div>
        </div>
      </form>
    </Dialog>
  );
}

/** A dashboard login for a team member, so an agent sees their own customers here and a manager can approve on screen. */
function LoginDialog({ member, onClose }: { member: SalesMember; onClose: () => void }) {
  const t = useT();
  const [email, setEmail] = useState("");
  const [made, setMade] = useState<{ email: string; temporaryPassword: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title={t("Dashboard login for {name}", { name: member.name })} onClose={onClose}>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {made ? (
        <div className="space-y-3 text-sm">
          <p>{t("Give these to {name}. The password is shown only once; they can change it after signing in.", { name: member.name })}</p>
          <dl className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs text-slate-500">{t("Email")}</dt>
            <dd className="font-mono" dir="ltr">{made.email}</dd>
            <dt className="mt-2 text-xs text-slate-500">{t("Temporary password")}</dt>
            <dd className="font-mono" dir="ltr">{made.temporaryPassword}</dd>
          </dl>
          <div className="flex justify-end">
            <button type="button" className={primaryBtn} onClick={onClose}>{t("Done")}</button>
          </div>
        </div>
      ) : member.userId ? (
        <div className="space-y-3 text-sm">
          <p>{t("{name} signs in with {email}.", { name: member.name, email: member.loginEmail ?? "" })}</p>
          <div className="flex justify-end gap-2">
            <button type="button" className={ghostBtn} onClick={onClose}>{t("Close")}</button>
            <button type="button" className={dangerBtn} disabled={busy} onClick={async () => { if (window.confirm(t("Remove this login?")) && (await act(() => removeMemberLogin(member.id)))) onClose(); }}>{t("Remove login")}</button>
          </div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={async (ev) => { ev.preventDefault(); let result: { email: string; temporaryPassword: string } | null = null; if (await act(async () => { result = await createMemberLogin(member.id, email.trim()); })) setMade(result); }}>
          <p className="text-sm text-slate-600">{t(member.role === "agent" ? "With a login, an agent sees their own customers, enquiries and quotations on this dashboard." : member.role === "manager" ? "With a login, a manager sees everything and can approve quotations on screen as well as on WhatsApp." : "With a login, a coordinator sees everything and prepares quotations here.")}</p>
          <Label text={t("Email")}>
            <input type="email" className={field} dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Label>
          <div className="flex justify-end gap-2">
            <button type="button" className={ghostBtn} onClick={onClose}>{t("Cancel")}</button>
            <button type="submit" className={primaryBtn} disabled={busy}>{t("Create login")}</button>
          </div>
        </form>
      )}
    </Dialog>
  );
}

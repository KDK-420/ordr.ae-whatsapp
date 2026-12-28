"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  type AccountStatus,
  addMerchantNote,
  addMerchantUser,
  type AuditEntry,
  day,
  getMerchant,
  listAudit,
  type MerchantDetail,
  merchantExportUrl,
  type MerchantUser,
  openMerchant,
  resetMerchantUserPassword,
  setMerchantStatus,
  updateMerchant,
  updateMerchantUser,
  when,
} from "@/lib/admin";
import { ApiError, homeFor, me } from "@/lib/api";
import { MODULE_LABELS, type SuiteModule } from "@/lib/suite";
import { TemplatesPanel } from "../admin/templates";
import { TenantSuiteDrawer } from "../admin-suite";
import { adminButton, adminDanger, adminInput, adminSelect, adminPrimary, Card, ErrorNote, ReasonDialog, Reveal, StatusChip, useOperator } from "./shell";

const STORE_TYPES = new Set(["restaurant", "events", "grocery"]);
const TIMEZONES = ["Asia/Dubai", "Asia/Riyadh", "Asia/Qatar", "Asia/Kuwait", "Asia/Bahrain", "Asia/Muscat", "Africa/Cairo", "Asia/Kolkata", "Europe/London"];
const message = (err: unknown) => (err instanceof Error ? err.message : "That did not work");

/** Everything about one merchant: who they are, whether they are served, their people, numbers, notes and history. */
export function MerchantPage({ id }: { id: string }) {
  const { can } = useOperator();
  const write = can("merchants.write");
  const [data, setData] = useState<MerchantDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activity, setActivity] = useState<AuditEntry[] | null>(null);
  const [asking, setAsking] = useState<null | "suspend" | "archive" | "open">(null);
  const [reveal, setReveal] = useState<{ title: string; email: string; password: string } | null>(null);
  const [templates, setTemplates] = useState(false);
  const [store, setStore] = useState(false);
  const readsAudit = can("audit.read");

  const refresh = useCallback(async () => {
    try {
      setData(await getMerchant(id));
      setError(null);
      if (readsAudit) setActivity((await listAudit({ tenantId: id, limit: 25 })).entries);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setMissing(true);
      else setError(message(err));
    }
  }, [id, readsAudit]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (missing) {
    return (
      <div className="max-w-2xl">
        <h1 className="text-xl font-semibold">Merchant not found</h1>
        <Link href="/admin/merchants" className="mt-2 inline-block text-sm underline underline-offset-2">
          Back to merchants
        </Link>
      </div>
    );
  }
  if (!data) return error ? <ErrorNote message={error} /> : <p role="status" className="text-sm text-slate-500">Loading…</p>;

  const { tenant, account } = data;
  const run = async (work: () => Promise<unknown>) => {
    try {
      await work();
      await refresh();
    } catch (err) {
      setError(message(err));
    }
  };
  const changeStatus = async (status: AccountStatus, reason: string) => {
    setData(await setMerchantStatus(id, status, reason));
    setAsking(null);
    await refresh();
  };

  return (
    <div className="max-w-6xl space-y-5">
      <div>
        <Link href="/admin/merchants" className="text-sm text-slate-500 hover:text-slate-800">
          ‹ Merchants
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
              <span className="truncate">{tenant.name}</span>
              <StatusChip status={account.status} />
              {data.demo.isDemo ? <span className="rounded bg-sky-50 px-2 py-0.5 text-xs font-medium text-sky-700">Demo{data.demo.retired ? ", retired" : ""}</span> : null}
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              {tenant.blueprintName} · <span className="font-mono text-xs">{tenant.slug}.ordr.ae</span>
              {tenant.createdAt ? ` · since ${day(tenant.createdAt)}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {can("merchants.open") ? (
              <button type="button" onClick={() => setAsking("open")} className={adminPrimary}>
                Open as this merchant
              </button>
            ) : null}
            {write ? (
              <a href={merchantExportUrl(id)} className={`${adminButton} py-2`}>
                Download data
              </a>
            ) : null}
          </div>
        </div>
      </div>
      <ErrorNote message={error} onClose={() => setError(null)} />
      {reveal ? <Reveal {...reveal} link={data.links.dashboard} onClose={() => setReveal(null)} /> : null}

      {account.status !== "active" ? (
        <div className={`rounded-lg border px-4 py-3 text-sm ${account.status === "suspended" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-300 bg-slate-100 text-slate-800"}`}>
          <strong className="font-semibold capitalize">{account.status}</strong>
          {account.changedAt ? ` on ${when(account.changedAt)}` : ""}
          {account.changedBy ? ` by ${account.changedBy}` : ""}. {account.reason ? `Reason: ${account.reason}. ` : ""}
          Its staff cannot sign in, its public pages are off and its WhatsApp number does not answer. Nothing was deleted.
        </div>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <ProfileCard data={data} canEdit={write} onSaved={setData} />
          <PeopleCard data={data} canEdit={write} run={run} onReveal={setReveal} />
          {activity ? (
            <Card title="Activity on this merchant" action={<Link href={`/admin/activity?tenantId=${encodeURIComponent(id)}`} className="text-sm text-slate-600 underline underline-offset-2">All</Link>}>
              {activity.length === 0 ? (
                <p className="text-sm text-slate-500">Nothing recorded yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-sm">
                  {activity.map((e) => (
                    <li key={e.id} className="py-2">
                      <div className={e.ok ? "" : "text-red-700"}>{e.summary}</div>
                      <div className="text-xs text-slate-500">
                        {e.operatorEmail} · {when(e.at)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ) : null}
        </div>

        <div className="min-w-0 space-y-5">
          <Card title="Account">
            <dl className="space-y-2 text-sm">
              <Row label="Status">
                <StatusChip status={account.status} />
              </Row>
              <Row label="Team sign-in">
                <a href={data.links.dashboard} target="_blank" rel="noreferrer" className="break-all font-mono text-xs underline underline-offset-2">
                  {data.links.dashboard.replace("https://", "")}
                </a>
              </Row>
              <Row label="Public site">
                <a href={data.links.store} target="_blank" rel="noreferrer" className="break-all font-mono text-xs underline underline-offset-2">
                  {data.links.store.replace("https://", "")}
                </a>
              </Row>
            </dl>
            {can("merchants.suspend") ? (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {account.status === "active" ? (
                  <button type="button" onClick={() => setAsking("suspend")} className={adminDanger}>
                    Suspend
                  </button>
                ) : (
                  <button type="button" onClick={() => run(() => setMerchantStatus(id, "active", ""))} className={adminButton}>
                    Reactivate
                  </button>
                )}
                {account.status !== "archived" && can("merchants.archive") ? (
                  <button type="button" onClick={() => setAsking("archive")} className={adminDanger}>
                    Archive
                  </button>
                ) : null}
              </div>
            ) : null}
          </Card>

          <Card title="WhatsApp" action={can("numbers.read") ? <Link href="/admin/numbers" className="text-sm text-slate-600 underline underline-offset-2">Numbers</Link> : undefined}>
            {data.numbers.length === 0 ? (
              data.channel ? (
                <div className="text-sm">
                  <div className="font-medium">{data.channel.displayPhone}</div>
                  <div className="text-xs text-slate-500">Connected directly, not from the number pool.</div>
                </div>
              ) : (
                <p className="text-sm text-slate-500">No number assigned. Assign one on the WhatsApp numbers page.</p>
              )
            ) : (
              <ul className="space-y-2 text-sm">
                {data.numbers.map((n) => (
                  <li key={n.id}>
                    <div className="font-medium">{n.displayPhone}</div>
                    <div className="text-xs text-slate-500">
                      {n.label ? `${n.label} · ` : ""}
                      <span className="font-mono">{n.phoneNumberId}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <button type="button" onClick={() => setTemplates(true)} className={`mt-3 ${adminButton}`}>
              Message templates
            </button>
          </Card>

          <Card title="Apps and store">
            <p className="text-sm text-slate-700">{data.modules.length ? data.modules.map((m) => MODULE_LABELS[m as SuiteModule] ?? m).join(" · ") : "WhatsApp only"}</p>
            {write && STORE_TYPES.has(tenant.blueprintId) ? (
              <button type="button" onClick={() => setStore(true)} className={`mt-3 ${adminButton}`}>
                Store setup
              </button>
            ) : null}
          </Card>

          <NotesCard data={data} canAdd={write} run={run} />
        </div>
      </div>

      {asking === "suspend" ? (
        <ReasonDialog title={`Suspend ${tenant.name}?`} note="Its staff are signed out and cannot sign in, its public pages go off and its WhatsApp number stops answering. Nothing is deleted, and you can reactivate it at any time." confirm="Suspend" danger onCancel={() => setAsking(null)} onConfirm={(r) => changeStatus("suspended", r)} />
      ) : null}
      {asking === "archive" ? (
        <ReasonDialog title={`Archive ${tenant.name}?`} note="For a merchant that has left. Everything a suspension does, and its WhatsApp numbers go back to the pool. Its data stays and can still be downloaded." confirm="Archive" danger onCancel={() => setAsking(null)} onConfirm={(r) => changeStatus("archived", r)} />
      ) : null}
      {asking === "open" ? (
        <ReasonDialog
          title={`Open ${tenant.name}`}
          note="You will see this merchant's dashboard as its owner does, for one hour, in this browser. The opening, your reason and every change you make there are recorded under your name."
          confirm="Open dashboard"
          minLength={5}
          onCancel={() => setAsking(null)}
          onConfirm={async (reason) => {
            await openMerchant(id, reason);
            window.location.assign(homeFor(await me().catch(() => null)));
          }}
        />
      ) : null}
      {templates ? <TemplatesPanel tenant={{ id, name: tenant.name }} onClose={() => setTemplates(false)} onChanged={refresh} /> : null}
      {store ? (
        <TenantSuiteDrawer
          tenant={{ id, name: tenant.name, slug: tenant.slug, blueprintId: tenant.blueprintId }}
          onClose={() => {
            setStore(false);
            void refresh();
          }}
        />
      ) : null}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 text-end">{children}</dd>
    </div>
  );
}

function ProfileCard({ data, canEdit, onSaved }: { data: MerchantDetail; canEdit: boolean; onSaved: (d: MerchantDetail) => void }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: "", defaultLanguage: "en", timezone: "Asia/Dubai", contactName: "", contactPhone: "", contactEmail: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function start() {
    setForm({ name: data.tenant.name, defaultLanguage: data.tenant.defaultLanguage, timezone: data.tenant.timezone, contactName: data.contact.name, contactPhone: data.contact.phone, contactEmail: data.contact.email });
    setError(null);
    setEditing(true);
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // Only what changed is sent, so the activity record names what changed and nothing else.
      const contact = { name: form.contactName.trim(), phone: form.contactPhone.trim(), email: form.contactEmail.trim() };
      const changes: Parameters<typeof updateMerchant>[1] = {};
      if (form.name.trim() !== data.tenant.name) changes.name = form.name.trim();
      if (form.defaultLanguage !== data.tenant.defaultLanguage) changes.defaultLanguage = form.defaultLanguage;
      if (form.timezone !== data.tenant.timezone) changes.timezone = form.timezone;
      if (contact.name !== data.contact.name || contact.phone !== data.contact.phone || contact.email !== data.contact.email) changes.contact = contact;
      if (Object.keys(changes).length) onSaved(await updateMerchant(data.tenant.id, changes));
      setEditing(false);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const zones = TIMEZONES.includes(form.timezone) ? TIMEZONES : [form.timezone, ...TIMEZONES];

  return (
    <Card
      title="Profile"
      action={
        canEdit && !editing ? (
          <button type="button" onClick={start} className={adminButton}>
            Edit
          </button>
        ) : undefined
      }
    >
      {editing ? (
        <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm font-medium sm:col-span-2">
            Business name
            <input required minLength={2} maxLength={80} value={form.name} onChange={set("name")} className={`mt-1 ${adminInput}`} />
          </label>
          <label className="block text-sm font-medium">
            Main language
            <select value={form.defaultLanguage} onChange={set("defaultLanguage")} className={`mt-1 ${adminInput}`}>
              <option value="en">English</option>
              <option value="ar">Arabic</option>
            </select>
          </label>
          <label className="block text-sm font-medium">
            Time zone
            <select value={form.timezone} onChange={set("timezone")} className={`mt-1 ${adminInput}`}>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            Contact person
            <input maxLength={100} value={form.contactName} onChange={set("contactName")} className={`mt-1 ${adminInput}`} />
          </label>
          <label className="block text-sm font-medium">
            Contact phone
            <input maxLength={30} value={form.contactPhone} onChange={set("contactPhone")} className={`mt-1 ${adminInput}`} />
          </label>
          <label className="block text-sm font-medium sm:col-span-2">
            Contact email
            <input type="email" maxLength={200} value={form.contactEmail} onChange={set("contactEmail")} className={`mt-1 ${adminInput}`} />
          </label>
          <p className="text-xs text-slate-500 sm:col-span-2">The web address ({data.tenant.slug}.ordr.ae) and the business type cannot be changed here: links, QR codes and saved data depend on them.</p>
          <div className="sm:col-span-2">
            <ErrorNote message={error} />
          </div>
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={busy} className={adminPrimary}>
              {busy ? "Saving…" : "Save"}
            </button>
            <button type="button" onClick={() => setEditing(false)} className={adminButton}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <dl className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
          <Row label="Business type">{data.tenant.blueprintName}</Row>
          <Row label="Main language">{data.tenant.defaultLanguage === "ar" ? "Arabic" : "English"}</Row>
          <Row label="Time zone">{data.tenant.timezone}</Row>
          <Row label="Contact person">{data.contact.name || <span className="text-slate-400">not set</span>}</Row>
          <Row label="Contact phone">{data.contact.phone || <span className="text-slate-400">not set</span>}</Row>
          <Row label="Contact email">{data.contact.email || <span className="text-slate-400">not set</span>}</Row>
        </dl>
      )}
    </Card>
  );
}

function PeopleCard({ data, canEdit, run, onReveal }: { data: MerchantDetail; canEdit: boolean; run: (work: () => Promise<unknown>) => Promise<void>; onReveal: (r: { title: string; email: string; password: string }) => void }) {
  const tenantId = data.tenant.id;
  const [adding, setAdding] = useState(false);
  const [form, setForm] = useState<{ email: string; name: string; role: "owner" | "staff" }>({ email: "", name: "", role: "staff" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const made = await addMerchantUser(tenantId, form);
      onReveal({ title: `Login created for ${made.user.name}`, email: made.user.email, password: made.temporaryPassword });
      setAdding(false);
      setForm({ email: "", name: "", role: "staff" });
      await run(async () => undefined);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  const reset = (u: MerchantUser) =>
    run(async () => {
      if (!window.confirm(`Reset the password of ${u.email}? Their current password stops working.`)) return;
      const r = await resetMerchantUserPassword(tenantId, u.id);
      onReveal({ title: `New password for ${u.name}`, email: r.email, password: r.temporaryPassword });
    });
  const changeable = (u: MerchantUser) => u.role === "owner" || u.role === "staff";

  return (
    <Card
      title={`People (${data.users.filter((u) => u.isActive).length})`}
      action={
        canEdit ? (
          <button type="button" onClick={() => setAdding((v) => !v)} aria-expanded={adding} className={adminButton}>
            {adding ? "Close" : "Add a login"}
          </button>
        ) : undefined
      }
    >
      {adding ? (
        <form onSubmit={add} className="mb-4 grid gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 sm:grid-cols-[1fr_1.2fr_auto_auto]">
          <input required aria-label="Name" placeholder="Name" maxLength={100} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={adminInput} />
          <input required type="email" aria-label="Email" placeholder="Email" maxLength={200} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={adminInput} />
          <select aria-label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "owner" | "staff" })} className={adminSelect}>
            <option value="staff">Staff</option>
            <option value="owner">Owner</option>
          </select>
          <button type="submit" disabled={busy} className={adminPrimary}>
            {busy ? "Adding…" : "Add"}
          </button>
          <div className="sm:col-span-full">
            <ErrorNote message={error} />
          </div>
        </form>
      ) : null}
      <div className="-mx-5 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-5 py-2 text-start">Name</th>
              <th className="px-3 py-2 text-start">Role</th>
              <th className="px-3 py-2 text-start">Last sign-in</th>
              <th className="px-5 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.users.map((u) => (
              <tr key={u.id} className={u.isActive ? "" : "text-slate-400"}>
                <td className="px-5 py-2.5">
                  <div className="font-medium">{u.name}</div>
                  <div className="text-xs text-slate-500">{u.email}</div>
                </td>
                <td className="px-3 py-2.5 capitalize">
                  {canEdit && changeable(u) && u.isActive ? (
                    <select aria-label={`Role of ${u.name}`} value={u.role} onChange={(e) => run(() => updateMerchantUser(tenantId, u.id, { role: e.target.value as "owner" | "staff" }))} className="rounded border border-slate-300 bg-white px-2 py-1 text-xs">
                      <option value="owner">Owner</option>
                      <option value="staff">Staff</option>
                    </select>
                  ) : (
                    u.role
                  )}
                  {u.isActive ? null : <span className="ms-2 text-xs">switched off</span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-xs text-slate-500">{when(u.lastLoginAt)}</td>
                <td className="whitespace-nowrap px-5 py-2.5 text-end text-xs">
                  {canEdit ? (
                    <>
                      {u.isActive ? (
                        <button type="button" onClick={() => reset(u)} className="me-3 underline underline-offset-2 hover:text-slate-900">
                          Reset password
                        </button>
                      ) : null}
                      <button type="button" onClick={() => run(() => updateMerchantUser(tenantId, u.id, { isActive: !u.isActive }))} className={`underline underline-offset-2 ${u.isActive ? "text-red-700" : "text-slate-700"}`}>
                        {u.isActive ? "Switch off" : "Switch on"}
                      </button>
                    </>
                  ) : null}
                </td>
              </tr>
            ))}
            {data.users.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-5 py-4 text-center text-slate-400">
                  Nobody can sign in to this merchant yet.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function NotesCard({ data, canAdd, run }: { data: MerchantDetail; canAdd: boolean; run: (work: () => Promise<unknown>) => Promise<void> }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    await run(() => addMerchantNote(data.tenant.id, body.trim()));
    setBody("");
    setBusy(false);
  }
  return (
    <Card title="Notes for the team">
      {canAdd ? (
        <form onSubmit={add} className="mb-3">
          <textarea aria-label="New note" rows={2} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="What the next person should know" className={adminInput} />
          <button type="submit" disabled={busy || !body.trim()} className={`mt-2 ${adminButton}`}>
            {busy ? "Saving…" : "Add note"}
          </button>
        </form>
      ) : null}
      {data.notes.length === 0 ? (
        <p className="text-sm text-slate-500">No notes yet. The merchant never sees these.</p>
      ) : (
        <ul className="space-y-3 text-sm">
          {data.notes.map((n) => (
            <li key={n.id}>
              <p className="whitespace-pre-wrap">{n.body}</p>
              <p className="text-xs text-slate-500">
                {n.operatorName} · {when(n.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

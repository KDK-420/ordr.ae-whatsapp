"use client";

import Link from "next/link";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  addPooledNumber,
  type AdminOverview,
  ApiError,
  assignPooledNumber,
  createTenant,
  type CreateTenantResult,
  getAdminOverview,
  getWebsiteEnquiries,
  type PooledNumber,
  releasePooledNumber,
  resetTenantOwnerPassword,
} from "@/lib/api";
import { NumberSetupPanel } from "./admin/number-setup";
import { TemplatesPanel } from "./admin/templates";
import { AdminSales } from "./admin-sales";
import type { SuiteModule } from "@/lib/suite";
import { companySignInUrl } from "@/lib/hosts";
import { ALL_MODULES, ModulePicker, SwatchPicker } from "./admin-suite";

const inputCls = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand";

/** The merchant's WhatsApp templates in a few words: how many Meta approved, is reviewing, refused. */
function templateSummary(c: { approved: number; waiting: number; refused: number } | undefined, hasNumber: boolean): string {
  const parts = [c?.approved ? `${c.approved} approved` : "", c?.waiting ? `${c.waiting} waiting` : "", c?.refused ? `${c.refused} refused` : ""].filter(Boolean);
  return parts.length ? parts.join(" · ") : hasNumber ? "not sent yet" : "no number";
}

export function AdminConsole() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState<PooledNumber | null>(null);
  const [templatesOf, setTemplatesOf] = useState<{ id: string; name: string } | null>(null);
  const [reveal, setReveal] = useState<{ title: string; email: string; password: string; signIn?: string } | null>(null);
  const [creating, setCreating] = useState(false);
  const [addingNumber, setAddingNumber] = useState(false);
  const [enquiries, setEnquiries] = useState(0);

  const refresh = useCallback(async () => {
    try {
      setData(await getAdminOverview());
      // The count beside "Website enquiries"; the page itself says when it cannot be read.
      void getWebsiteEnquiries().then((r) => setEnquiries(r.open)).catch(() => setEnquiries(0));
      setError(null);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : "Could not load");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (forbidden) {
    return (
      <div className="max-w-2xl">
        <h1 className="text-xl font-semibold">Admin</h1>
        <p className="mt-2 text-sm text-slate-600">This page is for platform operators only.</p>
      </div>
    );
  }

  const tenantName = (id: string | null) => data?.tenants.find((t) => t.tenant.id === id)?.tenant.name ?? "";

  return (
    <div className="max-w-6xl space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Admin</h1>
          <p className="mt-1 text-sm text-slate-600">Merchants, their WhatsApp numbers and what they sell.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/admin/enquiries" className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">
            Website enquiries{enquiries ? <span className="ms-2 rounded-full bg-brand px-2 py-0.5 text-xs text-white">{enquiries}</span> : null}
          </Link>
          <Link href="/admin/stores" className="rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">
            Store setup
          </Link>
          <button type="button" onClick={() => setCreating(true)} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            New merchant
          </button>
        </div>
      </div>
      {error ? (
        <div role="alert" className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-xl items-start justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 shadow-lg">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="shrink-0 font-medium underline underline-offset-2">
            Close
          </button>
        </div>
      ) : null}

      {reveal ? (
        <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm">
          <p className="font-medium">{reveal.title}</p>
          <p className="mt-1">
            Login <span className="font-mono">{reveal.email}</span> · temporary password <span className="font-mono text-base">{reveal.password}</span>
          </p>
          {reveal.signIn ? (
            <p className="mt-1">
              Their own sign-in page:{" "}
              <a href={reveal.signIn} target="_blank" rel="noreferrer" className="font-mono underline underline-offset-2">
                {reveal.signIn.replace(/^https?:\/\//, "")}
              </a>
            </p>
          ) : null}
          <p className="mt-1 text-xs text-amber-800">Shown once. Send it privately; they can change it under Settings › Your password.</p>
          <button type="button" onClick={() => setReveal(null)} className="mt-2 text-xs underline">
            Dismiss
          </button>
        </div>
      ) : null}

      <section>
        <h2 className="mb-2 font-semibold">
          Merchants {data ? <span className="font-normal text-slate-400">({data.tenants.length})</span> : null}
        </h2>
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-start text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 text-start">Name</th>
                <th className="px-4 py-2 text-start">Vertical</th>
                <th className="px-4 py-2 text-start">WhatsApp number</th>
                <th className="px-4 py-2 text-start">Owners</th>
                <th className="px-4 py-2 text-start">Templates</th>
                <th className="px-4 py-2 text-start"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.tenants.map((t) => (
                <tr key={t.tenant.id}>
                  <td className="px-4 py-3 font-medium">
                    {t.tenant.name}
                    <div className="text-xs font-normal text-slate-400">{t.tenant.slug}</div>
                  </td>
                  <td className="px-4 py-3 capitalize">
                    {t.tenant.blueprintId}
                  </td>
                  <td className="px-4 py-3">{t.channel ? t.channel.displayPhone : <span className="text-slate-400">none</span>}</td>
                  <td className="px-4 py-3 text-xs">
                    {t.owners.length === 0 ? <span className="text-slate-400">no owner</span> : null}
                    {t.owners.map((o) => (
                      <div key={o.id} className="flex items-center gap-2">
                        <span>{o.email}</span>
                        <button
                          type="button"
                          className="text-slate-500 underline hover:text-slate-800"
                          onClick={async () => {
                            if (!window.confirm(`Reset the password for ${o.email}?`)) return;
                            try {
                              const r = await resetTenantOwnerPassword(t.tenant.id, o.id);
                              setReveal({ title: `New password for ${t.tenant.name}`, email: r.email, password: r.temporaryPassword });
                            } catch (err) {
                              setError(err instanceof Error ? err.message : "Reset failed");
                            }
                          }}
                        >
                          reset password
                        </button>
                      </div>
                    ))}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <button type="button" onClick={() => setTemplatesOf(t.tenant)} className="text-start text-slate-600 underline hover:text-slate-900">
                      {templateSummary(t.templates, !!t.channel)}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-end text-xs text-slate-400">{t.tenant.timezone}</td>
                </tr>
              ))}
              {data && data.tenants.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-slate-400">
                    No merchants yet
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="font-semibold">
            WhatsApp numbers {data ? <span className="font-normal text-slate-400">({data.numbers.filter((n) => !n.tenantId).length} free of {data.numbers.length})</span> : null}
          </h2>
          <button type="button" onClick={() => setAddingNumber((v) => !v)} aria-expanded={addingNumber} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50">
            {addingNumber ? "Close" : "Add number"}
          </button>
        </div>
        {addingNumber ? (
          <div className="mb-4">
            <p className="mb-2 text-xs text-slate-500">The values are on the number's API setup page in Meta's WhatsApp Manager; the token is a system user token with messaging and management permissions.</p>
            <AddNumberForm
              onAdded={async () => {
                setAddingNumber(false);
                await refresh();
              }}
            />
          </div>
        ) : null}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-start text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 text-start">Number</th>
                <th className="px-4 py-2 text-start">Label</th>
                <th className="px-4 py-2 text-start">Phone number ID</th>
                <th className="px-4 py-2 text-start">Used by</th>
                <th className="px-4 py-2 text-start"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data?.numbers.map((n) => (
                <tr key={n.id}>
                  <td className="px-4 py-3 font-medium">{n.displayPhone}</td>
                  <td className="px-4 py-3 text-slate-500">{n.label ?? ""}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{n.phoneNumberId}</td>
                  <td className="px-4 py-3">{n.tenantId ? tenantName(n.tenantId) || n.tenantId : <span className="text-slate-400">free</span>}</td>
                  <td className="px-4 py-3 text-end">
                    <button type="button" onClick={() => setSettingUp(n)} className="mb-2 rounded-md border border-slate-300 px-2 py-1 text-xs hover:border-slate-400">
                      WhatsApp setup
                    </button>
                    <AssignControls
                      numberId={n.id}
                      assigned={n.tenantId}
                      tenants={data.tenants.map((t) => ({ id: t.tenant.id, name: t.tenant.name }))}
                      onChange={async () => {
                        await refresh();
                      }}
                      onError={setError}
                    />
                  </td>
                </tr>
              ))}
              {data && data.numbers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-400">
                    No numbers yet
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </section>

      <AdminSales />

      {settingUp ? <NumberSetupPanel number={settingUp} onClose={() => setSettingUp(null)} /> : null}
      {templatesOf ? <TemplatesPanel tenant={templatesOf} onClose={() => setTemplatesOf(null)} onChanged={refresh} /> : null}
      {creating && data ? (
        <NewTenantDrawer
          overview={data}
          onClose={() => setCreating(false)}
          onCreated={async (r: CreateTenantResult) => {
            setCreating(false);
            setReveal({ title: `${r.tenant.name} is ready${r.channel ? ` on ${r.channel.displayPhone}` : ""}`, email: r.owner.email, password: r.owner.temporaryPassword, signIn: companySignInUrl(r.tenant.slug, window.location) });
            await refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/** The server names the field that is wrong ("displayPhone: …"); the form says it in its own words. */
const NUMBER_FIELDS: Record<string, string> = { displayPhone: "Phone number", phoneNumberId: "Phone number ID", wabaId: "WABA ID", accessToken: "Access token", label: "Label" };
const numberError = (message: string): string => message.replace(/\b(displayPhone|phoneNumberId|wabaId|accessToken|label): /g, (_, field: string) => `${NUMBER_FIELDS[field]}: `);

function AddNumberForm({ onAdded }: { onAdded: () => Promise<void> }) {
  const [form, setForm] = useState({ displayPhone: "", phoneNumberId: "", wabaId: "", accessToken: "", label: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await addPooledNumber({ ...form, label: form.label || undefined });
      setForm({ displayPhone: "", phoneNumberId: "", wabaId: "", accessToken: "", label: "" });
      await onAdded();
    } catch (err) {
      setError(err instanceof Error && err.message ? numberError(err.message) : "Could not add the number");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-2 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-[1fr_1fr_1fr_1.5fr_1fr_auto]">
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-full">
          {error}. The number was not added.
        </p>
      ) : null}
      <input required placeholder="+971 50 123 4567" aria-label="Phone number" value={form.displayPhone} onChange={(e) => setForm({ ...form, displayPhone: e.target.value })} className={inputCls} />
      <input required placeholder="Phone number ID" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} className={inputCls} />
      <input required placeholder="WABA ID" value={form.wabaId} onChange={(e) => setForm({ ...form, wabaId: e.target.value })} className={inputCls} />
      <input required type="password" placeholder="System user access token" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} className={inputCls} />
      <input placeholder="Label (SIM 3, du)" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} className={inputCls} />
      <button type="submit" disabled={busy} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
        {busy ? "Adding…" : "Add"}
      </button>
    </form>
  );
}

function AssignControls({ numberId, assigned, tenants, onChange, onError }: { numberId: string; assigned: string | null; tenants: Array<{ id: string; name: string }>; onChange: () => Promise<void>; onError: (e: string | null) => void }) {
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    onError(null);
    try {
      await fn();
      await onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex items-center justify-end gap-2">
      <select value={target} onChange={(e) => setTarget(e.target.value)} className="rounded border border-slate-300 px-2 py-1 text-xs">
        <option value="">{assigned ? "Move to…" : "Assign to…"}</option>
        {tenants
          .filter((t) => t.id !== assigned)
          .map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
      </select>
      <button type="button" disabled={busy || !target} onClick={() => run(() => assignPooledNumber(numberId, target)).then(() => setTarget(""))} className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:border-slate-400 disabled:opacity-50">
        Go
      </button>
      {assigned ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Release this number? Its merchant stops receiving WhatsApp messages until a number is assigned again.")) void run(() => releasePooledNumber(numberId));
          }}
          className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:border-red-400 hover:text-red-700 disabled:opacity-50"
        >
          Release
        </button>
      ) : null}
    </div>
  );
}

function NewTenantDrawer({ overview, onClose, onCreated }: { overview: AdminOverview; onClose: () => void; onCreated: (r: CreateTenantResult) => Promise<void> }) {
  const free = overview.numbers.filter((n) => !n.tenantId);
  const [form, setForm] = useState({ name: "", blueprintId: overview.verticals[0]?.id ?? "restaurant", ownerEmail: "", ownerName: "", defaultLanguage: "en" as "en" | "ar", numberId: free[0]?.id ?? "", seedDemo: true });
  // Restaurants are a suite: the operator picks which of the five modules this one gets, and its look.
  const [modules, setModules] = useState<SuiteModule[]>(ALL_MODULES);
  const [swatch, setSwatch] = useState("espresso");
  // "coffee": a whole coffee shop (menu with photos, stations, stock, recipes, suppliers); "": the vertical's plain catalog.
  const [demoSet, setDemoSet] = useState<"coffee" | "">("coffee");
  const restaurant = form.blueprintId === "restaurant";
  // Academy demos can come with made-up families, passes and class places, so the screens are not empty.
  const academy = form.blueprintId === "academy";
  // Events demos can come with an example team and event requests at every stage.
  const events = form.blueprintId === "events";
  // Sales Desk demos can come with an example sales team and a month of customers, enquiries and quotations.
  const salesDesk = form.blueprintId === "sales";
  // A grocery demo is a small made-up shop, or the real catalogue of the supermarket the demo is for.
  const grocery = form.blueprintId === "grocery";
  const [groceryDemo, setGroceryDemo] = useState<"asas" | "">("asas");
  const [sampleBookings, setSampleBookings] = useState(true);
  // An events business can also sell coffee and food: the online store, till, kitchen screen and stock beside the event bookings.
  const [shop, setShop] = useState(true);
  const suite = restaurant || (events && shop);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onCreated(await createTenant({ ...form, numberId: form.numberId || undefined, ...(suite ? { modules, swatch, ...(form.seedDemo && (restaurant ? demoSet === "coffee" : true) ? { demoSet: "coffee" as const } : {}) } : {}), ...(grocery && form.seedDemo && groceryDemo ? { demoSet: groceryDemo } : {}), ...((academy || events || salesDesk) && form.seedDemo && sampleBookings ? { sampleBookings: true } : {}) }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the merchant");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/30" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()} role="presentation">
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()} onKeyDown={() => undefined} role="presentation">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">New merchant</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <label className="block text-sm font-medium">
            Business name
            <input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${inputCls} mt-1`} placeholder="Glow Salon" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Vertical
              <select value={form.blueprintId} onChange={(e) => setForm({ ...form, blueprintId: e.target.value })} className={`${inputCls} mt-1`}>
                {overview.verticals.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.id}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              Default language
              <select value={form.defaultLanguage} onChange={(e) => setForm({ ...form, defaultLanguage: e.target.value as "en" | "ar" })} className={`${inputCls} mt-1`}>
                <option value="en">English</option>
                <option value="ar">Arabic</option>
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Owner name
              <input required value={form.ownerName} onChange={(e) => setForm({ ...form, ownerName: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
            <label className="block text-sm font-medium">
              Owner email
              <input required type="email" value={form.ownerEmail} onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
          </div>
          <label className="block text-sm font-medium">
            WhatsApp number
            <select value={form.numberId} onChange={(e) => setForm({ ...form, numberId: e.target.value })} className={`${inputCls} mt-1`}>
              <option value="">Assign later</option>
              {free.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.displayPhone}
                  {n.label ? ` (${n.label})` : ""}
                </option>
              ))}
            </select>
            {free.length === 0 ? <span className="mt-1 block text-xs text-slate-500">No free numbers in the pool; add one below the merchants list first.</span> : null}
          </label>
          {events ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={shop} onChange={(e) => setShop(e.target.checked)} />
              <span>
                Also run a shop: online store, till, kitchen screen and stock
                <span className="mt-0.5 block text-xs text-slate-500">Coffee and food orders next to the event bookings. With the demo loaded, the shop comes with a coffee menu, stations, stock and recipes.</span>
              </span>
            </label>
          ) : null}
          {suite ? (
            <>
              <div>
                <p className="text-sm font-medium">Modules</p>
                <p className="mb-2 text-xs text-slate-500">The business sees menus only for what is ticked. You can change this later.</p>
                <ModulePicker value={modules} onChange={setModules} />
              </div>
              <div>
                <p className="mb-2 text-sm font-medium">Theme</p>
                <SwatchPicker value={swatch} onChange={setSwatch} />
              </div>
            </>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.seedDemo} onChange={(e) => setForm({ ...form, seedDemo: e.target.checked })} /> Load the demo catalog for this vertical (they can edit it afterwards)
          </label>
          {restaurant && form.seedDemo ? (
            <label className="block text-sm font-medium">
              Demo to load
              <select value={demoSet} onChange={(e) => setDemoSet(e.target.value as "coffee" | "")} className={`${inputCls} mt-1`}>
                <option value="coffee">Coffee shop: 14 items with photos, bar and bakery stations, stock, recipes, suppliers</option>
                <option value="">Restaurant menu only</option>
              </select>
              {demoSet === "coffee" ? <span className="mt-1 block text-xs font-normal text-slate-500">Everything is the merchant's own copy and can be edited or deleted. Stock moves with the first sale.</span> : null}
            </label>
          ) : null}
          {grocery && form.seedDemo ? (
            <label className="block text-sm font-medium">
              Demo to load
              <select value={groceryDemo} onChange={(e) => setGroceryDemo(e.target.value as "asas" | "")} className={`${inputCls} mt-1`}>
                <option value="asas">ASAS Al Madina Supermarket: its own catalogue, 518 products in 26 categories, free delivery</option>
                <option value="">Example grocery: 41 everyday items, AED 10 delivery</option>
              </select>
              {groceryDemo === "asas" ? <span className="mt-1 block text-xs font-normal text-slate-500">Copied from the shop&apos;s website for its own demo. Photos are linked from that website, not stored here.</span> : null}
            </label>
          ) : null}
          {academy && form.seedDemo ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={sampleBookings} onChange={(e) => setSampleBookings(e.target.checked)} />
              <span>
                Add sample families, passes and class bookings
                <span className="mt-0.5 block text-xs text-slate-500">For demos only: untick for a real academy. The sample families have no phone number, so no message is ever sent to them.</span>
              </span>
            </label>
          ) : null}
          {events && form.seedDemo ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={sampleBookings} onChange={(e) => setSampleBookings(e.target.checked)} />
              <span>
                Add an example team and sample event requests
                <span className="mt-0.5 block text-xs text-slate-500">For demos only: untick for a real business, which adds its own team. The example people and customers have made-up numbers, so no message ever reaches a real phone.</span>
              </span>
            </label>
          ) : null}
          {salesDesk && form.seedDemo ? (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={sampleBookings} onChange={(e) => setSampleBookings(e.target.checked)} />
              <span>
                Add an example sales team, customers, enquiries and quotations
                <span className="mt-0.5 block text-xs text-slate-500">For demos only: untick for a real company, which adds its own team and imports its customers. The example people have made-up numbers, so no message ever reaches a real phone.</span>
              </span>
            </label>
          ) : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button type="submit" disabled={busy} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
            {busy ? "Creating…" : "Create merchant"}
          </button>
        </form>
      </div>
    </div>
  );
}

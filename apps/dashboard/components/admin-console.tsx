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
  type PooledNumber,
  releasePooledNumber,
  PRODUCT_GROUP_LABELS,
  PRODUCT_GROUPS,
} from "@/lib/api";
import { NumberSetupPanel } from "./admin/number-setup";
import type { SuiteModule } from "@/lib/suite";
import { useOperator } from "./admin-area/shell";
import { ALL_MODULES, ModulePicker, SwatchPicker } from "./admin-suite";

const inputCls = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand";

/** The platform's WhatsApp numbers: add one, set it up with Meta, give it to a merchant or take it back. */
export function AdminNumbers() {
  const { can } = useOperator();
  const write = can("numbers.write");
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState<PooledNumber | null>(null);
  const [addingNumber, setAddingNumber] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setData(await getAdminOverview());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load");
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const tenantName = (id: string | null) => data?.tenants.find((t) => t.tenant.id === id)?.tenant.name ?? "";

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">WhatsApp numbers</h1>
          <p className="mt-1 text-sm text-slate-600">{data ? `${data.numbers.filter((n) => !n.tenantId).length} free of ${data.numbers.length}. A number serves one merchant at a time.` : "Loading…"}</p>
        </div>
        {write ? (
          <button type="button" onClick={() => setAddingNumber((v) => !v)} aria-expanded={addingNumber} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
            {addingNumber ? "Close" : "Add number"}
          </button>
        ) : null}
      </div>
      {error ? (
        <div role="alert" className="flex items-start justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="shrink-0 font-medium underline underline-offset-2">
            Dismiss
          </button>
        </div>
      ) : null}

      <section>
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
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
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
                  <td className="whitespace-nowrap px-4 py-3 font-medium">{n.displayPhone}</td>
                  <td className="px-4 py-3 text-slate-500">{n.label ?? ""}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-500">{n.phoneNumberId}</td>
                  <td className="px-4 py-3">
                    {n.tenantId ? (
                      <Link href={`/admin/merchants/${encodeURIComponent(n.tenantId)}`} className="underline decoration-slate-300 underline-offset-2 hover:decoration-slate-600">
                        {tenantName(n.tenantId) || n.tenantId}
                      </Link>
                    ) : (
                      <span className="text-slate-400">free</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-end">
                    {write ? (
                      <>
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
                      </>
                    ) : null}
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

      {settingUp ? <NumberSetupPanel number={settingUp} onClose={() => setSettingUp(null)} /> : null}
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

export function NewTenantDrawer({ overview, onClose, onCreated }: { overview: AdminOverview; onClose: () => void; onCreated: (r: CreateTenantResult) => Promise<void> }) {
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
  // A travel demo is an invented agency, or the published packages and policies of the company the demo is for.
  const travel = form.blueprintId === "travel";
  const [travelDemo, setTravelDemo] = useState<"easemytrip" | "">("");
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
      await onCreated(await createTenant({ ...form, numberId: form.numberId || undefined, ...(suite ? { modules, swatch, ...(form.seedDemo && (restaurant ? demoSet === "coffee" : true) ? { demoSet: "coffee" as const } : {}) } : {}), ...(grocery && form.seedDemo && groceryDemo ? { demoSet: groceryDemo } : {}), ...(travel && form.seedDemo && travelDemo ? { demoSet: travelDemo } : {}), ...((academy || events || salesDesk || travel) && form.seedDemo && sampleBookings ? { sampleBookings: true } : {}) }));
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
              Business type
              <select value={form.blueprintId} onChange={(e) => setForm({ ...form, blueprintId: e.target.value })} className={`${inputCls} mt-1`}>
                {PRODUCT_GROUPS.map((group) => (
                  <optgroup key={group} label={PRODUCT_GROUP_LABELS[group]}>
                    {overview.verticals
                      .filter((v) => v.group === group)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
              <span className="mt-1 block text-xs font-normal text-slate-500">{PRODUCT_GROUP_LABELS[overview.verticals.find((v) => v.id === form.blueprintId)?.group ?? "small_business"]}</span>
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
            {free.length === 0 ? <span className="mt-1 block text-xs text-slate-500">No free numbers in the pool; add one on the WhatsApp numbers page first.</span> : null}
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
          {travel && form.seedDemo ? (
            <>
              <label className="block text-sm font-medium">
                Demo to load
                <select value={travelDemo} onChange={(e) => setTravelDemo(e.target.value as "easemytrip" | "")} className={`${inputCls} mt-1`}>
                  <option value="">Example travel agency: 5 holiday packages</option>
                  <option value="easemytrip">EaseMyTrip UAE: its published packages, policies and contacts</option>
                </select>
                {travelDemo ? <span className="mt-1 block text-xs font-normal text-slate-500">Copied from the company&apos;s website for its own demo. It is not connected to its booking system.</span> : null}
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={sampleBookings} onChange={(e) => setSampleBookings(e.target.checked)} />
                <span>
                  Add sample travel requests
                  <span className="mt-0.5 block text-xs text-slate-500">For demos only: untick for a real agency. The example travellers have made-up numbers, so no message ever reaches a real phone.</span>
                </span>
              </label>
            </>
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

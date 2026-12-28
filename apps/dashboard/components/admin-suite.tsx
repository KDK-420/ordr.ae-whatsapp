"use client";

import { useEffect, useState } from "react";
import { HomepageEditor } from "./homepage-editor";
import { addTenantShop, getTenantSuite, loadTenantMenu, MODULE_LABELS, setTenantSuite, type SuiteModule, SWATCHES } from "@/lib/suite";
import { type AdminPromo, getTenantPromo, setTenantPromo } from "@/lib/promo";

export const ALL_MODULES = Object.keys(MODULE_LABELS) as SuiteModule[];

const MODULE_HINT: Record<SuiteModule, string> = {
  storefront: "Ordering website at the restaurant's address",
  pos: "Till for the counter, at /admin/pos",
  kds: "Kitchen screens, at /admin/kds",
  inventory: "Stock, cups and packaging, purchases, recipes",
  whatsapp: "WhatsApp ordering and the inbox",
};

/** The five modules a restaurant can have; the restaurant sees menus only for the ones ticked. */
export function ModulePicker({ value, onChange }: { value: SuiteModule[]; onChange: (next: SuiteModule[]) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {ALL_MODULES.map((m) => {
        const on = value.includes(m);
        return (
          <label key={m} className={`flex cursor-pointer gap-2.5 rounded-lg border p-3 text-sm ${on ? "border-brand bg-green-50" : "border-slate-200"}`}>
            <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== m) : ALL_MODULES.filter((x) => x === m || value.includes(x)))} className="mt-0.5" />
            <span>
              <span className="font-medium">{MODULE_LABELS[m]}</span>
              <span className="block text-xs text-slate-500">{MODULE_HINT[m]}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

/** The five built-in looks. Each paints the ordering site and the staff apps. */
export function SwatchPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
      {SWATCHES.map((s) => (
        <button key={s.id} type="button" onClick={() => onChange(s.id)} aria-pressed={value === s.id} className={`rounded-lg border p-2 text-left text-xs font-medium ${value === s.id ? "border-slate-900 ring-1 ring-slate-900" : "border-slate-200"}`}>
          <span className="flex h-9 overflow-hidden rounded-md">
            <span className="flex-[2]" style={{ background: s.ink }} />
            <span className="flex-[2]" style={{ background: s.primary }} />
            <span className="flex-1" style={{ background: s.accent }} />
            <span className="flex-[2] border-y border-r border-slate-200" style={{ background: s.background }} />
          </span>
          <span className="mt-1.5 block">{s.name}</span>
        </button>
      ))}
    </div>
  );
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOR_FIELDS = [
  ["primary", "Buttons"],
  ["accent", "Highlights"],
  ["ink", "Sidebar and footer"],
  ["background", "Background"],
] as const;

/**
 * The theme fields exactly as `save` sends them. Kept as one function so the values loaded from the
 * server and the values about to be saved can be compared, and an untouched look is left alone.
 */
function themeFields(swatch: string, staffColors: "ordr" | "store", colors: Record<string, string>, tagline: string, logoUrl: string) {
  return { swatch, staffColors, ...(swatch === "custom" ? colors : {}), tagline, logoUrl };
}

/** Change a restaurant's modules and look after it was created. */
/** The offers flyer add-on: how many flyers a month the shop may send. It saves on its own, apart from the rest of the drawer. */
function OffersPack({ tenantId }: { tenantId: string }) {
  const [data, setData] = useState<AdminPromo | null>(null);
  const [limit, setLimit] = useState("0");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    getTenantPromo(tenantId)
      .then((p) => {
        setData(p);
        setLimit(String(p.monthlyLimit));
      })
      .catch((err) => setMessage({ ok: false, text: err instanceof Error ? err.message : "Could not load" }));
  }, [tenantId]);

  async function save() {
    const n = Number(limit);
    if (!Number.isInteger(n) || n < 0) return setMessage({ ok: false, text: "Write a whole number, or 0 to switch it off." });
    setBusy(true);
    setMessage(null);
    try {
      const r = await setTenantPromo(tenantId, n);
      setData((d) => (d ? { ...d, monthlyLimit: r.monthlyLimit } : d));
      setMessage({ ok: true, text: r.monthlyLimit > 0 ? `Saved: ${r.monthlyLimit.toLocaleString("en-US")} flyers a month. The offers message goes to WhatsApp for review now.` : "Saved: the offers flyer is off for this shop." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Could not save" });
    } finally {
      setBusy(false);
    }
  }

  const slabs = data?.slabs ?? [1000, 2000, 4000, 10000];
  return (
    <div className="mt-6 rounded-lg border border-slate-200 p-4">
      <h3 className="text-sm font-semibold">Offers flyer (add-on)</h3>
      <p className="mt-1 text-xs text-slate-500">How many flyers this shop may send in a calendar month. One flyer to one customer counts as one, and WhatsApp charges us for each. 0 switches the add-on off.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {[0, ...slabs].map((n) => (
          <button key={n} type="button" onClick={() => setLimit(String(n))} className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${Number(limit) === n ? "border-brand bg-brand/5 text-brand" : "border-slate-300 hover:bg-slate-50"}`}>
            {n === 0 ? "Off" : n.toLocaleString("en-US")}
          </button>
        ))}
      </div>
      <label className="mt-3 block text-xs font-medium text-slate-600">
        Flyers a month
        <input value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" maxLength={6} className="mt-1 block w-32 rounded-md border border-slate-300 px-2 py-1.5 text-sm" />
      </label>
      {data ? (
        <p className="mt-2 text-xs text-slate-500">
          Sent this month: {data.usedThisMonth.toLocaleString("en-US")} · Customers on the list: {data.subscribers.toLocaleString("en-US")} · WhatsApp approval: {data.template ? data.template.status : "not sent in yet"}
        </p>
      ) : null}
      {message ? <p className={`mt-2 text-xs ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p> : null}
      <button type="button" onClick={() => void save()} disabled={busy || !data} className="mt-3 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
        {busy ? "Saving…" : "Save the pack"}
      </button>
    </div>
  );
}

export function TenantSuiteDrawer({ tenant, onClose }: { tenant: { id: string; name: string; slug: string; blueprintId?: string }; onClose: () => void }) {
  const [modules, setModules] = useState<SuiteModule[] | null>(null);
  const [editingHome, setEditingHome] = useState(false);
  const [swatch, setSwatch] = useState("espresso");
  const [staffColors, setStaffColors] = useState<"ordr" | "store">("ordr");
  const [colors, setColors] = useState<Record<string, string>>({});
  const [tagline, setTagline] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [listInSearch, setListInSearch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The look as it arrived, so saving only the apps does not write a look nobody chose. */
  const [loadedTheme, setLoadedTheme] = useState<string | null>(null);

  useEffect(() => {
    getTenantSuite(tenant.id)
      .then((s) => {
        setModules(s.modules);
        setSwatch(s.theme.swatch);
        setStaffColors(s.theme.staffColors === "store" ? "store" : "ordr");
        setColors({ primary: s.theme.primary, accent: s.theme.accent, ink: s.theme.ink, background: s.theme.background });
        setTagline(s.theme.tagline ?? "");
        setLogoUrl(s.theme.logoUrl ?? "");
        setListInSearch(s.listInSearch);
        setLoadedTheme(
          JSON.stringify(
            themeFields(
              s.theme.swatch,
              s.theme.staffColors === "store" ? "store" : "ordr",
              { primary: s.theme.primary, accent: s.theme.accent, ink: s.theme.ink, background: s.theme.background },
              s.theme.tagline ?? "",
              s.theme.logoUrl ?? "",
            ),
          ),
        );
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load"));
  }, [tenant.id]);

  const [adding, setAdding] = useState(false);
  const [added, setAdded] = useState(false);
  async function addShop() {
    if (!window.confirm(`Add the example coffee shop (menu, bar and bakery stations, stock, recipes, suppliers) to ${tenant.name}? It can be edited or deleted afterwards.`)) return;
    setAdding(true);
    setError(null);
    try {
      const r = await addTenantShop(tenant.id);
      setModules(r.modules as SuiteModule[]);
      setAdded(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the shop");
    } finally {
      setAdding(false);
    }
  }

  const [loadingMenu, setLoadingMenu] = useState(false);
  const [menuLoaded, setMenuLoaded] = useState<string | null>(null);
  async function loadMenu() {
    if (!window.confirm(`Replace the example menu of ${tenant.name} with RAZAT Cafe's own menu (52 items with their photos, and the cafe's logo)? The example items are switched off, not deleted.`)) return;
    setLoadingMenu(true);
    setError(null);
    try {
      const r = await loadTenantMenu(tenant.id);
      setMenuLoaded(`${r.items} items in ${r.categories} categories`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the menu");
    } finally {
      setLoadingMenu(false);
    }
  }

  const pickSwatch = (id: string) => {
    setSwatch(id);
    const s = SWATCHES.find((x) => x.id === id);
    if (s) setColors({ primary: s.primary, accent: s.accent, ink: s.ink, background: s.background });
  };
  const custom = swatch === "custom";
  const validColors = !custom || COLOR_FIELDS.every(([k]) => HEX.test(colors[k] ?? ""));

  async function save() {
    if (!modules) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      // A shop that never chose a look still reads back as "espresso", because that is the fallback.
      // Saving that as if it had been chosen would paint a coffee palette onto, say, a grocery, and
      // its ordering page treats a stored swatch as the shop's own. So the look is sent only when it
      // actually differs from what was loaded; the server leaves a theme it is not given alone.
      const theme = themeFields(swatch, staffColors, colors, tagline, logoUrl);
      const themeChanged = loadedTheme !== null && JSON.stringify(theme) !== loadedTheme;
      await setTenantSuite(tenant.id, { modules, listInSearch, ...(themeChanged ? { theme } : {}) });
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const host = `${tenant.slug}.ordr.ae`;
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/30" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()} role="presentation">
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()} onKeyDown={() => undefined} role="presentation">
        <div className="mb-1 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{tenant.name}</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            ✕
          </button>
        </div>
        <p className="text-xs text-slate-500">
          Customers: <span className="font-mono">{host}</span> · Staff: <span className="font-mono">{host}/admin</span>
        </p>

        {modules?.includes("storefront") && (
          <div className="mt-5 rounded-lg border border-slate-200 p-4">
            <h3 className="text-sm font-semibold">Homepage</h3>
            <p className="mt-1 text-xs text-slate-500">Edit the template, content and featured products for the saved online store.</p>
            <button type="button" className="mt-3 rounded-md bg-slate-900 px-4 py-2 text-sm text-white" onClick={() => setEditingHome(true)}>Edit homepage</button>
            {editingHome && <HomepageEditor id={tenant.id} onClose={() => setEditingHome(false)} />}
          </div>
        )}

        <h3 className="mt-6 text-sm font-semibold">Modules</h3>
        <p className="mb-2 text-xs text-slate-500">The restaurant sees menus only for what is ticked. Changes apply on their next page load.</p>
        {modules ? <ModulePicker value={modules} onChange={setModules} /> : <p className="text-sm text-slate-400">Loading…</p>}

        {tenant.blueprintId === "events" || tenant.blueprintId === "restaurant" ? (
          <div className="mt-4 rounded-lg border border-slate-200 p-3 text-sm">
            <p className="font-medium">Example coffee shop</p>
            <p className="mt-0.5 text-xs text-slate-500">Loads a coffee and bakery menu with photos, kitchen stations, stock, recipes and suppliers, and switches on all the modules. Only for a business with no products yet; its own page and colours are kept.</p>
            {added ? <p className="mt-2 text-xs text-green-700">Added. Reload the business&apos;s dashboard to see Apps, the store and Shop orders.</p> : null}
            <button type="button" onClick={() => void addShop()} disabled={adding || added} className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
              {adding ? "Adding…" : "Add the example shop"}
            </button>
            <p className="mt-4 font-medium">RAZAT Cafe&apos;s own menu</p>
            <p className="mt-0.5 text-xs text-slate-500">Loads the cafe&apos;s real menu (hot and cold coffee, sweets, drinks, soft drinks) and switches the example items off. Photos and the logo are included.</p>
            {menuLoaded ? <p className="mt-2 text-xs text-green-700">Loaded: {menuLoaded}. Reload the business&apos;s dashboard.</p> : null}
            <button type="button" onClick={() => void loadMenu()} disabled={loadingMenu || !!menuLoaded} className="mt-2 rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
              {loadingMenu ? "Loading…" : "Use RAZAT Cafe's menu"}
            </button>
          </div>
        ) : null}

        <OffersPack tenantId={tenant.id} />

        <h3 className="mt-6 text-sm font-semibold">Theme</h3>
        <p className="mb-2 text-xs text-slate-500">The colours of the ordering site, and of the staff apps when they keep the shop&apos;s colours.</p>
        <SwatchPicker value={swatch} onChange={pickSwatch} />
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" checked={custom} onChange={(e) => (e.target.checked ? setSwatch("custom") : pickSwatch("espresso"))} /> Custom colours
        </label>
        {custom ? (
          <div className="mt-2 grid grid-cols-2 gap-3">
            {COLOR_FIELDS.map(([key, label]) => (
              <label key={key} className="block text-xs font-medium text-slate-600">
                {label}
                <span className="mt-1 flex items-center gap-2">
                  <input type="color" value={HEX.test(colors[key] ?? "") ? colors[key] : "#000000"} onChange={(e) => setColors({ ...colors, [key]: e.target.value })} className="h-9 w-10 rounded border border-slate-300" aria-label={`${label} colour`} />
                  <input value={colors[key] ?? ""} onChange={(e) => setColors({ ...colors, [key]: e.target.value })} className="w-full rounded-md border border-slate-300 px-2 py-1.5 font-mono text-sm" />
                </span>
              </label>
            ))}
          </div>
        ) : null}
        <fieldset className="mt-4">
          <legend className="text-sm font-medium">Staff apps (POS, kitchen screen, inventory)</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {([
              ["ordr", "ordr.ae look", "Graphite and ordr green, like the dashboard."],
              ["store", "Shop's colours", "The same colours as the ordering site."],
            ] as const).map(([value, title, body]) => (
              <label key={value} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${staffColors === value ? "border-brand bg-brand/5" : "border-slate-200"}`}>
                <input type="radio" name="staffColors" checked={staffColors === value} onChange={() => setStaffColors(value)} className="mt-0.5" />
                <span>
                  <span className="font-medium">{title}</span>
                  <span className="block text-xs text-slate-500">{body}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-4 block text-sm font-medium">
          Tagline
          <input value={tagline} onChange={(e) => setTagline(e.target.value)} maxLength={200} placeholder="Freshly roasted, made your way." className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand" />
        </label>
        <label className="mt-3 block text-sm font-medium">
          Logo link
          <input value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} maxLength={500} placeholder="https://…/logo.png" inputMode="url" className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand" />
        </label>

        <h3 className="mt-6 text-sm font-semibold">Search engines</h3>
        <label className="mt-2 flex gap-2.5 rounded-lg border border-slate-200 p-3 text-sm">
          <input type="checkbox" checked={listInSearch} onChange={(e) => setListInSearch(e.target.checked)} className="mt-0.5" />
          <span>
            <span className="font-medium">Show this restaurant&apos;s site in Google and other search engines</span>
            <span className="block text-xs text-slate-500">Leave off for demos and shops that are not open yet. Off, the site still works for anyone with the link.</span>
          </span>
        </label>

        {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
        {saved ? <p className="mt-4 text-sm text-green-700">Saved.</p> : null}
        <button type="button" onClick={() => void save()} disabled={busy || !modules || !validColors} className="mt-5 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
    </div>
  );
}

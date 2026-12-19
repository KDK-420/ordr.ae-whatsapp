"use client";

import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  type Category,
  createCategory,
  createOffering,
  getCatalog,
  listProperties,
  me,
  type LocalizedText,
  type ModifierGroup,
  type Offering,
  type Property,
  updateCategory,
  updateOffering,
  uploadImage,
} from "@/lib/api";
import { money } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { offeringKinds } from "@/lib/vertical";
import { salesMe } from "@/lib/sales";
import { ImportDialog } from "./sales/import";

const LANGS = [
  { code: "en", label: "English" },
  { code: "ar", label: "Arabic" },
];

const label = (t: LocalizedText | null | undefined) => t?.en || t?.ar || Object.values(t ?? {})[0] || "";
const toMinor = (s: string) => Math.round((Number.parseFloat(s) || 0) * 100);
const fromMinor = (n: number) => (n / 100).toFixed(2);

type Editing = { kind: "category"; item: Category | null } | { kind: "offering"; item: Offering | null } | null;

export function Catalog() {
  const t = useT();
  const [categories, setCategories] = useState<Category[]>([]);
  const [offerings, setOfferings] = useState<Offering[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  // The business type decides which kinds of item the form offers.
  const [blueprintId, setBlueprintId] = useState<string | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<string>("all");
  const [editing, setEditing] = useState<Editing>(null);
  // A sales company's catalog is its price list: codes, units and the lowest price, no photos or modifiers.
  const [sales, setSales] = useState(false);
  // There, only the owner and the sales managers change it; everyone else reads it.
  const [locked, setLocked] = useState(false);
  const [importing, setImporting] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const [data, props] = await Promise.all([getCatalog(), listProperties().catch(() => ({ properties: [] as Property[] }))]);
      setCategories(data.categories);
      setOfferings(data.offerings);
      setProperties(props.properties);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the catalog"));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    me()
      .then((s) => {
        setBlueprintId(s.tenant?.blueprintId);
        const desk = s.tenant?.modules.includes("sales") ?? false;
        setSales(desk);
        if (desk)
          salesMe()
            .then((m) => setLocked(!m.can.manage))
            .catch(() => setLocked(true));
      })
      .catch(() => undefined);
  }, [refresh]);

  const visible = useMemo(() => {
    const rows = filter === "all" ? offerings : filter === "none" ? offerings.filter((o) => !o.categoryId) : offerings.filter((o) => o.categoryId === filter);
    return [...rows].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [offerings, filter]);

  const count = (id: string | null) => offerings.filter((o) => (id ? o.categoryId === id : !o.categoryId)).length;

  async function toggleOffering(o: Offering) {
    try {
      const updated = await updateOffering(o.id, { isActive: !o.isActive });
      setOfferings((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Update failed"));
    }
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t(sales ? "Price list" : "Catalog")}</h1>
        <div className="flex items-center gap-3 text-sm">
          {error ? <span className="text-red-600">{error}</span> : null}
          {locked ? <span className="text-slate-500">{t("Only the owner or a sales manager can change the price list.")}</span> : null}
          <button type="button" hidden={locked} onClick={() => setEditing({ kind: "category", item: null })} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:border-slate-400">
            {t("+ Category")}
          </button>
          {sales && !locked ? (
            <button type="button" onClick={() => setImporting(true)} className="rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:border-slate-400">
              {t("Import from Excel")}
            </button>
          ) : null}
          <button type="button" hidden={locked} onClick={() => setEditing({ kind: "offering", item: null })} className="rounded-md bg-brand px-3 py-1.5 font-semibold text-white hover:bg-brand-dark">
            {t(sales ? "+ Product" : "+ Item")}
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-[16rem_1fr]">
        <aside className="rounded-lg border border-slate-200 bg-white">
          <ul className="divide-y divide-slate-100 text-sm">
            <CategoryRow active={filter === "all"} onClick={() => setFilter("all")} name={t("All items")} count={offerings.length} />
            {categories
              .slice()
              .sort((a, b) => a.sortOrder - b.sortOrder)
              .map((c) => (
                <CategoryRow
                  key={c.id}
                  active={filter === c.id}
                  onClick={() => setFilter(c.id)}
                  name={label(c.name)}
                  count={count(c.id)}
                  muted={!c.isActive}
                  onEdit={locked ? undefined : () => setEditing({ kind: "category", item: c })}
                />
              ))}
            {count(null) > 0 ? <CategoryRow active={filter === "none"} onClick={() => setFilter("none")} name={t("No category")} count={count(null)} muted /> : null}
          </ul>
        </aside>

        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-start text-xs uppercase tracking-wide text-slate-500">
              <tr>
                {sales ? <th className="px-4 py-2">{t("Code")}</th> : <th className="w-12 px-2 py-2" aria-label={t("Photo")} />}
                <th className="px-4 py-2">{t(sales ? "Product" : "Item")}</th>
                <th className="px-4 py-2">{t(sales ? "Unit" : "Arabic")}</th>
                <th className="px-4 py-2 text-end">{t("Price")}</th>
                <th className={`px-4 py-2 ${sales ? "text-end" : ""}`}>{sales ? t("Lowest price") : properties.length ? t("Resort · sleeps · units") : t("Modifiers")}</th>
                <th className="px-4 py-2">{t("Active")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loaded && visible.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    {t("No items here yet")}
                  </td>
                </tr>
              ) : null}
              {visible.map((o) => (
                <tr key={o.id} className={`${locked ? "" : "cursor-pointer hover:bg-slate-50"} ${o.isActive ? "" : "text-slate-400"}`} onClick={locked ? undefined : () => setEditing({ kind: "offering", item: o })}>
                  {sales ? <td className="px-4 py-3 font-mono text-xs text-slate-500" dir="ltr">{o.code ?? "–"}</td> : <td className="px-2 py-2">
                    {o.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={o.imageUrl} alt="" className="h-9 w-9 rounded-md object-cover" loading="lazy" />
                    ) : (
                      <span className="block h-9 w-9 rounded-md bg-slate-100" title={t("No photo yet")} />
                    )}
                  </td>}
                  <td className="px-4 py-3 font-medium">{o.name.en || label(o.name)}</td>
                  {sales ? <td className="px-4 py-3 text-slate-500">{o.unit ?? "–"}</td> : <td className="px-4 py-3" dir="rtl">
                    {o.name.ar ?? ""}
                  </td>}
                  <td className="px-4 py-3 text-end">
                    {money(o.priceMinor, o.currency)}
                    {o.type === "stay" ? <span className="ms-1 text-xs text-slate-400">/ {t("night")}</span> : null}
                    {o.durationMinutes ? <span className="ms-1 text-xs text-slate-400">· {t("{n} min", { n: o.durationMinutes })}</span> : null}
                  </td>
                  <td className={`px-4 py-3 text-slate-500 ${sales ? "text-end" : ""}`}>
                    {sales ? (o.minPriceMinor != null ? money(o.minPriceMinor, o.currency) : "–") : o.type === "stay"
                      ? `${label(properties.find((p) => p.id === o.propertyId)?.name) || t("No resort")} · ${o.maxGuests ?? 2} · ${o.units ?? 1}`
                      : o.modifierGroups.length
                        ? o.modifierGroups.map((g) => label(g.name)).join(", ")
                        : "–"}
                  </td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    <input type="checkbox" checked={o.isActive} disabled={locked} onChange={() => void toggleOffering(o)} aria-label={t("Active")} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>

      {editing?.kind === "category" ? (
        <CategoryDrawer
          item={editing.item}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      ) : null}
      {editing?.kind === "offering" ? (
        <OfferingDrawer
          item={editing.item}
          categories={categories}
          properties={properties}
          blueprintId={blueprintId}
          sales={sales}
          defaultCategoryId={filter !== "all" && filter !== "none" ? filter : null}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
        />
      ) : null}
      {importing ? (
        <ImportDialog
          kind="products"
          onClose={() => setImporting(false)}
          onDone={() => void refresh()}
        />
      ) : null}
    </div>
  );
}

function CategoryRow({ name, count, active, muted, onClick, onEdit }: { name: string; count: number; active: boolean; muted?: boolean; onClick: () => void; onEdit?: () => void }) {
  const t = useT();
  return (
    <li className={`flex items-center ${active ? "bg-slate-100" : ""}`}>
      <button type="button" onClick={onClick} className={`flex flex-1 items-center justify-between px-4 py-2.5 text-start hover:bg-slate-50 ${muted ? "text-slate-400" : ""}`}>
        <span className="truncate">{name}</span>
        <span className="ms-2 text-xs text-slate-400">{count}</span>
      </button>
      {onEdit ? (
        <button type="button" onClick={onEdit} className="px-3 py-2 text-xs text-slate-400 hover:text-slate-700" aria-label={t("Edit {name}", { name })}>
          {t("Edit")}
        </button>
      ) : null}
    </li>
  );
}

function Drawer({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const t = useT();
  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/30" onClick={onClose}>
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-md px-2 py-1 text-slate-500 hover:bg-slate-100" aria-label={t("Close")}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function TextFields({ value, onChange, placeholder }: { value: LocalizedText; onChange: (v: LocalizedText) => void; placeholder: string }) {
  const t = useT();
  return (
    <div className="grid grid-cols-2 gap-2">
      {LANGS.map((l) => (
        <input
          key={l.code}
          value={value[l.code] ?? ""}
          onChange={(e) => onChange({ ...value, [l.code]: e.target.value })}
          placeholder={`${t(placeholder)} (${t(l.label)})`}
          dir={l.code === "ar" ? "rtl" : "ltr"}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand"
        />
      ))}
    </div>
  );
}

const inputCls = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand";

/** Reads a picked file as a data: URL for the upload endpoint. */
function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("could not read the file"));
    r.readAsDataURL(file);
  });
}

/** A photo: paste a public link or upload a JPEG/PNG (5 MB max); shows a preview. Used for catalog items and resorts. */
export function ImageField({ value, onChange, label: title = "Photo", hint }: { value: string; onChange: (url: string) => void; label?: string; hint?: string }) {
  const t = useT();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!["image/jpeg", "image/png"].includes(file.type)) return setError(t("JPEG or PNG only (WhatsApp does not accept other formats)."));
    if (file.size > 5 * 1024 * 1024) return setError(t("Keep photos under 5 MB."));
    setUploading(true);
    try {
      const { url } = await uploadImage(await readAsDataUrl(file));
      onChange(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Upload failed"));
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="text-sm">
      <span className="block font-medium">{t(title)}</span>
      <div className="mt-1 flex items-start gap-3">
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={value} alt="" className="h-20 w-20 shrink-0 rounded-md border border-slate-200 object-cover" />
        ) : (
          <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-dashed border-slate-300 text-xs text-slate-400">{t("No photo")}</span>
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={t("https://… or upload a file")} inputMode="url" className={inputCls} />
          <div className="flex items-center gap-3 text-xs">
            <label className="cursor-pointer rounded-md border border-slate-300 px-2.5 py-1 font-medium hover:border-slate-400">
              {uploading ? t("Uploading…") : t("Upload JPEG/PNG")}
              <input type="file" accept="image/jpeg,image/png" className="hidden" disabled={uploading} onChange={(e) => void pick(e.target.files?.[0])} />
            </label>
            {value ? (
              <button type="button" onClick={() => onChange("")} className="text-slate-500 hover:text-red-600">
                {t("Remove")}
              </button>
            ) : null}
          </div>
          {hint ? <p className="text-xs text-slate-500">{t(hint)}</p> : null}
          {error ? <p className="text-xs text-red-600">{error}</p> : null}
        </div>
      </div>
    </div>
  );
}

function CategoryDrawer({ item, onClose, onSaved }: { item: Category | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const t = useT();
  const [name, setName] = useState<LocalizedText>(item?.name ?? {});
  const [sortOrder, setSortOrder] = useState(String(item?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = { name, sortOrder: Number(sortOrder) || 0, isActive };
      if (item) await updateCategory(item.id, payload);
      else await createCategory(payload);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
      setBusy(false);
    }
  }

  return (
    <Drawer title={item ? t("Edit category") : t("New category")} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          {t("Name")}
          <div className="mt-1">
            <TextFields value={name} onChange={setName} placeholder="Name" />
          </div>
        </label>
        <div className="flex items-end gap-4">
          <label className="block text-sm font-medium">
            {t("Sort order")}
            <input type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={`${inputCls} mt-1 w-28`} />
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> {t("Shown to customers")}
          </label>
        </div>
        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <button type="submit" disabled={busy} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
          {busy ? t("Saving…") : t("Save")}
        </button>
      </form>
    </Drawer>
  );
}

function OfferingDrawer({ item, categories, properties, blueprintId, sales, defaultCategoryId, onClose, onSaved }: { item: Offering | null; categories: Category[]; properties: Property[]; blueprintId?: string; sales?: boolean; defaultCategoryId: string | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const t = useT();
  // Only the kinds this business sells; a new item starts as the first of them.
  const kinds = offeringKinds(blueprintId, item?.type);
  const [name, setName] = useState<LocalizedText>(item?.name ?? {});
  const [description, setDescription] = useState<LocalizedText>(item?.description ?? {});
  const [price, setPrice] = useState(item ? fromMinor(item.priceMinor) : "");
  const [type, setType] = useState<Offering["type"]>(item?.type ?? (blueprintId ? kinds[0]!.value : properties.length ? "stay" : "product"));
  const [propertyId, setPropertyId] = useState(item?.propertyId ?? properties[0]?.id ?? "");
  const [maxGuests, setMaxGuests] = useState(String(item?.maxGuests ?? 2));
  const [units, setUnits] = useState(String(item?.units ?? 1));
  const [duration, setDuration] = useState(item?.durationMinutes ? String(item.durationMinutes) : "");
  const [categoryId, setCategoryId] = useState<string>(item?.categoryId ?? defaultCategoryId ?? "");
  const [sortOrder, setSortOrder] = useState(String(item?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [groups, setGroups] = useState<ModifierGroup[]>(item?.modifierGroups.map((g) => ({ ...g, options: g.options.map((o) => ({ ...o })) })) ?? []);
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");
  const [code, setCode] = useState(item?.code ?? "");
  const [unit, setUnit] = useState(item?.unit ?? "");
  const [minPrice, setMinPrice] = useState(item?.minPriceMinor != null ? fromMinor(item.minPriceMinor) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setGroup(i: number, patch: Partial<ModifierGroup>) {
    setGroups((prev) => prev.map((g, gi) => (gi === i ? { ...g, ...patch } : g)));
  }
  function setOption(gi: number, oi: number, patch: Partial<ModifierGroup["options"][number]>) {
    setGroups((prev) => prev.map((g, i) => (i === gi ? { ...g, options: g.options.map((o, j) => (j === oi ? { ...o, ...patch } : o)) } : g)));
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name,
        description: Object.values(description).some(Boolean) ? description : null,
        priceMinor: toMinor(price),
        type,
        durationMinutes: type === "service" || type === "class" ? Number(duration) || null : null,
        categoryId: categoryId || null,
        imageUrl: imageUrl.trim() || null,
        propertyId: type === "stay" ? propertyId || null : null,
        maxGuests: type === "stay" ? Math.max(1, Number(maxGuests) || 1) : null,
        units: type === "stay" ? Math.max(1, Number(units) || 1) : null,
        sortOrder: Number(sortOrder) || 0,
        isActive,
        ...(sales ? { code: code.trim() || null, unit: unit.trim() || null, minPriceMinor: minPrice.trim() ? toMinor(minPrice) : null } : {}),
        modifierGroups: groups.map((g, gi) => ({
          name: g.name,
          minSelect: g.minSelect,
          maxSelect: g.maxSelect,
          sortOrder: gi,
          options: g.options.map((o, oi) => ({ name: o.name, priceDeltaMinor: o.priceDeltaMinor, sortOrder: oi, isActive: o.isActive })),
        })),
      };
      if (item) await updateOffering(item.id, payload);
      else await createOffering(payload);
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not save"));
      setBusy(false);
    }
  }

  return (
    <Drawer title={sales ? (item ? t("Edit product") : t("New product")) : item ? t("Edit item") : t("New item")} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <label className="block text-sm font-medium">
          {t("Name")}
          <div className="mt-1">
            <TextFields value={name} onChange={setName} placeholder="Name" />
          </div>
        </label>
        <label className="block text-sm font-medium">
          {t("Description")}
          <div className="mt-1">
            <TextFields value={description} onChange={setDescription} placeholder="Description" />
          </div>
        </label>
        <div className="grid grid-cols-3 gap-3">
          {kinds.length > 1 ? (
            <label className="block text-sm font-medium">
              {t("Kind")}
              <select value={type} onChange={(e) => setType(e.target.value as Offering["type"])} className={`${inputCls} mt-1`}>
                {kinds.map((k) => (
                  <option key={k.value} value={k.value}>
                    {t(k.label)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {type === "service" || type === "class" ? (
            <label className="block text-sm font-medium">
              {t("Duration (min)")}
              <input type="number" min={5} step={5} required value={duration} onChange={(e) => setDuration(e.target.value)} className={`${inputCls} mt-1`} />
            </label>
          ) : null}
          <label className="block text-sm font-medium">
            {type === "stay" ? t("Price per night (AED)") : t("Price (AED)")}
            <input type="number" min={0} step="0.01" required value={price} onChange={(e) => setPrice(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
          {type === "stay" ? (
            <>
              <label className="block text-sm font-medium">
                {t("Resort")}
                <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)} required className={`${inputCls} mt-1`}>
                  <option value="">{t("Pick a resort")}</option>
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {label(p.name)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium">
                {t("Sleeps (guests)")}
                <input type="number" min={1} max={50} required value={maxGuests} onChange={(e) => setMaxGuests(e.target.value)} className={`${inputCls} mt-1`} />
              </label>
              <label className="block text-sm font-medium">
                {t("Units (rooms of this type)")}
                <input type="number" min={1} max={10000} required value={units} onChange={(e) => setUnits(e.target.value)} className={`${inputCls} mt-1`} />
              </label>
            </>
          ) : null}
          {sales ? (
            <>
              <label className="block text-sm font-medium">
                {t("Lowest price (AED)")}
                <input type="number" min={0} step="0.01" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className={`${inputCls} mt-1`} />
              </label>
              <label className="block text-sm font-medium">
                {t("Unit")}
                <input value={unit} maxLength={20} placeholder={t("bag, ton, pail")} onChange={(e) => setUnit(e.target.value)} className={`${inputCls} mt-1`} />
              </label>
              <label className="block text-sm font-medium">
                {t("Product code")}
                <input value={code} maxLength={40} dir="ltr" onChange={(e) => setCode(e.target.value)} className={`${inputCls} mt-1`} />
              </label>
            </>
          ) : null}
          <label className="block text-sm font-medium">
            {t("Category")}
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={`${inputCls} mt-1`}>
              <option value="">{t("No category")}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {label(c.name)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-medium">
            {t("Sort order")}
            <input type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={`${inputCls} mt-1`} />
          </label>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> {t(sales ? "On the price list: can be quoted" : "Shown to customers")}
        </label>
        {sales ? <p className="text-xs text-slate-500">{t("A quotation priced below the lowest price waits for a manager's approval.")}</p> : null}

        {sales ? null : <ImageField value={imageUrl} onChange={setImageUrl} hint="Sent to customers when they ask to see the item or the catalog, with the name and price as caption." />}

        <fieldset className={sales ? "hidden" : "space-y-3"}>
          <div className="flex items-center justify-between">
            <legend className="text-sm font-medium">{t("Modifier groups")}</legend>
            <button
              type="button"
              onClick={() => setGroups((prev) => [...prev, { name: {}, minSelect: 0, maxSelect: 1, options: [{ name: {}, priceDeltaMinor: 0, isActive: true }] }])}
              className="text-xs font-medium text-brand hover:underline"
            >
              {t("+ Add group")}
            </button>
          </div>
          {groups.length === 0 ? <p className="text-xs text-slate-500">{t("Sizes, extras, cooking preference: anything the customer picks per item.")}</p> : null}
          {groups.map((g, gi) => (
            <div key={gi} className="rounded-md border border-slate-200 p-3">
              <div className="flex items-start gap-2">
                <div className="flex-1">
                  <TextFields value={g.name} onChange={(v) => setGroup(gi, { name: v })} placeholder="Group" />
                </div>
                <button type="button" onClick={() => setGroups((prev) => prev.filter((_, i) => i !== gi))} className="px-2 py-2 text-xs text-slate-400 hover:text-red-600">
                  {t("Remove")}
                </button>
              </div>
              <div className="mt-2 flex items-center gap-3 text-xs text-slate-600">
                <label>
                  {t("Min")}{" "}
                  <input type="number" min={0} value={g.minSelect} onChange={(e) => setGroup(gi, { minSelect: Number(e.target.value) || 0 })} className="w-14 rounded border border-slate-300 px-2 py-1" />
                </label>
                <label>
                  {t("Max")}{" "}
                  <input type="number" min={1} value={g.maxSelect} onChange={(e) => setGroup(gi, { maxSelect: Math.max(1, Number(e.target.value) || 1) })} className="w-14 rounded border border-slate-300 px-2 py-1" />
                </label>
                <span className="text-slate-400">{g.minSelect > 0 ? t("required") : t("optional")}</span>
              </div>
              <div className="mt-3 space-y-2">
                {g.options.map((o, oi) => (
                  <div key={oi} className="flex items-center gap-2">
                    <div className="flex-1">
                      <TextFields value={o.name} onChange={(v) => setOption(gi, oi, { name: v })} placeholder="Option" />
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      value={fromMinor(o.priceDeltaMinor)}
                      onChange={(e) => setOption(gi, oi, { priceDeltaMinor: toMinor(e.target.value) })}
                      title={t("Price difference (AED)")}
                      className="w-20 rounded border border-slate-300 px-2 py-2 text-xs"
                    />
                    <input type="checkbox" checked={o.isActive} onChange={(e) => setOption(gi, oi, { isActive: e.target.checked })} title={t("Available")} />
                    <button
                      type="button"
                      disabled={g.options.length <= 1}
                      onClick={() => setGroup(gi, { options: g.options.filter((_, j) => j !== oi) })}
                      className="px-1 text-xs text-slate-400 hover:text-red-600 disabled:opacity-30"
                      aria-label={t("Remove option")}
                    >
                      ✕
                    </button>
                  </div>
                ))}
                <button type="button" onClick={() => setGroup(gi, { options: [...g.options, { name: {}, priceDeltaMinor: 0, isActive: true }] })} className="text-xs font-medium text-brand hover:underline">
                  {t("+ Add option")}
                </button>
              </div>
            </div>
          ))}
        </fieldset>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <button type="submit" disabled={busy} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
          {busy ? t("Saving…") : item ? t("Save changes") : t(sales ? "Add product" : "Create item")}
        </button>
      </form>
    </Drawer>
  );
}

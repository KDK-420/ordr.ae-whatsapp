"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiError, createResource, getCatalog, type LocalizedText, listResources, me, type Offering, type Resource, type ResourceInput, updateResource, WEEKDAYS, type Weekday, type WeeklyHours } from "@/lib/api";
import { localized } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { teamWords } from "@/lib/vertical";

const DAY_LABEL: Record<Weekday, string> = { mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun" };
const TYPE_LABEL: Record<string, string> = { staff: "Staff", room: "Room", asset: "Chair / asset" };
const inputCls = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand";

function summarizeHours(hours: WeeklyHours, t: (en: string) => string): string {
  const parts = WEEKDAYS.filter((d) => (hours[d] ?? []).length).map((d) => `${t(DAY_LABEL[d])} ${(hours[d] ?? []).map((r) => `${r.start}–${r.end}`).join(", ")}`);
  return parts.length ? parts.join(" · ") : t("No hours set");
}

export default function TeamPage() {
  const t = useT();
  const [resources, setResources] = useState<Resource[]>([]);
  const [services, setServices] = useState<Offering[]>([]);
  const [editing, setEditing] = useState<Resource | "new" | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [words, setWords] = useState(() => teamWords(null));
  // An events business has stations, not people: the form drops what only fits a salon chair or a coach.
  const [stations, setStations] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const [r, c] = await Promise.all([listResources(), getCatalog()]);
      setResources(r.resources);
      setServices(c.offerings.filter((o) => o.type === "service"));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the team"));
    }
  }, []);

  useEffect(() => {
    void refresh();
    me()
      .then((s) => {
        setWords(teamWords(s.tenant?.blueprintId));
        setStations(s.tenant?.blueprintId === "events");
      })
      .catch(() => undefined);
  }, [refresh]);

  async function toggle(r: Resource) {
    try {
      const updated = await updateResource(r.id, { isActive: !r.isActive });
      setResources((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) setForbidden(true);
      else setError(err instanceof Error ? err.message : t("Update failed"));
    }
  }

  return (
    <div className="max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">{t(words.title)}</h1>
          <p className="mt-2 text-sm text-slate-600">{t(words.intro)}</p>
        </div>
        <button type="button" onClick={() => setEditing("new")} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark">
          {t("Add")}
        </button>
      </div>
      {forbidden ? <p className="mt-3 text-sm text-amber-700">{t("Only owners can change the team.")}</p> : null}
      {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}

      <div className="mt-6 overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-start text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-2">{t("Name")}</th>
              {stations ? null : <th className="px-4 py-2">{t("Type")}</th>}
              <th className="px-4 py-2">{t("Hours")}</th>
              <th className="px-4 py-2">{t(stations ? "Packages" : "Services")}</th>
              <th className="px-4 py-2">{t("Active")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {resources.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  {t(words.empty)}
                </td>
              </tr>
            ) : null}
            {resources.map((r) => (
              <tr key={r.id} className={`cursor-pointer hover:bg-slate-50 ${r.isActive ? "" : "text-slate-400"}`} onClick={() => setEditing(r)}>
                <td className="px-4 py-3 font-medium">
                  {localized(r.name)}
                  {r.name.ar ? (
                    <span className="ms-2 text-xs text-slate-400" dir="rtl">
                      {r.name.ar}
                    </span>
                  ) : null}
                </td>
                {stations ? null : <td className="px-4 py-3">{t(TYPE_LABEL[r.type] ?? r.type)}</td>}
                <td className="px-4 py-3 text-xs text-slate-500">{summarizeHours(r.hours, t)}</td>
                <td className="px-4 py-3 text-xs text-slate-500">
                  {r.skills.length ? r.skills.map((id) => localized(services.find((s) => s.id === id)?.name ?? { en: id })).join(", ") : t(stations ? "All packages" : "All services")}
                </td>
                <td className="px-4 py-3" onClick={(e) => e.stopPropagation()} onKeyDown={() => undefined}>
                  <input type="checkbox" checked={r.isActive} onChange={() => void toggle(r)} aria-label={t("Active")} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing ? (
        <ResourceDrawer
          newTitle={t(words.newOne)}
          stations={stations}
          item={editing === "new" ? null : editing}
          services={services}
          onClose={() => setEditing(null)}
          onSaved={async () => {
            setEditing(null);
            await refresh();
          }}
          onForbidden={() => setForbidden(true)}
        />
      ) : null}
    </div>
  );
}

function ResourceDrawer({ item, services, newTitle, stations, onClose, onSaved, onForbidden }: { item: Resource | null; services: Offering[]; newTitle: string; stations: boolean; onClose: () => void; onSaved: () => Promise<void>; onForbidden: () => void }) {
  const t = useT();
  const [name, setName] = useState<LocalizedText>(item?.name ?? {});
  const [type, setType] = useState<Resource["type"]>(item?.type ?? (stations ? "asset" : "staff"));
  // A station goes out for whole evenings: a new day starts open from the morning until 3 AM.
  const fresh = stations ? { start: "08:00", end: "03:00" } : { start: "10:00", end: "20:00" };
  const [hours, setHours] = useState<WeeklyHours>(item?.hours ?? {});
  const [skills, setSkills] = useState<string[]>(item?.skills ?? []);
  const [sortOrder, setSortOrder] = useState(String(item?.sortOrder ?? 0));
  const [isActive, setIsActive] = useState(item?.isActive ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function setDay(day: Weekday, ranges: Array<{ start: string; end: string }> | null) {
    setHours((prev) => {
      const next = { ...prev };
      if (ranges) next[day] = ranges;
      else delete next[day];
      return next;
    });
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const payload: ResourceInput = { name, type, hours, skills, sortOrder: Number(sortOrder) || 0, isActive };
    try {
      if (item) await updateResource(item.id, payload);
      else await createResource(payload);
      await onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        onForbidden();
        onClose();
      } else setError(err instanceof Error ? err.message : t("Could not save"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/30" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()} role="presentation">
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()} onKeyDown={() => undefined} role="presentation">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{item ? t("Edit") : newTitle}</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label={t("Close")}>
            ✕
          </button>
        </div>
        <form onSubmit={submit} className="space-y-5">
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-sm font-medium">
              {t("Name (English)")}
              <input required value={name.en ?? ""} onChange={(e) => setName({ ...name, en: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
            <label className="block text-sm font-medium">
              {t("Name (Arabic)")}
              <input dir="rtl" value={name.ar ?? ""} onChange={(e) => setName({ ...name, ar: e.target.value })} className={`${inputCls} mt-1`} />
            </label>
          </div>
          <div className={`grid gap-3 ${stations ? "grid-cols-2" : "grid-cols-3"}`}>
            {stations ? null : (
              <label className="block text-sm font-medium">
                {t("Type")}
                <select value={type} onChange={(e) => setType(e.target.value as Resource["type"])} className={`${inputCls} mt-1`}>
                  <option value="staff">{t("Staff")}</option>
                  <option value="room">{t("Room")}</option>
                  <option value="asset">{t("Chair / asset")}</option>
                </select>
              </label>
            )}
            <label className="block text-sm font-medium">
              {t("Order")}
              <input type="number" min={0} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className={`${inputCls} mt-1`} />
            </label>
            <label className="flex items-end gap-2 pb-2 text-sm">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> {t("Bookable")}
            </label>
          </div>

          <fieldset>
            <legend className="text-sm font-medium">{t("Weekly hours")}</legend>
            <p className="text-xs text-slate-500">{stations ? t("Untick a day to close it. An end time earlier than the start runs past midnight.") : t("Untick a day to close it. \"Anyone available\" picks the first person in order who is free.")}</p>
            <div className="mt-2 space-y-1.5">
              {WEEKDAYS.map((d) => {
                const ranges = hours[d] ?? [];
                const open = ranges.length > 0;
                const first = ranges[0] ?? fresh;
                return (
                  <div key={d} className="flex items-center gap-2 text-sm">
                    <label className="flex w-16 items-center gap-2">
                      <input type="checkbox" checked={open} onChange={(e) => setDay(d, e.target.checked ? [fresh] : null)} />
                      {t(DAY_LABEL[d])}
                    </label>
                    <input type="time" disabled={!open} value={first.start} onChange={(e) => setDay(d, [{ ...first, start: e.target.value }])} className="rounded-md border border-slate-300 px-2 py-1 text-sm disabled:opacity-40" />
                    <span className="text-slate-400">{t("to")}</span>
                    <input type="time" disabled={!open} value={first.end} onChange={(e) => setDay(d, [{ ...first, end: e.target.value }])} className="rounded-md border border-slate-300 px-2 py-1 text-sm disabled:opacity-40" />
                  </div>
                );
              })}
            </div>
          </fieldset>

          <fieldset>
            <legend className="text-sm font-medium">{t(stations ? "Packages" : "Services")}</legend>
            <p className="text-xs text-slate-500">{t(stations ? "Leave everything unticked to send this station to any package." : "Leave everything unticked to offer every service.")}</p>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {services.map((s) => (
                <label key={s.id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={skills.includes(s.id)} onChange={(e) => setSkills((prev) => (e.target.checked ? [...prev, s.id] : prev.filter((x) => x !== s.id)))} />
                  {localized(s.name)}
                  {s.durationMinutes ? <span className="text-xs text-slate-400">{t("{n} min", { n: s.durationMinutes })}</span> : null}
                </label>
              ))}
              {services.length === 0 ? <p className="text-xs text-slate-400">{t(stations ? "No packages in the catalog yet." : "No services in the catalog yet.")}</p> : null}
            </div>
          </fieldset>

          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <button type="submit" disabled={busy} className="rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
            {busy ? t("Saving…") : t("Save")}
          </button>
        </form>
      </div>
    </div>
  );
}

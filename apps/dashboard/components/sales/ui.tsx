"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import type { Tone } from "@/lib/sales";

/** Shared pieces of the Sales Desk screens: a list on the left, the item in the middle, its details in cards on the right. */

export const field = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
export const smallField = "w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm outline-none focus:border-brand";
export const primaryBtn = "rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";
export const ghostBtn = "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:border-slate-400 disabled:opacity-50";
export const smallBtn = "rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-400 disabled:opacity-50";
export const dangerBtn = "rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:border-red-400 disabled:opacity-50";

const TONES: Record<Tone, string> = {
  slate: "bg-slate-100 text-slate-700",
  amber: "bg-amber-100 text-amber-800",
  green: "bg-emerald-100 text-emerald-800",
  red: "bg-red-100 text-red-700",
  blue: "bg-sky-100 text-sky-800",
};

export function Badge({ tone = "slate", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${TONES[tone]}`}>{children}</span>;
}

/** Soft colours for the round initial, picked from the name so the same customer always looks the same. */
const AVATARS = ["bg-emerald-100 text-emerald-800", "bg-sky-100 text-sky-800", "bg-amber-100 text-amber-800", "bg-violet-100 text-violet-800", "bg-rose-100 text-rose-800", "bg-teal-100 text-teal-800"];
export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  const letters = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";
  const tone = AVATARS[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % AVATARS.length];
  const box = size === "lg" ? "h-12 w-12 text-base" : size === "sm" ? "h-7 w-7 text-[10px]" : "h-9 w-9 text-xs";
  return <span aria-hidden="true" className={`grid shrink-0 place-items-center rounded-full font-bold ${box} ${tone}`}>{letters}</span>;
}

/** The frame of a desk screen: fills the window below the page title, panes scroll on their own. */
export function Desk({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 overflow-hidden border-slate-200 bg-white md:rounded-xl md:border md:shadow-sm">{children}</div>;
}

/** The list on the left. On phones it is the whole screen until a row is opened. */
export function ListPane({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  return <section className={`${hidden ? "hidden md:flex" : "flex"} min-h-0 w-full shrink-0 flex-col border-slate-200 md:w-80 md:border-e 2xl:w-96`}>{children}</section>;
}

export function PaneHeader({ title, count, actions }: { title: string; count?: number; actions?: ReactNode }) {
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
      <h1 className="flex min-w-0 items-center gap-2 text-base font-semibold">
        <span className="truncate">{title}</span>
        {count !== undefined && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">{count}</span>}
      </h1>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </div>
  );
}

/** Saved views across the top of a list: "All open", "Assigned to me", "Due today". */
export function Views<V extends string>({ views, value, onChange }: { views: Array<{ id: V; label: string; count?: number }>; value: V; onChange: (v: V) => void }) {
  const t = useT();
  return (
    <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-slate-200 px-3 py-2" role="tablist">
      {views.map((v) => (
        <button key={v.id} type="button" role="tab" aria-selected={value === v.id} onClick={() => onChange(v.id)} className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium transition ${value === v.id ? "bg-brand/10 text-brand" : "text-slate-600 hover:bg-slate-100"}`}>
          {t(v.label)}
          {v.count !== undefined && v.count > 0 && <span className={`rounded-full px-1.5 text-[10px] font-bold ${value === v.id ? "bg-brand text-white" : "bg-slate-200 text-slate-700"}`}>{v.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Search({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="shrink-0 border-b border-slate-200 px-3 py-2">
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm outline-none focus:border-brand focus:bg-white" />
    </div>
  );
}

/** One row of a list: the initial, a name, a line under it, and what stands out on the right. */
export function Row({ active, onClick, name, title, line, right, badge }: { active: boolean; onClick: () => void; name: string; title: ReactNode; line?: ReactNode; right?: ReactNode; badge?: ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} aria-current={active ? "true" : undefined} className={`flex w-full items-start gap-3 border-b border-slate-100 px-4 py-3 text-start transition ${active ? "bg-brand/5" : "hover:bg-slate-50"}`}>
        <Avatar name={name} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-semibold text-slate-900">{title}</span>
            <span className="shrink-0 text-[11px] text-slate-500">{right}</span>
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2">
            <span className="truncate text-xs text-slate-600">{line}</span>
            {badge}
          </span>
        </span>
      </button>
    </li>
  );
}

/** A card in the details panel that opens and closes, like a drawer of facts. */
export function Card({ title, children, defaultOpen = true, action }: { title: string; children: ReactNode; defaultOpen?: boolean; action?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-slate-200">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-start text-sm font-semibold text-slate-900">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 text-slate-400 transition ${open ? "rotate-90" : "rtl:-scale-x-100"}`}>
            <path d="m9 6 6 6-6 6" />
          </svg>
          <span className="truncate">{title}</span>
        </button>
        {action}
      </div>
      {open && <div className="px-4 pb-4">{children}</div>}
    </section>
  );
}

/** A fact in a card: the name of it above, the value under. */
export function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-sm text-slate-900 [unicode-bidi:plaintext]">{children || <span className="text-slate-400">-</span>}</dd>
    </div>
  );
}

export function Empty({ title, body, action }: { title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="grid flex-1 place-items-center p-8 text-center">
      <div className="max-w-sm">
        <p className="text-sm font-semibold text-slate-900">{title}</p>
        {body && <p className="mt-1 text-sm text-slate-600">{body}</p>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="shrink-0 border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700">{children}</p> : null;
}

/** A window over the page for a form. Closes on the backdrop or the cross. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const t = useT();
  // Escape closes it. A click outside does not: a half-typed customer or quotation should not vanish on a stray click.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-slate-950/40 md:place-items-center">
      <div role="dialog" aria-modal="true" aria-label={title} className={`flex max-h-[92dvh] w-full flex-col rounded-t-2xl bg-white shadow-2xl md:rounded-2xl ${wide ? "md:max-w-3xl" : "md:max-w-lg"}`}>
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 px-5 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("Close")} className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">✕</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function Label({ text, children, hint }: { text: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-slate-700">{text}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

/** The four figures across the top of the desk. */
export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "amber" | "green" }) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <p className="truncate text-xs font-medium text-slate-500">{label}</p>
      <p className={`mt-1 truncate text-xl font-bold ${tone === "amber" ? "text-amber-700" : tone === "green" ? "text-emerald-700" : "text-slate-900"}`}>{value}</p>
      {sub && <p className="mt-0.5 truncate text-xs text-slate-500">{sub}</p>}
    </div>
  );
}

const KIND_ICON: Record<string, string> = {
  note: "M4 4h16v12H8l-4 4z",
  call: "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z",
  visit: "M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zM12 7.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z",
  capture: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM19 8v6M22 11h-6",
  stage: "M5 12h14M13 6l6 6-6 6",
  follow_up: "M12 6v6l4 2M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20z",
  quotation: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  approval: "M9 12l2 2 4-4M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20z",
  import: "M12 3v12M7 10l5 5 5-5M5 21h14",
  system: "M12 8v4M12 16h.01M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20z",
};

/** One line of a customer's history: what happened, who did it, when. */
export function TimelineItem({ kind, text, who, when }: { kind: string; text: string; who: string; when: string }) {
  const person = kind === "note" || kind === "call" || kind === "visit";
  return (
    <li className="flex gap-3">
      <span className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${person ? "bg-brand/10 text-brand" : "bg-slate-100 text-slate-500"}`}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={KIND_ICON[kind] ?? KIND_ICON.system} />
        </svg>
      </span>
      <div className={`min-w-0 flex-1 ${person ? "rounded-xl rounded-ss-sm border border-slate-200 bg-slate-50 px-3 py-2" : "py-1"}`}>
        <p className={`whitespace-pre-wrap break-words text-sm [unicode-bidi:plaintext] ${person ? "text-slate-900" : "text-slate-600"}`}>{text}</p>
        <p className="mt-0.5 text-[11px] text-slate-500">
          <bdi>{who}</bdi> · {when}
        </p>
      </div>
    </li>
  );
}

/**
 * The page address's query (?id=...&view=...), read after the page is on screen and kept in step
 * when it changes, so a link can open one customer or one quotation directly. `set` rewrites the
 * address without leaving the page; null removes a key.
 */
export function useQuery(): { ready: boolean; get: (name: string) => string | null; set: (patch: Record<string, string | null>) => void } {
  const [search, setSearch] = useState<string | null>(null);
  useEffect(() => {
    const read = () => setSearch(window.location.search);
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const get = useCallback((name: string) => (search === null ? null : new URLSearchParams(search).get(name)), [search]);
  const set = useCallback((patch: Record<string, string | null>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(patch)) v === null ? params.delete(k) : params.set(k, v);
    const next = params.toString() ? `?${params.toString()}` : "";
    window.history.replaceState(null, "", `${window.location.pathname}${next}`);
    setSearch(next);
  }, []);
  return { ready: search !== null, get, set };
}

/** Phones show the list or one item, not both. */
export const isNarrow = (): boolean => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

/** The middle pane: the item that is open. On phones it takes the whole screen, with a way back to the list. */
export function MainPane({ hidden, children }: { hidden: boolean; children: ReactNode }) {
  return <section className={`${hidden ? "hidden md:flex" : "flex"} min-h-0 min-w-0 flex-1 flex-col`}>{children}</section>;
}

/** The details panel on the right, in cards. Under the middle pane on narrower screens. */
export function SidePane({ children }: { children: ReactNode }) {
  return <aside className="hidden min-h-0 w-80 shrink-0 overflow-y-auto border-s border-slate-200 bg-white min-[1400px]:block">{children}</aside>;
}

export function BackToList({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button type="button" onClick={onClick} aria-label={t("Back to the list")} className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 md:hidden">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rtl:-scale-x-100">
        <path d="m15 6-6 6 6 6" />
      </svg>
    </button>
  );
}

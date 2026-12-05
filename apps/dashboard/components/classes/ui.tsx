"use client";

import { type ReactNode, useEffect } from "react";
import { useT } from "@/lib/i18n";

export const inputCls = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none";
export const primaryBtn = "rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50";
export const quietBtn = "rounded-md border border-slate-300 px-3 py-2 text-sm hover:border-slate-400 disabled:opacity-50";
export const dangerBtn = "rounded-md border border-red-200 px-3 py-2 text-sm text-red-700 hover:border-red-300 hover:bg-red-50 disabled:opacity-50";

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block text-sm font-medium ${className}`}>
      {label}
      <div className="mt-1 font-normal">{children}</div>
      {hint ? <span className="mt-1 block text-xs font-normal text-slate-500">{hint}</span> : null}
    </label>
  );
}

/** A panel that slides in from the right on wide screens and fills a phone. Escape or the backdrop closes it. */
export function Drawer({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  const t = useT();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label={t("Close")} onClick={onClose} className="absolute inset-0 bg-slate-900/30" />
      <div className="relative flex h-full w-full max-w-lg flex-col bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="rounded-md border border-slate-300 px-2.5 py-1 text-sm hover:border-slate-400">
            {t("Close")}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-sm text-slate-500">{children}</p>;
}

export const errorText = (err: unknown, fallback: string): string => (err instanceof Error && err.message ? err.message : fallback);

/** "12.50" for 1250. */
export const fromMinor = (minor: number): string => (minor / 100).toFixed(2).replace(/\.00$/, "");
export const toMinor = (text: string): number => Math.max(0, Math.round((Number(text) || 0) * 100));

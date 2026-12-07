import type { ReactNode } from "react";
import { formatLocale } from "@/lib/format";
import type { useT } from "@/lib/i18n";

export type T = ReturnType<typeof useT>;

export const dayText = (date: string): string => new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`));

function change(now: number, before: number): number | null {
  if (before <= 0) return null;
  return Math.round(((now - before) / before) * 100);
}

/** One headline figure. With `before` it also says how it moved against the period before. */
export function Tile({ label, value, now, before, upIsGood = true, hint, t }: { label: string; value: string; now?: number; before?: number; upIsGood?: boolean; hint?: string; t: T }) {
  const pct = now === undefined || before === undefined ? null : change(now, before);
  const good = pct !== null && pct !== 0 ? pct > 0 === upIsGood : null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">
        <span dir="ltr">{value}</span>
      </div>
      <div className="mt-1 text-xs text-slate-500">
        {pct === null ? (
          (hint ?? (before === undefined ? "" : t("Nothing to compare with in the period before")))
        ) : (
          <>
            <span className={good === null ? "" : good ? "font-medium text-green-700" : "font-medium text-red-700"}>
              {pct > 0 ? "▲" : pct < 0 ? "▼" : ""} {Math.abs(pct)}%
            </span>{" "}
            {t("against the period before")}
          </>
        )}
      </div>
    </div>
  );
}

export function Card({ title, note, children, className = "" }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-slate-200 bg-white p-4 ${className}`}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {note ? <p className="mt-0.5 text-xs text-slate-500">{note}</p> : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

export function Line({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 py-1 text-sm ${strong ? "border-t border-slate-200 pt-2 font-semibold" : ""}`}>
      <dt className={strong ? "" : "text-slate-600"}>{k}</dt>
      <dd dir="ltr" className="tabular-nums">
        {v}
      </dd>
    </div>
  );
}

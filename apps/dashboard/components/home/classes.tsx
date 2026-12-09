"use client";

import Link from "next/link";
import { dayOf, localized, timeOf, when } from "@/lib/format";
import type { Home } from "@/lib/home";
import { Card, type T } from "../financials/parts";

/** What is on over the next week, soonest first, a block per day. */
export function Upcoming({ home, t }: { home: Home; t: T }) {
  const tz = home.timezone;
  const days: Array<{ date: string; label: string; items: Home["classes"]["sessions"] }> = [];
  for (const s of home.classes.sessions) {
    const last = days[days.length - 1];
    if (last && last.date === s.date) last.items.push(s);
    else days.push({ date: s.date, label: s.date === home.today ? t("Today") : dayOf(s.startAt, tz), items: [s] });
  }
  return (
    <Card className="lg:col-span-2" title={t("Classes in the next 7 days")} note={home.classes.sessions.length ? undefined : t("No classes are scheduled this week.")}>
      {days.length === 0 ? (
        <Link href="/classes" className="text-sm text-slate-600 underline hover:text-slate-900">
          {t("Open Classes")}
        </Link>
      ) : (
        <div className="space-y-4">
          {days.map((d) => (
            <div key={d.date}>
              <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <bdi>{d.label}</bdi>
              </h3>
              <ul className="divide-y divide-slate-100">
                {d.items.map((s) => {
                  const full = s.seatsLeft <= 0;
                  return (
                    <li key={s.key}>
                      <Link href={`/classes?session=${encodeURIComponent(s.key)}`} className="flex items-center gap-3 py-2 text-sm hover:bg-slate-50">
                        <span dir="ltr" className="w-24 shrink-0 tabular-nums text-slate-500">
                          {timeOf(s.startAt, tz)} – {timeOf(s.endAt, tz)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <bdi className="block truncate font-medium">{localized(s.program.name)}</bdi>
                          {s.coach ? (
                            <bdi className="block truncate text-xs text-slate-500">{localized(s.coach.name)}</bdi>
                          ) : null}
                        </span>
                        {s.waitlisted > 0 ? <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">{t("{n} waiting", { n: s.waitlisted })}</span> : null}
                        {full ? <span className="shrink-0 rounded bg-slate-200 px-1.5 py-0.5 text-xs text-slate-700">{t("Full")}</span> : null}
                        <span className="shrink-0 tabular-nums text-slate-600">{t("{booked} of {capacity}", { booked: s.booked, capacity: s.capacity })}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/** Trial and private lessons coming up (they are appointments, so they are not in the timetable). */
export function Lessons({ home, t }: { home: Home; t: T }) {
  return (
    <Card title={t("Lessons in the next 7 days")} note={t("Trials and private lessons")}>
      {home.lessons.length === 0 ? (
        <p className="text-sm text-slate-500">{t("No lessons booked.")}</p>
      ) : (
        <ul className="divide-y divide-slate-100 text-sm">
          {home.lessons.map((l) => (
            <li key={l.id} className="py-2">
              <Link href="/calendar" className="block hover:bg-slate-50">
                <bdi className="block truncate font-medium">{l.title}</bdi>
                <span className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span>
                    <bdi>{when(l.scheduledAt, home.timezone)}</bdi>
                    {l.customerName ? (
                      <>
                        {" · "}
                        <bdi>{l.customerName}</bdi>
                      </>
                    ) : null}
                  </span>
                  {l.status === "requested" ? <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">{t("To confirm")}</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { getRoster, type RosterEvent, type RosterView, roleLabel } from "@/lib/events";
import { dayOf, timeOf } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { session } from "@/lib/session";

const POLL_MS = 60_000;

/**
 * What a team member sees after signing in: the events they are on, today's first, with when to
 * report, where, and who else is working. No prices and nothing about the customer.
 */
export function Roster() {
  const t = useT();
  const [view, setView] = useState<RosterView | null>(null);
  const [tz, setTz] = useState("Asia/Dubai");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setView(await getRoster());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load your roster"));
    }
  }, [t]);

  useEffect(() => {
    void load();
    session()
      .then((s) => s.tenant?.timezone && setTz(s.tenant.timezone))
      .catch(() => undefined);
    const id = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(id);
  }, [load]);

  const todayKey = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const days: Array<{ date: string; events: RosterEvent[] }> = [];
  for (const e of view?.events ?? []) {
    const last = days[days.length - 1];
    if (last && last.date === e.date) last.events.push(e);
    else days.push({ date: e.date, events: [e] });
  }

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-xl font-semibold">{t("My roster")}</h1>
      {view?.person ? (
        <p className="mt-1 text-sm text-slate-600">
          <bdi>{view.person.name}</bdi> · {view.person.roles.map((r) => t(roleLabel(r))).join(", ")}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {view && !view.person ? <p className="mt-6 text-sm text-slate-500">{t("This login is not linked to a team member yet. Ask the office.")}</p> : null}
      {view?.person && view.events.length === 0 ? <p className="mt-6 text-sm text-slate-500">{t("You are not on any event yet. When the office puts you on one you get a WhatsApp message and it shows here.")}</p> : null}

      <div className="mt-5 space-y-6">
        {days.map((d) => (
          <section key={d.date} aria-label={d.date}>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              {d.date === todayKey ? t("Today") : <bdi>{dayOf(`${d.date}T12:00:00Z`, "UTC")}</bdi>}
            </h2>
            <ul className="mt-2 space-y-3">
              {d.events.map((e) => (
                <li key={e.assignmentId} className="rounded-lg border border-slate-200 bg-white p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">
                      <bdi>{e.title}</bdi>
                    </span>
                    <span className="text-xs text-slate-500">{t("Event #{n}", { n: e.number })}</span>
                  </div>
                  <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                    <dt className="text-slate-500">{t("Your role")}</dt>
                    <dd>{t(roleLabel(e.role))}</dd>
                    <dt className="text-slate-500">{t("Report at")}</dt>
                    <dd dir="ltr" className="text-start tabular-nums">
                      {timeOf(e.reportAt, tz)}
                    </dd>
                    <dt className="text-slate-500">{t("Service")}</dt>
                    <dd dir="ltr" className="text-start tabular-nums">
                      {timeOf(e.serviceAt, tz)} – {timeOf(e.serviceEnd, tz)}
                    </dd>
                    <dt className="text-slate-500">{t("Place")}</dt>
                    <dd>
                      <bdi>{[e.venue, e.emirate].filter(Boolean).join(", ")}</bdi>
                    </dd>
                    {e.guests ? (
                      <>
                        <dt className="text-slate-500">{t("Guests")}</dt>
                        <dd>{e.guests}</dd>
                      </>
                    ) : null}
                    <dt className="text-slate-500">{t("With you")}</dt>
                    <dd>{e.team.length ? e.team.map((m) => `${m.name} (${t(roleLabel(m.role))})`).join(", ") : t("Nobody else yet")}</dd>
                  </dl>
                  {e.status === "requested" ? <p className="mt-2 text-xs text-amber-700">{t("Not confirmed yet. The office will tell you if it changes.")}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import { me } from "@/lib/api";
import { getTimetable, type Timetable } from "@/lib/classes";
import { useT } from "@/lib/i18n";
import { People } from "./people";
import { Plans } from "./plans";
import { TimetableEditor } from "./timetable";
import { Week } from "./week";

const TABS = [
  { id: "week", label: "This week" },
  { id: "timetable", label: "Timetable" },
  { id: "people", label: "Participants" },
  { id: "plans", label: "Passes and rules" },
] as const;
type TabId = (typeof TABS)[number]["id"];

/** Group classes for staff: who is in which session, the weekly timetable, participants and their passes. */
export function Classes() {
  const t = useT();
  const [tab, setTab] = useState<TabId>("week");
  const [timetable, setTimetable] = useState<Timetable | null>(null);
  const [owner, setOwner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setTimetable(await getTimetable());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load the classes"));
    }
  }, []);

  useEffect(() => {
    void reload();
    me()
      .then((s) => setOwner(s.user.role === "owner"))
      .catch(() => undefined);
  }, [reload]);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h1 className="text-xl font-semibold">{t("Classes")}</h1>
          {timetable ? <span className="text-sm text-slate-500">{timetable.timezone}</span> : null}
        </div>
        <div role="tablist" aria-label={t("Classes")} className="flex max-w-full gap-1 overflow-x-auto rounded-lg border border-slate-200 bg-white p-1 text-sm">
          {TABS.map((tb) => (
            <button
              key={tb.id}
              type="button"
              role="tab"
              aria-selected={tab === tb.id}
              onClick={() => setTab(tb.id)}
              className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 ${tab === tb.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              {t(tb.label)}
            </button>
          ))}
        </div>
      </div>
      {error ? <p className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p> : null}
      {!timetable ? (
        error ? null : (
          <p className="text-sm text-slate-500">{t("Loading…")}</p>
        )
      ) : tab === "week" ? (
        <Week timetable={timetable} />
      ) : tab === "timetable" ? (
        <TimetableEditor timetable={timetable} owner={owner} onChanged={reload} />
      ) : tab === "people" ? (
        <People timetable={timetable} owner={owner} />
      ) : (
        <Plans timetable={timetable} owner={owner} onChanged={reload} />
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getHome, type Home as HomeData, type HomePeriod } from "@/lib/home";
import { useT } from "@/lib/i18n";
import { Tile } from "../financials/parts";
import { errorText } from "../classes/ui";
import { Attention } from "./attention";
import { Lessons, Upcoming } from "./classes";
import { MoneyBlock } from "./money";

const POLL_MS = 60_000;

/** The academy owner's first screen: what came in and went out, what is on, and what needs a person. */
export function Home() {
  const t = useT();
  const [period, setPeriod] = useState<HomePeriod>("month");
  const [home, setHome] = useState<HomeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Answers can arrive out of order when the period is switched quickly: only the latest is shown.
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    setBusy(true);
    try {
      const loaded = await getHome(period);
      if (mine !== latest.current) return;
      setHome(loaded);
      setError(null);
    } catch (err) {
      if (mine === latest.current) setError(errorText(err, t("Could not load the home page")));
    } finally {
      if (mine === latest.current) setBusy(false);
    }
  }, [period]);

  useEffect(() => {
    void refresh();
    const id = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">{t("Home")}</h1>
      {error ? (
        <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      {!home ? (
        error ? null : <p className="text-sm text-slate-500">{t("Loading…")}</p>
      ) : (
        <>
          {home.money ? <MoneyBlock home={home} money={home.money} period={period} onPeriod={setPeriod} busy={busy} t={t} /> : null}

          <section aria-label={t("What is on")} className="space-y-3">
            <h2 className="text-base font-semibold">{t("What is on")}</h2>
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <Tile t={t} label={t("Came to class")} value={String(home.week.attended)} hint={t("This week")} />
              <Tile t={t} label={t("Did not come")} value={String(home.week.noShows)} hint={t("This week")} />
              <Tile t={t} label={t("Active passes")} value={String(home.week.activePasses)} />
              <Tile t={t} label={t("Lessons ahead")} value={String(home.week.lessonsAhead)} hint={t("Next 7 days")} />
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              <Upcoming home={home} t={t} />
              <div className="space-y-4">
                <Attention home={home} t={t} />
                <Lessons home={home} t={t} />
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

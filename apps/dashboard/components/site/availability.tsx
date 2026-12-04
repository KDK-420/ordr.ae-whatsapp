"use client";

import { useEffect, useState } from "react";

interface ClassSession {
  id: string;
  name: string;
  date: string;
  time: string;
  startAt: string;
  coach?: string;
  price: string;
  seatsLeft: number;
  status: "available" | "full";
  waitlist: boolean;
  minAge?: number;
  maxAge?: number;
  level?: string;
  bookUrl?: string;
}
interface Service {
  id: string;
  name: string;
  durationMinutes?: number;
  price: string;
  days: Array<{ date: string; slots: Array<{ time: string; startAt: string }> }>;
}
interface Availability {
  timezone: string;
  whatsapp?: string;
  classes: ClassSession[];
  services: Service[];
}

const WORDS = {
  title: { en: "Available this week", ar: "المتاح هذا الأسبوع" },
  classes: { en: "Group classes", ar: "الحصص الجماعية" },
  times: { en: "Next free times", ar: "أقرب الأوقات المتاحة" },
  left: { en: (n: number) => (n === 1 ? "1 place left" : `${n} places left`), ar: (n: number) => (n === 1 ? "مكان واحد متاح" : `${n} أماكن متاحة`) },
  full: { en: "Full", ar: "مكتملة" },
  waitlist: { en: "Full · waiting list open", ar: "مكتملة · قائمة الانتظار مفتوحة" },
  book: { en: "Book", ar: "احجز" },
  join: { en: "Join list", ar: "انضم للقائمة" },
  ages: { en: "ages", ar: "الأعمار" },
  ask: { en: (what: string, when: string) => `Hi, I would like to book ${what} on ${when}.`, ar: (what: string, when: string) => `مرحباً، أود حجز ${what} يوم ${when}.` },
  min: { en: "min", ar: "دقيقة" },
};

/**
 * Live availability on a business's public page: the week's class sessions with places left and
 * the next free appointment times. It reads the same public endpoint any other website can use,
 * and shows nothing at all when there is nothing to book or the answer does not arrive.
 */
export function AvailabilitySection({ slug, language, chatHref }: { slug: string; language: string; chatHref: string }) {
  const [data, setData] = useState<Availability | null>(null);
  const lang = language === "ar" ? "ar" : "en";

  useEffect(() => {
    let live = true;
    fetch(`/v1/sites/${encodeURIComponent(slug)}/availability?days=7&lang=${lang}`)
      .then((r) => (r.ok ? (r.json() as Promise<Availability>) : null))
      .then((d) => live && setData(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [slug, lang]);

  if (!data) return null;
  const locale = lang === "ar" ? "ar-AE-u-nu-latn" : "en-GB";
  const dayOf = (iso: string) => new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short", timeZone: data.timezone }).format(new Date(iso));
  const link = (text: string) => (data.whatsapp ? `https://wa.me/${data.whatsapp}?text=${encodeURIComponent(text)}` : chatHref);
  const external = data.whatsapp ? { target: "_blank", rel: "noreferrer" } : {};
  const byDay = new Map<string, ClassSession[]>();
  for (const c of data.classes) byDay.set(c.date, [...(byDay.get(c.date) ?? []), c]);
  // For each service, its first day with a free time: enough to answer "when can I come?".
  const next = data.services.map((s) => ({ service: s, day: s.days.find((d) => d.slots.length > 0) })).filter((x): x is { service: Service; day: Service["days"][number] } => !!x.day);
  if (byDay.size === 0 && next.length === 0) return null;
  const ages = (c: ClassSession) => (c.minAge !== undefined && c.maxAge !== undefined ? `${WORDS.ages[lang]} ${c.minAge}-${c.maxAge}` : c.minAge !== undefined ? `${WORDS.ages[lang]} ${c.minAge}+` : "");

  return (
    <section aria-live="polite">
      <h2 className="mb-5 text-2xl font-semibold tracking-tight">{WORDS.title[lang]}</h2>
      {byDay.size > 0 ? (
        <div>
          {next.length > 0 ? <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">{WORDS.classes[lang]}</h3> : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[...byDay.entries()].map(([date, sessions]) => (
              <div key={date} className="rounded-2xl border border-slate-200 p-4">
                <p className="text-sm font-semibold">{dayOf(sessions[0]!.startAt)}</p>
                <ul className="mt-3 space-y-3">
                  {sessions.map((c) => (
                    <li key={c.id} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          <span className="tabular-nums" dir="ltr">
                            {c.time}
                          </span>{" "}
                          {c.name}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500">{[c.coach, ages(c), c.price].filter(Boolean).join(" · ")}</p>
                        <p className={`mt-0.5 text-xs font-medium ${c.status === "full" ? "text-amber-700" : "text-emerald-700"}`}>{c.status === "full" ? (c.waitlist ? WORDS.waitlist[lang] : WORDS.full[lang]) : WORDS.left[lang](c.seatsLeft)}</p>
                      </div>
                      {c.status === "available" || c.waitlist ? (
                        <a href={c.bookUrl ?? chatHref} {...external} className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white">
                          {c.status === "full" ? WORDS.join[lang] : WORDS.book[lang]}
                        </a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      ) : null}
      {next.length > 0 ? (
        <div className={byDay.size > 0 ? "mt-8" : ""}>
          <h3 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[var(--accent)]">{WORDS.times[lang]}</h3>
          <ul className="space-y-4">
            {next.map(({ service, day }) => (
              <li key={service.id} className="rounded-2xl border border-slate-200 p-4">
                <p className="text-sm font-medium">
                  {service.name}
                  <span className="font-normal text-slate-500">
                    {" "}
                    · {[service.durationMinutes ? `${service.durationMinutes} ${WORDS.min[lang]}` : "", service.price].filter(Boolean).join(" · ")}
                  </span>
                </p>
                <p className="mt-1 text-xs text-slate-500">{dayOf(day.slots[0]!.startAt)}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {day.slots.slice(0, 8).map((s) => (
                    <a key={s.startAt} href={link(WORDS.ask[lang](service.name, `${dayOf(s.startAt)}, ${s.time}`))} {...external} dir="ltr" className="rounded-full border border-[var(--accent)] px-3 py-1 text-xs font-semibold tabular-nums text-[var(--accent)] hover:bg-[var(--soft)]">
                      {s.time}
                    </a>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

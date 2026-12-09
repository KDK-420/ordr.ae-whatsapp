"use client";

import Link from "next/link";
import { money, when } from "@/lib/format";
import type { Home } from "@/lib/home";
import { Card, dayText, type T } from "../financials/parts";

interface Item {
  key: string;
  tone: "red" | "amber";
  text: React.ReactNode;
  href: string;
}

/** The things that need a person today, most urgent first. Empty means all is well. */
export function Attention({ home, t }: { home: Home; t: T }) {
  const items: Item[] = [];
  if (home.chatsWaiting > 0) {
    items.push({ key: "chats", tone: "red", href: "/inbox", text: t(home.chatsWaiting === 1 ? "1 chat is waiting for a person" : "{n} chats are waiting for a person", { n: home.chatsWaiting }) });
  }
  for (const p of home.passes) {
    const who = (
      <bdi className="font-medium">{p.participantName || p.customerName || p.name}</bdi>
    );
    const text =
      p.reason === "used_up" ? (
        <>
          {who} {t("has used every session on the pass")}
        </>
      ) : p.reason === "last_session" ? (
        <>
          {who} {t("has one session left")}
        </>
      ) : (
        <>
          {who} {t("pass ends in {n} days", { n: p.daysLeft })} (<bdi>{dayText(p.validUntil.slice(0, 10))}</bdi>)
        </>
      );
    items.push({ key: `pass-${p.id}`, tone: p.reason === "ends_soon" ? "amber" : "red", href: "/classes", text });
  }
  for (const w of home.classes.waiting) {
    items.push({ key: `wait-${w.key}`, tone: "amber", href: `/classes?session=${encodeURIComponent(w.key)}`, text: <>{t("{n} waiting for a seat", { n: w.waiting })} · <bdi>{when(w.startAt, home.timezone)}</bdi>{w.seatsLeft > 0 ? ` · ${t("{n} seats free", { n: w.seatsLeft })}` : ""}</> });
  }
  for (const l of home.lessons.filter((x) => x.status === "requested")) {
    items.push({ key: `lesson-${l.id}`, tone: "amber", href: "/calendar", text: <>{t("To confirm")}: <bdi>{l.title}</bdi> · <bdi>{when(l.scheduledAt, home.timezone)}</bdi></> });
  }
  if (home.money && home.money.owed.count > 0) {
    items.push({ key: "owed", tone: "amber", href: "/financials", text: <>{t("Still owed")}: <span dir="ltr">{money(home.money.owed.totalMinor, home.currency)}</span></> });
  }

  return (
    <Card title={t("Needs attention")} note={items.length ? undefined : t("Nothing needs you right now.")}>
      {items.length === 0 ? null : (
        <ul className="space-y-1.5 text-sm">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="flex items-start gap-2 rounded px-1 py-1 hover:bg-slate-50">
                <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.tone === "red" ? "bg-red-500" : "bg-amber-500"}`} />
                <span className="min-w-0">{i.text}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

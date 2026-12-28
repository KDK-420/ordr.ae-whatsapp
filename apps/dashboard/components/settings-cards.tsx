"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PushToggle } from "@/components/push-toggle";
import { me, type Me } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { teamWords } from "@/lib/vertical";

/** `module` shows a card only to businesses whose type has that part of the dashboard; `notFor` hides it from those that have any of those parts. */
export function settingsSections(tenant: Me["tenant"]): Array<{ href: string; title: string; body: string; module?: string; suite?: string; notFor?: string[] }> {
  const team = teamWords(tenant?.blueprintId);
  return [
    { href: "/settings/conversation", title: "Conversation", body: "Natural chat with Claude or guided menus, and the facts the bot may share with customers.", notFor: ["sales", "orderdesk"] },
    { href: "/settings/branding", title: "Branding", body: "Upload your logo, or show your business name as text. It appears in this dashboard, on your store and on the staff sign-in page." },
    { href: "/settings/website", title: "Website", body: "Your public page: publish it, set the headline, the description and the main photo.", notFor: ["sales", "orderdesk"] },
    { href: "/settings/tables", title: "Table QR codes", body: "Print a code for each table. Guests scan it, order from the menu, and the order comes to their table.", suite: "storefront" },
    { href: "/settings/templates", title: "WhatsApp templates", body: "Approved templates let the bot update customers after their 24 hour window closes.", notFor: ["orderdesk"] },
    { href: "/settings/team", title: team.title, body: team.card, module: "resources" },
    { href: "/settings/events", title: "Event rules", body: "The advance payment, setup and pack-up time, how long an invitation waits, and how many people each package needs.", module: "staffing" },
    { href: "/team", title: "Event team", body: "The people who work your events: their roles, WhatsApp numbers and days off. They are invited to events on WhatsApp.", module: "staffing" },
    { href: "/classes", title: "Classes", body: "The weekly timetable, who is in each session, participants, passes and the booking rules.", module: "classes" },
    { href: "/properties", title: "Resorts", body: "The properties you run from this number: address, check-in times, amenities and photos. Room types live in the catalog.", module: "properties" },
    { href: "/settings/sales", title: "Sales rules", body: "When a quotation needs a manager's approval, who a customer belongs to, the pipeline stages, quotation terms and reminder times.", module: "sales" },
    { href: "/sales/team", title: "Sales team", body: "Your agents, managers and coordinators: their WhatsApp numbers, roles, discount limits and dashboard logins.", module: "sales" },
    { href: "/settings/summary", title: "Daily summary", body: "The day's sales, money collected and what is still unpaid, sent to you on WhatsApp once a day.", notFor: ["sales", "orderdesk"] },
    { href: "/settings/staff", title: "Staff", body: "Who can sign in to this dashboard. Owners can add staff and reset passwords." },
    { href: "/settings/password", title: "Your password", body: "Change the password you sign in with." },
  ];
}

/** The Settings front page. Cards follow the kind of business, so a coffee shop is not offered resorts. */
export function SettingsCards() {
  const t = useT();
  const [session, setSession] = useState<Me | null>(null);
  useEffect(() => {
    me()
      .then(setSession)
      .catch(() => undefined);
  }, []);
  const modules = session?.tenant?.modules ?? [];
  // Until we know the business type, show only what every business has; nothing then disappears under the pointer.
  const shown = settingsSections(session?.tenant ?? null).filter((s) => (!s.module || modules.includes(s.module)) && !s.notFor?.some((m) => modules.includes(m)) && (!s.suite || (session?.tenant?.suite ?? []).includes(s.suite)));
  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">{t("Settings")}</h1>
      <div className="mb-4 max-w-2xl">
        <PushToggle />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {shown.map((s) => (
          <Link key={s.href} href={s.href} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm transition hover:border-slate-300">
            <h2 className="font-semibold">{t(s.title)}</h2>
            <p className="mt-2 text-sm text-slate-600">{t(s.body)}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}

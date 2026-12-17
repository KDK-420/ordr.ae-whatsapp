"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { listConversations, logout, me, type Me } from "@/lib/api";
import { tenantLogo } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";
import { orderWords } from "@/lib/vertical";

/** How often the nav re-counts threads waiting for a person. */
const HUMAN_COUNT_POLL_MS = 15000;

/** `module` hides the entry unless the tenant's blueprint lists that dashboard module; `admin` shows it to platform admins only; `owner` to the business's owners. */
const NAV: Array<{ href: string; label: string; module?: string; admin?: boolean; suite?: boolean; owner?: boolean; crew?: boolean; shop?: boolean }> = [
  { href: "/roster", label: "My roster", crew: true },
  { href: "/r", label: "Apps", suite: true },
  { href: "/home", label: "Home", module: "classes" },
  { href: "/orders", label: "Orders" },
  { href: "/shop-orders", label: "Shop orders", shop: true },
  { href: "/calendar", label: "Calendar", module: "calendar" },
  { href: "/classes", label: "Classes", module: "classes" },
  { href: "/team", label: "Team", module: "staffing" },
  { href: "/properties", label: "Resorts", module: "properties" },
  { href: "/inbox", label: "Inbox" },
  { href: "/catalog", label: "Catalog" },
  { href: "/financials", label: "Financials", owner: true },
  { href: "/settings", label: "Settings" },
  { href: "/demo", label: "Demo" },
  { href: "/admin", label: "Admin", admin: true },
];

/** Pages that size themselves to the screen (a chat app), instead of scrolling as a document. */
const FILL_PAGES = ["/inbox"];

/** App chrome: navigation, tenant name, signed-in user, sign out. */
export function Shell({ children }: { children: ReactNode }) {
  const { lang, setLang, theme, setTheme, t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<Me | null>(null);
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    me()
      .then(setSession)
      .catch(() => undefined);
  }, []);

  // Customers waiting for a person (open requests, or threads someone took over): the badge next to Inbox on every page.
  useEffect(() => {
    if (!session?.tenant || session.user.role === "crew") return;
    const count = () =>
      listConversations()
        .then((r) => setWaiting(r.conversations.filter((c) => c.openRequest || c.status === "human").length))
        .catch(() => undefined);
    void count();
    const t = setInterval(count, HUMAN_COUNT_POLL_MS);
    return () => clearInterval(t);
  }, [session?.tenant, pathname]);

  async function onLogout() {
    await logout().catch(() => undefined);
    router.replace("/login");
  }

  // "Apps" opens the restaurant suite (till, kitchen, inventory) for tenants that have any of it.
  const hasSuite = session?.tenant?.suite?.some((m) => m !== "whatsapp") ?? false;
  const crew = session?.user.role === "crew";
  const items = NAV.filter((item) => crew ? !!item.crew : !item.crew).filter((item) => (!item.module || session?.tenant?.modules.includes(item.module)) && (!item.admin || session?.user.platformAdmin) && (!item.suite || hasSuite) && (!item.shop || (hasSuite && session?.tenant?.blueprintId === "events")) && (!item.owner || session?.user.role === "owner" || session?.user.platformAdmin));
  const links = items.map((item) => {
    const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 ${active ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
      >
        {t(item.href === "/orders" ? orderWords(session?.tenant?.blueprintId).title : item.label)}
        {item.href === "/inbox" && waiting > 0 ? (
          <span className={`ms-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${active ? "bg-amber-400 text-slate-900" : "bg-amber-100 text-amber-800"}`} title={t("{n} waiting for a person", { n: waiting })}>
            {waiting}
          </span>
        ) : null}
      </Link>
    );
  });

  const fill = FILL_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return (
    <div className={fill ? "flex h-dvh flex-col overflow-hidden" : "flex min-h-screen flex-col"}>
      <header className="shrink-0 border-b border-slate-200 bg-white print:hidden">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2.5 md:py-3">
          <div className="flex min-w-0 items-center gap-6">
            <Link href="/orders" className="text-lg font-semibold tracking-tight">
              ordr<span className="text-brand">.ae</span>
            </Link>
            <nav className="hidden gap-1 text-sm md:flex">{links}</nav>
          </div>
          <div className="flex items-center gap-2 text-sm md:gap-3">
            {session?.tenant ? (
              <span className="hidden min-w-0 items-center gap-2 text-slate-600 lg:inline-flex">
                {tenantLogo(session.tenant.slug) ? <img src={tenantLogo(session.tenant.slug)!} alt="" width={28} height={28} className="h-7 w-7 rounded-full" /> : null}
                <span className="max-w-40 truncate">{session.tenant.name}</span>
              </span>
            ) : null}
            {session ? <span className="hidden text-slate-400 2xl:inline">{session.user.email}</span> : null}
            <button
              type="button"
              onClick={() => setLang(lang === "ar" ? "en" : "ar")}
              title={t("Switch language")}
              aria-label={t("Switch language")}
              className="whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:border-slate-400 md:py-1.5 md:text-sm"
            >
              {lang === "ar" ? "English" : "العربية"}
            </button>
            <button
              type="button"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              title={theme === "dark" ? t("Switch to light theme") : t("Switch to dark theme")}
              aria-label={theme === "dark" ? t("Switch to light theme") : t("Switch to dark theme")}
              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs hover:border-slate-400 md:py-1.5 md:text-sm"
            >
              {theme === "dark" ? (
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
                </svg>
              )}
            </button>
            <button type="button" onClick={onLogout} className="whitespace-nowrap rounded-md border border-slate-300 px-3 py-1 text-xs hover:border-slate-400 md:py-1.5 md:text-sm">
              {t("Sign out")}
            </button>
          </div>
        </div>
        {/* Phones: the same links on their own row, scrolling sideways inside the row so the page never gets wider than the screen. */}
        <nav className="flex gap-1 overflow-x-auto px-3 pb-2 text-sm [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">{links}</nav>
      </header>
      <main className={fill ? "mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col md:px-4 md:py-6" : "mx-auto w-full max-w-7xl flex-1 px-4 py-6"}>{children}</main>
    </div>
  );
}

"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { BRANDING_CHANGED, listConversations, logout, me, type Me } from "@/lib/api";
import { useKeepSignedIn } from "@/lib/keep-signed-in";
import { tenantLogo } from "@/lib/brand";
import { useI18n } from "@/lib/i18n";
import { getOverview, salesMe } from "@/lib/sales";
import { orderWords } from "@/lib/vertical";
import { settingsSections } from "./settings-cards";

/** How often the nav re-counts threads waiting for a person. */
const HUMAN_COUNT_POLL_MS = 15000;

/** `module` hides the entry unless the tenant's blueprint lists that dashboard module; `admin` shows it to platform admins only; `owner` to the business's owners. */
const NAV: Array<{ href: string; label: string; module?: string; admin?: boolean; suite?: boolean; owner?: boolean; crew?: boolean; shop?: boolean; agent?: boolean; offers?: boolean }> = [
  { href: "/roster", label: "My roster", crew: true },
  { href: "/r", label: "Apps", suite: true },
  { href: "/home", label: "Home", module: "classes" },
  { href: "/sales", label: "Enquiries", module: "sales", agent: true },
  { href: "/sales/customers", label: "Customers", module: "sales", agent: true },
  { href: "/sales/quotations", label: "Quotations", module: "sales", agent: true },
  { href: "/sales/team", label: "Sales team", module: "sales" },
  { href: "/desk", label: "Order desk", module: "orderdesk" },
  { href: "/desk/products", label: "Product list", module: "orderdesk" },
  { href: "/desk/report", label: "Accuracy report", module: "orderdesk" },
  { href: "/orders", label: "Orders" },
  { href: "/shop-orders", label: "Shop orders", shop: true },
  { href: "/calendar", label: "Calendar", module: "calendar" },
  { href: "/classes", label: "Classes", module: "classes" },
  { href: "/team", label: "Team", module: "staffing" },
  { href: "/properties", label: "Resorts", module: "properties" },
  { href: "/inbox", label: "Inbox" },
  { href: "/catalog", label: "Catalog" },
  { href: "/flyers", label: "Offers flyer", offers: true },
  { href: "/financials", label: "Financials", owner: true },
  { href: "/settings", label: "Settings" },
  { href: "/settings/password", label: "Your password", agent: true },
  { href: "/demo", label: "Demo" },
];

/** Pages that size themselves to the screen (a chat app), instead of scrolling as a document. */
const FILL_PAGES = ["/inbox", "/sales"];
/** Pages for a business that takes orders and money; a sales desk has neither. */
const SHOP_ONLY = ["/orders", "/financials"];
/** Pages a distributor's order desk does not use yet: its orders arrive as files and text, not through the shop or the WhatsApp number. */
const NOT_FOR_ORDER_DESK = ["/orders", "/inbox", "/catalog", "/financials", "/demo"];
/** Pages under a filling page that scroll as ordinary documents. */
const DOCUMENT_PAGES = ["/sales/team"];

/** App chrome: a sidebar (a drawer on phones) with the business, the pages, language, theme and sign out. */
export function Shell({ children }: { children: ReactNode }) {
  // Renew the sign-in while a page is open, so a device in daily use is never signed out mid-shift.
  const { lang, setLang, theme, setTheme, t } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [session, setSession] = useState<Me | null>(null);
  useKeepSignedIn(!!session && !session.user.support);
  const [waiting, setWaiting] = useState(0);
  const [approvals, setApprovals] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const load = () =>
      me()
        .then(setSession)
        .catch(() => undefined);
    void load();
    // Settings › Branding announces a new logo or text, so the sidebar changes without a reload.
    window.addEventListener(BRANDING_CHANGED, load);
    return () => window.removeEventListener(BRANDING_CHANGED, load);
  }, []);

  // Customers waiting for a person (open requests, or threads someone took over): the badge next to Inbox on every page.
  useEffect(() => {
    if (!session?.tenant || session.user.role === "crew" || session.user.role === "agent") return;
    const count = () =>
      listConversations()
        .then((r) => setWaiting(r.conversations.filter((c) => c.openRequest || c.status === "human").length))
        .catch(() => undefined);
    void count();
    const t = setInterval(count, HUMAN_COUNT_POLL_MS);
    return () => clearInterval(t);
  }, [session?.tenant, pathname]);

  // A sales desk: quotations waiting for a manager, shown next to Quotations on every page.
  const salesDesk = session?.tenant?.modules.includes("sales") ?? false;
  useEffect(() => {
    if (!salesDesk) return;
    const count = () =>
      getOverview()
        .then((o) => setApprovals(o.awaitingApproval))
        .catch(() => undefined);
    void count();
    const t = setInterval(count, HUMAN_COUNT_POLL_MS * 2);
    return () => clearInterval(t);
  }, [salesDesk, pathname]);

  // In a sales company the Demo page can write as any team member, so only the owner and the sales managers get it.
  const [deskManager, setDeskManager] = useState(false);
  useEffect(() => {
    if (!salesDesk) return;
    salesMe()
      .then((m) => setDeskManager(m.can.manage))
      .catch(() => setDeskManager(false));
  }, [salesDesk]);

  // An agent's login has only the sales desk: any other address goes back there (the API refuses those pages anyway).
  const agentLogin = session?.user.role === "agent";
  useEffect(() => {
    if (agentLogin && !pathname.startsWith("/sales") && pathname !== "/settings/password") router.replace("/sales");
  }, [agentLogin, pathname, router]);

  // A distributor's account is its order desk: the shop pages of other business types lead back to it.
  const orderDesk = session?.tenant?.modules.includes("orderdesk") ?? false;
  useEffect(() => {
    if (orderDesk && NOT_FOR_ORDER_DESK.some((p) => pathname === p || pathname.startsWith(`${p}/`))) router.replace("/desk");
  }, [orderDesk, pathname, router]);

  async function onLogout() {
    await logout().catch(() => undefined);
    router.replace("/login");
  }

  // "Apps" opens the restaurant suite (till, kitchen, inventory) for tenants that have any of it.
  const hasSuite = session?.tenant?.suite?.some((m) => m !== "whatsapp") ?? false;
  // The offers flyer: for a shop that has the add-on, and for a grocery, which can ask for it.
  const hasOffers = !!session?.tenant?.promo || session?.tenant?.blueprintId === "grocery";
  const crew = session?.user.role === "crew";
  // A sales agent's login shows the sales desk and their password, nothing else; the API refuses the rest.
  const agent = session?.user.role === "agent";
  const items = NAV.filter((item) => crew ? !!item.crew : !item.crew).filter((item) => (agent ? !!item.agent : item.href !== "/settings/password")).filter((item) => !(salesDesk && SHOP_ONLY.includes(item.href))).filter((item) => !(orderDesk && NOT_FOR_ORDER_DESK.includes(item.href))).filter((item) => !(salesDesk && item.href === "/demo" && !deskManager)).filter((item) => (!item.module || session?.tenant?.modules.includes(item.module)) && (!item.admin || session?.user.platformAdmin) && (!item.suite || hasSuite) && (!item.offers || hasOffers) && (!item.shop || (hasSuite && session?.tenant?.blueprintId === "events")) && (!item.owner || session?.user.role === "owner" || session?.user.platformAdmin));
  const linkClass = (active: boolean) =>
    `group flex items-center gap-3 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${active ? "bg-brand/10 font-semibold text-brand" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`;
  const pageLabel = (item: (typeof NAV)[number]) => t(item.href === "/orders" ? orderWords(session?.tenant?.blueprintId).title : item.href === "/catalog" && salesDesk ? "Price list" : item.label);
  // The longest matching entry is the page we are on, so Enquiries (/sales) is not lit on /sales/customers.
  const parent = items.filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`)).sort((a, b) => b.href.length - a.href.length)[0];
  const renderLink = (item: (typeof NAV)[number]) => {
    const active = parent?.href === item.href;
    return (
      <Link key={item.href} href={item.href} aria-current={pathname === item.href ? "page" : undefined} onClick={() => setMenuOpen(false)} className={linkClass(active)}>
        <NavIcon href={item.href} active={active} />
        <span className="min-w-0 flex-1 truncate">{pageLabel(item)}</span>
        {item.href === "/inbox" && waiting > 0 ? (
          <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#3b2600]" title={t("{n} waiting for a person", { n: waiting })}>
            {waiting}
          </span>
        ) : null}
        {item.href === "/sales/quotations" && approvals > 0 ? (
          <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold leading-none text-[#3b2600]" title={t("{n} waiting for approval", { n: approvals })}>
            {approvals}
          </span>
        ) : null}
      </Link>
    );
  };
  const links = [
    { label: "Operations", pages: ["/roster", "/home", "/r", "/sales", "/sales/customers", "/sales/quotations", "/sales/team", "/desk", "/desk/products", "/orders", "/shop-orders", "/calendar", "/team", "/classes", "/properties"] },
    { label: "Business", pages: ["/desk/report", "/inbox", "/catalog", "/flyers", "/financials"] },
    { label: "Administration", pages: ["/settings", "/settings/password", "/demo"] },
  ].map(({ label, pages }) => {
    const group = items.filter((item) => pages.includes(item.href));
    return group.length ? (
      <div key={label} className="mb-5 space-y-1">
        {!crew && <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{t(label)}</p>}
        {group.map(renderLink)}
      </div>
    ) : null;
  });

  // The owner's choice in Settings › Branding; until they choose, a logo bundled with the app for that business, if any.
  const brand = session?.tenant?.branding;
  const tenantLogoUrl = session?.tenant ? brand?.logoUrl ?? (brand?.chosen ? null : tenantLogo(session.tenant.slug)) : null;
  const brandText = brand?.text || session?.tenant?.name || "";
  const tenantCard = session?.tenant ? (
    <div className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
      {tenantLogoUrl ? (
        <img src={tenantLogoUrl} alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain" />
      ) : (
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand/15 text-sm font-bold text-brand">{brandText.slice(0, 1).toUpperCase()}</span>
      )}
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold text-slate-900">{brandText}</div>
        <div className="truncate text-xs text-slate-500" dir="ltr">{session.user.email}</div>
      </div>
    </div>
  ) : session ? (
    <div className="truncate px-1 text-xs text-slate-500" dir="ltr">{session.user.email}</div>
  ) : null;

  const controls = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setLang(lang === "ar" ? "en" : "ar")}
        title={t("Switch language")}
        aria-label={t("Switch language")}
        className="flex-1 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-slate-300 hover:text-slate-900"
      >
        {lang === "ar" ? "English" : "العربية"}
      </button>
      <button
        type="button"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        title={theme === "dark" ? t("Switch to light theme") : t("Switch to dark theme")}
        aria-label={theme === "dark" ? t("Switch to light theme") : t("Switch to dark theme")}
        className="grid h-[30px] w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-slate-300 hover:text-slate-900"
      >
        {theme === "dark" ? (
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
          </svg>
        )}
      </button>
      <button
        type="button"
        onClick={onLogout}
        title={t("Sign out")}
        aria-label={t("Sign out")}
        className="grid h-[30px] w-9 place-items-center rounded-lg border border-slate-200 text-slate-600 hover:border-red-300 hover:text-red-600"
      >
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="rtl:-scale-x-100">
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
        </svg>
      </button>
    </div>
  );

  const landing = crew ? "/roster" : salesDesk ? "/sales" : items.some((item) => item.href === "/home") ? "/home" : "/orders";
  const logo = (
    <Link href={landing} className="font-heading text-xl font-extrabold tracking-tight text-slate-900">
      ordr<span className="text-brand">.ae</span>
    </Link>
  );

  const fill = FILL_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !DOCUMENT_PAGES.includes(pathname);
  const board = pathname === "/orders" || pathname === "/shop-orders";
  const child = settingsSections(session?.tenant ?? null).find((s) => s.href === pathname && s.href !== parent?.href)?.title;
  const root = parent?.admin ? "ordr.ae" : brandText;
  const trail = session && parent && root ? (
    <nav aria-label={t("Breadcrumb")} className="min-w-0 text-sm text-slate-600 print:hidden">
      <ol className="flex min-w-0 items-center gap-2">
        <li className={`${child ? "hidden md:block" : ""} max-w-[45%] truncate`}>
          {parent.admin || pathname === landing ? <bdi>{root}</bdi> : (
            <Link href={landing} className="hover:text-brand hover:underline"><bdi>{root}</bdi></Link>
          )}
        </li>
        <li aria-hidden="true" className={`${child ? "hidden md:block" : ""} text-slate-400 rtl:-scale-x-100`}>›</li>
        {child && <>
          <li><Link href={parent.href} className="hover:text-brand hover:underline">{pageLabel(parent)}</Link></li>
          <li aria-hidden="true" className="text-slate-400 rtl:-scale-x-100">›</li>
        </>}
        <li aria-current="page" className="truncate font-medium text-slate-900">{child ? t(child) : pageLabel(parent)}</li>
      </ol>
    </nav>
  ) : null;
  return (
    <div className={`app-shell flex bg-slate-50 ${fill ? "h-dvh overflow-hidden" : "min-h-screen"}`}>
      {session?.user.support && session.tenant ? <SupportBar operator={session.user.support.operatorName} tenant={session.tenant} /> : null}
      {/* Wide screens: a fixed sidebar with the business, the pages and the account controls. */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-slate-200 bg-[var(--sidebar)] print:hidden md:flex">
        <div className="px-5 pb-4 pt-5">{logo}</div>
        <div className="px-3">{tenantCard}</div>
        <nav aria-label={t("Menu")} className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">{links}</nav>
        <div className="border-t border-slate-200 p-3">{controls}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Phones: a slim bar; the menu opens as a drawer. */}
        <header className="sticky top-0 z-30 flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-[var(--sidebar)] px-4 py-2.5 print:hidden md:hidden">
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label={t("Menu")}
            aria-expanded={menuOpen}
            className="grid h-9 w-9 place-items-center rounded-lg border border-slate-200 text-slate-700"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>
          {trail ?? logo}
          {tenantLogoUrl ? <img src={tenantLogoUrl} alt="" width={32} height={32} className="h-8 w-8 rounded-lg bg-white object-contain" /> : <span className="w-9" />}
        </header>
        {menuOpen ? (
          <div className="fixed inset-0 z-40 bg-slate-950/40 md:hidden" onClick={() => setMenuOpen(false)}>
            <aside className="flex h-full w-72 max-w-[85vw] flex-col bg-[var(--sidebar)] shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between px-5 pb-4 pt-5">
                {logo}
                <button type="button" onClick={() => setMenuOpen(false)} aria-label={t("Close")} className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">
                  ✕
                </button>
              </div>
              <div className="px-3">{tenantCard}</div>
              <nav aria-label={t("Menu")} className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3 pb-4">{links}</nav>
              <div className="border-t border-slate-200 p-3">{controls}</div>
            </aside>
          </div>
        ) : null}
        <main className={fill ? "mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col md:px-6 md:py-6" : `w-full flex-1 px-4 py-6 md:px-8 ${board ? "" : "mx-auto max-w-7xl"}`}>
          <div className="mb-4 hidden min-h-5 shrink-0 md:block print:hidden">{trail}</div>
          {children}
        </main>
      </div>
    </div>
  );
}

const ICONS: Record<string, string> = {
  "/desk": "M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z",
  "/desk/products": "M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8",
  "/desk/report": "M4 20V10M10 20V4M16 20v-7M22 20H2",
  "/roster": "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 16l2 2 4-4",
  "/r": "M4 3h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 3h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zM14 13h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM4 13h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z",
  "/flyers": "M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12",
  "/home": "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  "/orders": "M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M12 11h4M12 16h4M8 11h.01M8 16h.01",
  "/shop-orders": "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0",
  "/calendar": "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z",
  "/classes": "M22 10 12 5 2 10l10 5 10-5zM6 12v5c3 3 9 3 12 0v-5",
  "/team": "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  "/properties": "M6 2h12a2 2 0 0 1 2 2v18H4V4a2 2 0 0 1 2-2zM9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01",
  "/sales": "M22 12h-6l-2 3h-4l-2-3H2M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z",
  "/sales/customers": "M3 21h18M5 21V7l7-4 7 4v14M9 9h.01M9 13h.01M9 17h.01M15 9h.01M15 13h.01M15 17h.01",
  "/sales/quotations": "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5",
  "/sales/team": "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  "/inbox": "M7.9 20A9 9 0 1 0 4 16.1L2 22z",
  "/catalog": "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16zM3.3 7 12 12l8.7-5M12 22V12",
  "/financials": "M3 3v18h18M19 9l-5 5-4-4-3 3",
  "/settings": "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6",
  "/settings/password": "M7 11V7a5 5 0 0 1 10 0v4M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z",
  "/demo": "M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM10 8l6 4-6 4z",
  "/admin": "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z",
};

function NavIcon({ href, active }: { href: string; active: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={active ? 2.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${active ? "text-brand" : "text-slate-400 group-hover:text-slate-600"}`}>
      <path d={ICONS[href] ?? ICONS["/orders"]} />
    </svg>
  );
}

/**
 * Shown the whole time an ordr.ae operator is looking at a business as its owner, so nobody
 * mistakes the session for their own. Leaving ends it and goes back to the merchant's admin page.
 */
function SupportBar({ operator, tenant }: { operator: string; tenant: { id: string; name: string } }) {
  const [leaving, setLeaving] = useState(false);
  async function leave() {
    setLeaving(true);
    await logout().catch(() => undefined);
    window.location.assign(`/admin/merchants/${encodeURIComponent(tenant.id)}`);
  }
  return (
    <div role="status" dir="ltr" className="fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-3 rounded-full bg-[#111827] py-2 pl-4 pr-2 text-sm text-[#ffffff] shadow-xl print:hidden">
      <span className="h-2 w-2 shrink-0 rounded-full bg-[#fbbf24]" aria-hidden="true" />
      <span className="truncate">
        Support session: {operator} is viewing <strong className="font-semibold">{tenant.name}</strong> as its owner. Changes are recorded.
      </span>
      <button type="button" onClick={leave} disabled={leaving} className="shrink-0 rounded-full bg-[#ffffff] px-3 py-1 text-xs font-semibold text-[#111827] hover:bg-[#e5e7eb] disabled:opacity-60">
        {leaving ? "Leaving…" : "Leave"}
      </button>
    </div>
  );
}

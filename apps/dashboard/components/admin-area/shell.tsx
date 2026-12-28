"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { operatorMe, type OperatorSession, operatorSignOut, type Permission, ROLE_LABELS } from "@/lib/admin";

interface OperatorContext extends OperatorSession {
  can: (permission: Permission) => boolean;
  reload: () => Promise<void>;
}

const Ctx = createContext<OperatorContext | null>(null);

/** The signed-in operator and what their role allows. Buttons use it to hide what the API would refuse anyway. */
export function useOperator(): OperatorContext {
  const value = useContext(Ctx);
  if (!value) throw new Error("useOperator outside the admin area");
  return value;
}

const MENU: Array<{ href: string; label: string; needs?: Permission; icon: string }> = [
  { href: "/admin", label: "Overview", icon: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10" },
  { href: "/admin/merchants", label: "Merchants", needs: "merchants.read", icon: "M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6" },
  { href: "/admin/numbers", label: "WhatsApp numbers", needs: "numbers.read", icon: "M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.2A8.5 8.5 0 1 1 21 12z" },
  { href: "/admin/stores", label: "Store setup", needs: "merchants.read", icon: "M4 4h16v6H4zM4 14h7v6H4zM15 14h5v6h-5z" },
  { href: "/admin/sales", label: "Sales", needs: "sales.read", icon: "M4 20V10M10 20V4M16 20v-8M22 20H2" },
  { href: "/admin/team", label: "Team", needs: "operators.manage", icon: "M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 10a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 20v-2a4 4 0 0 0-3-3.9M16 2.1a4 4 0 0 1 0 7.8" },
  { href: "/admin/activity", label: "Activity", needs: "audit.read", icon: "M12 8v4l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z" },
  { href: "/admin/account", label: "My account", icon: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" },
];

/**
 * The admin area's own frame: its menu and the operator who is signed in. It shares nothing with
 * a business's dashboard, so nobody takes one for the other. English only.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState<OperatorSession | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const load = async () => {
    try {
      setSession(await operatorMe());
      setFailed(null);
    } catch (err) {
      // A 401 has already sent the browser to the sign-in page.
      setFailed(err instanceof Error ? err.message : "Could not load");
    }
  };
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => setMenuOpen(false), [pathname]);

  // A password somebody else set is good for one thing: choosing your own.
  const mustChange = !!session?.operator.mustChangePassword;
  useEffect(() => {
    if (mustChange && pathname !== "/admin/account") router.replace("/admin/account");
  }, [mustChange, pathname, router]);

  async function signOut() {
    await operatorSignOut().catch(() => undefined);
    window.location.assign("/admin/login");
  }

  const can = (permission: Permission) => !!session?.permissions.includes(permission);
  const items = MENU.filter((item) => !item.needs || can(item.needs)).filter((item) => !mustChange || item.href === "/admin/account");
  const current = [...items].sort((a, b) => b.href.length - a.href.length).find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  const menu = (
    <nav aria-label="Admin menu" className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
      {items.map((item) => {
        const active = current?.href === item.href;
        return (
          <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${active ? "bg-[#ffffff1a] font-semibold text-[#ffffff]" : "text-[#ffffffb3] hover:bg-[#ffffff0f] hover:text-[#ffffff]"}`}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
              <path d={item.icon} />
            </svg>
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
  const brand = (
    <Link href="/admin" className="font-heading text-lg font-extrabold tracking-tight text-[#ffffff]">
      ordr<span className="text-[#4ade80]">.ae</span> <span className="ms-1 rounded bg-[#ffffff1f] px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wider text-[#ffffffcc]">Admin</span>
    </Link>
  );
  const who = session ? (
    <div className="border-t border-[#ffffff1f] p-3">
      <div className="truncate text-sm font-medium text-[#ffffff]">{session.operator.name}</div>
      <div className="truncate text-xs text-[#ffffff99]">
        {ROLE_LABELS[session.operator.role]} · {session.operator.email}
      </div>
      <button type="button" onClick={signOut} className="mt-2 w-full rounded-md border border-[#ffffff33] px-3 py-1.5 text-xs font-medium text-[#ffffffcc] hover:border-[#ffffff66] hover:text-[#ffffff]">
        Sign out
      </button>
    </div>
  ) : null;

  return (
    <div dir="ltr" lang="en" className="flex min-h-dvh bg-slate-50 text-slate-900">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col bg-[#0b1220] print:hidden md:flex">
        <div className="px-5 pb-2 pt-5">{brand}</div>
        {menu}
        {who}
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between bg-[#0b1220] px-4 py-3 print:hidden md:hidden">
          {brand}
          <button type="button" onClick={() => setMenuOpen((v) => !v)} aria-expanded={menuOpen} aria-label="Menu" className="rounded-md border border-[#ffffff33] px-3 py-1.5 text-xs font-medium text-[#ffffff]">
            {menuOpen ? "Close" : "Menu"}
          </button>
        </header>
        {menuOpen ? (
          <div className="flex flex-col bg-[#0b1220] md:hidden">
            {menu}
            {who}
          </div>
        ) : null}
        <main className="min-w-0 flex-1 px-4 py-6 md:px-8 md:py-8">
          {session ? (
            <Ctx.Provider value={{ ...session, can, reload: load }}>{children}</Ctx.Provider>
          ) : failed ? (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {failed}
            </p>
          ) : (
            <p role="status" className="text-sm text-slate-500">
              Loading…
            </p>
          )}
        </main>
      </div>
    </div>
  );
}

/** Small building blocks the admin pages share, so they look like one area. */
export const adminInput = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
/** A drop-down that is as wide as its longest choice, for filter rows and inline forms. */
export const adminSelect = "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
export const adminPrimary = "rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";
export const adminButton = "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50 disabled:opacity-50";
export const adminDanger = "rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50";

export function Card({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <h2 className="font-semibold">{title}</h2>
        {action}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

export function ErrorNote({ message, onClose }: { message: string | null; onClose?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start justify-between gap-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
      <span>{message}</span>
      {onClose ? (
        <button type="button" onClick={onClose} className="shrink-0 font-medium underline underline-offset-2">
          Dismiss
        </button>
      ) : null}
    </div>
  );
}

/** A login and a password somebody else must be given, shown once. */
export function Reveal({ title, email, password, link, onClose }: { title: string; email: string; password: string; link?: string; onClose: () => void }) {
  return (
    <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm">
      <p className="font-medium">{title}</p>
      <p className="mt-1">
        Login <span className="font-mono">{email}</span> · temporary password <span className="font-mono text-base">{password}</span>
      </p>
      {link ? (
        <p className="mt-1">
          Sign-in page{" "}
          <a href={link} target="_blank" rel="noreferrer" className="font-mono underline underline-offset-2">
            {link}
          </a>
        </p>
      ) : null}
      <p className="mt-1 text-xs text-amber-800">Shown once. Send it privately.</p>
      <button type="button" onClick={onClose} className="mt-2 text-xs underline">
        I have noted it
      </button>
    </div>
  );
}

const STATUS_CLS: Record<string, string> = { active: "bg-green-50 text-green-700", suspended: "bg-amber-100 text-amber-800", archived: "bg-slate-200 text-slate-700" };
export function StatusChip({ status }: { status: string }) {
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_CLS[status] ?? "bg-slate-100 text-slate-600"}`}>{status}</span>;
}

/** Asks for the reason before something that is written to the record with one. */
export function ReasonDialog({ title, note, confirm, danger, minLength = 3, onCancel, onConfirm }: { title: string; note: string; confirm: string; danger?: boolean; minLength?: number; onCancel: () => void; onConfirm: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "That did not work");
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 p-4" role="presentation" onClick={onCancel}>
      <div role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === "Escape" && onCancel()}>
        <h2 className="text-lg font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">{note}</p>
        <label className="mt-4 block text-sm font-medium">
          Reason
          <textarea autoFocus rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} className={`mt-1 ${adminInput}`} placeholder="Kept in the activity record" />
        </label>
        <div className="mt-2">
          <ErrorNote message={error} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" onClick={onCancel} className={adminButton}>
            Cancel
          </button>
          <button type="button" onClick={go} disabled={busy || reason.trim().length < minLength} className={danger ? "rounded-md bg-red-600 px-4 py-2 text-sm font-semibold text-[#ffffff] hover:bg-red-700 disabled:opacity-50" : adminPrimary}>
            {busy ? "Working…" : confirm}
          </button>
        </div>
      </div>
    </div>
  );
}

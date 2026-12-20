"use client";

import type { CSSProperties } from "react";
import { useLightOnly } from "@/components/auth/light-only";
import { SignInForm } from "@/components/auth/sign-in-form";

const POINTS = ["Orders from the website, WhatsApp and the counter", "Kitchen display, point of sale and stock", "Every change shows up on every screen"];

/** Staff sign-in on a shop's own host, in the shop's colours: its brand on the left, the form on the right. */
export function StaffLogin({ name, logoUrl, style, next }: { name: string; logoUrl?: string; style: CSSProperties; next: string }) {
  useLightOnly();
  const mark = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt="" className="h-14 w-14 rounded-full bg-white object-contain p-1" />
  ) : (
    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sp font-display text-2xl font-semibold text-white" aria-hidden="true">
      {name.charAt(0).toUpperCase()}
    </span>
  );
  return (
    <main style={style} className="grid min-h-dvh bg-sb text-si lg:grid-cols-[1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-si px-12 py-10 text-white lg:flex lg:flex-col">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-sp opacity-40 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-sa opacity-20 blur-3xl" />
        <div className="relative flex items-center gap-3.5">
          {mark}
          <p className="text-lg font-semibold">{name}</p>
        </div>
        <div className="relative mt-auto">
          <h2 className="max-w-md text-4xl font-semibold leading-tight tracking-tight">
            Everything your team needs,
            <br />
            <span className="text-sa">in one place.</span>
          </h2>
          <ul className="mt-8 space-y-3.5 text-[15px] text-white/75">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-white/10 text-[11px] text-sa" aria-hidden="true">
                  ✓
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-white/40">Powered by ordr.ae</p>
      </aside>

      <section className="flex flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center gap-3 lg:hidden">
          {mark}
          <p className="font-semibold">{name}</p>
        </div>
        <div className="m-auto w-full max-w-sm py-10">
          <h1 className="text-3xl font-semibold tracking-tight">Staff sign in</h1>
          <p className="mt-2 text-[15px] text-si/60">Use the email and password the owner gave you.</p>
          <div className="mt-8">
            <SignInForm
              onSignedIn={() => window.location.assign(next)}
              tone={{
                label: "text-si/80",
                field: "border-si/20 bg-white text-si placeholder:text-si/35 focus:border-sp focus:ring-4 focus:ring-sp/15",
                button: "bg-sp hover:brightness-95",
                link: "text-si/50 hover:text-si",
              }}
            />
          </div>
          <p className="mt-8 text-center text-sm text-si/55">Forgot your password? The owner can reset it in Settings › Staff.</p>
        </div>
        <p className="text-center text-xs text-si/40 lg:hidden">Powered by ordr.ae</p>
      </section>
    </main>
  );
}

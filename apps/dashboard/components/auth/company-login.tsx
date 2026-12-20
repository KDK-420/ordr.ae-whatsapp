"use client";

import type { CSSProperties } from "react";
import { useLightOnly } from "@/components/auth/light-only";
import { SignInForm } from "@/components/auth/sign-in-form";
import { homeFor, me } from "@/lib/api";

/**
 * A company's own sign-in page, at <slug>.ordr.ae/login: its name, its logo and its colours, and
 * only its own people can sign in. It opens the dashboard on the same host.
 */
export function CompanyLogin({ slug, name, label, logoUrl, style }: { slug: string; name: string; /** The brand text, when the company wrote one; else its name. */ label: string; logoUrl?: string | null; style: CSSProperties }) {
  useLightOnly();
  const mark = logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={logoUrl} alt="" className="h-14 w-14 rounded-full bg-white object-contain p-1" />
  ) : (
    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-sp font-display text-2xl font-semibold text-white" aria-hidden="true">
      {label.charAt(0).toUpperCase()}
    </span>
  );

  async function signedIn() {
    window.location.assign(homeFor(await me().catch(() => null)));
  }

  return (
    <main style={style} className="grid min-h-dvh bg-sb text-si lg:grid-cols-[1fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-si px-12 py-10 text-white lg:flex lg:flex-col">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-sp opacity-40 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-20 h-80 w-80 rounded-full bg-sa opacity-20 blur-3xl" />
        <div className="relative flex items-center gap-3.5">
          {mark}
          <p className="text-lg font-semibold">{label}</p>
        </div>
        <div className="relative mt-auto">
          <h2 className="max-w-md text-4xl font-semibold leading-tight tracking-tight">
            Welcome to
            <br />
            <span className="text-sa">{name}.</span>
          </h2>
          <p className="mt-6 max-w-sm text-[15px] leading-relaxed text-white/75">This is the team sign-in page of {name}. Only people on its team can sign in here.</p>
        </div>
        <p className="relative mt-12 text-xs text-white/40">Powered by ordr.ae</p>
      </aside>

      <section className="flex flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center gap-3 lg:hidden">
          {mark}
          <p className="font-semibold">{label}</p>
        </div>
        <div className="m-auto w-full max-w-sm py-10">
          <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-2 text-[15px] text-si/60">Use the email and password {name} gave you.</p>
          <div className="mt-8">
            <SignInForm
              slug={slug}
              onSignedIn={signedIn}
              tone={{
                label: "text-si/80",
                field: "border-si/20 bg-white text-si placeholder:text-si/35 focus:border-sp focus:ring-4 focus:ring-sp/15",
                button: "bg-sp hover:brightness-95",
                link: "text-si/50 hover:text-si",
              }}
            />
          </div>
          <p className="mt-8 text-center text-sm text-si/55">Forgot your password? Ask the owner of {name} to reset it.</p>
        </div>
        <p className="text-center text-xs text-si/40 lg:hidden">Powered by ordr.ae</p>
      </section>
    </main>
  );
}

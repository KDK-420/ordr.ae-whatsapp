"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignInForm } from "@/components/auth/sign-in-form";
import { homeFor, me } from "@/lib/api";

const POINTS = ["One sign-in for your whole team", "English and Arabic on every screen", "Made and supported in the UAE"];

/**
 * Sign-in on our own host (app.ordr.ae/login), for every kind of business: the left side names no
 * product or trade. A company's own page, with its name and logo, is <slug>.ordr.ae/login.
 */
export function PlatformLogin() {
  const router = useRouter();

  async function signedIn() {
    router.replace(homeFor(await me().catch(() => null)));
  }

  return (
    <main className="grid min-h-dvh bg-white lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#07120c] px-12 py-10 text-[#ffffff] lg:flex lg:flex-col">
        <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#16a34a] opacity-25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-0 h-[26rem] w-[26rem] rounded-full bg-[#22d3ee] opacity-10 blur-3xl" />
        <Link href="/" className="relative text-xl font-semibold tracking-tight text-[#ffffff]">
          ordr<span className="text-[#4ade80]">.ae</span>
        </Link>
        <div className="relative mt-auto">
          <h2 className="max-w-md text-4xl font-semibold leading-tight tracking-tight text-[#ffffff] xl:text-5xl">
            Your business,
            <br />
            <span className="text-[#4ade80]">on WhatsApp.</span>
          </h2>
          <ul className="mt-8 space-y-3.5 text-[15px] text-[#ffffffbf]">
            {POINTS.map((p) => (
              <li key={p} className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#16a34a]/25 text-[11px] text-[#4ade80]" aria-hidden="true">
                  ✓
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <p className="relative mt-12 text-xs text-[#ffffff66]">ordr.ae, by Kdk420 General Trading LLC, Dubai.</p>
      </aside>

      <section className="flex flex-col px-6 py-8 sm:px-10">
        <Link href="/" className="text-lg font-semibold tracking-tight text-slate-900 lg:hidden">
          ordr<span className="text-brand">.ae</span>
        </Link>
        <div className="m-auto w-full max-w-sm py-10">
          <h1 className="text-3xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
          <p className="mt-2 text-[15px] text-slate-500">Sign in to run your business.</p>
          <div className="mt-8">
            <SignInForm
              onSignedIn={signedIn}
              tone={{
                label: "text-slate-700",
                field: "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/15",
                button: "bg-brand hover:bg-brand-dark",
                link: "text-slate-500 hover:text-slate-900",
              }}
            />
          </div>
          <p className="mt-8 text-center text-sm text-slate-500">Forgot your password? Ask the owner of your business, or contact ordr.ae.</p>
        </div>
        <p className="text-center text-xs text-slate-400">
          <Link href="/" className="hover:text-slate-600">
            ordr.ae
          </Link>
          <span aria-hidden="true"> · </span>
          <Link href="/privacy" className="hover:text-slate-600">
            Privacy
          </Link>
        </p>
      </section>
    </main>
  );
}

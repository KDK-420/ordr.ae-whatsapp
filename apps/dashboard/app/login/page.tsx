"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { SignInForm } from "@/components/auth/sign-in-form";
import { me } from "@/lib/api";

const POINTS = ["Orders and bookings come straight in from WhatsApp", "Kitchen display, point of sale and stock in one place", "Your day's sales on your phone every evening"];

/** The merchant sign-in: a brand panel with a live-looking chat on the left, the form on the right. Phones see the form only. */
export default function LoginPage() {
  const router = useRouter();

  async function signedIn() {
    // Crew go to their roster, a sales desk opens on its enquiries, an academy on its Home page, everyone else on their orders.
    const who = await me().catch(() => null);
    router.replace(who?.user.role === "crew" ? "/roster" : who?.tenant?.modules.includes("sales") ? "/sales" : who?.tenant?.modules.includes("classes") ? "/home" : "/orders");
  }

  return (
    <main className="grid min-h-dvh bg-white lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-[#07120c] px-12 py-10 text-[#ffffff] lg:flex lg:flex-col">
        <div aria-hidden="true" className="pointer-events-none absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-[#16a34a] opacity-25 blur-3xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 right-0 h-[26rem] w-[26rem] rounded-full bg-[#22d3ee] opacity-10 blur-3xl" />
        <Link href="/" className="relative text-xl font-semibold tracking-tight text-[#ffffff]">
          ordr<span className="text-[#4ade80]">.ae</span>
        </Link>
        <div className="relative mt-auto grid items-end gap-10 xl:grid-cols-[1fr_auto]">
          <div>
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
          <ChatPreview />
        </div>
        <p className="relative mt-12 text-xs text-[#ffffff66]">Made in the UAE for restaurants, cafes, salons, academies and events.</p>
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
          <p className="mt-8 text-center text-sm text-slate-500">
            Forgot your password? Ask the owner of your business, or contact ordr.ae.
          </p>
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

/** A small phone showing an order arriving on WhatsApp and landing on the board. Decoration only. */
function ChatPreview() {
  return (
    <div aria-hidden="true" className="relative mx-auto w-64 shrink-0">
      <div className="overflow-hidden rounded-[2rem] border-[6px] border-[#1f2a24] bg-[#0b141a] shadow-2xl">
        <div className="flex items-center gap-2.5 bg-[#1f2c33] px-3.5 py-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#b4531f] text-xs font-semibold text-[#ffffff]">D</span>
          <div className="leading-tight">
            <p className="text-[13px] font-semibold text-[#ffffff]">Daybreak Coffee</p>
            <p className="text-[10px] text-[#ffffff80]">online</p>
          </div>
        </div>
        <div className="space-y-2 px-3 py-4 text-[12px] leading-snug text-[#e9edef]">
          <p className="ml-auto w-fit max-w-[80%] rounded-lg rounded-tr-none bg-[#005c4b] px-2.5 py-1.5">2 iced lattes for pickup please</p>
          <div className="w-fit max-w-[85%] rounded-lg rounded-tl-none bg-[#1f2c33] px-2.5 py-1.5">
            Got it! 2× Iced Latte, <b>AED 36.00</b>. Ready at 8:15?
            <div className="mt-1.5 grid grid-cols-2 gap-1 text-center text-[11px] text-[#53bdeb]">
              <span className="rounded bg-[#ffffff0d] py-1">Confirm</span>
              <span className="rounded bg-[#ffffff0d] py-1">Change</span>
            </div>
          </div>
          <p className="ml-auto w-fit rounded-lg rounded-tr-none bg-[#005c4b] px-2.5 py-1.5">Confirm</p>
          <p className="w-fit max-w-[85%] rounded-lg rounded-tl-none bg-[#1f2c33] px-2.5 py-1.5">Order #128 is in. See you at 8:15 ☕</p>
        </div>
      </div>
      <div className="absolute -left-14 bottom-16 flex items-center gap-2.5 rounded-xl bg-white px-3 py-2.5 text-slate-900 shadow-xl">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#16a34a] text-sm text-[#ffffff]">✓</span>
        <div className="leading-tight">
          <p className="text-[12px] font-semibold">New order #128</p>
          <p className="text-[11px] text-slate-500">Pickup 8:15 · AED 36.00</p>
        </div>
      </div>
    </div>
  );
}

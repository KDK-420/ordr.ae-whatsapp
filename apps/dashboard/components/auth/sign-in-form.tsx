"use client";

import { type FormEvent, useState } from "react";
import { ApiError, login } from "@/lib/api";

/**
 * The email and password form both sign-in pages share. Colours come from the caller through
 * `tone`, so the platform page can use its green and a shop's staff page the shop's own colour.
 */
export function SignInForm({ onSignedIn, tone, slug }: { onSignedIn: () => Promise<void> | void; tone: { field: string; button: string; label: string; link: string }; /** A company's own page: only its people can sign in. */ slug?: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password, slug);
      await onSignedIn();
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401 ? "That email and password do not match. Check them and try again." : "We could not sign you in just now. Please try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate={false} className="space-y-5">
      <label className={`block text-sm font-medium ${tone.label}`}>
        Email
        <input type="email" autoComplete="username" inputMode="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@business.ae" className={`mt-1.5 h-11 w-full rounded-lg border px-3.5 text-[15px] outline-none transition ${tone.field}`} />
      </label>
      <label className={`block text-sm font-medium ${tone.label}`}>
        Password
        <span className="relative mt-1.5 block">
          <input type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={`h-11 w-full rounded-lg border py-0 pe-16 ps-3.5 text-[15px] outline-none transition ${tone.field}`} />
          <button type="button" onClick={() => setShow((s) => !s)} aria-pressed={show} aria-label={show ? "Hide password" : "Show password"} className={`absolute inset-y-0 end-0 px-3.5 text-xs font-semibold ${tone.link}`}>
            {show ? "Hide" : "Show"}
          </button>
        </span>
      </label>
      {error ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </p>
      ) : null}
      <button type="submit" disabled={busy} className={`flex h-11 w-full items-center justify-center gap-2 rounded-lg text-[15px] font-semibold text-white transition disabled:opacity-70 ${tone.button}`}>
        {busy ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" /> : null}
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

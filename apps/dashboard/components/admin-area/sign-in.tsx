"use client";

import QRCode from "qrcode";
import { type FormEvent, useEffect, useState } from "react";
import { useLightOnly } from "@/components/auth/light-only";
import { operatorCode, operatorSignIn, type SignInStart } from "@/lib/admin";

const field = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2.5 text-[15px] text-slate-900 outline-none focus:border-brand";
const primary = "w-full rounded-md bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";

/**
 * Sign-in for ordr.ae's operators: a password, then a code from an authenticator app. The first
 * time, the app is set up here and the recovery codes are shown once.
 */
export function AdminSignIn() {
  useLightOnly();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [start, setStart] = useState<SignInStart | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [next, setNext] = useState("/admin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (start?.step !== "enroll") return;
    let live = true;
    QRCode.toDataURL(start.otpauthUrl, { margin: 1, width: 220 })
      .then((url) => live && setQr(url))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [start]);

  async function submitPassword(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setStart(await operatorSignIn(email.trim(), password));
      setPassword("");
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in");
    } finally {
      setBusy(false);
    }
  }

  async function submitCode(e: FormEvent) {
    e.preventDefault();
    if (!start) return;
    setBusy(true);
    setError(null);
    try {
      const done = await operatorCode(start.challenge, code.trim());
      const to = done.operator.mustChangePassword ? "/admin/account" : "/admin";
      if (done.recoveryCodes?.length) {
        setNext(to);
        setRecoveryCodes(done.recoveryCodes);
      } else window.location.assign(to);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not sign in";
      // The few minutes between the password and the code ran out: start again.
      if (message === "sign in again") {
        setStart(null);
        setError("That took too long. Please enter your password again.");
      } else setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main dir="ltr" lang="en" className="grid min-h-dvh place-items-center bg-[#0b1220] px-4 py-10">
      <div className="w-full max-w-md">
        <p className="text-center font-heading text-2xl font-extrabold tracking-tight text-[#ffffff]">
          ordr<span className="text-[#4ade80]">.ae</span> <span className="ms-1 rounded bg-[#ffffff1f] px-2 py-0.5 align-middle text-xs font-semibold uppercase tracking-wider text-[#ffffffcc]">Admin</span>
        </p>
        <div className="mt-6 rounded-xl bg-white p-6 shadow-2xl sm:p-8">
          {recoveryCodes ? (
            <div>
              <h1 className="text-xl font-semibold text-slate-900">Keep these recovery codes</h1>
              <p className="mt-2 text-sm text-slate-600">Each one signs you in once if you lose your phone. They are shown only now. Store them somewhere safe, not in your email.</p>
              <ul className="mt-4 grid grid-cols-2 gap-2 rounded-md border border-slate-200 bg-slate-50 p-4 font-mono text-sm text-slate-900">
                {recoveryCodes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <button type="button" onClick={() => navigator.clipboard?.writeText(recoveryCodes.join("\n")).catch(() => undefined)} className="mt-3 text-sm text-slate-600 underline underline-offset-2">
                Copy all
              </button>
              <button type="button" onClick={() => window.location.assign(next)} className={`mt-5 ${primary}`}>
                I have saved them
              </button>
            </div>
          ) : !start ? (
            <form onSubmit={submitPassword}>
              <h1 className="text-xl font-semibold text-slate-900">Operator sign-in</h1>
              <p className="mt-1 text-sm text-slate-600">For the ordr.ae team. A business signs in on its own page.</p>
              <label className="mt-5 block text-sm font-medium text-slate-700">
                Email
                <input type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
              </label>
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Password
                <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
              </label>
              {error ? (
                <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              ) : null}
              <button type="submit" disabled={busy} className={`mt-5 ${primary}`}>
                {busy ? "Checking…" : "Continue"}
              </button>
            </form>
          ) : (
            <form onSubmit={submitCode}>
              {start.step === "enroll" ? (
                <>
                  <h1 className="text-xl font-semibold text-slate-900">Set up two-step sign-in</h1>
                  <p className="mt-1 text-sm text-slate-600">Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and others), then enter the six-digit code it shows.</p>
                  <div className="mt-4 flex flex-col items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-4">
                    {qr ? <img src={qr} alt="QR code for your authenticator app" width={220} height={220} className="rounded bg-white" /> : <div className="h-[220px] w-[220px] animate-pulse rounded bg-slate-200" />}
                    <p className="text-center text-xs text-slate-600">
                      Cannot scan? Enter this key by hand:
                      <br />
                      <span className="select-all break-all font-mono text-sm text-slate-900">{start.secret.replace(/(.{4})/g, "$1 ").trim()}</span>
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <h1 className="text-xl font-semibold text-slate-900">{useRecovery ? "Enter a recovery code" : "Enter your code"}</h1>
                  <p className="mt-1 text-sm text-slate-600">{useRecovery ? "One of the codes you saved when you set two-step sign-in up. Each works once." : "The six-digit code from your authenticator app."}</p>
                </>
              )}
              <label className="mt-5 block text-sm font-medium text-slate-700">
                {useRecovery ? "Recovery code" : "Code"}
                <input
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  inputMode={useRecovery ? "text" : "numeric"}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  maxLength={useRecovery ? 20 : 6}
                  placeholder={useRecovery ? "xxxx-xxxx-xxxx" : "123456"}
                  className={`${field} text-center font-mono text-lg tracking-[0.3em]`}
                />
              </label>
              {error ? (
                <p role="alert" className="mt-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              ) : null}
              <button type="submit" disabled={busy} className={`mt-5 ${primary}`}>
                {busy ? "Checking…" : start.step === "enroll" ? "Switch on and sign in" : "Sign in"}
              </button>
              <div className="mt-4 flex justify-between text-sm text-slate-600">
                <button type="button" onClick={() => { setStart(null); setError(null); setUseRecovery(false); }} className="underline underline-offset-2">
                  Start again
                </button>
                {start.step === "code" ? (
                  <button type="button" onClick={() => { setUseRecovery((v) => !v); setCode(""); setError(null); }} className="underline underline-offset-2">
                    {useRecovery ? "Use the app instead" : "Lost your phone?"}
                  </button>
                ) : null}
              </div>
            </form>
          )}
        </div>
        <p className="mt-5 text-center text-xs text-[#ffffff80]">Every sign-in and every change made here is recorded.</p>
      </div>
    </main>
  );
}

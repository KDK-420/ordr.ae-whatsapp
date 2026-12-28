"use client";

import { type FormEvent, useState } from "react";
import { changeOperatorPassword, newRecoveryCodes, ROLE_LABELS, ROLE_NOTES, signOutEverywhere, when } from "@/lib/admin";
import { adminButton, adminDanger, adminInput, adminPrimary, Card, ErrorNote, useOperator } from "./shell";

const message = (err: unknown) => (err instanceof Error ? err.message : "That did not work");

/** The operator's own sign-in: password, recovery codes and the browsers they are signed in on. */
export function AccountPage() {
  const { operator, recoveryCodesLeft, reload } = useOperator();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    if (next !== again) return setError("The two new passwords are not the same");
    setBusy(true);
    setError(null);
    try {
      await changeOperatorPassword(current, next);
      setCurrent("");
      setNext("");
      setAgain("");
      setDone(true);
      await reload();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  async function makeCodes(e: FormEvent) {
    e.preventDefault();
    setCodeError(null);
    try {
      setCodes((await newRecoveryCodes(code.trim())).recoveryCodes);
      setCode("");
      await reload();
    } catch (err) {
      setCodeError(message(err));
    }
  }

  async function everywhere() {
    if (!window.confirm("Sign out of every browser, this one included?")) return;
    await signOutEverywhere().catch(() => undefined);
    window.location.assign("/admin/login");
  }

  return (
    <div className="max-w-3xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold">My account</h1>
        <p className="mt-1 text-sm text-slate-600">
          {operator.name} · {operator.email} · {ROLE_LABELS[operator.role]}. {ROLE_NOTES[operator.role]}
        </p>
      </div>
      {operator.mustChangePassword ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          You signed in with a temporary password. Choose your own to continue; the rest of the admin area opens once you have.
        </div>
      ) : null}

      <Card title="Password">
        <form onSubmit={savePassword} className="grid gap-3 sm:max-w-sm">
          <label className="block text-sm font-medium">
            Current password
            <input type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={`mt-1 ${adminInput}`} />
          </label>
          <label className="block text-sm font-medium">
            New password
            <input type="password" required minLength={12} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={`mt-1 ${adminInput}`} />
            <span className="mt-1 block text-xs font-normal text-slate-500">At least 12 characters. A few unrelated words work well.</span>
          </label>
          <label className="block text-sm font-medium">
            New password again
            <input type="password" required minLength={12} autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={`mt-1 ${adminInput}`} />
          </label>
          <ErrorNote message={error} />
          {done ? <p role="status" className="text-sm text-green-700">Password changed. Other browsers were signed out.</p> : null}
          <div>
            <button type="submit" disabled={busy} className={adminPrimary}>
              {busy ? "Saving…" : "Change password"}
            </button>
          </div>
        </form>
      </Card>

      {operator.mustChangePassword ? null : (
        <>
          <Card title="Two-step sign-in">
            <p className="text-sm text-slate-700">
              On, with an authenticator app. You have <strong>{recoveryCodesLeft}</strong> recovery {recoveryCodesLeft === 1 ? "code" : "codes"} left for the day you do not have your phone.
            </p>
            {codes ? (
              <div className="mt-3">
                <p className="text-sm font-medium">Your new recovery codes. The old ones no longer work, and these are shown only now.</p>
                <ul className="mt-2 grid max-w-sm grid-cols-2 gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-sm">
                  {codes.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
                <button type="button" onClick={() => setCodes(null)} className={`mt-3 ${adminButton}`}>
                  I have saved them
                </button>
              </div>
            ) : (
              <form onSubmit={makeCodes} className="mt-3 flex flex-wrap items-end gap-2">
                <label className="block text-sm font-medium">
                  Code from your app
                  <input required inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" className={`mt-1 w-36 font-mono ${adminInput}`} />
                </label>
                <button type="submit" className={adminButton}>
                  Make new recovery codes
                </button>
                <div className="w-full">
                  <ErrorNote message={codeError} />
                </div>
              </form>
            )}
            <p className="mt-3 text-xs text-slate-500">Lost your phone and your codes? An owner can reset two-step sign-in for you on the Team page.</p>
          </Card>

          <Card title="Sessions">
            <p className="text-sm text-slate-700">A sign-in lasts 12 hours. Last sign-in: {when(operator.lastLoginAt)}.</p>
            <button type="button" onClick={everywhere} className={`mt-3 ${adminDanger}`}>
              Sign out everywhere
            </button>
          </Card>
        </>
      )}
    </div>
  );
}

"use client";

import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";
import { getNumberSetup, type NumberSetup, type PooledNumber, registerNumber, requestNumberCode, setNumberDisplayName, setNumberPicture, updateNumberProfile, verifyNumberCode } from "@/lib/api";

const input = "w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-brand disabled:bg-slate-50 disabled:text-slate-400";
const primary = "shrink-0 whitespace-nowrap rounded-md bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50";
const plain = "shrink-0 whitespace-nowrap rounded-md border border-slate-300 px-3 py-2 text-sm hover:border-slate-400 disabled:opacity-50";
const MAX_PICTURE_BYTES = 5 * 1024 * 1024;

/** Meta's words for where a display name stands, in ours. */
const NAME_STATUS: Record<string, string> = {
  APPROVED: "approved",
  AVAILABLE_WITHOUT_REVIEW: "ready to use",
  PENDING_REVIEW: "being reviewed by Meta",
  DECLINED: "declined by Meta",
  EXPIRED: "expired: send it for review again",
  NONE: "not set",
};
const nameStatus = (s?: string) => (s ? (NAME_STATUS[s] ?? s.toLowerCase().replace(/_/g, " ")) : "unknown");

function Chip({ tone, children }: { tone: "good" | "wait" | "bad"; children: ReactNode }) {
  const cls = tone === "good" ? "bg-green-100 text-green-800" : tone === "wait" ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800";
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

function Step({ title, done, children }: { title: string; done?: boolean; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        {title}
        {done ? <Chip tone="good">Done</Chip> : null}
      </h3>
      <div className="mt-3 space-y-3 text-sm">{children}</div>
    </section>
  );
}

/**
 * Gets a pool number ready on WhatsApp without opening Meta's pages: verify the SIM, register the
 * number, set the display name, the profile and its picture. Every action is a call to Meta made
 * with the token saved with the number, and what Meta answers is shown as it is.
 */
export function NumberSetupPanel({ number, onClose }: { number: PooledNumber; onClose: () => void }) {
  const [setup, setSetup] = useState<NumberSetup | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [name, setName] = useState("");
  const [brokenPicture, setBrokenPicture] = useState<string | null>(null);
  const [profile, setProfile] = useState({ about: "", description: "", address: "", email: "", website: "" });

  const show = useCallback((s: NumberSetup) => {
    setSetup(s);
    setProfile({ about: s.profile?.about ?? "", description: s.profile?.description ?? "", address: s.profile?.address ?? "", email: s.profile?.email ?? "", website: s.profile?.websites?.[0] ?? "" });
  }, []);

  /** Runs one action: one thing is busy at a time, and what went wrong or right is said next to it. */
  const run = useCallback(
    async (what: string, action: () => Promise<NumberSetup | void>, done?: string) => {
      setBusy(what);
      setError(null);
      setNotice(null);
      try {
        const result = await action();
        if (result) show(result);
        if (done) setNotice(done);
        return true;
      } catch (err) {
        setError(err instanceof Error && err.message ? err.message : "That did not work. Try again.");
        return false;
      } finally {
        setBusy(null);
      }
    },
    [show],
  );

  useEffect(() => {
    void run("load", () => getNumberSetup(number.id));
  }, [number.id, run]);

  const n = setup?.number;
  const verified = n?.codeVerificationStatus === "VERIFIED";
  const connected = n?.status === "CONNECTED";
  const nameApproved = n?.newNameStatus === "APPROVED" || n?.newNameStatus === "AVAILABLE_WITHOUT_REVIEW";

  async function onRegister(e: FormEvent) {
    e.preventDefault();
    if (await run("register", () => registerNumber(number.id, pin), "Registered. Keep the PIN: Meta asks for it again when the display name changes.")) setPin("");
  }
  async function onVerify(e: FormEvent) {
    e.preventDefault();
    if (await run("verify", () => verifyNumberCode(number.id, code), "The number is verified.")) setCode("");
  }
  async function onName(e: FormEvent) {
    e.preventDefault();
    if (await run("name", () => setNumberDisplayName(number.id, name), "Sent to Meta. When it is approved, register the number again with your PIN to show the new name.")) setName("");
  }
  async function onProfile(e: FormEvent) {
    e.preventDefault();
    await run("profile", () => updateNumberProfile(number.id, { about: profile.about, description: profile.description, address: profile.address, email: profile.email, websites: profile.website.trim() ? [profile.website.trim()] : [] }), "Profile saved.");
  }
  function onPicture(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) return setError("Choose a JPEG or PNG picture.");
    if (file.size > MAX_PICTURE_BYTES) return setError("The picture must be 5 MB or smaller.");
    const reader = new FileReader();
    reader.onload = () => void run("picture", () => setNumberPicture(number.id, String(reader.result)), "Picture uploaded. WhatsApp can take a few minutes to show it.");
    reader.onerror = () => setError("Could not read that file.");
    reader.readAsDataURL(file);
  }

  return (
    <div className="fixed inset-0 z-20 flex justify-end bg-slate-900/30" onClick={onClose} onKeyDown={(e) => e.key === "Escape" && onClose()} role="presentation">
      <div className="h-full w-full max-w-lg overflow-y-auto bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()} onKeyDown={() => undefined} role="dialog" aria-label="WhatsApp setup">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">WhatsApp setup</h2>
            <p className="text-sm text-slate-500">
              <bdi>{number.displayPhone}</bdi>
              {number.label ? ` · ${number.label}` : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700" aria-label="Close">
            ✕
          </button>
        </div>

        {error ? (
          <p role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="mb-3 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-800">
            {notice}
          </p>
        ) : null}

        {!setup ? (
          <div className="space-y-3 text-sm">
            <p className="text-slate-500">{busy === "load" ? "Asking Meta about this number…" : "Meta did not answer for this number. Check that its Phone number ID and token are right."}</p>
            {busy !== "load" ? (
              <button type="button" className={plain} onClick={() => void run("load", () => getNumberSetup(number.id))}>
                Try again
              </button>
            ) : null}
          </div>
        ) : (
          <div className="space-y-4">
            <section className="rounded-lg bg-slate-50 p-4 text-sm">
              <dl className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">Connection</dt>
                  <dd>{connected ? <Chip tone="good">Connected</Chip> : <Chip tone="wait">{n?.status === "PENDING" || !n?.status ? "Pending: not registered yet" : n.status.toLowerCase().replace(/_/g, " ")}</Chip>}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">SIM verification</dt>
                  <dd>{verified ? <Chip tone="good">Verified</Chip> : <Chip tone="wait">Not verified</Chip>}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-slate-600">Display name</dt>
                  <dd className="text-end">
                    <bdi className="font-medium">{n?.verifiedName || "none"}</bdi> <span className="text-xs text-slate-500">({nameStatus(n?.nameStatus)})</span>
                  </dd>
                </div>
                {n?.qualityRating && n.qualityRating !== "UNKNOWN" && n.qualityRating !== "NA" ? (
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-slate-600">Quality</dt>
                    <dd>
                      <Chip tone={n.qualityRating === "GREEN" ? "good" : n.qualityRating === "YELLOW" ? "wait" : "bad"}>{n.qualityRating.toLowerCase()}</Chip>
                    </dd>
                  </div>
                ) : null}
              </dl>
              <button type="button" disabled={busy !== null} onClick={() => void run("load", () => getNumberSetup(number.id))} className="mt-3 text-xs text-slate-600 underline underline-offset-2 disabled:opacity-50">
                {busy === "load" ? "Checking…" : "Check again with Meta"}
              </button>
            </section>

            {!verified ? (
              <Step title="1. Verify the SIM">
                <p className="text-slate-600">Meta sends a code to the number. Keep the SIM at hand.</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={plain} disabled={busy !== null} onClick={() => void run("sms", () => requestNumberCode(number.id, "SMS"), "Code sent by SMS.")}>
                    {busy === "sms" ? "Sending…" : "Send code by SMS"}
                  </button>
                  <button type="button" className={plain} disabled={busy !== null} onClick={() => void run("call", () => requestNumberCode(number.id, "VOICE"), "Meta is calling the number with the code.")}>
                    {busy === "call" ? "Calling…" : "Call with the code"}
                  </button>
                </div>
                <form onSubmit={onVerify} className="flex gap-2">
                  <input required inputMode="numeric" autoComplete="one-time-code" placeholder="Code" aria-label="Verification code" value={code} onChange={(e) => setCode(e.target.value)} className={input} />
                  <button type="submit" className={primary} disabled={busy !== null}>
                    {busy === "verify" ? "Checking…" : "Verify"}
                  </button>
                </form>
              </Step>
            ) : null}

            <Step title={`${verified ? "1" : "2"}. Register with Meta`} done={connected}>
              <p className="text-slate-600">
                {connected
                  ? "The number is registered. Register it again only after Meta approves a new display name, with the same PIN."
                  : "This connects the number so it can send and receive. Choose a 6-digit PIN and keep it safe; if the number already has a two-step PIN, enter that one."}
              </p>
              <form onSubmit={onRegister} className="flex gap-2">
                <input required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" placeholder="6-digit PIN" aria-label="6-digit PIN" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className={input} />
                <button type="submit" className={connected ? plain : primary} disabled={busy !== null || pin.length !== 6}>
                  {busy === "register" ? "Registering…" : connected ? "Register again" : "Register"}
                </button>
              </form>
              <p className="text-xs text-slate-500">Meta allows 10 tries per number in 72 hours. The PIN is sent to Meta and not kept here.</p>
            </Step>

            <Step title={`${verified ? "2" : "3"}. Display name`}>
              <p className="text-slate-600">The name customers see at the top of the chat. Meta reviews every change, and it should match the business.</p>
              {n?.newDisplayName ? (
                <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                  New name <bdi className="font-medium">{n.newDisplayName}</bdi>: {nameStatus(n.newNameStatus)}.{nameApproved ? " Register the number again with your PIN to show it." : ""}
                </p>
              ) : null}
              <form onSubmit={onName} className="flex gap-2">
                <input required minLength={3} maxLength={100} placeholder={n?.verifiedName || "Business name"} aria-label="New display name" value={name} onChange={(e) => setName(e.target.value)} className={input} />
                <button type="submit" className={plain} disabled={busy !== null || name.trim().length < 3}>
                  {busy === "name" ? "Sending…" : "Send for review"}
                </button>
              </form>
            </Step>

            <Step title={`${verified ? "3" : "4"}. Profile and picture`}>
              {!connected ? <p className="rounded-md bg-slate-50 px-3 py-2 text-slate-600">Register the number first: Meta only takes a picture and profile for a registered number.</p> : null}
              <div className="flex items-center gap-4">
                {setup.profile?.pictureUrl && brokenPicture !== setup.profile.pictureUrl ? (
                  // Meta's own short-lived picture address: when it does not load, say so in place of a broken image.
                  <img src={setup.profile.pictureUrl} alt="Current profile picture" onError={() => setBrokenPicture(setup.profile?.pictureUrl ?? null)} className="h-16 w-16 shrink-0 rounded-full border border-slate-200 object-cover" />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-slate-100 text-center text-[11px] leading-tight text-slate-400">{setup.profile?.pictureUrl ? "set, no preview" : "no picture"}</div>
                )}
                <label className={`${plain} cursor-pointer ${!connected || busy !== null ? "pointer-events-none opacity-50" : ""}`}>
                  {busy === "picture" ? "Uploading…" : "Upload a picture"}
                  <input type="file" accept="image/jpeg,image/png" className="sr-only" disabled={!connected || busy !== null} onChange={(e) => { onPicture(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
              <p className="text-xs text-slate-500">A square JPEG or PNG, at least 640 × 640, up to 5 MB.</p>
              <form onSubmit={onProfile} className="space-y-3">
                <label className="block">
                  About <span className="text-xs text-slate-400">({profile.about.length}/139)</span>
                  <input required maxLength={139} disabled={!connected} value={profile.about} onChange={(e) => setProfile({ ...profile, about: e.target.value })} placeholder="One line under the name" className={`${input} mt-1`} />
                </label>
                <label className="block">
                  Description
                  <textarea maxLength={512} rows={3} disabled={!connected} value={profile.description} onChange={(e) => setProfile({ ...profile, description: e.target.value })} className={`${input} mt-1`} />
                </label>
                <label className="block">
                  Address
                  <input maxLength={256} disabled={!connected} value={profile.address} onChange={(e) => setProfile({ ...profile, address: e.target.value })} className={`${input} mt-1`} />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    Email
                    <input type="email" maxLength={128} disabled={!connected} value={profile.email} onChange={(e) => setProfile({ ...profile, email: e.target.value })} className={`${input} mt-1`} />
                  </label>
                  <label className="block">
                    Website
                    <input type="url" maxLength={256} disabled={!connected} value={profile.website} onChange={(e) => setProfile({ ...profile, website: e.target.value })} placeholder="https://" className={`${input} mt-1`} />
                  </label>
                </div>
                <button type="submit" className={primary} disabled={!connected || busy !== null}>
                  {busy === "profile" ? "Saving…" : "Save profile"}
                </button>
              </form>
            </Step>
          </div>
        )}
      </div>
    </div>
  );
}

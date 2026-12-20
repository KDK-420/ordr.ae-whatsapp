"use client";

import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { ApiError, BRANDING_CHANGED, type BrandingSettings, getConversationSettings, me, updateConversationSettings, uploadImage } from "@/lib/api";
import { companySignInUrl } from "@/lib/hosts";

const readAsDataUrl = (file: File, failMessage: string) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(failMessage));
    reader.readAsDataURL(file);
  });

/** Settings › Branding: the business's own logo, or its name (or a short text) in its place. */
export default function BrandingSettingsPage() {
  const t = useT();
  const [brand, setBrand] = useState<BrandingSettings | null>(null);
  const [name, setName] = useState("");
  // The company's own sign-in page, <slug>.ordr.ae/login, to hand to the team.
  const [signIn, setSignIn] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getConversationSettings()
      .then((s) => setBrand(s.branding))
      .catch((err) => setError(err instanceof Error ? err.message : t("Could not load settings")));
    me()
      .then((m) => {
        setName(m.tenant?.name ?? "");
        if (m.tenant?.slug) setSignIn(companySignInUrl(m.tenant.slug, window.location));
      })
      .catch(() => undefined);
  }, []);

  async function pickLogo(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !brand) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const { url } = await uploadImage(await readAsDataUrl(file, t("Could not read that file")));
      setBrand({ ...brand, mode: "logo", logoUrl: url });
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not upload that image"));
    } finally {
      setBusy(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!brand) return;
    if (brand.mode === "logo" && !brand.logoUrl) {
      setError(t("Upload a logo first, or choose text."));
      return;
    }
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const s = await updateConversationSettings({ branding: { mode: brand.mode, logoUrl: brand.logoUrl, text: brand.text } });
      setBrand(s.branding);
      setSaved(true);
      window.dispatchEvent(new Event(BRANDING_CHANGED));
    } catch (err) {
      setError(err instanceof ApiError && err.status === 403 ? t("Only owners can change the branding.") : err instanceof Error ? err.message : t("Could not save"));
    } finally {
      setBusy(false);
    }
  }

  const text = brand?.text.trim() || name;
  const showLogo = brand?.mode === "logo" && !!brand.logoUrl;
  const option = (mode: BrandingSettings["mode"], title: string, body: string) => (
    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border bg-white p-4 text-sm transition ${brand?.mode === mode ? "border-brand ring-2 ring-brand/20" : "border-slate-200 hover:border-slate-300"}`}>
      <input type="radio" name="mode" checked={brand?.mode === mode} onChange={() => brand && setBrand({ ...brand, mode })} className="mt-1 accent-[var(--color-brand)]" />
      <span>
        <span className="font-semibold">{t(title)}</span>
        <span className="mt-0.5 block text-slate-600">{t(body)}</span>
      </span>
    </label>
  );

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-bold">{t("Branding")}</h1>
      <p className="mt-2 text-sm text-slate-600">{t("How your business appears in this dashboard, on your store and on the staff sign-in page.")}</p>

      <form onSubmit={save} className="mt-6 space-y-6">
        <div className="grid gap-3 sm:grid-cols-2">
          {option("logo", "Logo", "Upload your own logo image.")}
          {option("text", "Text", "Show your business name, or a short text, instead.")}
        </div>

        {brand?.mode === "logo" ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <span className="font-medium">{t("Your logo")}</span>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              {brand.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={brand.logoUrl} alt="" className="h-20 w-20 rounded-xl border border-slate-200 bg-white object-contain p-1" />
              ) : (
                <span className="grid h-20 w-20 place-items-center rounded-xl border border-dashed border-slate-300 text-xs text-slate-400">{t("No logo")}</span>
              )}
              <label className={`cursor-pointer rounded-lg border border-slate-300 px-3 py-2 font-medium hover:border-slate-400 ${busy ? "pointer-events-none opacity-50" : ""}`}>
                {brand.logoUrl ? t("Change logo") : t("Upload logo")}
                <input type="file" accept="image/jpeg,image/png" onChange={(e) => void pickLogo(e)} disabled={busy} className="sr-only" />
              </label>
            </div>
            <span className="mt-2 block text-xs text-slate-500">{t("JPEG or PNG, up to 5 MB. A square image on a white or clear background works best.")}</span>
          </div>
        ) : null}

        {brand?.mode === "text" ? (
          <label className="block text-sm font-medium">
            {t("Text to show")}
            <input
              value={brand.text}
              onChange={(e) => setBrand({ ...brand, text: e.target.value })}
              maxLength={40}
              placeholder={name}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal outline-none focus:border-brand"
            />
            <span className="mt-1 block text-xs font-normal text-slate-500">{t("Leave empty to use your business name.")}</span>
          </label>
        ) : null}

        {brand ? (
          <div className="text-sm">
            <span className="font-medium">{t("Preview")}</span>
            <div className="mt-2 flex max-w-xs items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
              {showLogo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={brand.logoUrl} alt="" className="h-8 w-8 shrink-0 rounded-lg bg-white object-contain" />
              ) : (
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand/15 text-sm font-bold text-brand">{text.slice(0, 1).toUpperCase()}</span>
              )}
              <span className="truncate font-semibold">{text}</span>
            </div>
          </div>
        ) : null}

        {error ? <p className="text-sm text-red-600" role="alert">{error}</p> : null}
        {saved ? <p className="text-sm text-green-700">{t("Saved.")}</p> : null}
        <button type="submit" disabled={busy || !brand} className="rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
          {busy ? t("Saving…") : t("Save")}
        </button>
      </form>

      {signIn ? (
        <section className="mt-8 rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <h2 className="font-medium">{t("Your team's sign-in page")}</h2>
          <p className="mt-1 text-slate-600">{t("Your own address, with your name and logo. Only your team can sign in there.")}</p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <a href={signIn} target="_blank" rel="noreferrer" dir="ltr" className="break-all font-mono text-[13px] text-brand underline underline-offset-2">
              {signIn.replace(/^https?:\/\//, "")}
            </a>
            <button
              type="button"
              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
              onClick={() => {
                void navigator.clipboard?.writeText(signIn).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                });
              }}
            >
              {t(copied ? "Copied" : "Copy")}
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}

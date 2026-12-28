"use client";

import { type FormEvent, useCallback, useEffect, useState } from "react";
import { ApiError, me, type Me, uploadImage } from "@/lib/api";
import { formatLocale } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { addSubscriber, cancelFlyer, createFlyer, dayIn, editFlyer, type FlyerView, getPromo, getSubscribers, type PromoOverview, removeSubscriber, type Subscriber, testFlyer } from "@/lib/promo";

const inputCls = "mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand";
const card = "rounded-lg border border-slate-200 bg-white p-5";
const HEADLINE_MAX = 200;

const STATUS: Record<FlyerView["status"], { label: string; cls: string }> = {
  scheduled: { label: "Scheduled", cls: "bg-sky-100 text-sky-800" },
  sending: { label: "Sending", cls: "bg-amber-100 text-amber-800" },
  sent: { label: "Sent", cls: "bg-green-100 text-green-800" },
  cancelled: { label: "Cancelled", cls: "bg-slate-100 text-slate-600" },
  failed: { label: "Not sent", cls: "bg-red-100 text-red-700" },
};

const SOURCE: Record<Subscriber["source"], string> = { whatsapp: "Asked on WhatsApp", website: "Ticked at checkout", staff: "Added by the shop" };

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error ?? new Error("could not read the file"));
    r.readAsDataURL(file);
  });
}

/** "Thu 14 Jan, 18:00" from the day and time on the shop's clock. */
function when(f: Pick<FlyerView, "date" | "time">): string {
  const day = new Date(`${f.date}T00:00:00Z`).toLocaleDateString(formatLocale(), { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return `${day}, ${f.time}`;
}

/** The offers flyer: schedule it, see what went out, and keep the list of customers who asked for offers. */
export function Offers() {
  const t = useT();
  const [session, setSession] = useState<Me | null>(null);
  const [data, setData] = useState<PromoOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The waiting flyer being changed in the form; null while the form makes a new one. */
  const [editing, setEditing] = useState<FlyerView | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await getPromo());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load"));
    }
  }, [t]);
  useEffect(() => {
    me()
      .then(setSession)
      .catch(() => undefined);
    void refresh();
  }, [refresh]);
  // A flyer that is going out counts up while the page is open.
  const live = data?.flyers.some((f) => f.status === "sending") ?? false;
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => void refresh(), 10_000);
    return () => window.clearInterval(id);
  }, [live, refresh]);

  const owner = session?.user.role === "owner" || !!session?.user.platformAdmin;

  return (
    <div className="max-w-5xl">
      <h1 className="text-xl font-semibold">{t("Offers flyer")}</h1>
      <p className="mt-1 text-sm text-slate-600">{t("Send this week's offers on WhatsApp, as a picture and a line of text, to the customers who asked for them.")}</p>
      {error ? <p className="mt-4 text-sm text-red-600">{error}</p> : null}
      {!data && !error ? <p className="mt-6 text-sm text-slate-500">{t("Loading…")}</p> : null}
      {data && !data.enabled ? (
        <div className={`${card} mt-5 max-w-2xl`}>
          <h2 className="font-semibold">{t("This add-on is not switched on for your shop")}</h2>
          <p className="mt-2 text-sm text-slate-600">{t("With the offers flyer you schedule one picture a week and it goes to every customer who agreed to receive your offers. It is sold as a monthly pack of flyers. Ask ordr.ae to switch it on.")}</p>
          {data.subscribers > 0 ? <p className="mt-3 text-sm text-slate-600">{t("{n} customers have already asked for your offers.", { n: data.subscribers })}</p> : null}
        </div>
      ) : null}
      {data?.enabled ? (
        <>
          <Summary data={data} />
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
            <div className="space-y-5">
              {owner ? <NewFlyer key={editing?.id ?? "new"} data={data} editing={editing} onDone={() => setEditing(null)} onSaved={refresh} /> : null}
              <Flyers data={data} owner={owner} editingId={editing?.id ?? null} onEdit={setEditing} onChanged={refresh} />
            </div>
            <Customers data={data} owner={owner} onChanged={refresh} />
          </div>
        </>
      ) : null}
    </div>
  );
}

function Summary({ data }: { data: PromoOverview }) {
  const t = useT();
  const share = data.monthlyLimit > 0 ? Math.min(100, Math.round((data.usedThisMonth / data.monthlyLimit) * 100)) : 0;
  const left = Math.max(0, data.monthlyLimit - data.usedThisMonth);
  const status = data.template?.status;
  const approval =
    status === "approved"
      ? { label: "Approved", cls: "text-green-700", body: "WhatsApp has approved your offers message. Flyers can go out." }
      : status === "rejected"
        ? { label: "Refused", cls: "text-red-700", body: data.template?.reason ? "WhatsApp refused the offers message: {reason}" : "WhatsApp refused the offers message. Ask ordr.ae to look at it." }
        : status
          ? { label: "In review", cls: "text-amber-700", body: "WhatsApp is reviewing your offers message. This usually takes less than a day. A flyer waits until it is approved." }
          : { label: "Not sent in yet", cls: "text-slate-700", body: "Your offers message goes to WhatsApp for review within a few minutes. A flyer waits until it is approved." };
  return (
    <div className="mt-5 grid gap-4 md:grid-cols-3">
      <div className={card}>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("Flyers this month")}</p>
        <p className="mt-2 text-2xl font-semibold tabular-nums">
          {data.usedThisMonth.toLocaleString("en-US")} <span className="text-sm font-normal text-slate-500">{t("of {n}", { n: data.monthlyLimit.toLocaleString("en-US") })}</span>
        </p>
        <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={data.monthlyLimit} aria-valuenow={data.usedThisMonth} aria-label={t("Flyers this month")}>
          <div className={`h-full rounded-full ${share >= 100 ? "bg-red-500" : share >= 80 ? "bg-amber-500" : "bg-brand"}`} style={{ width: `${share}%` }} />
        </div>
        <p className="mt-2 text-xs text-slate-500">{left > 0 ? t("{n} left. One flyer to one customer counts as one.", { n: left.toLocaleString("en-US") }) : t("This month's pack is used up. Sending starts again on the 1st, or ask ordr.ae for a bigger pack.")}</p>
      </div>
      <div className={card}>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("Customers receiving offers")}</p>
        <p className="mt-2 text-2xl font-semibold tabular-nums">{data.subscribers.toLocaleString("en-US")}</p>
        <p className="mt-2 text-xs text-slate-500">
          {data.subscribers * 4 > data.monthlyLimit
            ? t("A flyer every week to this many customers needs more than your pack of {n}. The last customers on the list would be left out.", { n: data.monthlyLimit.toLocaleString("en-US") })
            : t("Only customers who asked for your offers. Each of them can stop with one tap.")}
        </p>
      </div>
      <div className={card}>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{t("WhatsApp approval")}</p>
        <p className={`mt-2 text-2xl font-semibold ${approval.cls}`}>{t(approval.label)}</p>
        <p className="mt-2 text-xs text-slate-500">{t(approval.body, { reason: data.template?.reason ?? "" })}</p>
      </div>
    </div>
  );
}

function NewFlyer({ data, editing, onDone, onSaved }: { data: PromoOverview; editing: FlyerView | null; onDone: () => void; onSaved: () => Promise<void> }) {
  const t = useT();
  const [imageUrl, setImageUrl] = useState(editing?.imageUrl ?? "");
  const [headline, setHeadline] = useState(editing?.headline ?? "");
  const [date, setDate] = useState(() => editing?.date ?? dayIn(data.timezone, 1));
  const [time, setTime] = useState(editing?.time ?? "10:00");
  // Off unless chosen: a flyer that repeats sends last week's prices again if nobody changes it.
  const [repeatWeekly, setRepeatWeekly] = useState(editing?.repeatWeekly ?? false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function pick(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    if (!["image/jpeg", "image/png"].includes(file.type)) return setMessage({ ok: false, text: t("JPEG or PNG only (WhatsApp does not accept other formats).") });
    if (file.size > 5 * 1024 * 1024) return setMessage({ ok: false, text: t("Keep photos under 5 MB.") });
    setUploading(true);
    try {
      setImageUrl((await uploadImage(await readAsDataUrl(file))).url);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : t("Upload failed") });
    } finally {
      setUploading(false);
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!imageUrl) return setMessage({ ok: false, text: t("Upload the flyer picture first.") });
    if (!headline.trim()) return setMessage({ ok: false, text: t("Write a line about this week's offers.") });
    setBusy(true);
    setMessage(null);
    try {
      if (editing) {
        await editFlyer(editing.id, { imageUrl, headline: headline.trim(), date, time, repeatWeekly });
        await onSaved();
        onDone();
        return;
      }
      const f = await createFlyer({ imageUrl, headline: headline.trim(), date, time, repeatWeekly });
      setImageUrl("");
      setHeadline("");
      setMessage({ ok: true, text: t("Scheduled for {when}.", { when: when(f) }) });
      await onSaved();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof ApiError && err.status === 403 ? t("Only the owner can schedule a flyer.") : err instanceof Error ? err.message : t("Could not save") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className={`${card} ${editing ? "ring-2 ring-brand/40" : ""}`} id="flyer-form">
      <h2 className="font-semibold">{t(editing ? "Change the flyer" : "Schedule a flyer")}</h2>
      <div className="mt-4 grid gap-5 sm:grid-cols-[11rem_minmax(0,1fr)]">
        <div>
          <span className="block text-sm font-medium">{t("Flyer picture")}</span>
          <label className="mt-1 flex aspect-[4/5] cursor-pointer items-center justify-center overflow-hidden rounded-md border border-dashed border-slate-300 bg-slate-50 text-center text-xs text-slate-500 hover:border-brand">
            {imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={imageUrl} alt={t("Flyer picture")} className="h-full w-full object-contain" />
            ) : (
              <span className="px-3">{uploading ? t("Uploading…") : t("Choose a picture")}</span>
            )}
            <input type="file" accept="image/jpeg,image/png" className="sr-only" onChange={(e) => void pick(e.target.files?.[0])} />
          </label>
          <span className="mt-1 block text-xs text-slate-500">{t("JPEG or PNG, up to 5 MB. Customers see it large in the chat.")}</span>
        </div>
        <div className="space-y-4">
          <label className="block text-sm font-medium">
            {t("One line about the offers")}
            <textarea value={headline} onChange={(e) => setHeadline(e.target.value)} rows={2} maxLength={HEADLINE_MAX} dir="auto" placeholder={t("Fresh fruit and vegetables at special prices until Sunday")} className={`${inputCls} resize-none`} />
            <span className="mt-1 flex justify-between text-xs font-normal text-slate-500">
              <span>{t("It is sent under the picture, after your shop's name.")}</span>
              <span className="tabular-nums">
                {headline.length}/{HEADLINE_MAX}
              </span>
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              {t("Day")}
              <input type="date" required value={date} min={dayIn(data.timezone)} onChange={(e) => setDate(e.target.value)} className={inputCls} />
            </label>
            <label className="block text-sm font-medium">
              {t("Time")}
              <input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputCls} />
            </label>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" checked={repeatWeekly} onChange={(e) => setRepeatWeekly(e.target.checked)} className="mt-0.5 h-4 w-4" />
            <span>
              <span className="font-medium">{t("Repeat every week")}</span>
              <span className="block text-xs text-slate-500">{t("After it goes out, the same flyer is scheduled for the same day next week. Change its picture and line before then, or the same offers go out again.")}</span>
            </span>
          </label>
        </div>
      </div>
      <p className="mt-4 rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">
        {t("It goes to the {n} customers receiving offers and uses that many flyers from this month's pack. Times are on your shop's clock ({tz}).", { n: data.subscribers.toLocaleString("en-US"), tz: data.timezone })}
      </p>
      {message ? <p className={`mt-3 text-sm ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p> : null}
      <button type="submit" disabled={busy || uploading} className="mt-4 rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
        {busy ? t("Saving…") : t(editing ? "Save changes" : "Schedule flyer")}
      </button>
      {editing ? (
        <button type="button" onClick={onDone} className="ms-2 mt-4 rounded-md border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-50">
          {t("Keep it as it is")}
        </button>
      ) : null}
    </form>
  );
}

function Flyers({ data, owner, editingId, onEdit, onChanged }: { data: PromoOverview; owner: boolean; editingId: string | null; onEdit: (f: FlyerView) => void; onChanged: () => Promise<void> }) {
  const t = useT();
  const [note, setNote] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function cancel(f: FlyerView) {
    if (!window.confirm(t("Cancel this flyer? It will not be sent."))) return;
    setBusy(f.id);
    try {
      await cancelFlyer(f.id);
      setNote(null);
      await onChanged();
    } catch (err) {
      setNote({ id: f.id, ok: false, text: err instanceof Error ? err.message : t("Could not save") });
    } finally {
      setBusy(null);
    }
  }

  async function test(f: FlyerView) {
    const phone = window.prompt(t("Send a test of this flyer to which WhatsApp number? It uses one flyer from your pack."), "+971 ");
    if (!phone || phone.replace(/\D/g, "").length < 8) return;
    setBusy(f.id);
    try {
      const r = await testFlyer(f.id, phone);
      setNote({ id: f.id, ok: true, text: t("Test sent to +{n}.", { n: r.to }) });
    } catch (err) {
      setNote({ id: f.id, ok: false, text: err instanceof Error ? err.message : t("Could not send") });
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className={card}>
      <h2 className="font-semibold">{t("Flyers")}</h2>
      {data.flyers.length === 0 ? <p className="mt-3 text-sm text-slate-500">{t("No flyers yet. Schedule the first one above.")}</p> : null}
      <ul className="mt-2 divide-y divide-slate-100">
        {data.flyers.map((f) => (
          <li key={f.id} className="flex gap-4 py-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.imageUrl} alt="" className="h-20 w-16 shrink-0 rounded-md border border-slate-200 bg-slate-50 object-cover" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[f.status].cls}`}>{t(STATUS[f.status].label)}</span>
                <span className="text-sm font-medium">{when(f)}</span>
                {f.repeatWeekly && f.status === "scheduled" ? <span className="text-xs text-slate-500">{t("Repeats every week")}</span> : null}
              </div>
              <p className="mt-1 text-sm text-slate-700" dir="auto">
                {f.headline}
              </p>
              {f.status === "sent" || f.status === "sending" || f.sent + f.failed > 0 ? (
                <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-600">
                  {(
                    [
                      ["Sent", f.sent],
                      ["Delivered", f.delivered],
                      ["Read", f.read],
                      ["Not delivered", f.failed],
                    ] as const
                  ).map(([label, n]) => (
                    <div key={label} className="flex gap-1">
                      <dt>{t(label)}</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">{n.toLocaleString("en-US")}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {f.note ? <p className={`mt-2 text-xs ${f.status === "failed" || f.skipped > 0 ? "text-red-700" : "text-amber-700"}`}>{f.note}</p> : null}
              {note?.id === f.id ? <p className={`mt-2 text-xs ${note.ok ? "text-green-700" : "text-red-600"}`}>{note.text}</p> : null}
              {owner && f.status === "scheduled" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy === f.id || editingId === f.id}
                    onClick={() => {
                      onEdit(f);
                      document.getElementById("flyer-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50"
                  >
                    {t(editingId === f.id ? "Changing…" : "Change")}
                  </button>
                  <button type="button" disabled={busy === f.id} onClick={() => void test(f)} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
                    {t("Send me a test")}
                  </button>
                  <button type="button" disabled={busy === f.id} onClick={() => void cancel(f)} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
                    {t("Cancel flyer")}
                  </button>
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Customers({ data, owner, onChanged }: { data: PromoOverview; owner: boolean; onChanged: () => Promise<void> }) {
  const t = useT();
  const [list, setList] = useState<Subscriber[] | null>(null);
  const [q, setQ] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async (query: string) => {
    try {
      setList((await getSubscribers(query.trim() || undefined)).subscribers);
    } catch {
      setList([]);
    }
  }, []);
  useEffect(() => {
    const id = window.setTimeout(() => void load(q), q ? 250 : 0);
    return () => window.clearTimeout(id);
  }, [q, load, data.subscribers]);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (phone.replace(/\D/g, "").length < 8) return setMessage({ ok: false, text: t("Write the customer's WhatsApp number.") });
    if (!agreed) return setMessage({ ok: false, text: t("Tick the box to confirm the customer asked for your offers.") });
    setBusy(true);
    setMessage(null);
    try {
      const r = await addSubscriber({ phone, name: name.trim() || undefined });
      setMessage({ ok: true, text: r.added ? t("Added +{n}.", { n: r.waId }) : t("+{n} is already on the list.", { n: r.waId }) });
      setPhone("");
      setName("");
      setAgreed(false);
      await onChanged();
      await load(q);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : t("Could not save") });
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: Subscriber) {
    if (!window.confirm(t("Stop sending offers to +{n}?", { n: s.waId }))) return;
    try {
      await removeSubscriber(s.waId);
      await onChanged();
      await load(q);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : t("Could not save") });
    }
  }

  async function copy() {
    if (!data.joinLink) return;
    try {
      await navigator.clipboard.writeText(data.joinLink);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // The link is on the page to copy by hand.
    }
  }

  return (
    <aside className={card}>
      <h2 className="font-semibold">{t("Customers receiving offers")}</h2>
      <p className="mt-1 text-xs text-slate-500">{t("A customer joins by sending the word OFFERS to your WhatsApp number, or by ticking the box at checkout on your online shop. Sending STOP, or tapping the button under a flyer, takes them off.")}</p>
      {data.joinLink ? (
        <div className="mt-3 rounded-md bg-slate-50 p-3">
          <p className="text-xs font-medium text-slate-700">{t("Link to share or print as a QR code")}</p>
          <p className="mt-1 break-all font-mono text-xs text-slate-600" dir="ltr">
            {data.joinLink}
          </p>
          <button type="button" onClick={() => void copy()} className="mt-2 rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold hover:bg-slate-50">
            {copied ? t("Copied") : t("Copy link")}
          </button>
        </div>
      ) : null}

      {owner ? (
        <form onSubmit={add} className="mt-4 space-y-2 border-t border-slate-100 pt-4">
          <p className="text-sm font-medium">{t("Add a customer")}</p>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} type="tel" inputMode="tel" dir="ltr" placeholder="+971 50 123 4567" maxLength={30} aria-label={t("WhatsApp number")} className={`${inputCls} mt-0`} />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("Name (optional)")} maxLength={80} dir="auto" aria-label={t("Name (optional)")} className={`${inputCls} mt-0`} />
          <label className="flex items-start gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 h-4 w-4" />
            {t("This customer asked to receive our offers on WhatsApp.")}
          </label>
          {message ? <p className={`text-xs ${message.ok ? "text-green-700" : "text-red-600"}`}>{message.text}</p> : null}
          <button type="submit" disabled={busy} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50">
            {busy ? t("Saving…") : t("Add to the list")}
          </button>
        </form>
      ) : null}

      <div className="mt-4 border-t border-slate-100 pt-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search by name or number")} aria-label={t("Search by name or number")} className={`${inputCls} mt-0`} />
        {list && list.length === 0 ? <p className="mt-3 text-sm text-slate-500">{q ? t("Nobody matches.") : t("Nobody has asked for offers yet.")}</p> : null}
        <ul className="mt-2 divide-y divide-slate-100">
          {(list ?? []).map((s) => (
            <li key={s.waId} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium" dir="auto">
                  {s.name || `+${s.waId}`}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {s.name ? (
                    <>
                      <span dir="ltr">+{s.waId}</span>
                      {" · "}
                    </>
                  ) : null}
                  {t(SOURCE[s.source])}
                </p>
              </div>
              {owner ? (
                <button type="button" onClick={() => void remove(s)} className="shrink-0 text-xs font-semibold text-slate-500 hover:text-red-700">
                  {t("Remove")}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {list && data.subscribers > list.length && !q ? <p className="mt-2 text-xs text-slate-500">{t("Showing the latest {n}. Search to find others.", { n: list.length })}</p> : null}
      </div>
    </aside>
  );
}

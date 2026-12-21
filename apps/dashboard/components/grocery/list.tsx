"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { type ListMatch, type ListPhoto, type ShopProduct, shopReadList } from "@/lib/shop";
import { Glyph, Price, ProductImage } from "./parts";
import { useShop } from "./state";

/** A phone photo, scaled down in the browser: a readable list needs far fewer pixels than the camera takes. */
async function shrink(file: File): Promise<ListPhoto> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL("image/jpeg", 0.82);
  return { mediaType: "image/jpeg", data: url.slice(url.indexOf(",") + 1) };
}

interface Listener {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}
const listenerClass = () => {
  const w = window as unknown as { SpeechRecognition?: new () => Listener; webkitSpeechRecognition?: new () => Listener };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

/**
 * The front of the shop: the customer pastes, says or photographs their whole list and gets a
 * basket to review. Nothing is added until they say so.
 */
export function ListBox() {
  const { shop, t, lang, asVisitor, say } = useShop();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<ListMatch[] | null>(null);
  const [canSpeak, setCanSpeak] = useState(false);
  const [listening, setListening] = useState(false);
  const listener = useRef<Listener | null>(null);
  const file = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setCanSpeak(!!listenerClass());
    return () => listener.current?.stop();
  }, []);

  async function build(photo?: ListPhoto) {
    if (busy || (!photo && !text.trim())) return;
    listener.current?.stop();
    setBusy(true);
    try {
      const res = await asVisitor((v) => shopReadList(shop.slug, v.token, { text: text.trim() || undefined, photo, language: lang }));
      setMatches(res.matches);
    } catch (err) {
      say(err instanceof Error ? err.message : t("wrong"));
    } finally {
      setBusy(false);
    }
  }

  function speak() {
    if (listening) {
      listener.current?.stop();
      return;
    }
    const Recognition = listenerClass();
    if (!Recognition) return;
    const r = new Recognition();
    r.lang = lang === "ar" ? "ar-AE" : "en-US";
    r.continuous = true;
    r.interimResults = false;
    r.onresult = (e) => {
      let said = "";
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i]!.isFinal) said += e.results[i]![0]!.transcript;
      if (said.trim()) setText((old) => (old.trim() ? `${old.trimEnd()}, ${said.trim()}` : said.trim()));
    };
    r.onend = () => setListening(false);
    r.onerror = () => setListening(false);
    listener.current = r;
    setListening(true);
    r.start();
  }

  async function photographed(files: FileList | null) {
    const picked = files?.[0];
    if (file.current) file.current.value = "";
    if (!picked) return;
    try {
      await build(await shrink(picked));
    } catch {
      say(t("wrong"));
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void build();
  };

  return (
    <section className="min-w-0">
      <div className="g-hero relative flex h-full flex-col justify-center overflow-hidden rounded-[28px] px-4 py-5 text-white md:px-9 md:py-9">
        <div className="relative md:grid md:grid-cols-[1fr_1.05fr] md:items-center md:gap-9">
          <div>
            <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide">
              <Glyph name="sparkle" size={14} />
              {shop.theme.tagline ?? shop.name}
            </p>
            <h1 className="g-display mt-3.5 text-[29px] font-bold leading-[1.04] md:text-[44px]">{t("listTitle")}</h1>
            <p className="mt-2 max-w-md text-[14px] leading-snug text-white/80 md:mt-3 md:text-[15px] md:leading-relaxed">{t(shop.smartList ? "listIntro" : "listIntroPlain")}</p>
          </div>
          <form onSubmit={submit} className="mt-4 rounded-[22px] bg-white p-2.5 text-[#0F1F17] shadow-[0_24px_60px_-24px_rgba(0,0,0,.55)] md:mt-0">
            <label className="sr-only" htmlFor="shopping-list">
              {t("listTitle")}
            </label>
            <textarea
              id="shopping-list"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void build();
              }}
              rows={4}
              maxLength={4000}
              dir="auto"
              placeholder={t("listPlaceholder")}
              className="block h-[76px] w-full resize-none rounded-[14px] bg-[#F5F7F2] px-3.5 py-3 text-[16px] md:h-auto leading-snug outline-none placeholder:text-[#0F1F17]/40 focus:ring-2 focus:ring-[var(--g-primary)]"
            />
            <div className="mt-2.5 flex items-center gap-2">
              {canSpeak ? (
                <button type="button" onClick={speak} aria-pressed={listening} title={t(listening ? "listListening" : "listSpeak")} aria-label={t(listening ? "listListening" : "listSpeak")} className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition ${listening ? "g-pulse bg-[#E5484D] text-white" : "bg-[#EEF1EA] text-[#0F1F17] hover:bg-[#E1E6DB]"}`}>
                  <Glyph name="mic" />
                </button>
              ) : null}
              {shop.smartList ? (
                <>
                  <button type="button" onClick={() => file.current?.click()} title={t("listPhoto")} aria-label={t("listPhoto")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#EEF1EA] text-[#0F1F17] transition hover:bg-[#E1E6DB]">
                    <Glyph name="camera" />
                  </button>
                  <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => void photographed(e.target.files)} />
                </>
              ) : null}
              <button type="submit" disabled={busy || !text.trim()} className="g-display ms-auto flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-[var(--g-primary)] px-5 text-[15px] font-bold text-[var(--g-on-primary)] transition enabled:hover:brightness-110 disabled:opacity-45 sm:flex-none">
                {busy ? <span className="g-spin h-4 w-4 rounded-full border-2 border-current border-t-transparent" /> : <Glyph name="sparkle" size={17} />}
                <span className="truncate">{t(busy ? "listBuilding" : "listBuild")}</span>
              </button>
            </div>
            {listening ? <p className="px-1.5 pt-2 text-xs font-medium text-[#C2262B]">{t("listListening")}</p> : null}
          </form>
        </div>
        <p className="relative mt-3 line-clamp-2 text-[13px] text-white/65 md:mt-4">
          {t("listTry")}{" "}
          <button type="button" onClick={() => setText(t("listExample"))} className="text-start font-medium text-white underline decoration-white/40 underline-offset-4 hover:decoration-white">
            {t("listExample")}
          </button>
        </p>
      </div>
      {matches ? (
        <Review
          matches={matches}
          onClose={() => setMatches(null)}
          onAdded={() => {
            setMatches(null);
            setText("");
          }}
        />
      ) : null}
    </section>
  );
}

interface Row {
  asked: string;
  quantity: number;
  product?: ShopProduct;
  alternatives: ShopProduct[];
  swapping: boolean;
}

/** The proposed basket: one row per thing asked for, each easy to swap, change or drop before anything is added. */
function Review({ matches, onClose, onAdded }: { matches: ListMatch[]; onClose: () => void; onAdded: () => void }) {
  const { t, addMany, setBasketOpen, say } = useShop();
  const [rows, setRows] = useState<Row[]>(() => matches.map((m) => ({ ...m, swapping: false })));
  const [saving, setSaving] = useState(false);
  const found = rows.filter((r) => r.product);
  const missing = rows.filter((r) => !r.product);
  const total = found.reduce((n, r) => n + r.quantity * r.product!.priceMinor, 0);
  const units = found.reduce((n, r) => n + r.quantity, 0);
  const patch = (row: Row, change: Partial<Row>) => setRows((all) => all.map((r) => (r === row ? { ...r, ...change } : r)));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  async function add() {
    if (saving || found.length === 0) return;
    setSaving(true);
    try {
      await addMany(found.map((r) => ({ productId: r.product!.id, quantity: r.quantity })));
      onAdded();
      setBasketOpen(true);
    } catch (err) {
      say(err instanceof Error ? err.message : t("wrong"));
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={t("reviewTitle")}>
      <button type="button" className="g-fade absolute inset-0 bg-[#06130C]/55" onClick={onClose} aria-label={t("back")} />
      <div className="g-rise relative flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] bg-[#F4F6F1] sm:max-w-xl sm:rounded-[28px]">
        <header className="flex items-start justify-between gap-4 px-5 pb-3 pt-5">
          <div>
            <h2 className="g-display text-2xl font-bold text-[#0F1F17]">{t("reviewTitle")}</h2>
            <p className="mt-0.5 text-sm text-[#0F1F17]/60">{t("reviewFound", { found: found.length, all: rows.length })}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full bg-white p-2 text-[#0F1F17] ring-1 ring-[#0F1F17]/10" aria-label={t("back")}>
            <Glyph name="close" size={18} />
          </button>
        </header>
        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 pb-4">
          {rows.length === 0 || found.length === 0 ? <p className="rounded-2xl bg-white p-4 text-sm text-[#0F1F17]/70">{t("reviewNothing")}</p> : null}
          {found.map((row, i) => (
            <div key={`${row.asked}-${i}`} className="rounded-[20px] bg-white p-3 ring-1 ring-[#0F1F17]/[0.06]">
              <p className="px-0.5 text-[11px] font-semibold uppercase tracking-[0.08em] text-[#0F1F17]/45">
                {t("reviewAsked")} <span className="normal-case tracking-normal text-[#0F1F17]/75" dir="auto">{row.asked}</span>
              </p>
              <div className="mt-2 flex items-center gap-3">
                <ProductImage product={row.product!} className="h-16 w-16 shrink-0 rounded-[12px]" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium leading-tight text-[#0F1F17]" dir="auto">{row.product!.name}</p>
                  <Price minor={row.product!.priceMinor} className="mt-1 block text-[15px] font-bold text-[#0F1F17]" />
                </div>
                <div className="flex shrink-0 items-center rounded-full bg-[#EEF1EA] text-[#0F1F17]">
                  <button type="button" onClick={() => (row.quantity <= 1 ? setRows((all) => all.filter((r) => r !== row)) : patch(row, { quantity: row.quantity - 1 }))} className="flex h-9 w-9 items-center justify-center rounded-full" aria-label={t("remove")}>
                    <Glyph name={row.quantity <= 1 ? "trash" : "minus"} size={16} />
                  </button>
                  <span className="g-display min-w-5 text-center text-sm font-bold tabular-nums">{row.quantity}</span>
                  <button type="button" onClick={() => patch(row, { quantity: Math.min(50, row.quantity + 1) })} className="flex h-9 w-9 items-center justify-center rounded-full" aria-label={t("add")}>
                    <Glyph name="plus" size={16} />
                  </button>
                </div>
              </div>
              {row.alternatives.length > 0 ? (
                <div className="mt-2.5">
                  <button type="button" onClick={() => patch(row, { swapping: !row.swapping })} aria-expanded={row.swapping} className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--g-primary)] ring-1 ring-[var(--g-primary)]/30 hover:bg-[var(--g-primary)]/5">
                    <Glyph name="swap" size={14} />
                    {t(row.swapping ? "reviewKeep" : "reviewSwap")}
                  </button>
                  {row.swapping ? (
                    <ul className="mt-2 space-y-1.5">
                      {row.alternatives.map((alt) => (
                        <li key={alt.id}>
                          <button
                            type="button"
                            onClick={() => patch(row, { product: alt, alternatives: [row.product!, ...row.alternatives.filter((a) => a.id !== alt.id)], swapping: false })}
                            className="flex w-full items-center gap-2.5 rounded-[14px] bg-[#F5F7F2] p-1.5 text-start transition hover:bg-[#EFEBDD]"
                          >
                            <ProductImage product={alt} className="h-11 w-11 shrink-0 rounded-[10px] bg-white" />
                            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[#0F1F17]" dir="auto">{alt.name}</span>
                            <Price minor={alt.priceMinor} className="pe-2 text-[13px] font-bold text-[#0F1F17]" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
            </div>
          ))}
          {missing.length > 0 ? (
            <div className="rounded-[20px] border border-dashed border-[#0F1F17]/20 p-3.5">
              <p className="text-xs font-semibold text-[#0F1F17]/55">{t("reviewNone")}</p>
              <p className="mt-1 text-sm text-[#0F1F17]" dir="auto">{missing.map((r) => r.asked).join(" · ")}</p>
            </div>
          ) : null}
        </div>
        <footer className="border-t border-[#0F1F17]/10 bg-white px-4 py-3.5">
          <button type="button" onClick={() => void add()} disabled={saving || found.length === 0} className="g-display flex h-13 w-full items-center justify-between gap-3 rounded-full bg-[var(--g-primary)] px-6 py-3.5 text-[15px] font-bold text-[var(--g-on-primary)] transition enabled:hover:brightness-110 disabled:opacity-45">
            <span>{t("reviewAdd", { n: units })}</span>
            <Price minor={total} />
          </button>
        </footer>
      </div>
    </div>
  );
}

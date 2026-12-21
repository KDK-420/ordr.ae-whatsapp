"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { getSession, sendMessage, type WebMessage } from "@/lib/webchat";
import { waFormat } from "@/lib/wa-format";
import { Glyph } from "./parts";
import { useShop } from "./state";

/**
 * The shop's assistant in a corner of the page. It is the same assistant as on WhatsApp and it
 * fills the same basket as the page: after each answer the basket on screen is read again.
 */
const OPEN_EVENT = "ordr:assistant";
/** Opens the assistant's chat from anywhere on the page. */
export const openAssistant = () => window.dispatchEvent(new Event(OPEN_EVENT));

export function Assistant() {
  const { shop, t, lang, asVisitor, refresh, basketOpen } = useShop();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_EVENT, onOpen);
  }, []);
  const [messages, setMessages] = useState<WebMessage[]>([]);
  const [human, setHuman] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // The thread so far, when the visitor opens the chat again.
  useEffect(() => {
    if (!open) return;
    asVisitor((v) => getSession(v.id, v.token)).then(
      (s) => {
        setMessages(s.messages);
        setHuman(s.status === "human");
      },
      () => undefined,
    );
    input.current?.focus();
  }, [open, asVisitor]);

  // A person from the shop answers outside our requests: look for their replies now and then.
  useEffect(() => {
    if (!open || !human) return;
    const id = setInterval(() => {
      asVisitor((v) => getSession(v.id, v.token)).then((s) => setMessages(s.messages), () => undefined);
    }, 5000);
    return () => clearInterval(id);
  }, [open, human, asVisitor]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length, busy, open]);

  async function send(e: FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    const clientMessageId = crypto.randomUUID();
    setBusy(true);
    setError(null);
    setText("");
    setMessages((all) => [...all, { id: clientMessageId, role: "customer", text: body, createdAt: new Date().toISOString() }]);
    try {
      const next = await asVisitor((v) => sendMessage(v.id, v.token, body, clientMessageId));
      setMessages(next.messages);
      setHuman(next.status === "human");
      await refresh().catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("wrong"));
      setMessages((all) => all.filter((m) => m.id !== clientMessageId));
      setText(body);
    } finally {
      setBusy(false);
    }
  }

  if (!shop.assistant) return null;
  if (!open) {
    if (basketOpen) return null;
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("assistantOpen")}
        className="g-display fixed bottom-[5.25rem] end-3 z-30 flex h-[52px] items-center gap-2 rounded-full bg-[#0F1F17] px-4 text-sm font-bold text-white shadow-[0_14px_34px_-10px_rgba(6,19,12,.7)] transition hover:scale-[1.03] md:bottom-6 md:end-6"
      >
        <Glyph name="sparkle" size={20} className="text-[#FFC83D]" />
        <span className="hidden sm:inline">{t("assistantOpen")}</span>
      </button>
    );
  }
  return (
    <div className="g-rise fixed inset-x-0 bottom-0 z-40 flex h-[82dvh] flex-col overflow-hidden rounded-t-[26px] bg-[#F4F6F1] shadow-[0_-20px_60px_-20px_rgba(6,19,12,.55)] ring-1 ring-[#0F1F17]/10 md:inset-x-auto md:bottom-6 md:end-6 md:h-[600px] md:max-h-[80dvh] md:w-[390px] md:rounded-[26px]" role="dialog" aria-label={t("assistant")}>
      <header className="flex items-center gap-3 bg-[#0F1F17] px-4 py-3.5 text-white">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-[#FFC83D]">
          <Glyph name="sparkle" size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="g-display truncate text-[15px] font-bold leading-tight">{t("assistant")}</p>
          <p className="truncate text-xs text-white/60">{shop.name}</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-white/10" aria-label={t("back")}>
          <Glyph name="close" size={18} />
        </button>
      </header>
      <div className="flex-1 space-y-2 overflow-y-auto px-3.5 py-4">
        {messages.length === 0 ? <p className="rounded-[18px] rounded-ss-md bg-white px-4 py-3 text-sm leading-relaxed text-[#0F1F17]/75 ring-1 ring-[#0F1F17]/[0.06]">{t("assistantHint")}</p> : null}
        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === "customer" ? "justify-end" : "justify-start"}`}>
            <div dir="auto" className={`max-w-[86%] whitespace-pre-wrap break-words px-3.5 py-2.5 text-sm leading-relaxed ${m.role === "customer" ? "rounded-[18px] rounded-ee-md bg-[var(--g-primary)] text-[var(--g-on-primary)]" : "rounded-[18px] rounded-ss-md bg-white text-[#0F1F17] ring-1 ring-[#0F1F17]/[0.06]"}`}>
              {m.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.imageUrl} alt="" referrerPolicy="no-referrer" className="mb-1.5 max-h-48 rounded-xl bg-white object-contain" />
              ) : null}
              {waFormat(m.text, m.id)}
            </div>
          </div>
        ))}
        {busy ? (
          <div className="flex justify-start">
            <p className="flex items-center gap-2 rounded-[18px] rounded-ss-md bg-white px-3.5 py-2.5 text-sm text-[#0F1F17]/60 ring-1 ring-[#0F1F17]/[0.06]">
              <span className="g-spin h-3.5 w-3.5 rounded-full border-2 border-[var(--g-primary)] border-t-transparent" />
              {t("thinking")}
            </p>
          </div>
        ) : null}
        {error ? <p className="text-center text-xs text-[#B42318]">{error}</p> : null}
        <div ref={bottom} />
      </div>
      <form onSubmit={send} className="flex items-center gap-2 border-t border-[#0F1F17]/10 bg-white p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} dir="auto" placeholder={t("typeMessage")} aria-label={t("typeMessage")} className="h-11 min-w-0 flex-1 rounded-full bg-[#F4F6F1] px-4 text-[16px] text-[#0F1F17] outline-none placeholder:text-[#0F1F17]/40 focus:ring-2 focus:ring-[var(--g-primary)]" />
        <button type="submit" disabled={busy || !text.trim()} aria-label={t("send")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--g-primary)] text-[var(--g-on-primary)] disabled:opacity-40">
          <Glyph name="send" size={18} className="rtl:-scale-x-100" />
        </button>
      </form>
    </div>
  );
}

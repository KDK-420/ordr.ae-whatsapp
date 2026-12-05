"use client";

import { type FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, type AssistantActionView, type ConversationView, draftReply, getThread, listConversations, type MessageView, replyToConversation, resolveConversationRequest, setConversationStatus, typingInConversation } from "@/lib/api";
import { isMuted, playChime, setMuted, unlockChime } from "@/lib/chime";
import { age } from "@/lib/format";
import { useT } from "@/lib/i18n";
import { waFormat } from "@/lib/wa-format";

/** An inbound photo: the API serves its bytes at /media/:messageId, the session cookie travels along. */
function isImage(payload: unknown): boolean {
  const p = payload as { kind?: unknown; mediaType?: unknown } | null;
  return !!p && typeof p === "object" && p.kind === "media" && p.mediaType === "image";
}

/** A photo the bot or an agent sent: the Cloud API payload carries its public link. */
function sentImageLink(payload: unknown): string | null {
  const p = payload as { type?: unknown; image?: { link?: unknown } } | null;
  return p && typeof p === "object" && p.type === "image" && typeof p.image?.link === "string" ? p.image.link : null;
}

const LIST_POLL_MS = 8000;
const THREAD_POLL_MS = 4000;
/** While the composer holds text, this heartbeat keeps the bot from answering the thread. The API holds for ~8 s per beat. */
const TYPING_BEAT_MS = 3000;

const STATUS_BADGE: Record<ConversationView["status"], { label: string; cls: string }> = {
  bot: { label: "Bot", cls: "bg-slate-100 text-slate-600" },
  human: { label: "Taken over", cls: "bg-amber-100 text-amber-800" },
  closed: { label: "Closed", cls: "bg-slate-200 text-slate-500" },
};

/** A customer is waiting for a person on this thread. */
const waiting = (c: ConversationView) => !!c.openRequest;

const isWebId = (waId: string | undefined) => !!waId && waId.startsWith("web:");
type T = (en: string, vars?: Record<string, string | number>) => string;
const name = (c: ConversationView, t: T) => c.customer?.name || (isWebId(c.customer?.waId) ? t("Web visitor") : c.customer?.waId ? `+${c.customer.waId}` : t("Customer"));
const initial = (c: ConversationView, t: T) => (name(c, t).replace(/^\+/, "").trim()[0] ?? "?").toUpperCase();

/** Phones show the list or one chat, not both. */
const isNarrow = () => typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;

/** Browser notification for a thread the bot just handed over, when the person allowed them. Silent anywhere notifications are unsupported or denied. */
function notifyHandoff(c: ConversationView, t: T): void {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const n = new Notification(t("{name} needs a person", { name: name(c, t) }), { body: c.openRequest?.reason ?? c.lastMessage?.preview ?? t("Open the inbox to reply"), tag: `handoff-${c.id}` });
    n.onclick = () => window.focus();
  } catch {
    // Some browsers throw from the constructor outside a service worker; nothing to do.
  }
}

export function Inbox() {
  const t = useT();
  const [conversations, setConversations] = useState<ConversationView[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [thread, setThread] = useState<{ conversation: ConversationView; messages: MessageView[]; actions?: AssistantActionView[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [notifications, setNotifications] = useState<NotificationPermission | "unsupported">("unsupported");
  const [muted, setMutedState] = useState(false);
  /** Open requests already seen, so only a new one notifies; null until the first list has loaded. */
  const seenHuman = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (typeof Notification !== "undefined") setNotifications(Notification.permission);
    setMutedState(isMuted());
    // The chime may only sound after the person has interacted with the page; any click or key unlocks it.
    const unlock = () => unlockChime();
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  // On phones a chat is a screen of its own: opening one adds a history entry so the back gesture returns to the list.
  useEffect(() => {
    const onPop = (e: PopStateEvent) => setSelected((e.state as { inboxThread?: string } | null)?.inboxThread ?? null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  function open(id: string) {
    if (id === selected) return;
    if (isNarrow()) window.history.pushState({ inboxThread: id }, "");
    setSelected(id);
  }

  function backToList() {
    if ((window.history.state as { inboxThread?: string } | null)?.inboxThread) window.history.back();
    else setSelected(null);
  }

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    setMutedState(next);
    unlockChime();
  }

  const refreshList = useCallback(async () => {
    try {
      const data = await listConversations();
      setConversations(data.conversations);
      setError(null);
      const human = data.conversations.filter(waiting);
      if (seenHuman.current) {
        const fresh = human.filter((c) => !seenHuman.current!.has(c.openRequest!.id));
        if (fresh.length > 0) playChime();
        for (const c of fresh) notifyHandoff(c, t);
      }
      seenHuman.current = new Set(human.map((c) => c.openRequest!.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not load conversations"));
    } finally {
      setLoaded(true);
    }
  }, [t]);

  const refreshThread = useCallback(async (id: string) => {
    try {
      setThread(await getThread(id));
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setSelected(null);
    }
  }, []);

  useEffect(() => {
    void refreshList();
    const timer = setInterval(() => void refreshList(), LIST_POLL_MS);
    return () => clearInterval(timer);
  }, [refreshList]);

  useEffect(() => {
    if (!selected) {
      setThread(null);
      return;
    }
    setThread((cur) => (cur && cur.conversation.id === selected ? cur : null));
    void refreshThread(selected);
    const timer = setInterval(() => void refreshThread(selected), THREAD_POLL_MS);
    return () => clearInterval(timer);
  }, [selected, refreshThread]);

  return (
    // The shell gives the inbox the rest of the screen; the single row is capped at that height (minmax(0,1fr)) so only the lists scroll.
    // Phones show the list or the open chat; from md up both sit side by side.
    <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)] overflow-hidden bg-white md:grid-cols-[20rem_1fr] md:rounded-lg md:border md:border-slate-200">
      <aside className={`min-h-0 flex-col md:flex md:border-e md:border-slate-200 ${selected ? "hidden" : "flex"}`}>
        <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
          <h1 className="font-semibold">{t("Inbox")}</h1>
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <button type="button" onClick={toggleMute} className="rounded-md border border-slate-300 px-2 py-0.5 hover:border-slate-400" title={muted ? t("Sound is off for handoffs; click to turn it on") : t("A chime plays when the bot hands a chat over; click to mute")} aria-pressed={muted}>
              {muted ? t("Sound off") : t("Sound on")}
            </button>
            {notifications === "default" ? (
              <button type="button" onClick={() => void Notification.requestPermission().then(setNotifications)} className="rounded-md border border-slate-300 px-2 py-0.5 hover:border-slate-400" title={t("Get a desktop notification when the bot hands a chat over")}>
                {t("Notify me")}
              </button>
            ) : null}
            {error ? <span className="text-red-600">{error}</span> : t("{n} chats", { n: conversations.length })}
          </span>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {loaded && conversations.length === 0 ? <li className="px-4 py-8 text-center text-sm text-slate-400">{t("No conversations yet")}</li> : null}
          {conversations.map((c) => {
            const badge = STATUS_BADGE[c.status];
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => open(c.id)}
                  className={`flex w-full items-center gap-3 border-b border-slate-100 px-4 py-3 text-start hover:bg-slate-50 active:bg-slate-100 ${selected === c.id ? "md:bg-slate-100" : ""}`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${waiting(c) || c.status === "human" ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}
                  >
                    {initial(c, t)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className={`truncate text-sm ${waiting(c) ? "font-semibold" : "font-medium"}`}>{name(c, t)}</span>
                      <span className="shrink-0 text-xs text-slate-400">{c.lastMessage ? age(c.lastMessage.createdAt, Date.now(), t) : age(c.updatedAt, Date.now(), t)}</span>
                    </span>
                    <span className="mt-1 flex items-center justify-between gap-2">
                      <span className="truncate text-xs text-slate-500" dir="auto">
                        {c.lastMessage ? `${c.lastMessage.direction === "out" ? t("You: ") : ""}${c.lastMessage.preview}` : t("No messages")}
                      </span>
                      {waiting(c) ? (
                        <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800" title={c.openRequest?.reason}>
                          {t("Waiting {age}", { age: age(c.openRequest!.createdAt, Date.now(), t) })}
                        </span>
                      ) : (
                        <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}>{t(badge.label)}</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>

      <section className={`min-h-0 flex-col md:flex ${selected ? "flex" : "hidden"}`}>
        {thread ? (
          <Thread
            key={thread.conversation.id}
            conversation={thread.conversation}
            messages={thread.messages}
            actions={thread.actions ?? []}
            onBack={backToList}
            onChange={async () => {
              await refreshThread(thread.conversation.id);
              await refreshList();
            }}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">{selected ? t("Loading…") : t("Pick a conversation")}</div>
        )}
      </section>
    </div>
  );
}

/** One line for something the assistant did, so staff can tell a real booking from a reply that only says so. */
function ActionLine({ action: a }: { action: AssistantActionView }) {
  const t = useT();
  return (
    <div className="flex justify-center">
      <div dir="auto" title={t("Recorded by the assistant when it wrote the next reply")} className={`max-w-[90%] rounded-full border px-3 py-1 text-center text-[11px] ${a.ok ? "border-slate-200 bg-white text-slate-600" : "border-red-200 bg-red-50 text-red-700"}`}>
        <span className="font-medium">{t("Assistant · {label}", { label: a.label })}</span>
        {a.result ? `: ${a.result}` : a.ok ? "" : `: ${t("did not go through")}`}
      </div>
    </div>
  );
}

function Thread({ conversation, messages, actions, onBack, onChange }: { conversation: ConversationView; messages: MessageView[]; actions: AssistantActionView[]; onBack: () => void; onChange: () => Promise<void> }) {
  const t = useT();
  // An action is recorded just before the reply that reports it: it is drawn above that reply, or at the end while the reply is on its way.
  const placed = useMemo(() => {
    const before = new Map<string, AssistantActionView[]>();
    const tail: AssistantActionView[] = [];
    for (const a of actions) {
      const reply = messages.find((m) => m.direction === "out" && m.createdAt >= a.at);
      if (reply) before.set(reply.id, [...(before.get(reply.id) ?? []), a]);
      else tail.push(a);
    }
    return { before, tail };
  }, [messages, actions]);

  const [draft, setDraft] = useState("");
  const [replyTo, setReplyTo] = useState<MessageView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const lastId = messages.at(-1)?.id;

  // While there is text in the composer, tell the API someone is typing so the bot holds its reply on this thread.
  useEffect(() => {
    if (!draft.trim()) return;
    const beat = () => void typingInConversation(conversation.id).catch(() => undefined);
    beat();
    const timer = setInterval(beat, TYPING_BEAT_MS);
    return () => clearInterval(timer);
  }, [draft, conversation.id]);

  useEffect(() => {
    // Scroll the message list itself, not every ancestor: scrollIntoView would also drag the page and hide the header.
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await replyToConversation(conversation.id, draft.trim(), replyTo?.id);
      setDraft("");
      setReplyTo(null);
      await onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not send"));
    } finally {
      setBusy(false);
    }
  }

  /** Asks the assistant for a reply; whatever is typed already becomes the instruction for it. */
  async function suggest() {
    setBusy(true);
    setError(null);
    try {
      const { text } = await draftReply(conversation.id, draft.trim() || undefined);
      setDraft(text);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 503 ? t("AI drafting is off: set ANTHROPIC_API_KEY on the server.") : err instanceof Error ? err.message : t("Could not draft"));
    } finally {
      setBusy(false);
    }
  }

  async function resolve() {
    setBusy(true);
    setError(null);
    try {
      await resolveConversationRequest(conversation.id);
      await onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not resolve"));
    } finally {
      setBusy(false);
    }
  }

  function quote(m: MessageView) {
    setReplyTo(m);
    composer.current?.focus();
  }

  async function setStatus(status: ConversationView["status"]) {
    setBusy(true);
    try {
      await setConversationStatus(conversation.id, status);
      await onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Could not update"));
    } finally {
      setBusy(false);
    }
  }

  const badge = STATUS_BADGE[conversation.status];
  return (
    <>
      <header className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-2 py-2.5 md:gap-3 md:px-4 md:py-3">
        <button type="button" onClick={onBack} aria-label={t("Back to chats")} className="-ms-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 md:hidden">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{name(conversation, t)}</span>
            <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-medium ${badge.cls}`}>{t(badge.label)}</span>
          </div>
          <div className="truncate text-xs text-slate-500">
            {isWebId(conversation.customer?.waId) ? (
              t("Web chat")
            ) : conversation.customer?.waId ? (
              <a href={`https://wa.me/${conversation.customer.waId}`} target="_blank" rel="noreferrer" className="underline">
                +{conversation.customer.waId}
              </a>
            ) : null}
            {conversation.lastInboundAt ? ` · ${t("last wrote {age} ago", { age: age(conversation.lastInboundAt, Date.now(), t) })}` : null}
          </div>
        </div>
        <div className="flex shrink-0 gap-1.5 md:gap-2">
          {conversation.status === "human" ? (
            <button type="button" disabled={busy} onClick={() => setStatus("bot")} className="whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:border-slate-400 disabled:opacity-50 md:px-3">
              <span className="md:hidden">{t("To bot")}</span>
              <span className="hidden md:inline">{t("Hand back to bot")}</span>
            </button>
          ) : conversation.status === "bot" ? (
            <button type="button" disabled={busy} onClick={() => setStatus("human")} className="whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:border-slate-400 disabled:opacity-50 md:px-3">
              {t("Take over")}
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={() => setStatus("bot")} className="whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:border-slate-400 disabled:opacity-50 md:px-3">
              {t("Reopen")}
            </button>
          )}
          {conversation.status !== "closed" ? (
            <button type="button" disabled={busy} onClick={() => setStatus("closed")} className="whitespace-nowrap rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:border-slate-400 disabled:opacity-50 md:px-3">
              {t("Close")}
            </button>
          ) : null}
        </div>
      </header>

      {conversation.openRequest ? (
        <div className="flex shrink-0 items-start gap-3 border-b border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 md:px-4">
          <div className="min-w-0 flex-1">
            <span className="font-semibold">{t("Waiting for a person for {age}", { age: age(conversation.openRequest.createdAt, Date.now(), t) })}</span>
            {conversation.openRequest.reason ? <span> · {conversation.openRequest.reason}</span> : null}
            {conversation.openRequest.preview ? <div className="truncate text-amber-800/80">&ldquo;{conversation.openRequest.preview}&rdquo;</div> : null}
            <div className="text-amber-800/70">{t("The bot keeps answering everything else. Replying here resolves it; use Resolve if you handled it by phone.")}</div>
          </div>
          <button type="button" disabled={busy} onClick={() => void resolve()} className="shrink-0 rounded-md border border-amber-300 bg-white px-2.5 py-1 font-medium text-amber-900 hover:border-amber-400 disabled:opacity-50">
            {t("Resolve")}
          </button>
        </div>
      ) : null}

      <div ref={list} className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain bg-slate-50 px-3 py-3 md:px-4 md:py-4">
        {messages.map((m) => (
          <Fragment key={m.id}>
          {placed.before.get(m.id)?.map((a) => <ActionLine key={a.id} action={a} />)}
          <div className={`group flex items-end gap-1 ${m.direction === "out" ? "justify-end" : "justify-start"}`}>
            {m.direction === "out" && conversation.windowOpen ? <ReplyButton onClick={() => quote(m)} /> : null}
            <div
              dir="auto"
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm shadow-sm md:max-w-[75%] ${
                m.direction === "out" ? "rounded-br-sm bg-green-100 text-green-950" : "rounded-bl-sm bg-white text-slate-900"
              }`}
            >
              {m.quoted ? (
                <div className={`mb-1.5 border-s-2 ps-2 text-xs ${m.direction === "out" ? "border-green-600/50 text-green-900/80" : "border-slate-400 text-slate-600"}`}>
                  <div className="font-semibold">{m.quoted.direction === "in" ? name(conversation, t) : t("You")}</div>
                  <div className="line-clamp-2">{m.quoted.preview}</div>
                </div>
              ) : null}
              {m.direction === "in" && isImage(m.payload) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/merchant/conversations/${encodeURIComponent(conversation.id)}/media/${encodeURIComponent(m.id)}`} alt={m.preview} className="mb-1 max-h-64 rounded-lg" loading="lazy" />
              ) : null}
              {m.direction === "out" && sentImageLink(m.payload) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sentImageLink(m.payload)!} alt={m.preview} className="mb-1 max-h-64 rounded-lg" loading="lazy" />
              ) : null}
              {m.preview ? waFormat(m.preview, m.id) : <span className="italic text-slate-400">[{m.kind}]</span>}
              <div className={`mt-1 text-[10px] ${m.direction === "out" ? "text-green-700/70" : "text-slate-400"}`}>
                {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                {m.direction === "out" && m.status ? ` · ${t(m.status)}` : ""}
              </div>
            </div>
            {m.direction === "in" && conversation.windowOpen ? <ReplyButton onClick={() => quote(m)} /> : null}
          </div>
          </Fragment>
        ))}
        {placed.tail.map((a) => (
          <ActionLine key={a.id} action={a} />
        ))}
      </div>

      {/* Bottom padding clears the iPhone home indicator when the dashboard runs from the home screen. */}
      <form onSubmit={send} className="relative shrink-0 border-t border-slate-200 bg-white px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:p-3">
        {conversation.windowOpen ? (
          <div className="flex items-end gap-1.5 md:gap-2">
            {replyTo ? (
              <div className="absolute inset-x-2 -translate-y-full md:inset-x-3">
                <div className="mb-1 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs">
                  <div className="min-w-0 flex-1 border-s-2 border-brand ps-2">
                    <div className="font-semibold text-slate-700">{t("Replying to {name}", { name: replyTo.direction === "in" ? name(conversation, t) : t("yourself") })}</div>
                    <div className="truncate text-slate-500">{replyTo.preview || `[${replyTo.kind}]`}</div>
                  </div>
                  <button type="button" onClick={() => setReplyTo(null)} className="px-1 text-slate-400 hover:text-slate-700" aria-label={t("Cancel reply")}>
                    ✕
                  </button>
                </div>
              </div>
            ) : null}
            <textarea
              ref={composer}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends on a keyboard; Shift+Enter (and the phone's return key on a narrow screen) adds a line.
                if (e.key === "Enter" && !e.shiftKey && !isNarrow()) {
                  e.preventDefault();
                  e.currentTarget.form?.requestSubmit();
                }
              }}
              rows={1}
              placeholder={t("Reply as the business…")}
              dir="auto"
              aria-label={t("Reply")}
              // 16px on phones: iOS zooms the page into any smaller input when it is focused.
              className="max-h-32 min-h-10 flex-1 resize-none rounded-2xl border border-slate-300 px-3 py-2 text-base [field-sizing:content] outline-none focus:border-brand md:rounded-md md:text-sm"
            />
            <button
              type="button"
              disabled={busy}
              onClick={suggest}
              title={t("Let the assistant draft a reply from the conversation; type a hint first to steer it")}
              aria-label={t("Draft a reply with AI")}
              className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-slate-300 px-3 text-sm font-medium hover:border-slate-400 disabled:opacity-50 md:rounded-md"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                <path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z" />
              </svg>
              <span className="hidden md:inline">{t("Draft with AI")}</span>
            </button>
            <button
              type="submit"
              disabled={busy || !draft.trim()}
              aria-label={t("Send")}
              className="flex h-10 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-brand px-3 text-sm font-semibold text-white hover:bg-brand-dark disabled:opacity-50 md:rounded-md md:px-4"
            >
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" className="md:hidden">
                <path d="M3.4 20.4l17.4-7.5c.8-.4.8-1.5 0-1.8L3.4 3.6c-.7-.3-1.4.3-1.2 1l1.8 6.4c.1.4.4.7.8.7l8.2 1.3-8.2 1.3c-.4.1-.7.3-.8.7l-1.8 6.4c-.2.7.5 1.3 1.2 1z" />
              </svg>
              <span className="hidden md:inline">{t("Send")}</span>
            </button>
          </div>
        ) : (
          <p className="text-xs text-slate-500">
            {conversation.lastInboundAt ? t("The customer last wrote {age} ago.", { age: age(conversation.lastInboundAt, Date.now(), t) }) : t("The customer has never written.")}{" "}
            {t("WhatsApp allows free replies only within 24 hours of their last message; order updates still go out as templates.")}
          </p>
        )}
        {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
      </form>
    </>
  );
}

/** Small "reply to this message" affordance next to a bubble; always visible on phones, on hover elsewhere. */
function ReplyButton({ onClick }: { onClick: () => void }) {
  const t = useT();
  return (
    <button
      type="button"
      onClick={onClick}
      title={t("Reply to this message")}
      aria-label={t("Reply to this message")}
      className="mb-4 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-200 hover:text-slate-700 md:opacity-0 md:group-hover:opacity-100 md:focus:opacity-100"
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 17l-5-5 5-5" />
        <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
      </svg>
    </button>
  );
}

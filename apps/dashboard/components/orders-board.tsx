"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, listOrders, me, type OrderView, type StateMachine, transitionOrder } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { EventBadges, EventPanel, eventTimeLine } from "./events/event-panel";
import { MoneyPanel } from "./money-panel";
import { isUrgent, TravelPanel } from "./travel-panel";
import { dateKey } from "./calendar-month";
import { age, dayOf, DESTRUCTIVE_EVENTS, EVENT_LABEL, label, money, STATUS_LABEL } from "@/lib/format";
import { fulfillmentLabel, orderWords } from "@/lib/vertical";

/** "Thu 24 Dec → Sun 27 Dec · 3 nights · 2 guests · Palm Lagoon" for a stay, in the tenant's zone. */
function stayLine(order: OrderView, t: (en: string, v?: Record<string, string | number>) => string, tz = "Asia/Dubai"): string | null {
  if (order.kind !== "stay" || !order.scheduledAt || !order.checkOutAt) return null;
  const nights = Math.max(1, Math.round((Date.parse(order.checkOutAt) - Date.parse(order.scheduledAt)) / 86_400_000));
  return [`${dayOf(order.scheduledAt, tz)} → ${dayOf(order.checkOutAt, tz)}`, t(nights === 1 ? "{n} night" : "{n} nights", { n: nights }), order.guests ? t(order.guests === 1 ? "{n} guest" : "{n} guests", { n: order.guests }) : null, order.propertyName ?? null].filter(Boolean).join(" · ");
}

const POLL_MS = 8000;

interface Column {
  key: string;
  title: string;
  statuses: string[];
}

/** Kitchen layout for the restaurant states; anything else is laid out from the state machine. */
const RESTAURANT_COLUMNS: Column[] = [
  { key: "new", title: "New", statuses: ["placed"] },
  { key: "progress", title: "In progress", statuses: ["accepted", "preparing"] },
  { key: "ready", title: "Ready", statuses: ["ready", "out_for_delivery"] },
  { key: "done", title: "Done (24 h)", statuses: ["delivered", "completed", "cancelled", "rejected"] },
];

/** Generic layout: the initial state, the other active states in machine order, then terminal ones. */
function columnsFor(states: StateMachine | null): Column[] {
  if (!states) return RESTAURANT_COLUMNS;
  const known = new Set(RESTAURANT_COLUMNS.flatMap((c) => c.statuses));
  if (states.states.every((s) => known.has(s))) return RESTAURANT_COLUMNS;
  const terminal = new Set(states.terminal);
  const active = states.states.filter((s) => s !== states.initial && !terminal.has(s));
  return [
    { key: "new", title: label(STATUS_LABEL, states.initial), statuses: [states.initial] },
    ...active.map((s) => ({ key: s, title: label(STATUS_LABEL, s), statuses: [s] })),
    { key: "done", title: "Done (24 h)", statuses: states.terminal },
  ];
}

/** `kind` "shop" is the counter and web orders of an events business that also sells coffee; otherwise the board shows what the business takes (events for an events business). */
export function OrdersBoard({ kind }: { kind?: "shop" } = {}) {
  const t = useT();
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [states, setStates] = useState<StateMachine | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState("all");
  const [updatedAt, setUpdatedAt] = useState<Date>();
  const [busy, setBusy] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  /** The kind of business, for its own words on the cards ("At the academy"). */
  const [blueprintId, setBlueprintId] = useState<string | undefined>(undefined);
  const [tz, setTz] = useState("Asia/Dubai");
  /** Which orders this board asks for: set once the business is known, so a mixed business never flashes the other list. */
  const [ask, setAsk] = useState<"events" | "shop" | undefined | null>(null);
  const shop = kind === "shop";
  // The shop board speaks of plain orders; the events board of events.
  const words = orderWords(shop ? undefined : blueprintId);

  useEffect(() => {
    me()
      .then((s) => {
        setBlueprintId(s.tenant?.blueprintId);
        if (s.tenant?.timezone) setTz(s.tenant.timezone);
        const mixed = s.tenant?.blueprintId === "events" && (s.tenant.suite?.some((m) => m !== "whatsapp") ?? false);
        setAsk(shop ? "shop" : mixed ? "events" : undefined);
      })
      .catch(() => setAsk(shop ? "shop" : undefined));
  }, [shop]);

  const refresh = useCallback(async () => {
    if (ask === null) return;
    try {
      const data = await listOrders("board", ask);
      setOrders(data.orders);
      setStates(data.states);
      setUpdatedAt(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(words.loadError));
    } finally {
      setLoaded(true);
    }
  }, [ask]);

  useEffect(() => {
    void refresh();
    const poll = setInterval(() => void refresh(), POLL_MS);
    const clock = setInterval(() => setTick((t) => t + 1), 30_000);
    return () => {
      clearInterval(poll);
      clearInterval(clock);
    };
  }, [refresh]);

  async function apply(order: OrderView, event: string) {
    if (DESTRUCTIVE_EVENTS.has(event) && !window.confirm(t(words.confirmAction, { action: t(label(EVENT_LABEL, event)), n: order.number }))) return;
    // Confirming an event promises it to the customer: the office is asked twice when the advance has not been written down.
    if (event === "confirm" && order.event && order.event.depositMinor > 0 && !order.event.depositPaid && !window.confirm(t("The advance payment for event #{n} has not been recorded yet. Confirm it anyway?", { n: order.number }))) return;
    setBusy(`${order.id}:${event}`);
    try {
      const updated = await transitionOrder(order.id, event);
      setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) await refresh();
      else setError(err instanceof Error ? err.message : t("Action failed"));
    } finally {
      setBusy(null);
    }
  }

  const isEvents = !shop && blueprintId === "events";
  const filters = useMemo(() => {
    const today = dateKey(new Date(), tz);
    return [
      { id: "all", title: "All events", rows: orders },
      { id: "today", title: "Today", rows: orders.filter((o) => o.scheduledAt && dateKey(new Date(o.scheduledAt), tz) === today) },
      { id: "advance", title: "Awaiting advance", rows: orders.filter((o) => !o.isTerminal && o.event && o.event.depositMinor > 0 && !o.event.depositPaid) },
      { id: "team", title: "Needs staff", rows: orders.filter((o) => !o.isTerminal && o.event?.staffing?.roles.some((r) => r.accepted < r.count)) },
    ];
  }, [orders, tz]);
  const visible = isEvents ? filters.find((f) => f.id === filter)?.rows ?? orders : orders;
  const columns = useMemo(() => {
    const layout = columnsFor(states);
    const known = new Set(layout.flatMap((c) => c.statuses));
    const other = visible.filter((o) => !known.has(o.status));
    // Events are read by their date: the next one first. Everything else keeps the order it arrived in.
    const byDate = (rows: OrderView[]) => (rows.some((o) => o.event) ? [...rows].sort((a, b) => (a.scheduledAt ?? "").localeCompare(b.scheduledAt ?? "")) : rows);
    const cols = layout.map((c) => ({ ...c, orders: byDate(visible.filter((o) => c.statuses.includes(o.status))) }));
    return other.length ? [...cols, { key: "other", title: "Other", statuses: [], orders: other }] : cols;
  }, [visible, states]);

  const current = selected ? orders.find((o) => o.id === selected) ?? null : null;
  void tick; // re-render so the "x min" ages move

  return (
    <div className="@container">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t(shop ? "Shop orders" : words.title)}</h1>
        <div className="text-sm text-slate-500">
          {error ? <span role="alert" className="text-red-600">{error} <button className="underline" onClick={() => void refresh()}>{t("Retry")}</button></span> : updatedAt ? t("Updated at {time}", { time: updatedAt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) }) : t("Loading…")}
        </div>
      </div>

      {isEvents && loaded && (
        <div className="mb-5 flex flex-wrap gap-2">
          {filters.map((f) => (
            <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}
              className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm font-medium hover:border-brand aria-pressed:border-brand aria-pressed:bg-brand/10 aria-pressed:text-brand">
              {t(f.title)} <span className="text-xs tabular-nums">{f.rows.length}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid gap-4 @min-[35rem]:grid-cols-2 @min-[69rem]:grid-cols-4">
        {columns.map((col, idx) => (
          <section key={col.key} className="rounded-2xl border border-slate-200/70 bg-slate-100 p-3">
            <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold text-slate-700">
              <span className="flex items-center gap-2">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${columnDot(col.key, idx)}`} />
                {t(col.title)}
              </span>
              <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-500">{col.orders.length}</span>
            </h2>
            <div className="space-y-3">
              {loaded && !error && col.orders.length === 0 ? <p className="py-6 text-center text-xs text-slate-500">{t("Nothing here")}</p> : null}
              {col.orders.map((o) => (
                <OrderCard key={o.id} order={o} blueprintId={shop ? undefined : blueprintId} tz={tz} busy={busy} onAction={apply} onOpen={() => setSelected(o.id)} />
              ))}
            </div>
          </section>
        ))}
      </div>

      {current ? <OrderDetail order={current} states={states} blueprintId={shop ? undefined : blueprintId} tz={tz} busy={busy} onAction={apply} onChanged={refresh} onClose={() => setSelected(null)} /> : null}
    </div>
  );
}

/** A coloured dot per column: new work amber, work in hand blue then violet, finished green. */
function columnDot(key: string, idx: number) {
  if (key === "new") return "bg-amber-500";
  if (key === "done") return "bg-brand";
  if (key === "other") return "bg-slate-400";
  return idx % 2 ? "bg-sky-500" : "bg-violet-500";
}

function ActionButtons({ order, busy, onAction, size = "sm" }: { order: OrderView; busy: string | null; onAction: (o: OrderView, e: string) => void; size?: "sm" | "md" }) {
  const t = useT();
  if (order.allowedEvents.length === 0) return null;
  const pad = size === "sm" ? "px-2.5 py-1 text-xs" : "px-4 py-2 text-sm";
  return (
    <div className="flex flex-wrap gap-2">
      {order.allowedEvents.map((event) => {
        const destructive = DESTRUCTIVE_EVENTS.has(event);
        const isBusy = busy === `${order.id}:${event}`;
        return (
          <button
            key={event}
            type="button"
            disabled={busy !== null}
            onClick={(e) => {
              e.stopPropagation();
              onAction(order, event);
            }}
            className={
              destructive
                ? `rounded-lg border border-slate-300 bg-white font-medium text-slate-600 hover:border-red-300 hover:text-red-600 disabled:opacity-50 ${pad}`
                : `rounded-lg bg-brand font-semibold text-white shadow-sm hover:bg-brand-dark disabled:opacity-50 ${pad}`
            }
          >
            {isBusy ? "…" : t(label(EVENT_LABEL, event))}
          </button>
        );
      })}
    </div>
  );
}

function OrderCard({ order, blueprintId, tz, busy, onAction, onOpen }: { order: OrderView; blueprintId?: string; tz: string; busy: string | null; onAction: (o: OrderView, e: string) => void; onOpen: () => void }) {
  const t = useT();
  const summary = order.travel ? (order.items[0]?.title ?? "") : order.items.map((i) => `${i.quantity}× ${i.title}`).join(", ");
  // A new trip needs a price next, which is written in its panel; only help with a booking is done without one.
  const needsPrice = order.travel !== undefined && order.travel.details.service !== "after_sale" && order.status === "requested";
  return (
    <article
      onClick={onOpen}
      className="cursor-pointer rounded-xl border border-slate-200 bg-white p-3.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] transition hover:-translate-y-px hover:border-slate-300 hover:shadow-md"
    >
      <div className="flex items-baseline justify-between">
        <button className="text-start font-semibold hover:underline" type="button" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); onOpen(); }}>
          {order.event && <span className="me-2">{order.customer?.name || order.customer?.waId || t("Customer")}</span>}#{order.number}
        </button>
        <span className="text-xs text-slate-500">{age(order.createdAt, Date.now(), t)}</span>
      </div>
      {!order.event && <div className="mt-1 text-sm">{order.customer?.name || order.customer?.waId || t("Customer")}</div>}
      <div className="mt-1 line-clamp-2 text-xs text-slate-600">{summary}</div>
      {isUrgent(order) ? <div className="mt-2 inline-block rounded bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold text-red-800">{t("Urgent")}</div> : null}
      {stayLine(order, t) ? <div className="mt-1 text-xs font-medium text-slate-700">{stayLine(order, t)}</div> : null}
      {order.event ? (
        <>
          <div className="mt-3 text-sm font-semibold text-slate-800" dir="ltr">
            {eventTimeLine(order, tz, t)}
          </div>
          <div className="mt-0.5 line-clamp-1 text-xs text-slate-600">
            <bdi>{[order.event.venue, order.event.emirate].filter(Boolean).join(", ")}</bdi>
          </div>
          {order.isTerminal ? null : <EventBadges event={order.event} />}
        </>
      ) : null}
      <div className="mt-2 flex items-center justify-between text-xs">
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">{t(fulfillmentLabel(blueprintId, order.fulfillmentType))}</span>
        <span className="font-medium">{order.travel && !order.travel.quote ? t("No price yet") : money(order.totalMinor, order.currency)}</span>
      </div>
      {order.isTerminal ? (
        <div className="mt-2 text-xs text-slate-500">{t(label(STATUS_LABEL, order.status))}</div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {needsPrice ? (
            <button type="button" onClick={(e) => { e.stopPropagation(); onOpen(); }} className="rounded-lg bg-brand px-2.5 py-1 text-xs font-semibold text-white shadow-sm hover:bg-brand-dark">
              {t("Send a price")}
            </button>
          ) : null}
          <ActionButtons order={needsPrice ? { ...order, allowedEvents: order.allowedEvents.filter((e) => e !== "complete") } : order} busy={busy} onAction={(_, event) => onAction(order, event)} />
        </div>
      )}
    </article>
  );
}

/** "5 min ago", or "just now" on its own. */
function sinceLabel(iso: string, t: (en: string, vars?: Record<string, string | number>) => string): string {
  const a = age(iso, Date.now(), t);
  return a === t("just now") ? a : t("{age} ago", { age: a });
}

function OrderDetail({ order, states, blueprintId, tz, busy, onAction, onChanged, onClose }: { order: OrderView; states: StateMachine | null; blueprintId?: string; tz: string; busy: string | null; onAction: (o: OrderView, e: string) => void; onChanged: () => void; onClose: () => void }) {
  const t = useT();
  const words = orderWords(blueprintId);
  // Counts the payments written down while the panel is open, so the event's advance is read again.
  const [moneyVersion, setMoneyVersion] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    const trigger = document.activeElement;
    el?.showModal();
    return () => {
      el?.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, []);
  const loc = order.deliveryLocation;
  // 0,0 marks an address that was typed, not pinned: there is nothing to open on a map.
  const mapLink = loc && (loc.latitude !== 0 || loc.longitude !== 0) ? `https://maps.google.com/?q=${loc.latitude},${loc.longitude}` : null;
  const waLink = order.customer?.waId ? `https://wa.me/${order.customer.waId}` : null;
  void states;
  return (
    <dialog ref={dialog} aria-labelledby="order-heading" onCancel={(e) => { e.preventDefault(); onClose(); }} className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent text-slate-900 backdrop:bg-slate-900/30 open:flex open:justify-end" onClick={onClose}>
      <aside className={`h-full w-full overflow-y-auto bg-white shadow-xl ${order.event ? "max-w-2xl scroll-py-24 px-5 [overflow-wrap:anywhere] sm:px-8 [&>section+section]:border-t [&>section+section]:border-slate-200 [&>section+section]:pt-6" : "max-w-md p-6"}`} onClick={(e) => e.stopPropagation()}>
        <div className={`flex items-start justify-between gap-3 ${order.event ? "sticky top-0 z-10 -mx-5 border-b border-slate-200 bg-white px-5 py-5 sm:-mx-8 sm:px-8" : ""}`}>
          <div>
            <h2 id="order-heading" className="text-lg font-semibold">{t(words.one, { n: order.number })}</h2>
            <p className="text-sm text-slate-500">
              {t(label(STATUS_LABEL, order.status))} · {t(fulfillmentLabel(blueprintId, order.fulfillmentType))} · {sinceLabel(order.createdAt, t)}
            </p>
          </div>
          <button type="button" onClick={onClose} className="size-10 shrink-0 rounded-md text-slate-500 hover:bg-slate-100" aria-label={t("Close")}>
            ✕
          </button>
        </div>

        <section className="mt-6">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Customer")}</h3>
          <p className="mt-1 text-sm">
            {order.customer?.name || t("Unknown name")}
            {order.customer?.waId?.startsWith("000") ? (
              // A demo customer: the number is made up, so there is nothing to open in WhatsApp.
              <span className="ms-2 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800">{t("Example")}</span>
            ) : order.customer?.waId ? (
              <>
                {" · "}
                <a href={waLink ?? "#"} target="_blank" rel="noreferrer" className="text-brand underline" dir="ltr">
                  +{order.customer.waId}
                </a>
              </>
            ) : null}
          </p>
        </section>

        {stayLine(order, t) ? (
          <section className="mt-6">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Stay")}</h3>
            <p className="mt-1 text-sm">{stayLine(order, t)}</p>
          </section>
        ) : null}

        {order.travel ? <TravelPanel order={order} tz={tz} onChanged={onChanged} /> : null}

        {order.event ? <EventPanel order={order} tz={tz} moneyVersion={moneyVersion} onChanged={onChanged} /> : null}

        <section className="mt-6">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(words.items)}</h3>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {order.items.map((item, idx) => (
              <li key={idx} className="flex justify-between gap-4 py-2">
                <div>
                  <div>
                    {item.quantity}× {item.title}
                  </div>
                  {item.modifiers.length ? <div className="text-xs text-slate-500">{item.modifiers.map((m) => m.title).join(", ")}</div> : null}
                  {item.notes ? <div className="text-xs text-slate-500">{t("Note: {note}", { note: item.notes })}</div> : null}
                </div>
                <div className="whitespace-nowrap">{money(item.lineTotalMinor, order.currency)}</div>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 text-sm">
            <Row k={t("Subtotal")} v={money(order.subtotalMinor, order.currency)} />
            {order.deliveryFeeMinor ? <Row k={t("Delivery")} v={money(order.deliveryFeeMinor, order.currency)} /> : null}
            {order.vatMinor ? <Row k={t("VAT")} v={money(order.vatMinor, order.currency)} /> : null}
            <Row k={t("Total")} v={money(order.totalMinor, order.currency)} strong />
          </dl>
        </section>

        <section className="mt-6">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{t("Payment")}</h3>
          <MoneyPanel
            target="orders"
            id={order.id}
            currency={order.currency}
            timezone={tz}
            firstPartMinor={order.event?.depositMinor}
            onChanged={() => {
              setMoneyVersion((v) => v + 1);
              onChanged();
            }}
          />
        </section>

        {loc || order.notes ? (
          <section className="mt-6">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t(order.kind === "stay" ? "Guest notes" : loc ? "Delivery" : order.event ? "Customer's wishes" : "Notes")}</h3>
            {loc ? (
              <p className="mt-1 text-sm">
                {loc.address || loc.name || `${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}`}
                {mapLink ? (
                  <>
                    {" · "}
                    <a href={mapLink} target="_blank" rel="noreferrer" className="text-brand underline">
                      {t("Open map")}
                    </a>
                  </>
                ) : null}
              </p>
            ) : null}
            {loc?.notes || order.notes ? <p className="mt-1 text-sm text-slate-600">{t("Note: {note}", { note: loc?.notes || order.notes || "" })}</p> : null}
          </section>
        ) : null}

        <footer className={`mt-8 ${order.event ? "sticky bottom-0 -mx-5 border-t border-slate-200 bg-white px-5 py-4 sm:-mx-8 sm:px-8" : ""}`}>
          <ActionButtons order={order} busy={busy} onAction={onAction} size="md" />
          {order.isTerminal ? <p className="text-sm text-slate-500">{t(words.ended, { status: t(label(STATUS_LABEL, order.status)).toLowerCase() })}</p> : null}
        </footer>
      </aside>
    </dialog>
  );
}

function Row({ k, v, strong }: { k: string; v: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between ${strong ? "font-semibold" : "text-slate-600"}`}>
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  );
}

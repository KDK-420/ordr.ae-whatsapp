"use client";

import Link from "next/link";
import { Fragment, type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/suite/icons";
import { newClientRef, type Quote, type StoreItem, storeOrder, storeQuote, storeTrack, type TrackedOrder } from "@/lib/suite";
import { useStore } from "./cart";
import { ItemCard, ItemSheet, Thumb } from "./chrome";
import { EditorialHero, StationBanner } from "./editorial";

/** The front page: a bold promise, the favourites floating over a photo, how ordering works, and who the restaurant is. */
export function StoreHome() {
  const { store, base, add, price } = useStore();
  const [open, setOpen] = useState<StoreItem | null>(null);
  const { sections, template, menuLabel, eventLabel } = store.homepage;
  const shots = sections.includes("featured") ? store.featured.filter((i) => i.imageUrl).slice(0, 3) : [];
  const hero = store.heroImageUrl ?? store.theme.coverImageUrl ?? shots[0]?.imageUrl;
  const [first, ...restWords] = (store.headline ?? `${store.name}, Delivered.`).split(", ");
  const quick = (item: StoreItem) => (item.modifierGroups.length ? setOpen(item) : add(item));
  const perks = [
    { icon: "bag" as const, text: "Order ahead and skip the queue" },
    store.fulfillmentTypes.includes("delivery") ? { icon: "purchases" as const, text: "Delivered to your door" } : { icon: "pin" as const, text: "Pick up when it is ready" },
    { icon: "clock" as const, text: "Follow your order live" },
  ];
  const editorial = template === "editorial";
  const cafe = template !== "classic";
  const cover = store.heroImageUrl ?? store.theme.coverImageUrl ?? (store.slug === "razat-cafe" ? "/art/razat/hot-coffee/latte.jpg" : hero);
  const banner = editorial ? <EditorialHero /> : cafe ? (
    <section className="cafe-banner text-white">
      <div className={`mx-auto grid max-w-6xl items-center gap-7 px-5 py-9 md:gap-14 md:px-6 md:py-14 ${cover ? "md:grid-cols-2" : ""}`}>
        <div className="min-w-0">
          <p className="mb-4 text-xs font-semibold uppercase tracking-[.22em]">{store.name}</p>
          <h1 dir="auto" className="text-balance font-serif text-5xl leading-[1.02] tracking-tight md:text-6xl lg:text-7xl">
            {store.headline || "Coffee, made to order."}
          </h1>
          <p dir="auto" className="mt-5 max-w-md text-sm leading-7">
            {store.theme.tagline || "Browse the menu and choose your favourites, one cup at a time."}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-6 text-sm font-medium">
            <Link
              href={`${base}/menu`}
              className="inline-flex items-center gap-3 rounded-sm border border-white/80 bg-white/10 px-6 py-4 transition hover:bg-white/20 active:scale-[.98]"
            >
              {menuLabel || "Shop the menu"} <Icon name="right" size={16} />
            </Link>
            {store.events && (
              <Link href={`${base}/events`} className="border-b border-white/50 py-1 transition hover:border-white">
                {eventLabel || "Explore events"}
              </Link>
            )}
          </div>
        </div>
        {cover && <img src={cover} alt="" className="aspect-[4/3] w-full rounded-t-[48%] object-cover md:aspect-square" />}
      </div>
    </section>
  ) : (
      <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-12 pt-8 md:grid-cols-[1.05fr_1fr] md:px-6 md:pb-20 md:pt-14">
        <div>
          <h1 className="font-display text-[2.6rem] text-si sm:text-6xl lg:text-7xl">
            {first}
            {restWords.length ? (
              <>
                ,<br />
                <span className="text-sp">{restWords.join(", ")}</span>
              </>
            ) : null}
          </h1>
          {store.about || store.theme.tagline ? <p className="mt-5 max-w-md text-base leading-relaxed text-si/70">{store.about ?? store.theme.tagline}</p> : null}
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={`${base}/menu`} className="group inline-flex items-center gap-3 rounded-full bg-sp py-2 pl-7 pr-2 text-sm font-semibold text-white shadow-sm transition hover:brightness-95">
              {menuLabel || "Order now"}
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-sp transition group-hover:translate-x-0.5">
                <Icon name="right" size={18} />
              </span>
            </Link>
            {store.events ? (
              <Link href={`${base}/events`} className="inline-flex items-center rounded-full border-2 border-si px-7 py-3.5 text-sm font-semibold text-si transition hover:bg-si hover:text-white">
                {eventLabel || "Book an event"}
              </Link>
            ) : null}
          </div>
          <ul className="mt-9 flex flex-wrap gap-x-7 gap-y-3 text-sm text-si/75">
            {perks.map((p) => (
              <li key={p.text} className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-si/10 bg-white text-sp shadow-sm">
                  <Icon name={p.icon} size={18} />
                </span>
                {p.text}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative">
          {hero ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={hero} alt="" className="aspect-[4/5] w-full rounded-[2rem] object-cover shadow-xl md:aspect-square" />
          ) : (
            <div className="flex aspect-[4/5] items-center justify-center overflow-hidden rounded-[2rem] bg-sp p-8 md:aspect-square">
              <p className="font-display text-center text-5xl text-white/25 md:text-7xl">{store.name}</p>
            </div>
          )}
          {shots.length ? (
            <div className="absolute inset-x-4 bottom-5 space-y-2.5 sm:inset-x-auto sm:right-5 sm:w-80">
              {shots.map((item, i) => (
                <div key={item.id} className={`flex items-center gap-3 rounded-full py-1.5 pl-1.5 pr-2 shadow-lg backdrop-blur ${i === shots.length - 1 ? "bg-sp text-white" : "bg-black/50 text-white"}`} style={{ marginLeft: `${i * 14}px` }}>
                  <Thumb src={item.imageUrl} name={item.name} className="h-11 w-11 rounded-full border-2 border-white/80" />
                  <div className="min-w-0 flex-1 leading-tight">
                    <p className="truncate text-sm font-semibold">{item.name}</p>
                    <p className="truncate text-[11px] text-white/75">{price(item.priceMinor)}</p>
                  </div>
                  <button onClick={() => quick(item)} className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20 transition hover:bg-white/35" aria-label={`Add ${item.name}`}>
                    <Icon name="plus" size={16} />
                  </button>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </section>

  );
  const blocks = {
    steps: (
      <section className="order-steps bg-si py-14 text-white md:py-20">
        <div className="mx-auto max-w-6xl px-4 md:px-6">
          <h2 className="font-display text-3xl md:text-5xl">
            Order in <span className="text-sa">three steps</span>
          </h2>
          <ol className="mt-9 grid gap-4 md:grid-cols-3">
            {[
              ["01", "Pick your favourites", "Browse the menu and tap + to add. Choose your size, milk and extras."],
              ["02", store.fulfillmentTypes.includes("delivery") ? "Pickup or delivery" : "Pick it up", "Tell us who you are and where. At a table, scan the code on it and we bring it to you."],
              ["03", "Follow it live", "Watch your order go from placed to ready, on your phone."],
            ].map(([n, title, text]) => (
              <li key={n} className="rounded-3xl border border-white/10 bg-white/5 p-6">
                <span className="font-display text-4xl text-sa">{n}</span>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-white/65">{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

    ),
    categories: store.categories.length > (cafe ? 0 : 1) ? (
        <section className="mx-auto mt-14 max-w-6xl px-4 md:px-6">
          <h2 className="font-display text-2xl text-si md:text-4xl">Browse the menu</h2>
          <div className={`mt-6 grid grid-cols-2 gap-3 md:gap-5 ${cafe ? "md:grid-cols-5" : "md:grid-cols-4"}`}>
            {store.categories.map((c) => (
              <Link key={c.id} href={`${base}/menu#${c.id}`} className="group relative aspect-[4/3] overflow-hidden rounded-3xl bg-si">
                <Thumb src={c.items.find((i) => i.imageUrl)?.imageUrl} name={c.name} className="h-full w-full opacity-80 transition duration-300 group-hover:scale-105" />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-4 text-base font-bold text-white">{c.name}</span>
              </Link>
            ))}
          </div>
        </section>
      ) : null,
    featured: store.featured.length ? (
        <section className={editorial ? "mx-auto max-w-[90rem] px-5 py-8 md:px-10" : "mx-auto mt-16 max-w-6xl px-4 md:px-6"}>
          <div className="flex items-end justify-between">
            <h2 className="font-display text-2xl text-si md:text-4xl">{editorial ? store.homepage.design?.featuredTitle || "Our favourites" : "Featured favourites"}</h2>
            <Link href={`${base}/menu`} className="flex shrink-0 items-center gap-1 whitespace-nowrap text-sm font-semibold text-sp">
              Full menu <Icon name="right" size={16} />
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5">
            {store.featured.slice(0, 4).map((item) => (
              <ItemCard key={item.id} item={item} onChoose={setOpen} editorial={editorial} />
            ))}
          </div>
        </section>
      ) : null,
    events: !store.events ? null : editorial ? <StationBanner /> : (
        <section className="mx-auto mt-16 max-w-6xl px-4 md:px-6">
          <div className={`flex flex-col items-start justify-between gap-5 p-8 text-white md:flex-row md:items-center md:p-12 ${cafe ? "rounded-lg bg-si" : "rounded-[2rem] bg-sp"}`}>
            <div>
              <h2 className="font-display text-3xl md:text-5xl">Planning an event?</h2>
              <p className="mt-3 max-w-lg text-white/85">We bring the baristas and the coffee station to your venue. Pick a package, a day and a time.</p>
            </div>
            <Link href={`${base}/events`} className="rounded-full bg-white px-8 py-4 text-sm font-semibold text-si transition hover:bg-si hover:text-white">
              {eventLabel || "Book an event"}
            </Link>
          </div>
        </section>
      ),
    about: (
      <section id="about" className="mx-auto mt-16 max-w-6xl scroll-mt-20 px-4 md:px-6">
        <div className={cafe ? "border-t border-si/20 pt-10 md:grid md:grid-cols-2" : "rounded-[2rem] border border-si/10 bg-si/[0.03] p-7 md:p-12"}>
          <h2 className="font-display text-2xl text-si md:text-4xl">About {store.name}</h2>
          <p className="mt-4 max-w-2xl leading-relaxed text-si/70">{store.about ?? store.theme.tagline ?? "Made fresh, every order."}</p>
        </div>
      </section>
    ),
  };
  return (
    <main className={editorial ? "editorial-home" : cafe ? "cafe-home" : undefined} data-font={store.homepage.design?.font}>
      {banner}
      {sections.map((key) => <Fragment key={key}>{blocks[key]}</Fragment>)}
      {open ? <ItemSheet item={open} onClose={() => setOpen(null)} /> : null}
    </main>
  );
}

/** The whole menu, by category, with search. */
export function StoreMenu() {
  const { store } = useStore();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<StoreItem | null>(null);
  const [active, setActive] = useState(store.categories[0]?.id ?? "");
  const needle = q.trim().toLowerCase();
  const categories = useMemo(
    () => store.categories.map((c) => ({ ...c, items: c.items.filter((i) => !needle || i.name.toLowerCase().includes(needle) || i.description?.toLowerCase().includes(needle)) })).filter((c) => c.items.length),
    [store.categories, needle],
  );

  // The chip of the section on screen is the highlighted one.
  useEffect(() => {
    const sections = store.categories.map((c) => document.getElementById(c.id)).filter((el): el is HTMLElement => !!el);
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "-140px 0px -55% 0px" },
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, [store.categories, needle]);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 md:px-6">
      <div className="flex items-center justify-between gap-4 pt-3 md:pt-4">
        <h1 className="sr-only font-display text-si md:not-sr-only md:text-3xl">Our menu</h1>
        <label className="relative block w-full md:max-w-sm">
          <span className="sr-only">Search the menu</span>
          <Icon name="search" size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-si/40" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the menu" className="h-10 w-full rounded-full border border-si/15 bg-si/[0.03] pl-10 pr-4 text-base text-si outline-none focus:border-si md:text-sm" />
        </label>
      </div>
      <div className={`no-scrollbar sticky z-20 -mx-4 mt-1 flex gap-2 overflow-x-auto bg-sb px-4 py-1.5 md:-mx-6 md:px-6 ${store.homepage.template === "editorial" && store.theme.logoUrl ? "top-[73px]" : "top-[63px]"}`}>
        {categories.map((c) => (
          <a key={c.id} href={`#${c.id}`} className={`flex h-10 shrink-0 items-center rounded-full px-4 text-[13px] font-medium transition ${active === c.id ? "bg-si text-white" : "border border-si/15 bg-white text-si hover:border-si"}`}>
            {c.name}
          </a>
        ))}
      </div>
      {categories.map((c) => (
        <section key={c.id} id={c.id} className="scroll-mt-32 pt-6 first-of-type:pt-2">
          <h2 className="font-display text-xl text-si md:text-3xl">{c.name}</h2>
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-6 lg:grid-cols-4">
            {c.items.map((item) => (
              <ItemCard key={item.id} item={item} onChoose={setOpen} />
            ))}
          </div>
        </section>
      ))}
      {!categories.length ? <p className="py-20 text-center text-sm text-si/55">{needle ? "Nothing on the menu matches that." : "The menu is being prepared. Check back soon."}</p> : null}
      {open ? <ItemSheet item={open} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}

const CONTACT_KEY = "ordr.store.contact";

/** Who it is for, pickup or delivery, and the bill as the restaurant's system prices it. */
export function StoreCheckout() {
  const { store, base, lines, count, clear, price, ready, setQuantity, table } = useStore();
  const [chosen, setType] = useState<"pickup" | "delivery">(store.fulfillmentTypes.includes("pickup") ? "pickup" : "delivery");
  // Sitting at a table, the order is for the table: no pickup or delivery to choose.
  const atTable = !!table && !!store.dineIn;
  const type: "pickup" | "delivery" | "dine_in" = atTable ? "dine_in" : chosen;
  const [branchId, setBranchId] = useState(store.branches[0]?.id ?? "");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientRef = useRef(newClientRef());
  const orderLines = useMemo(() => lines.map((l) => ({ offeringId: l.itemId, quantity: l.quantity, optionIds: l.optionIds, notes: l.notes })), [lines]);

  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(CONTACT_KEY) ?? "{}") as { name?: string; phone?: string; address?: string };
      setName(saved.name ?? "");
      setPhone(saved.phone ?? "");
      setAddress(saved.address ?? "");
    } catch {
      // nothing remembered
    }
  }, []);

  useEffect(() => {
    if (!orderLines.length) return setQuote(null);
    let stale = false;
    storeQuote(store.slug, { lines: orderLines, fulfillmentType: type })
      .then((q) => !stale && (setQuote(q), setError(null)))
      .catch((err) => !stale && setError(err instanceof Error ? err.message : "Could not price your order"));
    return () => {
      stale = true;
    };
  }, [store.slug, orderLines, type]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await storeOrder(store.slug, { clientRef: clientRef.current, branchId: branchId || undefined, fulfillmentType: type, tableLabel: atTable ? table! : undefined, lines: orderLines, name: name.trim(), phone: phone.trim(), address: type === "delivery" ? address.trim() : undefined, notes: notes.trim() || undefined });
      try {
        window.localStorage.setItem(CONTACT_KEY, JSON.stringify({ name: name.trim(), phone: phone.trim(), address: address.trim() }));
      } catch {
        // not remembered
      }
      clear();
      window.location.assign(`${base}/o/${res.token}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your order did not go through. Please try again.");
      setBusy(false);
    }
  };

  if (ready && !count) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="font-display text-3xl font-semibold text-si">Your cart is empty</h1>
        <Link href={`${base}/menu`} className="mt-6 inline-block rounded-full bg-sp px-7 py-3.5 text-sm font-semibold text-white">
          See the menu
        </Link>
      </div>
    );
  }

  const field = "mt-1 w-full rounded-xl border border-si/20 bg-white px-3.5 py-3 text-sm text-si outline-none focus:border-sp";
  return (
    <form onSubmit={submit} className="mx-auto grid max-w-5xl gap-6 px-4 py-8 md:grid-cols-[1fr_22rem] md:px-6">
      <div className="space-y-5">
        <h1 className="font-display text-3xl font-semibold text-si">Checkout</h1>
        {atTable ? (
          <p className="flex items-center gap-3 rounded-2xl bg-sp/10 p-4 text-sm text-si">
            <span className="shrink-0 whitespace-nowrap rounded-full bg-sp px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide text-white">Table {table}</span>
            We will bring your order to your table.
          </p>
        ) : null}
        {!atTable && store.fulfillmentTypes.length > 1 ? (
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-si/5 p-1">
            {(["pickup", "delivery"] as const).map((t) => (
              <button key={t} type="button" onClick={() => setType(t)} aria-pressed={type === t} className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold transition ${type === t ? "bg-white text-si shadow-sm" : "text-si/60"}`}>
                <Icon name={t === "pickup" ? "bag" : "purchases"} size={18} /> {t === "pickup" ? "Pickup" : "Delivery"}
              </button>
            ))}
          </div>
        ) : null}
        {type === "pickup" && store.branches.length > 1 ? (
          <label className="block text-sm font-medium text-si">
            Pick up from
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} className={field}>
              {store.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {type === "pickup" && store.branches.length === 1 ? (
          <p className="flex gap-2 rounded-2xl bg-white p-4 text-sm text-si/75">
            <Icon name="pin" size={18} className="shrink-0 text-sp" />
            <span>
              Pick up from <span className="font-semibold text-si">{store.branches[0]!.name}</span>
              {store.branches[0]!.address || store.profile.address ? <span className="block">{store.branches[0]!.address ?? store.profile.address}</span> : null}
            </span>
          </p>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-si">
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" className={field} />
          </label>
          <label className="block text-sm font-medium text-si">
            Mobile number
            <input value={phone} onChange={(e) => setPhone(e.target.value)} required minLength={8} maxLength={30} inputMode="tel" autoComplete="tel" placeholder="050 123 4567" className={field} />
          </label>
        </div>
        {type === "delivery" ? (
          <label className="block text-sm font-medium text-si">
            Delivery address
            <textarea value={address} onChange={(e) => setAddress(e.target.value)} required maxLength={300} rows={2} autoComplete="street-address" placeholder="Building, flat, street, area" className={field} />
          </label>
        ) : null}
        <label className="block text-sm font-medium text-si">
          Notes for the shop
          <input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={300} className={field} />
        </label>
        <div className="rounded-2xl bg-white p-4 text-sm text-si/75">
          <p className="font-semibold text-si">Payment</p>
          <p className="mt-1 flex items-center gap-2">
            <Icon name="cash" size={18} className="text-sp" /> {type === "dine_in" ? "Pay at the table when you are done, cash or card. Just ask us." : type === "pickup" ? "Pay at the counter when you collect, cash or card." : "Pay the driver on delivery."}
          </p>
        </div>
      </div>

      <aside className="h-fit rounded-3xl bg-white p-5 md:sticky md:top-24">
        <h2 className="font-display text-xl font-semibold text-si">Your order</h2>
        <ul className="mt-3 divide-y divide-si/10">
          {lines.map((l) => (
            <li key={l.key} className="flex gap-3 py-3 text-sm">
              <div className="flex shrink-0 items-center gap-1.5">
                <button type="button" onClick={() => setQuantity(l.key, l.quantity - 1)} className="flex h-6 w-6 items-center justify-center rounded-full border border-si/20 text-si" aria-label={`One less ${l.name}`}>
                  <Icon name="minus" size={12} />
                </button>
                <span className="w-4 text-center font-semibold tabular-nums text-si">{l.quantity}</span>
                <button type="button" onClick={() => setQuantity(l.key, l.quantity + 1)} className="flex h-6 w-6 items-center justify-center rounded-full border border-si/20 text-si" aria-label={`One more ${l.name}`}>
                  <Icon name="plus" size={12} />
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-si">{l.name}</p>
                {l.optionNames.length ? <p className="truncate text-xs text-si/55">{l.optionNames.join(", ")}</p> : null}
              </div>
              <span className="tabular-nums text-si">{price(l.unitMinor * l.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-2 space-y-1.5 border-t border-si/10 pt-3 text-sm text-si/70">
          <Row k="Subtotal" v={quote ? price(quote.subtotalMinor) : "…"} />
          {quote?.deliveryFeeMinor ? <Row k="Delivery" v={price(quote.deliveryFeeMinor)} /> : null}
          <Row k={`VAT (${Math.round(store.vatRate * 100)}%)${store.vatInclusive ? " included" : ""}`} v={quote ? price(quote.vatMinor) : "…"} />
          <div className="flex justify-between pt-1.5 text-lg font-bold text-si">
            <dt>Total</dt>
            <dd className="tabular-nums">{quote ? price(quote.totalMinor) : "…"}</dd>
          </div>
        </dl>
        {error ? <p className="mt-3 text-sm text-red-700">{error}</p> : null}
        <button type="submit" disabled={busy || !quote} className="mt-4 w-full rounded-full bg-si py-4 text-sm font-semibold text-white hover:bg-sp disabled:opacity-50">
          {busy ? "Placing your order…" : "Place order"}
        </button>
      </aside>
    </form>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between">
      <dt>{k}</dt>
      <dd className="tabular-nums">{v}</dd>
    </div>
  );
}

const cap = (s: string) => s.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

/** What the customer reads at the top of the tracking page, per order state. */
function trackHeadline(order: TrackedOrder): string {
  if (order.step < 0) return "This order was cancelled";
  const delivery = order.fulfillmentType === "delivery";
  const lines: Record<string, string> = {
    placed: "We have your order",
    accepted: "Your order is confirmed",
    preparing: "Your order is being prepared",
    ready: delivery ? "Your order is ready and waiting for the driver" : order.fulfillmentType === "dine_in" ? "Your order is on its way to your table" : "Your order is ready for pickup",
    out_for_delivery: "Your order is on its way",
    delivered: "Delivered. Enjoy!",
    completed: "All done. Enjoy!",
  };
  return lines[order.status] ?? cap(order.statusLabel);
}

/** The customer's view of one order: where it is, what is in it, where to collect it. Refreshes by itself. */
export function StoreTrack({ token, initial }: { token: string; initial: TrackedOrder }) {
  const { store, base } = useStore();
  const [order, setOrder] = useState(initial);
  const closed = order.step < 0 || order.step >= order.steps.length - 1;
  useEffect(() => {
    if (closed) return;
    const t = setInterval(() => {
      storeTrack(store.slug, token)
        .then(setOrder)
        .catch(() => undefined);
    }, 8000);
    return () => clearInterval(t);
  }, [store.slug, token, closed]);

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:px-6 md:py-12">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-sp">Order #{order.number}</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-si md:text-4xl">{trackHeadline(order)}</h1>
      <p className="mt-2 text-sm text-si/65">
        {order.fulfillmentType === "delivery" ? "Delivery" : order.fulfillmentType === "dine_in" ? `Table ${order.table ?? ""}`.trim() : "Pickup"}
        {order.branch ? ` · ${order.branch.name}` : ""} · placed {new Date(order.placedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
      </p>

      {order.step >= 0 ? (
        <ol className="mt-8 flex" aria-label="Order progress">
          {order.steps.map((label, i) => {
            const done = i <= order.step;
            return (
              <li key={label} className="relative flex flex-1 flex-col items-center text-center">
                {i > 0 ? <span className={`absolute right-1/2 top-4 h-0.5 w-full ${done ? "bg-sp" : "bg-si/15"}`} aria-hidden="true" /> : null}
                <span className={`relative z-10 flex h-8 w-8 items-center justify-center rounded-full text-sm font-bold ${done ? "bg-sp text-white" : "bg-white text-si/40 ring-1 ring-si/15"} ${i === order.step && !closed ? "ring-4 ring-sp/25" : ""}`}>{done ? <Icon name="check" size={16} /> : i + 1}</span>
                <span className={`mt-2 px-1 text-xs font-semibold ${done ? "text-si" : "text-si/45"}`}>{cap(label)}</span>
              </li>
            );
          })}
        </ol>
      ) : null}

      <div className="mt-8 rounded-3xl bg-white p-5">
        <ul className="divide-y divide-si/10">
          {order.items.map((l, i) => (
            <li key={i} className="flex gap-3 py-3 text-sm">
              <span className="w-7 font-semibold tabular-nums text-si">{l.quantity}×</span>
              <span className="min-w-0 flex-1">
                <span className="font-medium text-si">{l.title}</span>
                {l.modifiers.length ? <span className="block text-xs text-si/55">{l.modifiers.join(", ")}</span> : null}
              </span>
              <span className="tabular-nums text-si">{l.lineTotal}</span>
            </li>
          ))}
        </ul>
        <dl className="space-y-1.5 border-t border-si/10 pt-3 text-sm text-si/70">
          <Row k="Subtotal" v={order.subtotal} />
          {order.discount ? <Row k="Discount" v={`– ${order.discount}`} /> : null}
          {order.deliveryFee ? <Row k="Delivery" v={order.deliveryFee} /> : null}
          <Row k={order.vatInclusive ? "VAT included" : "VAT"} v={order.vat} />
          <div className="flex justify-between pt-1.5 text-lg font-bold text-si">
            <dt>Total</dt>
            <dd className="tabular-nums">{order.total}</dd>
          </div>
        </dl>
        <p className="mt-3 text-sm text-si/65">{order.paymentStatus === "paid" ? "Paid" : order.fulfillmentType === "delivery" ? "Pay the driver on delivery" : order.fulfillmentType === "dine_in" ? "Pay at the table when you are done" : "Pay at the counter when you collect"}</p>
      </div>

      {order.branch?.address || order.branch?.phone ? (
        <div className="mt-4 rounded-3xl bg-white p-5 text-sm text-si/75">
          {order.branch.address ? (
            <p className="flex gap-2">
              <Icon name="pin" size={18} className="shrink-0 text-sp" /> {order.branch.address}
            </p>
          ) : null}
          {order.branch.phone ? (
            <p className="mt-2 flex gap-2">
              <Icon name="phone" size={18} className="shrink-0 text-sp" />
              <a href={`tel:${order.branch.phone.replace(/[^\d+]/g, "")}`}>{order.branch.phone}</a>
            </p>
          ) : null}
        </div>
      ) : null}
      <Link href={`${base}/menu`} className="mt-6 inline-block text-sm font-semibold text-sp">
        Order something else
      </Link>
    </div>
  );
}

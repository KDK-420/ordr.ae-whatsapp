"use client";

import { createContext, type CSSProperties, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { type BasketViewLine, type PublicShop, shopAdd, shopBasket, shopEmpty, ShopError, type ShopProduct, shopSession, shopSetLine, shopSetQuantity } from "@/lib/shop";
import { type ShopText, shopText } from "@/lib/shop-text";

interface Visitor {
  id: string;
  token: string;
}

export interface BasketLine {
  /** The line's id at the shop: the product with its chosen options. */
  key: string;
  product: ShopProduct;
  quantity: number;
  optionIds: string[];
  /** The chosen options' names, e.g. ["Large"]. */
  options: string[];
  /** The customer's request for this line. */
  notes?: string;
  unitPriceMinor: number;
}

/** A line the page holds: what it shows before the shop answers. */
interface Held {
  key: string;
  id: string;
  quantity: number;
  optionIds: string[];
  options: string[];
  notes?: string;
  unitPriceMinor?: number;
}

/** The shop's id for a product's line with no options chosen (product~variant~options). */
const plainKey = (id: string) => `${id}~`;

interface ShopState {
  shop: PublicShop;
  /** Where the shop is mounted: "" on its own host, /site/<slug> on ours. */
  base: string;
  lang: string;
  t: ShopText;
  product: (id: string) => ShopProduct | undefined;
  /** How many of a product are in the basket, every size together. */
  quantity: (id: string) => number;
  /** For a product with no options: how many. */
  setQuantity: (id: string, quantity: number) => void;
  /** One basket line, a product with its chosen options. */
  setLine: (key: string, quantity: number) => void;
  /** Adds a product with the options the customer chose; the shop says no when a required one is missing. */
  addChosen: (productId: string, optionIds: string[], quantity: number, notes?: string) => Promise<void>;
  lines: BasketLine[];
  count: number;
  subtotalMinor: number;
  basketOpen: boolean;
  setBasketOpen: (open: boolean) => void;
  /** The visitor's session, made on first need: it holds the basket and the chat. */
  visitor: () => Promise<Visitor>;
  /** Runs a call as the visitor; a visit the shop has forgotten is started again first. */
  asVisitor: <T>(run: (v: { id: string; token: string }) => Promise<T>) => Promise<T>;
  /** Reads the basket back from the shop, after the assistant or a list changed it. */
  refresh: () => Promise<void>;
  addMany: (lines: Array<{ productId: string; quantity: number; optionIds?: string[] }>) => Promise<void>;
  empty: () => void;
  /** Products this browser ordered before, newest first. */
  bought: string[];
  remember: (productIds: string[]) => void;
  notice: string | null;
  say: (message: string) => void;
}

const Ctx = createContext<ShopState | null>(null);

export function useShop(): ShopState {
  const value = useContext(Ctx);
  if (!value) throw new Error("useShop outside the shop");
  return value;
}

const sessionKey = (slug: string) => `ordr.shop.${slug}`;
const boughtKey = (slug: string) => `ordr.shop.${slug}.bought`;

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Private mode: the basket then lasts as long as the page.
  }
}

/** White or near-black, whichever reads better on the shop's colour. */
function onColor(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#0F1F17" : "#ffffff";
}

export function shopStyle(shop: PublicShop): CSSProperties {
  return { "--g-primary": shop.theme.primary, "--g-on-primary": onColor(shop.theme.primary) } as CSSProperties;
}

/**
 * The shop's state on the page. The basket shows what the customer tapped at once and is saved to
 * the shop behind it, a product at a time and in order, so the page, a pasted list and the
 * assistant's chat all work on the one basket the server holds.
 */
export function ShopProvider({ shop, base, children }: { shop: PublicShop; base: string; children: ReactNode }) {
  const lang = shop.language;
  const t = useMemo(() => shopText(lang), [lang]);
  const byId = useMemo(() => new Map(shop.products.map((p) => [p.id, p])), [shop.products]);
  const [basket, setBasket] = useState<Held[]>([]);
  const [basketOpen, setBasketOpen] = useState(false);
  const [bought, setBought] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const current = useRef(basket);
  current.current = basket;
  const session = useRef<Promise<Visitor> | null>(null);
  /** Line key → the quantity still to be saved, with what is needed to save it. */
  const pending = useRef(new Map<string, { id: string; plain: boolean; quantity: number }>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());

  const say = useCallback((message: string) => {
    setNotice(message);
    setTimeout(() => setNotice((m) => (m === message ? null : m)), 3500);
  }, []);

  const fresh = useCallback(() => {
    const made = shopSession(shop.slug, lang).then((s) => {
      const visitor = { id: s.sessionId, token: s.token };
      write(sessionKey(shop.slug), visitor);
      return visitor;
    });
    session.current = made;
    made.catch(() => {
      if (session.current === made) session.current = null;
    });
    return made;
  }, [shop.slug, lang]);

  const visitor = useCallback(() => session.current ?? fresh(), [fresh]);

  const adopt = useCallback((lines: BasketViewLine[]) => {
    setBasket(lines.map((l) => ({ key: l.lineId, id: l.productId, quantity: l.quantity, optionIds: l.optionIds ?? [], options: l.options ?? [], ...(l.notes ? { notes: l.notes } : {}), unitPriceMinor: l.unitPriceMinor })));
  }, []);

  /** Runs a basket call; when the shop no longer knows this visitor, starts a new visit and puts the basket back. */
  const withVisitor = useCallback(
    async <T,>(run: (v: Visitor) => Promise<T>): Promise<T> => {
      try {
        return await run(await visitor());
      } catch (err) {
        if (!(err instanceof ShopError) || err.status !== 401) throw err;
        const v = await fresh();
        const lines = current.current.filter((l) => !pending.current.has(l.key)).map((l) => ({ productId: l.id, quantity: l.quantity, ...(l.optionIds.length ? { optionIds: l.optionIds } : {}), ...(l.notes ? { notes: l.notes } : {}) }));
        if (lines.length) await shopAdd(shop.slug, v.token, lines);
        return run(v);
      }
    },
    [visitor, fresh, shop.slug],
  );

  const refresh = useCallback(async () => {
    await chain.current;
    const view = await withVisitor((v) => shopBasket(shop.slug, v.token, lang));
    if (pending.current.size === 0) adopt(view.lines);
  }, [withVisitor, shop.slug, lang, adopt]);

  const flush = useCallback(() => {
    timer.current = null;
    const batch = [...pending.current];
    pending.current.clear();
    chain.current = chain.current
      .then(async () => {
        for (const [key, { id, plain, quantity }] of batch) await withVisitor((v) => (plain ? shopSetQuantity(shop.slug, v.token, id, quantity) : shopSetLine(shop.slug, v.token, key, quantity)));
      })
      .catch(async (err: unknown) => {
        say(err instanceof Error ? err.message : t("wrong"));
        // Show what the shop really holds.
        await withVisitor((v) => shopBasket(shop.slug, v.token, lang)).then((view) => adopt(view.lines), () => undefined);
      });
  }, [withVisitor, shop.slug, lang, adopt, say, t]);

  const hold = useCallback(
    (key: string, id: string, plain: boolean, quantity: number) => {
      const next = Math.max(0, Math.min(50, quantity));
      setBasket((lines) => {
        if (next === 0) return lines.filter((l) => l.key !== key);
        return lines.some((l) => l.key === key) ? lines.map((l) => (l.key === key ? { ...l, quantity: next } : l)) : [...lines, { key, id, quantity: next, optionIds: [], options: [] }];
      });
      pending.current.set(key, { id, plain, quantity: next });
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(flush, 300);
    },
    [flush],
  );

  const setQuantity = useCallback((id: string, quantity: number) => hold(plainKey(id), id, true, quantity), [hold]);

  const setLine = useCallback(
    (key: string, quantity: number) => {
      const line = current.current.find((l) => l.key === key);
      if (line) hold(key, line.id, line.optionIds.length === 0 && !line.notes, quantity);
    },
    [hold],
  );

  const addChosen = useCallback(
    async (productId: string, optionIds: string[], quantity: number, notes?: string) => {
      await chain.current;
      const note = notes?.replace(/\s+/g, " ").trim();
      const view = await withVisitor((v) => shopAdd(shop.slug, v.token, [{ productId, quantity, optionIds, ...(note ? { notes: note } : {}) }]));
      adopt(view.lines);
    },
    [withVisitor, shop.slug, adopt],
  );

  const addMany = useCallback(
    async (lines: Array<{ productId: string; quantity: number; optionIds?: string[] }>) => {
      await chain.current;
      const view = await withVisitor((v) => shopAdd(shop.slug, v.token, lines));
      adopt(view.lines);
    },
    [withVisitor, shop.slug, adopt],
  );

  const empty = useCallback(() => {
    pending.current.clear();
    setBasket([]);
    chain.current = chain.current.then(() => withVisitor((v) => shopEmpty(shop.slug, v.token)).then(() => undefined)).catch(() => undefined);
  }, [withVisitor, shop.slug]);

  const remember = useCallback(
    (ids: string[]) => {
      setBought((old) => {
        const next = [...new Set([...ids, ...old])].slice(0, 40);
        write(boughtKey(shop.slug), next);
        return next;
      });
    },
    [shop.slug],
  );

  // A returning visitor: their basket and what they bought before.
  useEffect(() => {
    setBought((read<string[]>(boughtKey(shop.slug)) ?? []).filter((id) => typeof id === "string"));
    const saved = read<Visitor>(sessionKey(shop.slug));
    if (!saved?.id || !saved.token) return;
    session.current = Promise.resolve(saved);
    shopBasket(shop.slug, saved.token, lang).then(
      (view) => {
        if (pending.current.size === 0 && current.current.length === 0) adopt(view.lines);
      },
      (err: unknown) => {
        if (err instanceof ShopError && err.status === 401) {
          session.current = null;
          write(sessionKey(shop.slug), null);
        }
      },
    );
  }, [shop.slug, lang, adopt]);

  const lines = useMemo(
    () => basket.flatMap((l): BasketLine[] => (byId.has(l.id) ? [{ key: l.key, product: byId.get(l.id)!, quantity: l.quantity, optionIds: l.optionIds, options: l.options, notes: l.notes, unitPriceMinor: l.unitPriceMinor ?? byId.get(l.id)!.priceMinor }] : [])),
    [basket, byId],
  );
  const value: ShopState = {
    shop,
    base,
    lang,
    t,
    product: (id) => byId.get(id),
    quantity: (id) => basket.filter((l) => l.id === id).reduce((n, l) => n + l.quantity, 0),
    setQuantity,
    setLine,
    addChosen,
    lines,
    count: lines.reduce((n, l) => n + l.quantity, 0),
    subtotalMinor: lines.reduce((n, l) => n + l.quantity * l.unitPriceMinor, 0),
    basketOpen,
    setBasketOpen,
    visitor,
    asVisitor: withVisitor,
    refresh,
    addMany,
    empty,
    bought,
    remember,
    notice,
    say,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

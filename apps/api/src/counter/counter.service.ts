import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { localized, type Category, type Offering, type Tenant } from "@ordr/domain";
import { verifyPassword } from "../auth/password";
import type { AppConfig } from "../config";
import type { CatalogRepository, CounterRepository, CounterSessionRecord, CounterStaffRecord, TenantRepository, UserRepository } from "../ports";
import { tenantModules } from "../suite/types";
import { TOKENS } from "../tokens";
import { counterText, counterUnit, DEFAULT_GROUP, groupNames, unitNames, type CounterLang } from "./counter.i18n";
import { CounterCatalogue, labelSettings } from "./counter.catalogue";
import { readCode, type ScanResult } from "./label";

/** How long a till stays signed in, and how long it may sit unused before it locks itself. */
const SESSION_DAYS = 30;
const IDLE_HOURS = 24;
/** The cookie is renewed at most this often while the counter is used, so writes stay rare. */
const TOUCH_MINUTES = 60;

/** Wrong tries: per person, and for the whole address, inside the window. */
const WINDOW_MINUTES = 15;
const MAX_PER_PERSON = 5;
const MAX_PER_ADDRESS = 30;
/** Every wrong try waits this long before it answers, so guessing is slow. */
const WRONG_TRY_DELAY_MS = 400;

/** The discount a staff member may give without an owner, when the tenant names no other figure. */
const DEFAULT_MAX_DISCOUNT = 10;

/** Carries the status the counter answers with, and a message already in the screen's language. */
export class CounterError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "CounterError";
  }
}

/** A till that is signed in, with whoever is at it. */
export interface CounterSession {
  record: CounterSessionRecord;
  staff: CounterStaffRecord | null;
  owner: { id: string; name: string } | null;
}

export const signedIn = (s: CounterSession | null): s is CounterSession => s !== null && (s.staff !== null || s.owner !== null);

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

/** Title Case, for an owner's name on the "Who is working?" screen. */
export function titleCase(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/** A PIN is 4 to 6 digits, and nothing else. */
export const isPin = (v: string) => /^[0-9]{4,6}$/.test(v);

/** Equal-length, constant-time comparison, so a csrf check does not leak its answer by timing. */
function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * The shop counter's own back end: who is working, the product grid they see, and the till session
 * that outlives a browser tab. It answers the shapes the shop's existing screen already expects,
 * so that screen does not change when the shop moves onto ordr.
 *
 * Sign-in here is the counter's, not the dashboard's: staff have a PIN and no ordr account, while
 * an owner uses the ordr account they already have, so a shop never keeps a second copy of it.
 */
@Injectable()
export class CounterService {
  constructor(
    @Inject(TOKENS.CounterRepository) private readonly counter: CounterRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.UserRepository) private readonly users: UserRepository,
    @Inject(TOKENS.Config) private readonly config: AppConfig,
  ) {}

  /**
   * The shop whose counter this is. The screen lives at `<slug>.<base domain>/pos/`, so the shop
   * is the subdomain: a host that is not under our base domain names no shop at all.
   */
  async counterTenant(host: string | undefined, lang: CounterLang): Promise<Tenant> {
    const slug = slugFromHost(host, this.config.SITE_BASE_DOMAIN);
    const tenant = slug ? await this.tenants.findBySlug(slug) : null;
    if (!tenant || !tenantModules(tenant.settings).includes("pos")) throw new CounterError(404, counterText("Not found", lang));
    return tenant;
  }

  /**
   * Whoever the cookie belongs to, or null when there is no usable session. A session left alone
   * for a day is thrown away rather than trusted: the cookie on its own is never enough.
   */
  async authenticate(tenantId: string, token: string | undefined, now = new Date()): Promise<CounterSession | null> {
    if (!token) return null;
    const record = await this.counter.findSessionByTokenHash(sha256(token));
    if (!record || record.tenantId !== tenantId) return null;

    const started = Date.parse(record.createdAt);
    const seen = Date.parse(record.lastSeenAt);
    if (now.getTime() - started > SESSION_DAYS * 86_400_000 || now.getTime() - seen > IDLE_HOURS * 3_600_000) {
      await this.counter.deleteSession(record.id);
      return null;
    }
    if (now.getTime() - seen > TOUCH_MINUTES * 60_000) {
      await this.counter.touchSession(record.id, now);
      record.lastSeenAt = now.toISOString();
    }

    const staff = record.staffId ? await this.counter.findStaffById(record.staffId) : null;
    // A staff member switched off while signed in loses the till at once, not at the next sign-in.
    if (record.staffId && (!staff || !staff.isActive || staff.tenantId !== tenantId)) {
      await this.counter.deleteSession(record.id);
      return null;
    }
    const user = record.userId ? await this.users.findById(record.userId) : null;
    if (record.userId && (!user || !user.isActive || user.tenantId !== tenantId)) {
      await this.counter.deleteSession(record.id);
      return null;
    }
    return { record, staff, owner: user ? { id: user.id, name: titleCase(user.name) } : null };
  }

  /**
   * Opens a till that has no session yet, only to hold a csrf value. The screen needs one before
   * it can post anything, and it keeps the same value across sign-in.
   */
  async startAnonymous(tenantId: string): Promise<{ session: CounterSession; token: string }> {
    const token = randomBytes(32).toString("base64url");
    const record = await this.counter.createSession({ tenantId, tokenHash: sha256(token), csrf: randomBytes(16).toString("hex") });
    return { session: { record, staff: null, owner: null }, token };
  }

  /**
   * What the screen asks for when it opens, after sign-in and sign-out, and every few minutes.
   * Signed out it lists who can sign in; signed in it carries the whole product grid. The keys are
   * in the order the recorded answers have them.
   */
  async boot(tenant: Tenant, session: CounterSession, lang: CounterLang): Promise<Record<string, unknown>> {
    const csrf = session.record.csrf;
    const v = await this.counter.catalogVersion(tenant.id);

    if (!signedIn(session)) {
      return { csrf, staff: null, v, people: await this.people(tenant.id) };
    }

    const [categories, offerings] = await Promise.all([this.catalog.listAllCategories(tenant.id), this.catalog.listAllOfferings(tenant.id)]);
    const owner = session.owner !== null;
    return {
      csrf,
      staff: owner ? { id: 0, name: session.owner!.name, owner: true } : { id: session.staff!.number, name: session.staff!.name },
      v,
      products: this.products(offerings, categories, tenant),
      // An owner has no ceiling on the discount they may give; staff do.
      max_disc: owner ? null : this.maxDiscount(tenant),
      cats: groupNames(lang),
      units: unitNames(lang),
    };
  }

  /**
   * The tenant's whole catalogue, shaped for the label reader and the sale. The counter sells what
   * is in the shop, so nothing is filtered: a product hidden from the website is still on the shelf.
   */
  async catalogue(tenant: Tenant): Promise<CounterCatalogue> {
    const offerings = await this.catalog.listAllOfferings(tenant.id);
    return new CounterCatalogue(offerings, tenant);
  }

  /**
   * A scanned or typed code. The answer is the shop's own: the product with the amount the label
   * stands for, a price with no product when the label carries only a price, and a 404 naming the
   * code when nothing matches, so the screen can show what was read.
   */
  async scan(tenant: Tenant, raw: string, catalogue: CounterCatalogue, lang: CounterLang): Promise<ScanResult> {
    const result = readCode(raw, labelSettings(tenant), catalogue.labels);
    // The shop shows the code as it was read, cut to forty characters, not as the reader tidied it.
    if (!result) throw new CounterError(404, counterText("Not found: %s", lang, raw.slice(0, 40)));
    return result;
  }

  /** Who the "Who is working?" screen offers: the owners first, then the active staff by name. */
  private async people(tenantId: string): Promise<Array<Record<string, unknown>>> {
    const [users, staff] = await Promise.all([this.users.listByTenant(tenantId), this.counter.listStaff(tenantId)]);
    const owners = users
      .filter((u) => u.role === "owner" && u.isActive)
      .sort((a, b) => a.id.localeCompare(b.id))
      // The screen shows a password box for an entry with `owner`, and sends the value straight back.
      .map((u) => ({ owner: u.email, name: titleCase(u.name) }));
    const working = staff
      .filter((s) => s.isActive)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((s) => ({ id: s.number, name: s.name }));
    return [...owners, ...working];
  }

  /**
   * Every product, the ones hidden from the website included: the counter sells what is in the
   * shop. The shop's query is `ORDER BY category, name_en` with a case-insensitive collation, so
   * the groups come back alphabetically by id (fruit, juice, leaves, more, plates, veg) and not in
   * the order `cats` shows them in. Checked against the shop's recorded catalogue.
   */
  private products(offerings: Offering[], categories: Category[], tenant: Tenant): Array<Record<string, unknown>> {
    const groupOf = new Map(categories.map((c) => [c.id, c.counterGroup ?? DEFAULT_GROUP]));
    const fallback = tenant.defaultLanguage;
    return offerings
      .map((o) => {
        const group = (o.categoryId ? groupOf.get(o.categoryId) : undefined) ?? DEFAULT_GROUP;
        const en = localized(o.name, "en", fallback);
        return {
          product: {
            id: o.code ?? o.id,
            en,
            ar: localized(o.name, "ar", fallback),
            unit: counterUnit(o.unit, o.soldBy),
            cat: group,
            price: priceOf(o),
            plu: o.plu ?? null,
            img: o.imageUrl ?? null,
          },
          group,
          en,
        };
      })
      .sort((a, b) => caseInsensitive(a.group, b.group) || caseInsensitive(a.en, b.en))
      .map((x) => x.product);
  }

  /** The percent a staff member may take off, from the tenant's settings. */
  private maxDiscount(tenant: Tenant): number {
    const settings = tenant.settings as { counter?: { maxDiscountPercent?: unknown } } | null | undefined;
    const value = settings?.counter?.maxDiscountPercent;
    return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 100 ? value : DEFAULT_MAX_DISCOUNT;
  }

  /**
   * A PIN or an owner's password. Wrong tries are counted per person and per address, and while
   * someone is blocked the answer is the block text even when the PIN is right, so a guesser
   * cannot tell from the reply that they have found it.
   */
  async login(
    tenant: Tenant,
    body: { staff?: unknown; pin?: unknown; owner?: unknown; password?: unknown },
    ip: string,
    session: CounterSession,
    lang: CounterLang,
    now = new Date(),
  ): Promise<{ csrf: string; token: string }> {
    // The key `owner` decides which kind of sign-in this is, exactly as the screen's own code does.
    const asOwner = body.owner !== undefined;
    const who = asOwner ? `owner:${String(body.owner).trim().toLowerCase()}` : `staff:${String(body.staff)}`;
    const wrongText = counterText(asOwner ? "Wrong password." : "Wrong PIN.", lang);

    if (await this.blocked(tenant.id, ip, who, now)) {
      await delay(WRONG_TRY_DELAY_MS);
      throw new CounterError(403, counterText("Too many wrong tries. Wait 15 minutes and try again.", lang));
    }

    const identity = asOwner ? await this.checkOwner(tenant.id, body) : await this.checkStaff(tenant.id, body);
    if (!identity) {
      await this.counter.recordFailure({ tenantId: tenant.id, who, ip, at: now });
      await delay(WRONG_TRY_DELAY_MS);
      throw new CounterError(403, wrongText);
    }

    await this.counter.clearFailures(tenant.id, ip, who);
    // The session id changes at sign-in, but the screen keeps the csrf it already has.
    const token = randomBytes(32).toString("base64url");
    await this.counter.createSession({ tenantId: tenant.id, ...identity, tokenHash: sha256(token), csrf: session.record.csrf });
    await this.counter.deleteSession(session.record.id);
    return { csrf: session.record.csrf, token };
  }

  /** Whether this person, or this whole address, has run out of tries. */
  private async blocked(tenantId: string, ip: string, who: string, now: Date): Promise<boolean> {
    const since = new Date(now.getTime() - WINDOW_MINUTES * 60_000);
    const [person, address] = await Promise.all([this.counter.countFailures(tenantId, ip, since, who), this.counter.countFailures(tenantId, ip, since)]);
    return person >= MAX_PER_PERSON || address >= MAX_PER_ADDRESS;
  }

  /** An unknown or switched-off staff number answers exactly as a wrong PIN does, on purpose. */
  private async checkStaff(tenantId: string, body: { staff?: unknown; pin?: unknown }): Promise<{ staffId: string } | null> {
    const number = typeof body.staff === "number" ? body.staff : Number.parseInt(String(body.staff ?? ""), 10);
    const pin = String(body.pin ?? "");
    if (!Number.isInteger(number) || !isPin(pin)) return null;
    const staff = await this.counter.findStaffByNumber(tenantId, number);
    if (!staff || !staff.isActive || !verifyPassword(pin, staff.pinHash)) return null;
    return { staffId: staff.id };
  }

  /** An owner signs in with the ordr account they already have, by the name the screen offered. */
  private async checkOwner(tenantId: string, body: { owner?: unknown; password?: unknown }): Promise<{ userId: string } | null> {
    const name = String(body.owner ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!name || !password) return null;
    const user = await this.users.findByEmail(name);
    if (!user || user.tenantId !== tenantId || user.role !== "owner" || !user.isActive) return null;
    if (!verifyPassword(password, user.passwordHash)) return null;
    return { userId: user.id };
  }

  /** The "Lock" button: the till is signed out and the next boot answers with a fresh csrf. */
  async logout(session: CounterSession): Promise<void> {
    await this.counter.deleteSession(session.record.id);
  }

  /** Refuses a POST whose `X-CSRF` header does not match the session's. */
  requireCsrf(session: CounterSession, header: string | undefined, lang: CounterLang): void {
    if (!header || !sameSecret(header, session.record.csrf)) {
      throw new CounterError(403, counterText("This form expired. Go back, reload the page and try again.", lang));
    }
  }
}

/**
 * Compares the way the shop's database does: case-insensitively, so "apple" and "Apple" sort
 * together, with a case-sensitive tiebreak only so equal names keep a stable order here.
 */
export function caseInsensitive(a: string, b: string): number {
  return a.localeCompare(b, "en", { sensitivity: "accent" }) || a.localeCompare(b, "en");
}

const SUBDOMAIN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/**
 * The shop slug in a Host header, or null. Only a single label directly under the base domain
 * counts, so `app.ordr.ae`, `ordr.ae` and any host elsewhere name no shop.
 */
export function slugFromHost(host: string | undefined, baseDomain: string): string | null {
  const name = (host ?? "").trim().toLowerCase().split(":")[0] ?? "";
  const suffix = `.${baseDomain.trim().toLowerCase()}`;
  if (!name.endsWith(suffix)) return null;
  const slug = name.slice(0, -suffix.length);
  return SUBDOMAIN.test(slug) ? slug : null;
}

/**
 * What the counter charges: the shop's own price when it is set and above zero, else the website
 * price, else nothing. A product with no price shows as "no price" and cannot be sold.
 */
export function priceOf(o: Offering): number | null {
  const shop = o.shopPriceMinor;
  const minor = typeof shop === "number" && shop > 0 ? shop : o.priceMinor;
  if (typeof minor !== "number" || minor <= 0) return null;
  return Math.round(minor) / 100;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

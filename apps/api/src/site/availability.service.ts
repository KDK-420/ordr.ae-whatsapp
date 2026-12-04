import { Inject, Injectable } from "@nestjs/common";
import { addDays, formatMoney, localDateKey, localized, type Offering } from "@ordr/domain";
import { ClassService } from "../classes/class.service";
import { classPolicy } from "../classes/types";
import type { BlueprintRegistry, TenantRepository } from "../ports";
import { formatTime, formatWhen } from "../scheduling/format";
import { SchedulingService } from "../scheduling/scheduling.service";
import { TOKENS } from "../tokens";
import { SiteService, whatsappDigits } from "./site.service";

/** One session of a group class a visitor could book. */
export interface PublicClassSession {
  /** Session id, `<class time id>@<date>`. */
  id: string;
  classId: string;
  name: string;
  description?: string;
  /** Local calendar date and start time in the business's time zone. */
  date: string;
  time: string;
  startAt: string;
  endAt: string;
  durationMinutes: number;
  coach?: string;
  price: string;
  priceMinor: number;
  currency: string;
  seatsLeft: number;
  status: "available" | "full";
  /** A full session still takes names for the waiting list. */
  waitlist: boolean;
  minAge?: number;
  maxAge?: number;
  level?: string;
  /** Opens WhatsApp with the request already typed. Absent until the business has a real number. */
  bookUrl?: string;
}

/** A service booked by appointment (a lesson, a treatment, a court) and its free start times. */
export interface PublicService {
  id: string;
  name: string;
  description?: string;
  durationMinutes?: number;
  price: string;
  priceMinor: number;
  currency: string;
  bookUrl?: string;
  days: Array<{ date: string; slots: Array<{ time: string; startAt: string }> }>;
}

/** What a website may show about when a business can be booked. Counts and times only: never who booked. */
export interface PublicAvailability {
  slug: string;
  name: string;
  vertical: string;
  language: string;
  timezone: string;
  from: string;
  to: string;
  generatedAt: string;
  /** Digits for a wa.me link. */
  whatsapp?: string;
  classes: PublicClassSession[];
  services: PublicService[];
}

export interface AvailabilityQuery {
  from?: string;
  days?: number;
  lang?: string;
  /** Only this service's times (class sessions are always included). */
  service?: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const LANGUAGES = ["en", "ar"];
export const MAX_DAYS = 14;
/** How long an answer is reused. Booking re-checks the slot, so a visitor can at worst see a time that was just taken. */
const CACHE_MS = 20_000;

const COPY = {
  book: { en: "Hi, I would like to book {{what}} on {{when}}.", ar: "مرحباً، أود حجز {{what}} يوم {{when}}." },
  ask: { en: "Hi, I would like to book {{what}}.", ar: "مرحباً، أود حجز {{what}}." },
  free: { en: "Free", ar: "مجاناً" },
};
const fill = (text: string, values: Record<string, string>) => text.replace(/\{\{(\w+)\}\}/g, (_, k: string) => values[k] ?? "");

/**
 * Availability for a business's own website: the group class sessions that can still be booked,
 * with the places left, and the free start times of each appointment service. Read-only and
 * public, but only for a business that has published its page.
 */
@Injectable()
export class AvailabilityService {
  now: () => Date = () => new Date();
  /** How long an answer is reused, in milliseconds. */
  cacheMs = CACHE_MS;
  private readonly cache = new Map<string, { at: number; value: PublicAvailability }>();

  constructor(
    @Inject(SiteService) private readonly sites: SiteService,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(SchedulingService) private readonly scheduling: SchedulingService,
    @Inject(ClassService) private readonly classes: ClassService,
  ) {}

  /** Resolves to null when there is no published page on that slug. */
  async forSlug(slug: string, query: AvailabilityQuery = {}): Promise<PublicAvailability | null> {
    const tenant = await this.sites.publishedTenant(slug);
    if (!tenant) return null;
    const now = this.now();
    const tz = tenant.timezone || "Asia/Dubai";
    const today = localDateKey(now, tz);
    const language = query.lang && LANGUAGES.includes(query.lang) ? query.lang : tenant.defaultLanguage;
    const days = Math.min(MAX_DAYS, Math.max(1, Math.trunc(query.days ?? 7)));
    // Nothing in the past is bookable, and nobody books a year ahead.
    const from = query.from && DATE.test(query.from) && query.from > today ? (query.from > addDays(today, 90) ? addDays(today, 90) : query.from) : today;
    const to = addDays(from, days - 1);

    const key = [tenant.id, from, days, language, query.service ?? ""].join("|");
    const hit = this.cache.get(key);
    if (hit && now.getTime() - hit.at < this.cacheMs && now.getTime() >= hit.at) return hit.value;

    const context = await this.tenants.findContextById(tenant.id);
    const whatsapp = whatsappDigits(context?.channel.phoneNumberId, context?.channel.displayPhone);
    const link = (text: string) => (whatsapp ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}` : undefined);
    const price = (o: { priceMinor: number; currency: string }) => (o.priceMinor === 0 ? COPY.free[language as "en" | "ar"] : formatMoney(o.priceMinor, o.currency));
    const copy = (k: keyof typeof COPY) => COPY[k][language as "en" | "ar"] ?? COPY[k].en;

    const value: PublicAvailability = { slug: tenant.slug, name: tenant.name, vertical: tenant.blueprintId, language, timezone: tz, from, to, generatedAt: now.toISOString(), whatsapp, classes: [], services: [] };

    if (await this.classes.enabled(tenant.id)) {
      const waitlist = classPolicy(tenant.settings).waitlist;
      const [open, programs] = await Promise.all([this.classes.bookable(tenant.id), this.classes.programs(tenant.id)]);
      const about = new Map(programs.map((p) => [p.id, p]));
      value.classes = open
        .filter((s) => s.date >= from && s.date <= to)
        .map((s) => {
          const program = about.get(s.program.id);
          const name = localized(s.program.name, language);
          const startAt = new Date(s.startAt);
          return {
            id: s.key,
            classId: s.program.id,
            name,
            description: program?.description ? localized(program.description, language) : undefined,
            date: s.date,
            time: formatTime(startAt, tz, "en"),
            startAt: s.startAt,
            endAt: s.endAt,
            durationMinutes: Math.round((new Date(s.endAt).getTime() - startAt.getTime()) / 60_000),
            coach: s.coach ? localized(s.coach.name, language) : undefined,
            price: price(s.program),
            priceMinor: s.program.priceMinor,
            currency: s.program.currency,
            seatsLeft: s.seatsLeft,
            status: s.seatsLeft > 0 ? ("available" as const) : ("full" as const),
            waitlist: s.seatsLeft === 0 && waitlist,
            minAge: s.minAge,
            maxAge: s.maxAge,
            level: s.level,
            bookUrl: link(fill(copy("book"), { what: name, when: formatWhen(startAt, tz, language) })),
          };
        });
    }

    // Appointments exist only where the business type books time with a person or a court.
    if (this.blueprints.get(tenant.blueprintId)?.offeringType === "service") {
      const wanted: Offering[] = (await this.scheduling.services(tenant.id)).filter((o) => !query.service || o.id === query.service);
      const open = wanted.length > 0 ? await this.scheduling.openSlots(tenant.id, wanted.map((o) => o.id), from, days) : new Map();
      value.services = wanted.map((o) => {
        const name = localized(o.name, language);
        return {
          id: o.id,
          name,
          description: o.description ? localized(o.description, language) : undefined,
          durationMinutes: o.durationMinutes,
          price: price(o),
          priceMinor: o.priceMinor,
          currency: o.currency,
          bookUrl: link(fill(copy("ask"), { what: name })),
          days: (open.get(o.id) ?? []).map((d: { date: string; slots: Array<{ startAt: Date }> }) => ({ date: d.date, slots: d.slots.map((x) => ({ time: formatTime(x.startAt, tz, "en"), startAt: x.startAt.toISOString() })) })),
        };
      });
    }

    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(key, { at: now.getTime(), value });
    return value;
  }
}

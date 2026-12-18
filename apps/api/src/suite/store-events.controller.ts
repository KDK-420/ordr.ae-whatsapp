import { BadRequestException, Body, Controller, ConflictException, Get, HttpCode, Inject, NotFoundException, Param, Post, Query, Req } from "@nestjs/common";
import { addDays, formatMoney, localDateKey, localized } from "@ordr/domain";
import type { Request } from "express";
import { z } from "zod";
import { BookingError } from "../scheduling/scheduling.service";
import { EventService } from "../staffing/event.service";
import { TOKENS } from "../tokens";
import type { ConversationRepository } from "../ports";
import { RateLimiter } from "./rate-limit";
import { StoreService } from "./store.service";
import { phoneDigits } from "./suite-order.service";

const LANGUAGES = ["en", "ar"];
const EMIRATES = ["Abu Dhabi", "Dubai", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"];
/** How far the date picker looks; the station calendar decides what is really free. */
const MAX_DATES = 45;

export const RequestSchema = z.object({
  packageId: z.string().min(1).max(100),
  startAt: z.string().datetime({ offset: true }),
  eventType: z.string().trim().min(2).max(60),
  emirate: z.enum(EMIRATES as [string, ...string[]]),
  venue: z.string().trim().min(3).max(200),
  guests: z.number().int().min(1).max(100_000).optional(),
  notes: z.string().trim().max(500).optional(),
  name: z.string().trim().min(2).max(80),
  phone: z.string().trim().min(6).max(30),
  language: z.enum(["en", "ar"]).optional(),
});

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) throw new BadRequestException(res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return res.data;
}

/**
 * The Events tab of a business's public site: its packages, the days and times a station is free,
 * and the request itself. A request is a request, not a booking: the office confirms it once the
 * advance payment is in, so nothing is charged here. Only for businesses that run events.
 */
@Controller("v1/store")
export class StoreEventsController {
  constructor(
    @Inject(StoreService) private readonly store: StoreService,
    @Inject(EventService) private readonly events: EventService,
    @Inject(TOKENS.ConversationRepository) private readonly customers: ConversationRepository,
    @Inject(RateLimiter) private readonly limiter: RateLimiter,
  ) {}

  private async eventsTenant(slug: string) {
    const tenant = await this.store.storeTenant(slug.toLowerCase());
    if (tenant.blueprintId !== "events") throw new NotFoundException("this business does not take event requests");
    return tenant;
  }

  @Get(":slug/events")
  async packages(@Param("slug") slug: string, @Query("lang") lang: string | undefined) {
    const tenant = await this.eventsTenant(slug);
    const language = lang && LANGUAGES.includes(lang) ? lang : tenant.defaultLanguage;
    const rules = await this.events.rules(tenant.id);
    const rows = await Promise.all((await this.events.packages(tenant.id)).map((o) => this.events.quote(tenant.id, o.id)));
    return {
      depositPercent: rules.depositPercent,
      emirates: EMIRATES,
      packages: rows.map((q) => ({
        id: q.offering.id,
        name: localized(q.offering.name, language, tenant.defaultLanguage),
        description: q.offering.description ? localized(q.offering.description, language, tenant.defaultLanguage) : undefined,
        imageUrl: q.offering.imageUrl,
        durationMinutes: q.durationMinutes,
        totalMinor: q.totalMinor,
        total: formatMoney(q.totalMinor, q.currency),
        depositMinor: q.depositMinor,
        deposit: formatMoney(q.depositMinor, q.currency),
      })),
    };
  }

  /** Days in the coming weeks on which the package can be booked. */
  @Get(":slug/events/dates")
  async dates(@Param("slug") slug: string, @Query("package") pkg: string | undefined, @Query("days") days: string | undefined, @Req() req: Request) {
    this.limiter.hit(`events-dates:${req.ip}`, 60, 60_000);
    const tenant = await this.eventsTenant(slug);
    if (!pkg) throw new BadRequestException("package is needed");
    const count = Math.min(MAX_DATES, Math.max(1, Math.trunc(Number(days) || 30)));
    const today = localDateKey(new Date(), tenant.timezone || "Asia/Dubai");
    const keys = Array.from({ length: count }, (_, i) => addDays(today, i));
    const open = await Promise.all(keys.map((k) => this.events.dateOpen(tenant.id, pkg, k).catch(() => false)));
    return { dates: keys.filter((_, i) => open[i]) };
  }

  @Get(":slug/events/times")
  async times(@Param("slug") slug: string, @Query("package") pkg: string | undefined, @Query("date") date: string | undefined, @Req() req: Request) {
    this.limiter.hit(`events-times:${req.ip}`, 60, 60_000);
    const tenant = await this.eventsTenant(slug);
    if (!pkg || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException("package and date (YYYY-MM-DD) are needed");
    const slots = await this.events.startTimes(tenant.id, pkg, date).catch(() => []);
    const tz = tenant.timezone || "Asia/Dubai";
    // One entry per start time: which station will do it is the office's business.
    const seen = new Set<number>();
    const times = slots.filter((s) => !seen.has(s.startAt.getTime()) && !!seen.add(s.startAt.getTime())).map((s) => ({ startAt: s.startAt.toISOString(), label: new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(s.startAt) }));
    return { date, times };
  }

  @Post(":slug/events/requests")
  @HttpCode(201)
  async request(@Param("slug") slug: string, @Body() body: unknown, @Req() req: Request) {
    // A person asks for an event once or twice; a script that holds every station is stopped here.
    this.limiter.hit(`event-request:${slug.toLowerCase()}:${req.ip}`, 5, 60 * 60_000);
    const tenant = await this.eventsTenant(slug);
    const input = parse(RequestSchema, body);
    const phone = phoneDigits(input.phone);
    if (!phone) throw new BadRequestException("that phone number does not look right");
    const language = input.language ?? tenant.defaultLanguage;
    const customer = await this.customers.upsertCustomer(tenant.id, phone, input.name);
    try {
      const { order, details, quote } = await this.events.request({ tenantId: tenant.id, customerId: customer.id, offeringId: input.packageId, startAt: new Date(input.startAt), eventType: input.eventType, emirate: input.emirate, venue: input.venue, guests: input.guests, notes: input.notes, language, source: "web" });
      return { number: order.number, status: order.status, startAt: input.startAt, total: formatMoney(quote.totalMinor, quote.currency), deposit: formatMoney(details.depositMinor, quote.currency), depositMinor: details.depositMinor };
    } catch (err) {
      if (err instanceof BookingError) {
        if (err.code === "slot_taken") throw new ConflictException(err.message);
        throw new BadRequestException(err.message);
      }
      throw err;
    }
  }
}

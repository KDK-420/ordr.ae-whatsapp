import { formatMoney, localDateKey, localized, zonedToUtc } from "@ordr/domain";
import type { DynamicRow, MapActionRegistry } from "@ordr/flow-schema";
import { formatDay, formatTime } from "../scheduling/format";
import { BookingError, type Period, type SchedulingService } from "../scheduling/scheduling.service";
import { type EventService, eventWhen, hoursLabel, priceLine } from "../staffing/event.service";
import { statusLabel, t } from "./copy";

const PERIODS: Period[] = ["morning", "afternoon", "evening"];

const EVENT_COPY = {
  priceIntro: { en: "Our packages:", ar: "باقاتنا:" },
  advance: { en: "An advance payment of {{percent}}% confirms a booking.", ar: "يتم تأكيد الحجز بدفعة مقدمة بنسبة {{percent}}%." },
  quote: {
    en: "*{{package}}*\n{{when}}\n{{place}} · {{type}}\nTotal *{{total}}*, advance payment {{deposit}} to confirm.\n\nShall we send your request?",
    ar: "*{{package}}*\n{{when}}\n{{place}} · {{type}}\nالإجمالي *{{total}}*، والدفعة المقدمة للتأكيد {{deposit}}.\n\nهل نرسل طلبك؟",
  },
  requested: {
    en: "Thank you! Your request *#{{number}}* is with our team: {{package}}, {{when}}, {{place}}.\nTotal {{total}}. The booking is confirmed once the advance payment of *{{deposit}}* is received; we will send you the payment details here.",
    ar: "شكراً لك! طلبك رقم *#{{number}}* لدى فريقنا: {{package}}، {{when}}، {{place}}.\nالإجمالي {{total}}. يتم تأكيد الحجز بعد استلام الدفعة المقدمة *{{deposit}}*؛ سنرسل لك تفاصيل الدفع هنا.",
  },
  none: { en: "You have no coming events with us. Send \"menu\" to book one.", ar: "ليس لديك مناسبات قادمة معنا. أرسل \"القائمة\" للحجز." },
};

/** "20/12/2026", "20-12-26", "2026-12-20" or "20 12" (this year, or next when it has passed) as YYYY-MM-DD. */
export function parseEventDate(raw: string, today: string): string | null {
  const text = raw.trim().replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
  let y: number, m: number, d: number;
  const iso = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(text);
  const dmy = /^(\d{1,2})[-/. ](\d{1,2})(?:[-/. ](\d{2}|\d{4}))?$/.exec(text);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dmy) {
    [d, m] = [Number(dmy[1]), Number(dmy[2])];
    y = dmy[3] ? (dmy[3].length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3])) : Number(today.slice(0, 4));
  } else return null;
  const key = (yy: number) => `${yy}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const real = (yy: number) => m >= 1 && m <= 12 && d >= 1 && new Date(Date.UTC(yy, m - 1, d)).getUTCDate() === d;
  if (!real(y)) return null;
  // A day and month with no year means the next time that date comes round.
  if (!iso && !dmy?.[3] && key(y) < today) return real(y + 1) ? key(y + 1) : null;
  return key(y);
}

const parseSlot = (id: string): { startAt: Date; resourceId: string } => {
  const [iso, resourceId] = id.split("|");
  const startAt = new Date(iso ?? "");
  if (Number.isNaN(startAt.getTime()) || !resourceId) throw new BookingError("slot_taken", "invalid slot");
  return { startAt, resourceId };
};

/** The guided chat for event businesses: packages, a typed date, a start time, the place and the request. */
export function registerEventActions(registry: MapActionRegistry, events: EventService, scheduling: SchedulingService): void {
  registry.register("event.packages", async (_params, ctx): Promise<DynamicRow[]> => {
    return (await events.packages(ctx.tenantId)).slice(0, 10).map((o) => ({
      id: o.id,
      title: localized(o.name, ctx.language),
      description: `${formatMoney(o.priceMinor, o.currency)}${o.durationMinutes ? ` · ${hoursLabel(o.durationMinutes, ctx.language)}` : ""}`,
    }));
  });

  registry.register("event.price_list", async (_params, ctx) => {
    const [packages, rules] = await Promise.all([events.packages(ctx.tenantId), events.rules(ctx.tenantId)]);
    const lines = [t(EVENT_COPY.priceIntro, ctx.language), ...packages.map((o) => `- ${priceLine(o, ctx.language)}`)];
    if (rules.depositPercent > 0) lines.push("", t(EVENT_COPY.advance, ctx.language, { percent: rules.depositPercent }));
    return { text: lines.join("\n") };
  });

  registry.register("event.date", async (params, ctx) => {
    const { tz } = await scheduling.settings(ctx.tenantId);
    const date = parseEventDate(String(params.text ?? ""), localDateKey(scheduling.now(), tz));
    if (!date || !(await events.dateOpen(ctx.tenantId, String(params.packageId ?? ""), date))) throw new BookingError("unavailable", "that date cannot be booked");
    return { id: date, title: formatDay(date, tz, ctx.language) };
  });

  registry.register("event.slots", async (params, ctx): Promise<DynamicRow[]> => {
    const { tz } = await scheduling.settings(ctx.tenantId);
    const period = PERIODS.includes(params.period as Period) ? (params.period as Period) : undefined;
    const slots = await events.startTimes(ctx.tenantId, String(params.packageId ?? ""), String(params.date ?? ""), { period });
    // A list holds ten rows: when there are more start times than that, offer the ones on the hour.
    const shown = slots.length > 10 ? slots.filter((s) => s.startAt.getUTCMinutes() === zonedToUtc(String(params.date), "00:00", tz).getUTCMinutes()) : slots;
    return shown.slice(0, 10).map((s) => ({ id: `${s.startAt.toISOString()}|${s.resource.id}`, title: formatTime(s.startAt, tz, ctx.language) }));
  });

  registry.register("event.quote", async (params, ctx) => {
    const { tz } = await scheduling.settings(ctx.tenantId);
    const { startAt } = parseSlot(String(params.slotId ?? ""));
    const q = await events.quote(ctx.tenantId, String(params.packageId ?? ""));
    return {
      total: formatMoney(q.totalMinor, q.currency),
      deposit: formatMoney(q.depositMinor, q.currency),
      text: t(EVENT_COPY.quote, ctx.language, {
        package: localized(q.offering.name, ctx.language),
        when: eventWhen(startAt, q.durationMinutes, tz, ctx.language),
        place: [String(params.venue ?? ""), String(params.emirate ?? "")].filter(Boolean).join(", "),
        type: String(params.eventType ?? ""),
        total: formatMoney(q.totalMinor, q.currency),
        deposit: formatMoney(q.depositMinor, q.currency),
      }),
    };
  });

  registry.register("event.create", async (params, ctx) => {
    if (!ctx.customer.id) throw new BookingError("unavailable", "customer id missing from action context");
    const { tz } = await scheduling.settings(ctx.tenantId);
    const { startAt, resourceId } = parseSlot(String(params.slotId ?? ""));
    const { order, details, quote } = await events.request({
      tenantId: ctx.tenantId,
      customerId: ctx.customer.id,
      conversationId: ctx.conversationId,
      offeringId: String(params.packageId ?? ""),
      startAt,
      resourceId,
      eventType: String(params.eventType ?? ""),
      emirate: String(params.emirate ?? ""),
      venue: String(params.venue ?? ""),
      language: ctx.language,
    });
    return {
      id: order.id,
      number: order.number,
      status: order.status,
      text: t(EVENT_COPY.requested, ctx.language, {
        number: order.number,
        package: order.items[0]?.title ?? "",
        when: eventWhen(startAt, quote.durationMinutes, tz, ctx.language),
        place: [details.venue, details.emirate].join(", "),
        total: formatMoney(order.totalMinor, order.currency),
        deposit: formatMoney(details.depositMinor, order.currency),
      }),
    };
  });

  registry.register("event.upcoming", async (_params, ctx) => {
    if (!ctx.customer.id) return { count: 0, rows: [], text: t(EVENT_COPY.none, ctx.language) };
    const { tz } = await scheduling.settings(ctx.tenantId);
    const rows: DynamicRow[] = (await events.upcoming(ctx.tenantId, ctx.customer.id)).map(({ order, details }) => ({
      id: order.id,
      // Row titles are clipped to 24 characters, so the date carries the title and the rest goes below it.
      title: `${formatDay(localDateKey(new Date(order.scheduledAt!), tz), tz, ctx.language)}, ${formatTime(new Date(order.scheduledAt!), tz, ctx.language)}`,
      description: [order.items[0]?.title ?? "", details ? details.venue : "", statusLabel(order.status, ctx.language)].filter(Boolean).join(" · ").slice(0, 72),
    }));
    return { count: rows.length, rows, text: rows.length ? "" : t(EVENT_COPY.none, ctx.language) };
  });
}

import { Inject, Injectable } from "@nestjs/common";
import { addDays, localDateKey, zonedToUtc } from "@ordr/domain";
import { ClassService, type SessionView } from "../classes/class.service";
import type { ClassRepository } from "../classes/types";
import type { ConversationRepository, HandoffRequestRepository, OrderRepository, TenantRepository } from "../ports";
import { ReportsService } from "../reports/reports.service";
import { type SuiteRepository } from "../suite/types";
import { TOKENS } from "../tokens";

export type HomePeriod = "day" | "week" | "month";

/** Money in and out for one stretch of days. In is what came in, less refunds; out is what was paid for expenses, VAT included. */
export interface HomeMoney {
  inMinor: number;
  outMinor: number;
  leftMinor: number;
}

export interface HomeView {
  timezone: string;
  currency: string;
  /** Today's local date. */
  today: string;
  /** Owners only; staff get no money. */
  money?: {
    period: HomePeriod;
    from: string;
    to: string;
    now: HomeMoney;
    /** The same number of days straight before. */
    before: HomeMoney;
    /** The last six months, oldest first. */
    months: Array<{ month: string; inMinor: number; outMinor: number }>;
    /** What is still owed by customers, oldest first. */
    owed: { totalMinor: number; count: number; items: Array<{ key: string; ref: string; customerName?: string; dueMinor: number; at: string }> };
  };
  classes: {
    /** Every class of the next 7 days that is not called off, soonest first. */
    sessions: SessionView[];
    /** Classes with people on the waiting list. */
    waiting: Array<{ key: string; name: Record<string, string>; startAt: string; waiting: number; seatsLeft: number }>;
  };
  /** Passes that need the parent's attention soon. */
  passes: Array<{ id: string; name: string; participantName?: string; customerName?: string; reason: "used_up" | "last_session" | "ends_soon"; sessionsLeft: number | null; validUntil: string; daysLeft: number }>;
  /** Trial sessions and private lessons in the next 7 days, soonest first. `requested` ones are still waiting for someone to confirm them. */
  lessons: Array<{ id: string; number: number; title: string; scheduledAt: string; status: string; customerName?: string }>;
  /** Customers waiting for a person to answer. */
  chatsWaiting: number;
  week: {
    from: string;
    attended: number;
    noShows: number;
    activePasses: number;
    /** Trial sessions and lessons with a coach booked for the next 7 days. */
    lessonsAhead: number;
  };
}

const sum = (rows: number[]): number => rows.reduce((n, x) => n + x, 0);

/**
 * What an academy owner wants to see on opening the dashboard: the money, what happens in the
 * next days and what needs a word with someone. Everything is read from what the other screens
 * keep; nothing is stored here.
 */
@Injectable()
export class HomeService {
  /** Overridable clock so tests can pin "now". */
  now: () => Date = () => new Date();

  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ClassRepository) private readonly classRepo: ClassRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.SuiteRepository) private readonly suite: SuiteRepository,
    @Inject(TOKENS.ConversationRepository) private readonly customers: ConversationRepository,
    @Inject(TOKENS.HandoffRequestRepository) private readonly requests: HandoffRequestRepository,
    @Inject(ClassService) private readonly classes: ClassService,
    @Inject(ReportsService) private readonly reports: ReportsService,
  ) {}

  async view(tenantId: string, opts: { owner: boolean; period?: HomePeriod }): Promise<HomeView> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new Error("tenant not found");
    const tz = tenant.timezone || "Asia/Dubai";
    const now = this.now();
    const today = localDateKey(now, tz);
    const weekStart = addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
    const classesOn = await this.classes.enabled(tenantId);
    const weekFrom = zonedToUtc(weekStart, "00:00", tz);
    const ahead = new Date(now.getTime() + 7 * 24 * 60 * 60_000);

    const [sessions, passes, people, seats, appointments, handoffs, money] = await Promise.all([
      classesOn ? this.classes.sessions(tenantId, today, addDays(today, 6)) : Promise.resolve([]),
      classesOn ? this.classRepo.listPasses(tenantId) : Promise.resolve([]),
      classesOn ? this.classRepo.listParticipants(tenantId, { includeInactive: true }) : Promise.resolve([]),
      classesOn ? this.classRepo.listBookings(tenantId, { from: weekFrom, to: now, statuses: ["attended", "no_show"] }) : Promise.resolve([]),
      this.orders.listBookings(tenantId, { from: now, to: ahead }),
      this.requests.listOpen(tenantId),
      opts.owner ? this.money(tenantId, today, opts.period ?? "month") : Promise.resolve(undefined),
    ]);

    const live = sessions.filter((s) => !s.cancelled);
    const names = new Map(people.map((p) => [p.id, p.name]));
    const usable = passes.filter((p) => p.status === "active" && p.validFrom <= today && p.validUntil >= today);
    const daysLeft = (until: string) => Math.round((Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
    const ending = usable
      .map((p) => {
        const left = p.sessionsTotal === null ? null : Math.max(0, p.sessionsTotal - p.sessionsUsed);
        const days = daysLeft(p.validUntil);
        const reason = left === 0 ? "used_up" : left === 1 ? "last_session" : days <= 7 ? "ends_soon" : null;
        return reason ? { pass: p, reason: reason as "used_up" | "last_session" | "ends_soon", left, days } : null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => ["used_up", "last_session", "ends_soon"].indexOf(a.reason) - ["used_up", "last_session", "ends_soon"].indexOf(b.reason) || a.days - b.days)
      .slice(0, 8);
    const lessons = appointments.filter((o) => o.status === "requested" || o.status === "confirmed").slice(0, 10);
    const known = await this.customers.findCustomersByIds([...new Set([...ending.map((e) => e.pass.customerId), ...lessons.map((o) => o.customerId)])]);
    const label = new Map(known.map((c) => [c.id, c.name || (c.waId ? `+${c.waId}` : "")]));

    return {
      timezone: tz,
      currency: money?.currency ?? sessions[0]?.program.currency ?? "AED",
      today,
      ...(money ? { money: money.view } : {}),
      classes: {
        sessions: live,
        waiting: live.filter((s) => s.waitlisted > 0).map((s) => ({ key: s.key, name: s.program.name, startAt: s.startAt, waiting: s.waitlisted, seatsLeft: s.seatsLeft })),
      },
      passes: ending.map((e) => ({ id: e.pass.id, name: e.pass.name, participantName: names.get(e.pass.participantId), customerName: label.get(e.pass.customerId) || undefined, reason: e.reason, sessionsLeft: e.left, validUntil: e.pass.validUntil, daysLeft: e.days })),
      lessons: lessons.map((o) => ({ id: o.id, number: o.number, title: o.items[0]?.title ?? "", scheduledAt: o.scheduledAt!, status: o.status, customerName: label.get(o.customerId) || undefined })),
      chatsWaiting: handoffs.length,
      week: {
        from: weekStart,
        attended: seats.filter((b) => b.status === "attended").length,
        noShows: seats.filter((b) => b.status === "no_show").length,
        activePasses: usable.length,
        lessonsAhead: appointments.filter((o) => o.status === "requested" || o.status === "confirmed").length,
      },
    };
  }

  /** One six-month look at the sales and the expenses; the day, week and month figures are cut from it. */
  private async money(tenantId: string, today: string, period: HomePeriod): Promise<{ currency: string; view: NonNullable<HomeView["money"]> }> {
    const monthStart = `${today.slice(0, 7)}-01`;
    const first = (() => {
      const [y, m] = monthStart.split("-").map(Number) as [number, number];
      return new Date(Date.UTC(y, m - 1 - 5, 1, 12)).toISOString().slice(0, 10);
    })();
    const weekStart = addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
    const from = period === "day" ? today : period === "week" ? weekStart : monthStart;
    const length = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
    const beforeTo = addDays(from, -1);
    const beforeFrom = addDays(beforeTo, -(length - 1));

    const [report, expenses] = await Promise.all([this.reports.report(tenantId, { from: first, to: today }), this.suite.listExpenses(tenantId, { fromDate: first, toDate: today })]);
    const inOn = (a: string, b: string) => sum(report.byDay.filter((d) => d.date >= a && d.date <= b).map((d) => d.collectedMinor));
    const outOn = (a: string, b: string) => sum(expenses.filter((e) => e.date >= a && e.date <= b).map((e) => e.amountMinor));
    const span = (a: string, b: string): HomeMoney => {
      const i = inOn(a, b);
      const o = outOn(a, b);
      return { inMinor: i, outMinor: o, leftMinor: i - o };
    };
    const months: Array<{ month: string; inMinor: number; outMinor: number }> = [];
    for (let m = first.slice(0, 7); m <= today.slice(0, 7); ) {
      months.push({ month: m, inMinor: sum(report.byDay.filter((d) => d.date.startsWith(m)).map((d) => d.collectedMinor)), outMinor: sum(expenses.filter((e) => e.date.startsWith(m)).map((e) => e.amountMinor)) });
      const [y, mo] = m.split("-").map(Number) as [number, number];
      m = new Date(Date.UTC(y, mo, 1, 12)).toISOString().slice(0, 7);
    }
    const owed = report.unpaid.filter((u) => u.dueMinor > 0).sort((a, b) => a.at.localeCompare(b.at));
    return {
      currency: report.currency,
      view: {
        period,
        from,
        to: today,
        now: span(from, today),
        before: span(beforeFrom, beforeTo),
        months,
        owed: { totalMinor: sum(owed.map((u) => u.dueMinor)), count: owed.length, items: owed.slice(0, 5).map((u) => ({ key: u.key, ref: u.ref, customerName: u.customerName, dueMinor: u.dueMinor, at: u.at })) },
      },
    };
  }
}

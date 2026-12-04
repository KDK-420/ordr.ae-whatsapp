import { randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { addDays, type Customer, type DomainEvent, localDateKey, type Offering, type Resource, zonedToUtc } from "@ordr/domain";
import type { BlueprintRegistry, CatalogRepository, ConversationRepository, EventBus, OutboxStore, ResourceRepository, TenantRepository } from "../ports";
import { businessProfile, locationLines } from "../tenant-profile";
import { TOKENS } from "../tokens";
import {
  type ClassBooking,
  ClassFullError,
  type ClassPass,
  type ClassPlan,
  type ClassPolicy,
  type ClassRepository,
  type ClassSchedule,
  classPolicy,
  DuplicateSeatError,
  occurrences,
  type Participant,
  type ParticipantInput,
  type PlanInput,
  runsOn,
  type ScheduleInput,
  type SchedulePatch,
  SEATED,
  type SeatStatus,
  sessionKey,
  usablePass,
} from "./types";

export const CLASS_REMINDER_EVENT = "class.reminder";
export const CLASS_PROMOTED_EVENT = "class.seat_promoted";
export const CLASS_CANCELLED_EVENT = "class.session_cancelled";

export type ClassErrorCode = "not_found" | "unavailable" | "full" | "needs_pass" | "not_eligible" | "duplicate" | "not_allowed" | "invalid";

export class ClassError extends Error {
  constructor(
    readonly code: ClassErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ClassError";
  }
}

/** One session of a class as staff and customers see it. */
export interface SessionView {
  key: string;
  scheduleId: string;
  date: string;
  startAt: string;
  endAt: string;
  program: { id: string; name: Record<string, string>; priceMinor: number; currency: string };
  coach?: { id: string; name: Record<string, string> };
  capacity: number;
  booked: number;
  waitlisted: number;
  seatsLeft: number;
  cancelled: boolean;
  /** The class is hidden from customers: it still runs for the people in it, and only staff add to it. */
  hidden: boolean;
  note?: string;
  minAge?: number;
  maxAge?: number;
  level?: string;
}

export interface PassView extends ClassPass {
  /** Sessions still to use; null when the pass is unlimited. */
  sessionsLeft: number | null;
  /** Usable today: active, in its dates, with a session left. */
  usable: boolean;
}

export interface ParticipantView extends Participant {
  customer?: { id: string; name?: string; phone?: string };
  passes: PassView[];
}

export interface RosterSeat {
  booking: ClassBooking;
  participant: Participant | null;
  customer: { id: string; name?: string; phone?: string } | null;
  pass: PassView | null;
}

interface Context {
  tz: string;
  policy: ClassPolicy;
  currency: string;
  defaultLanguage: string;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
/**
 * A phone number as staff type it, as the WhatsApp id the parent writes from. "+971 50 111 0001",
 * "00971501110001", "0501110001" and "501110001" are all the same UAE mobile.
 */
export function toWaId(phone: string): string {
  const d = phone.replace(/\D/g, "").replace(/^00/, "");
  return d.replace(/^0?(5\d{8})$/, "971$1").replace(/^9710(5\d{8})$/, "971$1");
}

/**
 * Group classes: the timetable, who has a seat in which session, waiting lists, passes and
 * attendance. Staff and the WhatsApp assistant both go through here, so the rules (capacity,
 * age limits, passes, the cancellation cut-off) hold whoever is asking.
 */
@Injectable()
export class ClassService {
  private readonly logger = new Logger(ClassService.name);
  /** Overridable clock so tests can pin "now". */
  now: () => Date = () => new Date();

  constructor(
    @Inject(TOKENS.ClassRepository) private readonly repo: ClassRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.ResourceRepository) private readonly resources: ResourceRepository,
    @Inject(TOKENS.ConversationRepository) private readonly customers: ConversationRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(TOKENS.EventBus) private readonly bus: EventBus,
    @Inject(TOKENS.OutboxStore) private readonly outbox: OutboxStore,
  ) {}

  /** Whether the tenant's vertical has classes at all. Tenants without it never see the feature. */
  async enabled(tenantId: string): Promise<boolean> {
    const tenant = await this.tenants.findById(tenantId);
    return !!tenant && (this.blueprints.get(tenant.blueprintId)?.dashboardModules ?? []).includes("classes");
  }

  private async context(tenantId: string): Promise<Context> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new ClassError("not_found", "tenant not found");
    const blueprint = this.blueprints.get(tenant.blueprintId);
    const settings = { ...((blueprint?.settings ?? {}) as Record<string, unknown>), ...tenant.settings };
    return { tz: tenant.timezone || "Asia/Dubai", policy: classPolicy(settings), currency: typeof settings.currency === "string" ? settings.currency : "AED", defaultLanguage: tenant.defaultLanguage };
  }

  /** Address and map link to put under a confirmation; empty until the business fills them in. */
  async location(tenantId: string): Promise<string[]> {
    const tenant = await this.tenants.findById(tenantId);
    return tenant ? locationLines(businessProfile(tenant.settings)) : [];
  }

  /** Changes the booking rules (pass required, cancellation cut-off, waiting list, how far ahead). */
  async updatePolicy(tenantId: string, patch: Partial<Pick<ClassPolicy, "requirePass" | "cancelCutoffMinutes" | "waitlist" | "bookAheadDays">>): Promise<ClassPolicy> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new ClassError("not_found", "tenant not found");
    const current = tenant.settings.classes && typeof tenant.settings.classes === "object" ? (tenant.settings.classes as Record<string, unknown>) : {};
    await this.tenants.updateSettings(tenantId, { classes: { ...current, ...patch } });
    return (await this.context(tenantId)).policy;
  }

  // -- timetable -------------------------------------------------------------

  /** Everything the Classes screen needs to draw and edit the timetable. */
  async timetable(tenantId: string): Promise<{ programs: Offering[]; schedules: ClassSchedule[]; coaches: Resource[]; plans: ClassPlan[]; policy: ClassPolicy; currency: string; timezone: string }> {
    const ctx = await this.context(tenantId);
    const [offerings, schedules, coaches, plans] = await Promise.all([this.catalog.listAllOfferings(tenantId), this.repo.listSchedules(tenantId, { includeInactive: true }), this.resources.list(tenantId), this.repo.listPlans(tenantId, { includeInactive: true })]);
    return { programs: offerings.filter((o) => o.type === "class"), schedules, coaches, plans, policy: ctx.policy, currency: ctx.currency, timezone: ctx.tz };
  }

  /** Active class programs, for customers. */
  async programs(tenantId: string): Promise<Offering[]> {
    return (await this.catalog.listAllOfferings(tenantId)).filter((o) => o.type === "class" && o.isActive);
  }

  async createSchedule(tenantId: string, input: ScheduleInput): Promise<ClassSchedule> {
    await this.checkSchedule(tenantId, input);
    return this.repo.createSchedule(tenantId, input);
  }

  async updateSchedule(tenantId: string, id: string, patch: SchedulePatch): Promise<ClassSchedule> {
    const current = await this.repo.getSchedule(tenantId, id);
    if (!current) throw new ClassError("not_found", "class time not found");
    // Check the slot as it will be: nulls in the patch clear a detail.
    const merged = Object.fromEntries(Object.entries({ ...current, ...patch }).filter(([, v]) => v !== null && v !== undefined)) as unknown as ScheduleInput;
    await this.checkSchedule(tenantId, merged);
    const live = await this.repo.listBookings(tenantId, { scheduleId: id, statuses: ["booked", "waitlisted"], from: this.now() });
    // Moving a class to another day or hour would leave booked families with the old time and old reminders.
    const moved = (patch.weekday !== undefined && patch.weekday !== current.weekday) || (patch.startTime !== undefined && patch.startTime !== current.startTime);
    if (moved && live.length > 0) {
      throw new ClassError("not_allowed", `${live.length} upcoming ${live.length === 1 ? "place is" : "places are"} booked on this class time. Add the new time as a separate class time and pause this one: the people booked are told and get their session back.`);
    }
    const updated = (await this.repo.updateSchedule(tenantId, id, patch))!;
    // Paused, or its dates no longer cover a booked session: those places are released and the families told.
    const orphaned = live.filter((b) => !runsOn(updated, b.date));
    for (const b of orphaned) await this.release(b);
    if (orphaned.length > 0) this.logger.log(`class time ${id} changed; ${orphaned.length} upcoming place(s) released`);
    if (updated.capacity > current.capacity) await this.fillFreedSeats(tenantId, updated);
    return updated;
  }

  /**
   * Takes a live place out of its session, exactly once: of two callers, one gets the place as it
   * was at that moment (its status, and the pass a session came off), the other gets null.
   */
  private async vacate(tenantId: string, bookingId: string): Promise<{ was: "booked" | "waitlisted"; booking: ClassBooking } | null> {
    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await this.repo.getBooking(tenantId, bookingId);
      if (!current || (current.status !== "booked" && current.status !== "waitlisted")) return null;
      const updated = await this.repo.updateBooking(tenantId, bookingId, { status: "cancelled" }, [current.status]);
      if (updated) return { was: current.status, booking: updated };
      // Its status changed between the read and the write (it was just promoted): look again.
    }
    return null;
  }

  /** Gives the session back to the pass a cancelled place was charged to. */
  private async refund(booking: ClassBooking): Promise<boolean> {
    if (!booking.passId) return false;
    const returned = (await this.repo.usePass(booking.tenantId, booking.passId, -1)) !== null;
    if (returned) await this.repo.updateBooking(booking.tenantId, booking.id, { passId: undefined });
    return returned;
  }

  /** Frees a place because the session will not run: the session goes back on the pass and the family is told. Resolves to false when the place was already gone. */
  private async release(b: ClassBooking, note?: string): Promise<boolean> {
    const gone = await this.vacate(b.tenantId, b.id);
    if (!gone) return false;
    await this.refund(gone.booking);
    await this.bus.publish(this.event(randomUUID(), CLASS_CANCELLED_EVENT, b, { startAt: b.startAt, note, wasWaitlisted: gone.was === "waitlisted" }));
    return true;
  }

  /** A bigger class has room for the people who were waiting: they move up, first come first, in every session still to come. */
  private async fillFreedSeats(tenantId: string, schedule: ClassSchedule): Promise<void> {
    const ctx = await this.context(tenantId);
    const waiting = await this.repo.listBookings(tenantId, { scheduleId: schedule.id, statuses: ["waitlisted"], from: this.now() });
    for (const date of [...new Set(waiting.map((b) => b.date))].sort()) {
      while (await this.promote(tenantId, schedule.id, date, ctx)) {
        // promote() stops by itself once the session is full or nobody is waiting
      }
    }
  }

  private async checkSchedule(tenantId: string, s: ScheduleInput): Promise<void> {
    const program = await this.catalog.getOffering(tenantId, s.offeringId);
    if (!program || program.type !== "class") throw new ClassError("invalid", "choose a class program");
    if (s.resourceId && !(await this.resources.get(tenantId, s.resourceId))) throw new ClassError("invalid", "that coach does not exist");
    if (s.startsOn && s.endsOn && s.endsOn < s.startsOn) throw new ClassError("invalid", "the last date is before the first date");
    if (s.minAge !== undefined && s.maxAge !== undefined && s.maxAge < s.minAge) throw new ClassError("invalid", "the oldest age is below the youngest age");
  }

  /** Sessions on local dates fromDate to toDate, inclusive, with how full each one is. Cancelled ones, and those of a class hidden from customers, are included and marked. */
  async sessions(tenantId: string, fromDate: string, toDate: string, opts: { offeringId?: string } = {}): Promise<SessionView[]> {
    if (!DATE.test(fromDate) || !DATE.test(toDate) || toDate < fromDate) throw new ClassError("invalid", "from and to must be dates, with to on or after from");
    const ctx = await this.context(tenantId);
    const [schedules, exceptions, offerings, coaches] = await Promise.all([this.repo.listSchedules(tenantId), this.repo.listExceptions(tenantId, fromDate, toDate), this.catalog.listAllOfferings(tenantId), this.resources.list(tenantId)]);
    const from = zonedToUtc(fromDate, "00:00", ctx.tz);
    const to = zonedToUtc(addDays(toDate, 1), "00:00", ctx.tz);
    const seats = await this.repo.listBookings(tenantId, { from, to });
    const count = new Map<string, { booked: number; waitlisted: number }>();
    for (const b of seats) {
      const c = count.get(sessionKey(b.scheduleId, b.date)) ?? { booked: 0, waitlisted: 0 };
      if (SEATED.includes(b.status)) c.booked += 1;
      else if (b.status === "waitlisted") c.waitlisted += 1;
      count.set(sessionKey(b.scheduleId, b.date), c);
    }
    const called = new Map(exceptions.map((e) => [sessionKey(e.scheduleId, e.date), e]));
    const programs = new Map(offerings.map((o) => [o.id, o]));
    const coachById = new Map(coaches.map((r) => [r.id, r]));
    const out: SessionView[] = [];
    for (const s of schedules) {
      const program = programs.get(s.offeringId);
      if (!program) continue;
      if (opts.offeringId && s.offeringId !== opts.offeringId) continue;
      for (const o of occurrences(s, fromDate, toDate, ctx.tz)) {
        const key = sessionKey(s.id, o.date);
        const c = count.get(key) ?? { booked: 0, waitlisted: 0 };
        const off = called.get(key);
        const coach = s.resourceId ? coachById.get(s.resourceId) : undefined;
        out.push({
          key,
          scheduleId: s.id,
          date: o.date,
          startAt: o.startAt.toISOString(),
          endAt: o.endAt.toISOString(),
          program: { id: program.id, name: program.name, priceMinor: program.priceMinor, currency: program.currency },
          coach: coach ? { id: coach.id, name: coach.name } : undefined,
          capacity: s.capacity,
          booked: c.booked,
          waitlisted: c.waitlisted,
          seatsLeft: Math.max(0, s.capacity - c.booked),
          cancelled: !!off,
          hidden: !program.isActive,
          note: off?.note,
          minAge: s.minAge,
          maxAge: s.maxAge,
          level: s.level,
        });
      }
    }
    return out.sort((a, b) => a.startAt.localeCompare(b.startAt) || a.key.localeCompare(b.key));
  }

  /** Sessions a customer can still book: not started, not called off, inside the booking window. */
  async bookable(tenantId: string, opts: { offeringId?: string; days?: number } = {}): Promise<SessionView[]> {
    const ctx = await this.context(tenantId);
    const now = this.now();
    const today = localDateKey(now, ctx.tz);
    const days = Math.min(opts.days ?? ctx.policy.bookAheadDays, ctx.policy.bookAheadDays);
    // The same limit book() applies, to the minute: nothing is offered that would then be refused.
    const until = now.getTime() + days * 24 * 60 * 60_000;
    return (await this.sessions(tenantId, today, addDays(today, days), opts)).filter((s) => !s.cancelled && !s.hidden && new Date(s.startAt) > now && new Date(s.startAt).getTime() <= until);
  }

  /** When coaches are teaching, so the appointment engine does not offer those times for private lessons. */
  async busy(tenantId: string, from: Date, to: Date): Promise<Array<{ resourceId: string; start: Date; end: Date }>> {
    const schedules = (await this.repo.listSchedules(tenantId)).filter((s) => s.resourceId);
    if (schedules.length === 0) return [];
    const ctx = await this.context(tenantId);
    const fromDate = addDays(localDateKey(from, ctx.tz), -1);
    const toDate = addDays(localDateKey(to, ctx.tz), 1);
    const called = new Set((await this.repo.listExceptions(tenantId, fromDate, toDate)).map((e) => sessionKey(e.scheduleId, e.date)));
    const out: Array<{ resourceId: string; start: Date; end: Date }> = [];
    for (const s of schedules) {
      for (const o of occurrences(s, fromDate, toDate, ctx.tz)) {
        if (called.has(sessionKey(s.id, o.date)) || o.endAt <= from || o.startAt >= to) continue;
        out.push({ resourceId: s.resourceId!, start: o.startAt, end: o.endAt });
      }
    }
    return out;
  }

  // -- participants ----------------------------------------------------------

  /** The people a customer books for, with their passes. */
  async participantsOf(tenantId: string, customerId: string): Promise<ParticipantView[]> {
    const ctx = await this.context(tenantId);
    const [people, passes] = await Promise.all([this.repo.listParticipants(tenantId, { customerId }), this.repo.listPasses(tenantId, { customerId })]);
    const today = localDateKey(this.now(), ctx.tz);
    return people.map((p) => ({ ...p, passes: passes.filter((x) => x.participantId === p.id).map((x) => passView(x, today)) }));
  }

  /** Adds a participant under the customer. The same name twice is the same person, not a duplicate. */
  async addParticipant(tenantId: string, customerId: string, input: ParticipantInput): Promise<Participant> {
    const name = input.name.trim().replace(/\s+/g, " ");
    if (name.length < 2) throw new ClassError("invalid", "the participant needs a name");
    const year = this.now().getUTCFullYear();
    if (input.birthYear !== undefined && (input.birthYear < year - 100 || input.birthYear > year)) throw new ClassError("invalid", "that birth year does not look right");
    const existing = (await this.repo.listParticipants(tenantId, { customerId })).find((p) => p.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      const patch = { birthYear: input.birthYear ?? existing.birthYear, level: input.level ?? existing.level, notes: input.notes ?? existing.notes };
      return (await this.repo.updateParticipant(tenantId, existing.id, patch)) ?? existing;
    }
    return this.repo.createParticipant(tenantId, customerId, { ...input, name });
  }

  /** Staff adding someone who came in person: the parent is found or created by phone number. */
  async addParticipantByPhone(tenantId: string, input: ParticipantInput & { phone: string; parentName?: string }): Promise<Participant> {
    const waId = toWaId(input.phone);
    if (waId.length < 8 || waId.length > 15) throw new ClassError("invalid", "enter the parent's mobile number in international format");
    const customer = await this.customers.upsertCustomer(tenantId, waId, input.parentName?.trim() || undefined);
    const { phone: _phone, parentName: _parent, ...rest } = input;
    return this.addParticipant(tenantId, customer.id, rest);
  }

  async updateParticipant(tenantId: string, id: string, patch: Partial<ParticipantInput>): Promise<Participant> {
    const updated = await this.repo.updateParticipant(tenantId, id, patch);
    if (!updated) throw new ClassError("not_found", "participant not found");
    return updated;
  }

  /** Every participant of the academy, with the parent and their passes. */
  async allParticipants(tenantId: string): Promise<ParticipantView[]> {
    const ctx = await this.context(tenantId);
    const [people, passes] = await Promise.all([this.repo.listParticipants(tenantId, { includeInactive: true }), this.repo.listPasses(tenantId)]);
    const parents = await this.customerMap(people.map((p) => p.customerId));
    const today = localDateKey(this.now(), ctx.tz);
    return people
      .map((p) => ({ ...p, customer: contact(parents.get(p.customerId)), passes: passes.filter((x) => x.participantId === p.id).map((x) => passView(x, today)) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // -- seats -----------------------------------------------------------------

  /**
   * Gives a participant a place in a session. A customer books for their own participants inside
   * the booking window and the age limits; staff (`staff: true`) can place anyone and waive both.
   */
  async book(input: { tenantId: string; scheduleId: string; date: string; participantId: string; customerId?: string; conversationId?: string; source: string; joinWaitlist?: boolean; staff?: boolean; actor?: string }): Promise<{ booking: ClassBooking; session: SessionView; pass: PassView | null }> {
    const ctx = await this.context(input.tenantId);
    const now = this.now();
    if (!DATE.test(input.date)) throw new ClassError("invalid", "that is not a date");
    const schedule = await this.repo.getSchedule(input.tenantId, input.scheduleId);
    if (!schedule || !runsOn(schedule, input.date)) throw new ClassError("unavailable", "there is no such class on that date");
    // A class hidden from customers keeps running for the people in it; only staff add to it.
    const program = await this.catalog.getOffering(input.tenantId, schedule.offeringId);
    if (!program || (!program.isActive && !input.staff)) throw new ClassError("unavailable", "that class is not open for booking");
    if (await this.calledOff(input.tenantId, schedule.id, input.date)) throw new ClassError("unavailable", "that session was cancelled");
    const startAt = zonedToUtc(input.date, schedule.startTime, ctx.tz);
    // Staff can still add a walk-in once the class has begun; customers cannot book a session in progress.
    if (startAt <= now && !input.staff) throw new ClassError("unavailable", "that session has already started");
    if (!input.staff && startAt.getTime() > now.getTime() + ctx.policy.bookAheadDays * 24 * 60 * 60_000) throw new ClassError("not_allowed", `booking opens ${ctx.policy.bookAheadDays} days before a class`);

    const participant = await this.repo.getParticipant(input.tenantId, input.participantId);
    if (!participant || !participant.isActive || (!input.staff && participant.customerId !== input.customerId)) throw new ClassError("not_found", "participant not found");
    if (!input.staff && participant.birthYear !== undefined) {
      const age = Number(input.date.slice(0, 4)) - participant.birthYear;
      if (schedule.minAge !== undefined && age < schedule.minAge) throw new ClassError("not_eligible", `this class is for ages ${schedule.minAge} and up`);
      if (schedule.maxAge !== undefined && age > schedule.maxAge) throw new ClassError("not_eligible", `this class is for ages up to ${schedule.maxAge}`);
    }
    const pass = usablePass(await this.repo.listPasses(input.tenantId, { participantId: participant.id }), participant.id, schedule.offeringId, input.date);
    if (ctx.policy.requirePass && !pass && !input.staff) throw new ClassError("needs_pass", "a class pass is needed to book, and this participant has none with a session left");

    let booking: ClassBooking;
    try {
      booking = await this.repo.takeSeat(
        { tenantId: input.tenantId, scheduleId: schedule.id, date: input.date, startAt: startAt.toISOString(), customerId: participant.customerId, participantId: participant.id, conversationId: input.conversationId, source: input.source, createdBy: input.actor },
        schedule.capacity,
        ctx.policy.waitlist && input.joinWaitlist === true,
      );
    } catch (err) {
      if (err instanceof ClassFullError) throw new ClassError("full", ctx.policy.waitlist ? "the class is full; the participant can join the waiting list" : "the class is full");
      if (err instanceof DuplicateSeatError) throw new ClassError("duplicate", err.existing.status === "waitlisted" ? "this participant is already on the waiting list for that session" : "this participant already has a place in that session");
      throw err;
    }
    // Staff may have called the session off while this place was being taken. Checking again after
    // the seat exists means either this check or the call-off's sweep is certain to see the other.
    if (await this.calledOff(input.tenantId, schedule.id, input.date)) {
      await this.vacate(input.tenantId, booking.id);
      throw new ClassError("unavailable", "that session was cancelled");
    }
    let used: ClassPass | null = null;
    if (booking.status === "booked") {
      used = await this.charge(booking, pass);
      // The pass's last session went to another booking made at the same moment.
      if (ctx.policy.requirePass && !input.staff && !used) {
        await this.vacate(input.tenantId, booking.id);
        throw new ClassError("needs_pass", "a class pass is needed to book, and this participant has none with a session left");
      }
      await this.remind(booking, ctx);
    }
    const session = await this.session(input.tenantId, schedule.id, input.date);
    this.logger.log(`class seat ${booking.id}: ${participant.name} ${booking.status} for ${session.key}${used ? ` on pass ${used.id}` : ""}`);
    return { booking: used ? { ...booking, passId: used.id } : booking, session, pass: used ? passView(used, input.date) : null };
  }

  /** Takes a session from the pass for a confirmed place. Resolves to null when nothing was charged. */
  private async charge(booking: ClassBooking, pass: ClassPass | null): Promise<ClassPass | null> {
    if (!pass) return null;
    const used = await this.repo.usePass(booking.tenantId, pass.id, 1);
    if (!used) return null;
    // Written only while the place is still booked: if it was cancelled in between, the session goes straight back.
    if (await this.repo.updateBooking(booking.tenantId, booking.id, { passId: used.id }, ["booked"])) return used;
    await this.repo.usePass(booking.tenantId, pass.id, -1);
    return null;
  }

  /** Queues the reminders for a confirmed place. */
  private async remind(booking: ClassBooking, ctx: Context): Promise<void> {
    const start = new Date(booking.startAt).getTime();
    const now = this.now().getTime();
    for (const lead of ctx.policy.reminderMinutes) {
      const at = start - lead * 60_000;
      if (at <= now) continue;
      await this.outbox.schedule([this.event(`${booking.id}:class-reminder:${lead}`, CLASS_REMINDER_EVENT, booking, { leadMinutes: lead, startAt: booking.startAt })], new Date(at));
    }
  }

  private async calledOff(tenantId: string, scheduleId: string, date: string): Promise<boolean> {
    return (await this.repo.listExceptions(tenantId, date, date)).some((e) => e.scheduleId === scheduleId);
  }

  /**
   * Gives up a place or a waiting-list spot. A customer cancelling after the cut-off keeps the
   * seat free for someone else but does not get the session back, unless the place only reached
   * them inside the cut-off (it came off the waiting list late). The first person waiting moves up.
   */
  async cancel(input: { tenantId: string; bookingId: string; customerId?: string; staff?: boolean }): Promise<{ booking: ClassBooking; sessionReturned: boolean; late: boolean; promoted: ClassBooking | null }> {
    const ctx = await this.context(input.tenantId);
    const booking = await this.repo.getBooking(input.tenantId, input.bookingId);
    if (!booking || (!input.staff && booking.customerId !== input.customerId)) throw new ClassError("not_found", "class booking not found");
    if (booking.status !== "booked" && booking.status !== "waitlisted") throw new ClassError("not_allowed", `a ${booking.status.replace("_", " ")} place cannot be cancelled`);
    const start = new Date(booking.startAt).getTime();
    const minutesLeft = (start - this.now().getTime()) / 60_000;
    if (!input.staff && minutesLeft <= 0) throw new ClassError("not_allowed", "that session has already started");
    const gone = await this.vacate(input.tenantId, booking.id);
    if (!gone) throw new ClassError("not_allowed", "that place was already cancelled");
    const cutoffMs = ctx.policy.cancelCutoffMinutes * 60_000;
    const cameLate = !!gone.booking.promotedAt && start - new Date(gone.booking.promotedAt).getTime() < cutoffMs;
    const late = !input.staff && gone.was === "booked" && minutesLeft < ctx.policy.cancelCutoffMinutes && !cameLate;
    const sessionReturned = late ? false : await this.refund(gone.booking);
    const updated = sessionReturned ? { ...gone.booking, passId: undefined } : gone.booking;
    const promoted = gone.was === "booked" ? await this.promote(input.tenantId, booking.scheduleId, booking.date, ctx) : null;
    return { booking: updated, sessionReturned, late, promoted };
  }

  /**
   * Moves the first person on the waiting list into a freed seat and tells them. When a pass is
   * needed to book, the first person who still has one: the others keep their spot in the queue.
   */
  private async promote(tenantId: string, scheduleId: string, date: string, ctx: Context): Promise<ClassBooking | null> {
    const schedule = await this.repo.getSchedule(tenantId, scheduleId);
    if (!schedule) return null;
    // Nobody is moved into a class that has already begun: they would be told too late to come.
    if (zonedToUtc(date, schedule.startTime, ctx.tz) <= this.now()) return null;
    const waiting = (await this.repo.listBookings(tenantId, { scheduleId, date, statuses: ["waitlisted"] })).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    for (const candidate of waiting) {
      const pass = usablePass(await this.repo.listPasses(tenantId, { participantId: candidate.participantId }), candidate.participantId, schedule.offeringId, date);
      if (ctx.policy.requirePass && !pass) continue;
      const next = await this.repo.promoteNext(tenantId, scheduleId, date, schedule.capacity, candidate.id, this.now());
      if (!next) {
        // Either the class is full again (stop), or this person just left the queue (try the next).
        if ((await this.repo.getBooking(tenantId, candidate.id))?.status === "waitlisted") return null;
        continue;
      }
      const used = await this.charge(next, pass);
      if (ctx.policy.requirePass && !used) {
        // Their pass's last session went elsewhere a moment ago: back to waiting, and on to the next person.
        await this.repo.updateBooking(tenantId, next.id, { status: "waitlisted" }, ["booked"]);
        continue;
      }
      await this.remind(next, ctx);
      await this.bus.publish(this.event(randomUUID(), CLASS_PROMOTED_EVENT, next, { startAt: next.startAt }));
      return next;
    }
    return null;
  }

  /**
   * Calls one session off: everyone booked or waiting is released, gets their session back and is
   * told why. Safe to run again: a place already released is skipped, one that was missed is caught.
   */
  async cancelSession(tenantId: string, scheduleId: string, date: string, note?: string): Promise<{ affected: number }> {
    const schedule = await this.repo.getSchedule(tenantId, scheduleId);
    if (!schedule || !DATE.test(date) || !runsOn(schedule, date)) throw new ClassError("not_found", "there is no such class on that date");
    await this.repo.addException(tenantId, scheduleId, date, note?.trim() || undefined);
    const seats = await this.repo.listBookings(tenantId, { scheduleId, date, statuses: ["booked", "waitlisted"] });
    let affected = 0;
    let failed = 0;
    for (const b of seats) {
      try {
        if (await this.release(b, note?.trim() || undefined)) affected += 1;
      } catch (err) {
        failed += 1;
        this.logger.error(`class session ${sessionKey(scheduleId, date)}: place ${b.id} could not be released: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    this.logger.log(`class session ${sessionKey(scheduleId, date)} cancelled; ${affected} place(s) released`);
    if (failed > 0) throw new ClassError("unavailable", `the session is cancelled, but ${failed} ${failed === 1 ? "place was" : "places were"} not released. Cancel the session again to finish.`);
    return { affected };
  }

  /** Marks who came. "booked" undoes a tick. */
  async markAttendance(tenantId: string, bookingId: string, status: Extract<SeatStatus, "attended" | "no_show" | "booked">): Promise<ClassBooking> {
    const booking = await this.repo.getBooking(tenantId, bookingId);
    if (!booking) throw new ClassError("not_found", "class booking not found");
    if (!SEATED.includes(booking.status)) throw new ClassError("not_allowed", `attendance cannot be marked on a ${booking.status} place`);
    // Only a place that is still held: one cancelled a moment ago stays cancelled.
    const updated = await this.repo.updateBooking(tenantId, bookingId, { status }, SEATED);
    if (!updated) throw new ClassError("not_allowed", "that place was just cancelled");
    return updated;
  }

  /** One session and everyone in it or waiting for it. */
  async roster(tenantId: string, scheduleId: string, date: string): Promise<{ session: SessionView; seats: RosterSeat[] }> {
    const session = await this.session(tenantId, scheduleId, date);
    const seats = (await this.repo.listBookings(tenantId, { scheduleId, date })).filter((b) => b.status !== "cancelled");
    const [people, passes, parents] = await Promise.all([this.repo.listParticipants(tenantId, { includeInactive: true }), this.repo.listPasses(tenantId), this.customerMap(seats.map((b) => b.customerId))]);
    const byId = new Map(people.map((p) => [p.id, p]));
    return {
      session,
      seats: seats.map((booking) => {
        // Only the pass a session actually came off: a pass bought after booking was never charged for this place.
        const pass = booking.passId ? passes.find((p) => p.id === booking.passId) : undefined;
        return { booking, participant: byId.get(booking.participantId) ?? null, customer: contact(parents.get(booking.customerId)) ?? null, pass: pass ? passView(pass, date) : null };
      }),
    };
  }

  /** A customer's places from now on, soonest first, each with its session. */
  async upcomingFor(tenantId: string, customerId: string): Promise<Array<{ booking: ClassBooking; session: SessionView | null; participant: Participant | null }>> {
    const ctx = await this.context(tenantId);
    const now = this.now();
    const seats = await this.repo.listBookings(tenantId, { customerId, from: now, statuses: ["booked", "waitlisted"] });
    if (seats.length === 0) return [];
    const today = localDateKey(now, ctx.tz);
    const last = seats.map((s) => s.date).sort().at(-1)!;
    const sessions = new Map((await this.sessions(tenantId, today, last)).map((s) => [s.key, s]));
    const people = new Map((await this.repo.listParticipants(tenantId, { customerId, includeInactive: true })).map((p) => [p.id, p]));
    return seats.map((booking) => ({ booking, session: sessions.get(sessionKey(booking.scheduleId, booking.date)) ?? null, participant: people.get(booking.participantId) ?? null }));
  }

  async session(tenantId: string, scheduleId: string, date: string): Promise<SessionView> {
    const found = (await this.sessions(tenantId, date, date)).find((s) => s.scheduleId === scheduleId);
    if (!found) throw new ClassError("not_found", "there is no such class on that date");
    return found;
  }

  // -- plans and passes ------------------------------------------------------

  plans(tenantId: string): Promise<ClassPlan[]> {
    return this.repo.listPlans(tenantId);
  }

  createPlan(tenantId: string, input: PlanInput): Promise<ClassPlan> {
    return this.repo.createPlan(tenantId, input);
  }

  async updatePlan(tenantId: string, id: string, patch: Partial<PlanInput>): Promise<ClassPlan> {
    const updated = await this.repo.updatePlan(tenantId, id, patch);
    if (!updated) throw new ClassError("not_found", "plan not found");
    return updated;
  }

  /** Sells a plan to a participant, or issues a one-off pass with the numbers given. Payment is taken by staff, outside this system. */
  async issuePass(tenantId: string, input: { participantId: string; planId?: string; name?: string; sessions?: number | null; validDays?: number; validFrom?: string; pricePaidMinor?: number }, actor?: string): Promise<PassView> {
    const ctx = await this.context(tenantId);
    const participant = await this.repo.getParticipant(tenantId, input.participantId);
    if (!participant) throw new ClassError("not_found", "participant not found");
    const plan = input.planId ? await this.repo.getPlan(tenantId, input.planId) : null;
    if (input.planId && !plan) throw new ClassError("not_found", "plan not found");
    const today = localDateKey(this.now(), ctx.tz);
    const validFrom = input.validFrom ?? today;
    if (!DATE.test(validFrom)) throw new ClassError("invalid", "the start date is not a date");
    const validDays = input.validDays ?? plan?.validDays;
    if (!validDays || validDays < 1) throw new ClassError("invalid", "say how many days the pass is valid");
    const sessions = input.sessions !== undefined ? input.sessions : (plan?.sessions ?? null);
    const name = input.name?.trim() || (plan ? (plan.name[ctx.defaultLanguage] ?? plan.name.en ?? Object.values(plan.name)[0] ?? "Pass") : sessions === null ? "Unlimited pass" : `${sessions} sessions`);
    const pass = await this.repo.createPass({
      tenantId,
      customerId: participant.customerId,
      participantId: participant.id,
      planId: plan?.id,
      name,
      sessionsTotal: sessions,
      validFrom,
      validUntil: addDays(validFrom, validDays - 1),
      offeringIds: plan?.offeringIds ?? [],
      pricePaidMinor: input.pricePaidMinor ?? plan?.priceMinor ?? 0,
      createdBy: actor,
    });
    return passView(pass, today);
  }

  async cancelPass(tenantId: string, id: string): Promise<ClassPass> {
    const updated = await this.repo.setPassStatus(tenantId, id, "cancelled");
    if (!updated) throw new ClassError("not_found", "pass not found");
    return updated;
  }

  // -- helpers ---------------------------------------------------------------

  private async customerMap(ids: string[]): Promise<Map<string, Customer>> {
    const unique = [...new Set(ids)];
    return new Map((unique.length ? await this.customers.findCustomersByIds(unique) : []).map((c) => [c.id, c]));
  }

  private event(id: string, type: string, booking: ClassBooking, payload: Record<string, unknown>): DomainEvent {
    return { id, type, tenantId: booking.tenantId, occurredAt: this.now().toISOString(), subject: { kind: "class_booking", id: booking.id }, payload: { customerId: booking.customerId, participantId: booking.participantId, scheduleId: booking.scheduleId, date: booking.date, ...payload } };
  }
}

export function passView(pass: ClassPass, today: string): PassView {
  const sessionsLeft = pass.sessionsTotal === null ? null : Math.max(0, pass.sessionsTotal - pass.sessionsUsed);
  return { ...pass, sessionsLeft, usable: pass.status === "active" && pass.validFrom <= today && pass.validUntil >= today && (sessionsLeft === null || sessionsLeft > 0) };
}

/** A customer as a contact: WhatsApp ids are phone numbers, web and walk-in ids are not. */
function contact(c: Customer | undefined): { id: string; name?: string; phone?: string } | undefined {
  return c ? { id: c.id, name: c.name, phone: /^\d{8,15}$/.test(c.waId) ? c.waId : undefined } : undefined;
}

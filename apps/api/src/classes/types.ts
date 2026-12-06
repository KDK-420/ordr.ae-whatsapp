/**
 * Group classes: a program taught on a weekly timetable, sold by the seat. A parent on WhatsApp
 * books seats for participants (their children, or themselves); passes carry prepaid sessions.
 * Trial sessions and private lessons stay appointments on the booking engine.
 */
import { addDays, zonedToUtc } from "@ordr/domain";

/** Who attends. Belongs to the customer who writes on WhatsApp, usually a parent. */
export interface Participant {
  id: string;
  tenantId: string;
  customerId: string;
  name: string;
  birthYear?: number;
  /** Free text the academy uses: "Beginner", "Foil level 2". */
  level?: string;
  notes?: string;
  isActive: boolean;
  createdAt: string;
}

/** One weekly slot of a program: "Kids Foil Beginners, Mondays 17:00, Coach Omar, 12 seats". */
export interface ClassSchedule {
  id: string;
  tenantId: string;
  /** The program, a catalog offering of type "class": its name, description, photo and drop-in price. */
  offeringId: string;
  /** The coach, a resource. Their time is blocked for private lessons while the class runs. */
  resourceId?: string;
  /** 0 is Sunday, 6 is Saturday. */
  weekday: number;
  /** Local start, "17:00". */
  startTime: string;
  durationMinutes: number;
  capacity: number;
  /** Age limits in whole years, checked against the participant's birth year when both are known. */
  minAge?: number;
  maxAge?: number;
  level?: string;
  /** First and last local date the class runs, inclusive (a term); open-ended when absent. */
  startsOn?: string;
  endsOn?: string;
  isActive: boolean;
}

/** One date on which a weekly slot does not run. */
export interface ClassException {
  tenantId: string;
  scheduleId: string;
  date: string;
  note?: string;
  createdAt: string;
}

export type SeatStatus = "booked" | "waitlisted" | "cancelled" | "attended" | "no_show";
/** Statuses that hold a seat in the class. */
export const SEATED: SeatStatus[] = ["booked", "attended", "no_show"];

/** A participant's place in one session of a class. */
export interface ClassBooking {
  id: string;
  tenantId: string;
  scheduleId: string;
  /** Local date of the session, YYYY-MM-DD. */
  date: string;
  startAt: string;
  customerId: string;
  participantId: string;
  conversationId?: string;
  status: SeatStatus;
  /** The pass a session was taken from, when one was. */
  passId?: string;
  source: string;
  createdBy?: string;
  /** When the place came off the waiting list, if it did. */
  promotedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/** What the academy sells: "10 sessions, valid 3 months" or "Monthly unlimited". */
export interface ClassPlan {
  id: string;
  tenantId: string;
  name: Record<string, string>;
  /** Sessions included; null means unlimited within the validity. */
  sessions: number | null;
  validDays: number;
  priceMinor: number;
  /** Programs it is good for; empty means every class. */
  offeringIds: string[];
  sortOrder: number;
  isActive: boolean;
}

/** A plan sold to one participant. */
export interface ClassPass {
  id: string;
  tenantId: string;
  customerId: string;
  participantId: string;
  planId?: string;
  name: string;
  sessionsTotal: number | null;
  sessionsUsed: number;
  /** Local dates, inclusive. */
  validFrom: string;
  validUntil: string;
  offeringIds: string[];
  pricePaidMinor: number;
  status: "active" | "cancelled";
  createdBy?: string;
  createdAt: string;
}

export class ClassFullError extends Error {
  constructor() {
    super("the class is full");
    this.name = "ClassFullError";
  }
}

export class DuplicateSeatError extends Error {
  constructor(readonly existing: ClassBooking) {
    super("this participant already has a place in that session");
    this.name = "DuplicateSeatError";
  }
}

export type ParticipantInput = Pick<Participant, "name"> & Partial<Pick<Participant, "birthYear" | "level" | "notes" | "isActive">>;
export type ScheduleInput = Omit<ClassSchedule, "id" | "tenantId" | "isActive"> & { isActive?: boolean };
/** A change to a class time. Null clears a detail (no coach, no age limit, no end date). */
export type SchedulePatch = Partial<Omit<ScheduleInput, "resourceId" | "minAge" | "maxAge" | "level" | "startsOn" | "endsOn">> & { resourceId?: string | null; minAge?: number | null; maxAge?: number | null; level?: string | null; startsOn?: string | null; endsOn?: string | null };
export type PlanInput = Omit<ClassPlan, "id" | "tenantId" | "isActive" | "sortOrder" | "offeringIds"> & { isActive?: boolean; sortOrder?: number; offeringIds?: string[] };

export interface SeatFilter {
  scheduleId?: string;
  date?: string;
  /** Sessions starting in [from, to). */
  from?: Date;
  to?: Date;
  /** Places booked in [createdFrom, createdTo), whenever the session is. */
  createdFrom?: Date;
  createdTo?: Date;
  customerId?: string;
  participantId?: string;
  statuses?: SeatStatus[];
}

export interface ClassRepository {
  listParticipants(tenantId: string, opts?: { customerId?: string; includeInactive?: boolean }): Promise<Participant[]>;
  getParticipant(tenantId: string, id: string): Promise<Participant | null>;
  createParticipant(tenantId: string, customerId: string, input: ParticipantInput): Promise<Participant>;
  updateParticipant(tenantId: string, id: string, patch: Partial<ParticipantInput>): Promise<Participant | null>;

  listSchedules(tenantId: string, opts?: { includeInactive?: boolean }): Promise<ClassSchedule[]>;
  getSchedule(tenantId: string, id: string): Promise<ClassSchedule | null>;
  createSchedule(tenantId: string, input: ScheduleInput & { id?: string }): Promise<ClassSchedule>;
  updateSchedule(tenantId: string, id: string, patch: SchedulePatch): Promise<ClassSchedule | null>;

  /** Dates on which sessions are called off, for local dates in [fromDate, toDate]. */
  listExceptions(tenantId: string, fromDate: string, toDate: string): Promise<ClassException[]>;
  /** Calls a session off; a second call for the same session changes only the note. */
  addException(tenantId: string, scheduleId: string, date: string, note?: string): Promise<ClassException>;

  /**
   * Gives the participant a place in one session, all or nothing: "booked" while fewer than
   * `capacity` seats are taken, else "waitlisted" when `waitlist` is on, else ClassFullError.
   * A participant already holding a place or a waiting-list spot gets DuplicateSeatError.
   */
  takeSeat(input: Omit<ClassBooking, "id" | "status" | "createdAt" | "updatedAt">, capacity: number, waitlist: boolean): Promise<ClassBooking>;
  /**
   * Moves a waiting participant into a free seat, if there is both; resolves to them. The longest
   * waiting one, or the one named by `bookingId` when the caller has chosen who is next.
   */
  promoteNext(tenantId: string, scheduleId: string, date: string, capacity: number, bookingId?: string, at?: Date): Promise<ClassBooking | null>;
  getBooking(tenantId: string, id: string): Promise<ClassBooking | null>;
  listBookings(tenantId: string, filter?: SeatFilter): Promise<ClassBooking[]>;
  /**
   * Changes a place. With `ifStatus`, only when its status is one of those at the moment of
   * writing (resolves to null otherwise), so two callers can never both cancel or both charge it.
   */
  updateBooking(tenantId: string, id: string, patch: Partial<Pick<ClassBooking, "status" | "passId">>, ifStatus?: SeatStatus[]): Promise<ClassBooking | null>;

  listPlans(tenantId: string, opts?: { includeInactive?: boolean }): Promise<ClassPlan[]>;
  getPlan(tenantId: string, id: string): Promise<ClassPlan | null>;
  createPlan(tenantId: string, input: PlanInput & { id?: string }): Promise<ClassPlan>;
  updatePlan(tenantId: string, id: string, patch: Partial<PlanInput>): Promise<ClassPlan | null>;

  listPasses(tenantId: string, opts?: { customerId?: string; participantId?: string }): Promise<ClassPass[]>;
  getPass(tenantId: string, id: string): Promise<ClassPass | null>;
  createPass(input: Omit<ClassPass, "id" | "sessionsUsed" | "status" | "createdAt">): Promise<ClassPass>;
  setPassStatus(tenantId: string, id: string, status: ClassPass["status"]): Promise<ClassPass | null>;
  /**
   * Takes one session from the pass (`delta` 1) or gives one back (-1), atomically. Resolves to
   * null when the pass is not active or has no session left to take.
   */
  usePass(tenantId: string, id: string, delta: 1 | -1): Promise<ClassPass | null>;
}

/** The key of one session of a weekly slot: what a customer books a seat in. */
export const sessionKey = (scheduleId: string, date: string) => `${scheduleId}@${date}`;
export function parseSessionKey(key: string): { scheduleId: string; date: string } | null {
  const m = /^(.+)@(\d{4}-\d{2}-\d{2})$/.exec(key);
  return m ? { scheduleId: m[1]!, date: m[2]! } : null;
}

/** 0 for Sunday to 6 for Saturday, for a local calendar date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** Whether the weekly slot is on the timetable for that local date (exceptions aside). */
export function runsOn(schedule: Pick<ClassSchedule, "weekday" | "startsOn" | "endsOn" | "isActive">, date: string): boolean {
  if (!schedule.isActive || weekdayOf(date) !== schedule.weekday) return false;
  if (schedule.startsOn && date < schedule.startsOn) return false;
  if (schedule.endsOn && date > schedule.endsOn) return false;
  return true;
}

export interface Occurrence {
  scheduleId: string;
  date: string;
  startAt: Date;
  endAt: Date;
}

/** Every session of the weekly slot on local dates fromDate to toDate, inclusive. */
export function occurrences(schedule: ClassSchedule, fromDate: string, toDate: string, tz: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (let date = fromDate; date <= toDate; date = addDays(date, 1)) {
    if (!runsOn(schedule, date)) continue;
    const startAt = zonedToUtc(date, schedule.startTime, tz);
    out.push({ scheduleId: schedule.id, date, startAt, endAt: new Date(startAt.getTime() + schedule.durationMinutes * 60_000) });
  }
  return out;
}

/** The pass a session would be taken from: active, valid on the date, good for the program, with a session left. Soonest to expire first. */
export function usablePass(passes: ClassPass[], participantId: string, offeringId: string, date: string): ClassPass | null {
  return (
    passes
      .filter((p) => p.participantId === participantId && p.status === "active" && p.validFrom <= date && p.validUntil >= date)
      .filter((p) => p.offeringIds.length === 0 || p.offeringIds.includes(offeringId))
      .filter((p) => p.sessionsTotal === null || p.sessionsUsed < p.sessionsTotal)
      .sort((a, b) => a.validUntil.localeCompare(b.validUntil))[0] ?? null
  );
}

export interface ClassPolicy {
  /** A seat needs a valid pass; off, a seat without one is paid at the venue. */
  requirePass: boolean;
  /** Cancelling later than this before the start does not give the session back. */
  cancelCutoffMinutes: number;
  waitlist: boolean;
  bookAheadDays: number;
  reminderMinutes: number[];
}

/** `tenant.settings.classes`, completed with defaults. */
export function classPolicy(settings: Record<string, unknown>): ClassPolicy {
  const raw = (settings.classes && typeof settings.classes === "object" ? settings.classes : {}) as Record<string, unknown>;
  const num = (v: unknown, fallback: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : fallback);
  const reminders = Array.isArray(settings.reminderMinutes) ? settings.reminderMinutes.filter((m): m is number => typeof m === "number" && m > 0) : null;
  return {
    requirePass: raw.requirePass === true,
    cancelCutoffMinutes: num(raw.cancelCutoffMinutes, 120, 0, 7 * 24 * 60),
    waitlist: raw.waitlist !== false,
    bookAheadDays: num(raw.bookAheadDays, 14, 1, 90),
    reminderMinutes: reminders ?? [1440, 120],
  };
}

/** Client for the Classes screens: the weekly timetable, sessions, participants and passes. */
import { call, type LocalizedText, type Offering, type Resource } from "./api";
import { formatLocale } from "./format";

/** Translator passed in by the screens (see lib/i18n.tsx); the default leaves the English text as it is. */
type Translate = (en: string, vars?: Record<string, string | number>) => string;
const plain: Translate = (en, vars) => en.replace(/\{(\w+)\}/g, (_, k) => String(vars?.[k] ?? ""));

export interface ClassSchedule {
  id: string;
  offeringId: string;
  resourceId?: string;
  /** 0 is Sunday, 6 is Saturday. */
  weekday: number;
  startTime: string;
  durationMinutes: number;
  capacity: number;
  minAge?: number;
  maxAge?: number;
  level?: string;
  startsOn?: string;
  endsOn?: string;
  isActive: boolean;
}
export type ScheduleInput = Omit<ClassSchedule, "id" | "isActive"> & { isActive?: boolean };
/** A change to a weekly time. Null clears a detail (no coach, no age limit, no end date). */
export type SchedulePatch = Partial<Omit<ScheduleInput, "resourceId" | "minAge" | "maxAge" | "level" | "startsOn" | "endsOn">> & { resourceId?: string | null; minAge?: number | null; maxAge?: number | null; level?: string | null; startsOn?: string | null; endsOn?: string | null };

export interface ClassPlan {
  id: string;
  name: LocalizedText;
  /** Null is unlimited. */
  sessions: number | null;
  validDays: number;
  priceMinor: number;
  offeringIds: string[];
  sortOrder: number;
  isActive: boolean;
}
export type PlanInput = Pick<ClassPlan, "name" | "sessions" | "validDays" | "priceMinor"> & { isActive?: boolean };

export interface ClassPolicy {
  requirePass: boolean;
  cancelCutoffMinutes: number;
  waitlist: boolean;
  bookAheadDays: number;
  reminderMinutes: number[];
}

export interface Timetable {
  programs: Offering[];
  schedules: ClassSchedule[];
  coaches: Resource[];
  plans: ClassPlan[];
  policy: ClassPolicy;
  currency: string;
  timezone: string;
}

export interface SessionView {
  key: string;
  scheduleId: string;
  date: string;
  startAt: string;
  endAt: string;
  program: { id: string; name: LocalizedText; priceMinor: number; currency: string };
  coach?: { id: string; name: LocalizedText };
  capacity: number;
  booked: number;
  waitlisted: number;
  seatsLeft: number;
  cancelled: boolean;
  /** The class is hidden from customers; it still runs and staff can add people. */
  hidden: boolean;
  note?: string;
  minAge?: number;
  maxAge?: number;
  level?: string;
}

export interface ClassPass {
  id: string;
  participantId: string;
  planId?: string;
  name: string;
  sessionsTotal: number | null;
  sessionsUsed: number;
  validFrom: string;
  validUntil: string;
  pricePaidMinor: number;
  status: "active" | "cancelled";
  sessionsLeft: number | null;
  usable: boolean;
}

export interface Participant {
  id: string;
  customerId: string;
  name: string;
  birthYear?: number;
  level?: string;
  notes?: string;
  isActive: boolean;
}
export interface ParticipantView extends Participant {
  customer?: { id: string; name?: string; phone?: string };
  passes: ClassPass[];
}

export type SeatStatus = "booked" | "waitlisted" | "cancelled" | "attended" | "no_show";
export interface ClassBooking {
  id: string;
  scheduleId: string;
  date: string;
  startAt: string;
  participantId: string;
  status: SeatStatus;
  passId?: string;
  source: string;
  createdAt: string;
}
export interface RosterSeat {
  booking: ClassBooking;
  participant: Participant | null;
  customer: { id: string; name?: string; phone?: string } | null;
  pass: ClassPass | null;
}

const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body) });
const enc = encodeURIComponent;

export const getTimetable = () => call<Timetable>("/merchant/classes");
export const updatePolicy = (patch: Partial<Omit<ClassPolicy, "reminderMinutes">>) => call<ClassPolicy>("/merchant/classes/policy", json(patch, "PATCH"));
export const createSchedule = (input: ScheduleInput) => call<ClassSchedule>("/merchant/classes/schedules", json(input));
export const updateSchedule = (id: string, patch: SchedulePatch) => call<ClassSchedule>(`/merchant/classes/schedules/${enc(id)}`, json(patch, "PATCH"));
export const listSessions = (from: string, to: string) => call<{ sessions: SessionView[] }>(`/merchant/classes/sessions?from=${enc(from)}&to=${enc(to)}`);
export const getRoster = (scheduleId: string, date: string) => call<{ session: SessionView; seats: RosterSeat[] }>(`/merchant/classes/sessions/${enc(scheduleId)}/${enc(date)}`);
export const cancelSession = (scheduleId: string, date: string, note?: string) => call<{ affected: number }>(`/merchant/classes/sessions/${enc(scheduleId)}/${enc(date)}/cancel`, json({ note: note || undefined }));
export const bookSeat = (input: { scheduleId: string; date: string; participantId: string; joinWaitlist?: boolean }) => call<{ booking: ClassBooking; session: SessionView }>("/merchant/classes/bookings", json(input));
export const cancelSeat = (id: string) => call<{ booking: ClassBooking }>(`/merchant/classes/bookings/${enc(id)}/cancel`, json({}));
export const markAttendance = (id: string, status: "attended" | "no_show" | "booked") => call<ClassBooking>(`/merchant/classes/bookings/${enc(id)}/attendance`, json({ status }));
export const listParticipants = () => call<{ participants: ParticipantView[] }>("/merchant/classes/participants");
export const addParticipant = (input: { name: string; phone: string; parentName?: string; birthYear?: number; level?: string }) => call<Participant>("/merchant/classes/participants", json(input));
export const updateParticipant = (id: string, patch: Partial<Pick<Participant, "name" | "birthYear" | "level" | "notes" | "isActive">>) => call<Participant>(`/merchant/classes/participants/${enc(id)}`, json(patch, "PATCH"));
export const createPlan = (input: PlanInput) => call<ClassPlan>("/merchant/classes/plans", json(input));
export const updatePlan = (id: string, patch: Partial<PlanInput>) => call<ClassPlan>(`/merchant/classes/plans/${enc(id)}`, json(patch, "PATCH"));
export const issuePass = (input: { participantId: string; planId: string; validFrom?: string }) => call<ClassPass>("/merchant/classes/passes", json(input));
export const cancelPass = (id: string) => call<ClassPass>(`/merchant/classes/passes/${enc(id)}/cancel`, json({}));

export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** Weeks start on Monday on these screens. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const ageLabel = (s: { minAge?: number; maxAge?: number }, t: Translate = plain): string =>
  s.minAge !== undefined && s.maxAge !== undefined ? t("Ages {min} to {max}", { min: s.minAge, max: s.maxAge }) : s.minAge !== undefined ? t("Ages {min}+", { min: s.minAge }) : s.maxAge !== undefined ? t("Up to age {max}", { max: s.maxAge }) : "";

/** "7 left of 10, until 1 Mar" or "Unlimited, until 31 Dec". */
export function passLabel(p: ClassPass, t: Translate = plain): string {
  const until = new Intl.DateTimeFormat(formatLocale(), { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${p.validUntil}T12:00:00Z`));
  return t("{left}, until {date}", { left: p.sessionsLeft === null ? t("Unlimited") : t("{left} left of {total}", { left: p.sessionsLeft, total: p.sessionsTotal ?? 0 }), date: until });
}

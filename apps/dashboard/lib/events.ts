/** Client for the events screens: an event's place, advance payment and team, the people who work events, and the event rules. */
import { call } from "./api";

export interface RoleNeed {
  role: string;
  count: number;
}

export type AssignmentStatus = "invited" | "accepted" | "declined" | "expired" | "closed" | "released";
export type StaffingStatus = "not_started" | "allocating" | "partially_staffed" | "fully_staffed" | "shortage" | "not_needed";

export interface Assignment {
  id: string;
  orderId: string;
  staffId: string;
  staffName: string;
  staffPhone: string;
  role: string;
  status: AssignmentStatus;
  source: "auto" | "manual";
  startAt: string;
  endAt: string;
  invitedAt: string;
  respondedAt?: string;
  expiresAt?: string;
  sentAt?: string;
  /** Why the invitation could not be delivered, when it could not. */
  sendError?: string;
}

export interface EventStaffing {
  status: StaffingStatus;
  /** When the team reports and when it is free again. */
  reportAt: string;
  endAt: string;
  roles: Array<RoleNeed & { accepted: number; invited: number }>;
  assignments: Assignment[];
}

/** What an event adds to its order. */
export interface EventView {
  orderId: string;
  eventType: string;
  emirate: string;
  venue: string;
  guests?: number;
  depositMinor: number;
  receivedMinor: number;
  depositPaid: boolean;
  requirements: RoleNeed[];
  setupMinutes: number;
  dismantleMinutes: number;
  staffing: EventStaffing | null;
}

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  roles: string[];
  language?: string;
  notes?: string;
  isActive: boolean;
  /** Set when the person has a login that shows their roster. */
  userId?: string;
  loginEmail?: string;
}
export interface StaffInput {
  name: string;
  phone: string;
  roles: string[];
  language?: "en" | "ar" | null;
  notes?: string | null;
  isActive?: boolean;
}

export interface StaffLeave {
  id: string;
  staffId: string;
  fromDate: string;
  toDate: string;
  note?: string;
}

export interface Candidate {
  staff: StaffMember;
  roles: string[];
  available: boolean;
  reason?: "on_leave" | "busy" | "on_event";
}

/** A place on a coming event, as the Team screen lists it under each person. */
export interface UpcomingAssignment extends Omit<Assignment, "staffName" | "staffPhone"> {
  orderNumber: number;
  orderStatus: string;
  scheduledAt: string;
  durationMinutes: number;
  title: string;
  venue: string;
  emirate: string;
}

export interface TeamView {
  staff: StaffMember[];
  leave: StaffLeave[];
  assignments: UpcomingAssignment[];
  roles: string[];
  assign: "owner" | "invite";
}

export interface EventRules {
  depositPercent: number;
  setupMinutes: number;
  dismantleMinutes: number;
  inviteExpiryMinutes: number;
  allocateOn: "request" | "confirmed";
  assign: "owner" | "invite";
  /** Hour of the day (0 to 23) when people working that day get their events on WhatsApp. */
  digestHour: number;
  roles: string[];
  /** Package id to role to head count. */
  staffing: Record<string, Record<string, number>>;
}
export interface RulesView {
  rules: EventRules;
  packages: Array<{ id: string; name: string; durationMinutes: number; priceMinor: number; currency: string }>;
}

export interface EventDetail {
  event: EventView;
  candidates: Candidate[];
  assign?: "owner" | "invite";
}

/** One event on a signed-in team member's roster. */
export interface RosterEvent {
  assignmentId: string;
  orderId: string;
  number: number;
  title: string;
  status: string;
  role: string;
  date: string;
  reportAt: string;
  serviceAt: string;
  serviceEnd: string;
  venue: string;
  emirate: string;
  eventType: string;
  guests?: number;
  team: Array<{ name: string; role: string }>;
}
export interface RosterView {
  person: { id: string; name: string; roles: string[] } | null;
  events: RosterEvent[];
}

const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const getTeam = () => call<TeamView>("/merchant/events/team");
export const createStaff = (input: StaffInput) => call<StaffMember>("/merchant/events/team", json("POST", input));
export const updateStaff = (id: string, input: Partial<StaffInput>) => call<StaffMember>(`/merchant/events/team/${id}`, json("PATCH", input));
export const removeStaff = (id: string) => call<void>(`/merchant/events/team/${id}`, json("DELETE"));
export const addLeave = (staffId: string, input: { fromDate: string; toDate: string; note?: string }) => call<StaffLeave>(`/merchant/events/team/${staffId}/leave`, json("POST", input));
export const getRoster = () => call<RosterView>("/merchant/events/roster");
export const createLogin = (staffId: string, email: string) => call<{ email: string; temporaryPassword: string }>(`/merchant/events/team/${staffId}/login`, json("POST", { email }));
export const resetLogin = (staffId: string) => call<{ temporaryPassword: string }>(`/merchant/events/team/${staffId}/login/reset`, json("POST", {}));
export const removeLogin = (staffId: string) => call<void>(`/merchant/events/team/${staffId}/login`, json("DELETE"));
export const removeLeave = (id: string) => call<void>(`/merchant/events/leave/${id}`, json("DELETE"));

export const getRules = () => call<RulesView>("/merchant/events/rules");
export const saveRules = (patch: Partial<EventRules>) => call<{ rules: EventRules }>("/merchant/events/rules", json("PATCH", patch));

export const getEvent = (orderId: string) => call<EventDetail>(`/merchant/events/orders/${orderId}`);
export const updateEvent = (orderId: string, patch: Partial<Pick<EventView, "eventType" | "emirate" | "venue" | "guests" | "depositMinor" | "requirements">>) => call<EventDetail>(`/merchant/events/orders/${orderId}`, json("PATCH", patch));
export const inviteTeam = (orderId: string) => call<EventDetail & { invited: number }>(`/merchant/events/orders/${orderId}/invite`, json("POST", {}));
export const assignStaff = (orderId: string, staffId: string, role: string) => call<EventDetail>(`/merchant/events/orders/${orderId}/assign`, json("POST", { staffId, role }));
export const recordAnswer = (assignmentId: string, accept: boolean) => call<EventDetail & { outcome: "accepted" | "declined" | "full" | "conflict" | "gone" }>(`/merchant/events/assignments/${assignmentId}/respond`, json("POST", { accept }));
export const releaseStaff = (assignmentId: string, orderId: string) => call<EventDetail>(`/merchant/events/assignments/${assignmentId}/release`, json("POST", { orderId }));

const ROLE_LABELS: Record<string, string> = { barista: "Barista", assistant: "Assistant", driver: "Driver", supervisor: "Supervisor", setup_coordinator: "Setup coordinator" };
/** "Barista" for a known role (the screens translate it); any other role reads as it was typed. */
export function roleLabel(role: string): string {
  const known = ROLE_LABELS[role];
  if (known) return known;
  const words = role.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export const STAFFING_LABEL: Record<StaffingStatus, string> = {
  not_started: "Team not asked yet",
  allocating: "Asking the team",
  partially_staffed: "Team partly filled",
  fully_staffed: "Team complete",
  shortage: "Team short",
  not_needed: "No team needed",
};

export const ASSIGNMENT_LABEL: Record<AssignmentStatus, string> = {
  invited: "Asked, no answer yet",
  accepted: "On the event",
  declined: "Said no",
  expired: "Did not answer",
  closed: "Place taken by someone else",
  released: "Taken off",
};

/** Tailwind classes for a staffing badge: green when complete, red when someone has to step in, amber while it is open. */
export function staffingTone(status: StaffingStatus): string {
  if (status === "fully_staffed" || status === "not_needed") return "bg-emerald-100 text-emerald-800";
  if (status === "shortage") return "bg-red-100 text-red-700";
  if (status === "not_started") return "bg-slate-100 text-slate-600";
  return "bg-amber-100 text-amber-800";
}

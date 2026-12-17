/** A person who works events. The owner puts them on events; they may have a login that shows only their roster. */
export interface StaffMember {
  id: string;
  tenantId: string;
  name: string;
  /** E.164 digits without "+". */
  phone: string;
  /** Role ids this person can fill, e.g. ["barista"]. */
  roles: string[];
  /** Language for their messages; the business's default when not set. */
  language?: string;
  notes?: string;
  isActive: boolean;
  /** The dashboard login (role "crew") that shows this person their roster. */
  userId?: string;
  createdAt: string;
}

export interface StaffInput {
  name: string;
  phone: string;
  roles: string[];
  language?: string | null;
  notes?: string | null;
  isActive?: boolean;
}

/** Days a staff member cannot work: local dates, both included. */
export interface StaffLeave {
  id: string;
  tenantId: string;
  staffId: string;
  fromDate: string;
  toDate: string;
  note?: string;
}

export interface RoleNeed {
  role: string;
  count: number;
}

/** What an event booking adds to its order. */
export interface EventDetails {
  orderId: string;
  tenantId: string;
  eventType: string;
  emirate: string;
  venue: string;
  guests?: number;
  /** The advance payment that confirms the booking. */
  depositMinor: number;
  requirements: RoleNeed[];
  /** Time the team needs on site before and after service, as it was on the day of booking. */
  setupMinutes: number;
  dismantleMinutes: number;
  allocationStartedAt?: string;
  shortageAlertedAt?: string;
}

/**
 * invited: asked, no answer yet (does not reserve the person). accepted: on the event.
 * declined: said no. expired: did not answer in time. closed: the place was filled by someone
 * else or the event was called off before they answered. released: was on the event and was
 * taken off (by the office, or because the event moved or was cancelled).
 */
export type AssignmentStatus = "invited" | "accepted" | "declined" | "expired" | "closed" | "released";

export interface StaffAssignment {
  id: string;
  tenantId: string;
  orderId: string;
  staffId: string;
  role: string;
  status: AssignmentStatus;
  source: "auto" | "manual";
  /** The reserved window: setup, service and dismantle. */
  startAt: string;
  endAt: string;
  invitedAt: string;
  respondedAt?: string;
  expiresAt?: string;
  /** When the invitation reached WhatsApp; missing with `sendError` when it could not be sent. */
  sentAt?: string;
  sendError?: string;
  remindedAt?: string;
}

export interface InviteInput {
  tenantId: string;
  orderId: string;
  staffId: string;
  role: string;
  startAt: Date;
  endAt: Date;
  expiresAt: Date;
  now: Date;
}

export type AcceptOutcome = "accepted" | "full" | "conflict" | "gone";

export interface AssignmentFilter {
  orderId?: string;
  orderIds?: string[];
  staffId?: string;
  statuses?: AssignmentStatus[];
  /** Assignments whose window touches [from, to). */
  from?: Date;
  to?: Date;
}

export interface StaffingRepository {
  listStaff(tenantId: string, opts?: { includeInactive?: boolean }): Promise<StaffMember[]>;
  getStaff(tenantId: string, id: string): Promise<StaffMember | null>;
  findStaffByPhone(tenantId: string, phone: string): Promise<StaffMember | null>;
  /** Throws DuplicatePhoneError when another person of the tenant has the number. */
  createStaff(tenantId: string, input: StaffInput): Promise<StaffMember>;
  updateStaff(tenantId: string, id: string, patch: Partial<StaffInput>): Promise<StaffMember | null>;
  /** Ties a dashboard login to a team member, or removes the tie with null. */
  linkUser(tenantId: string, id: string, userId: string | null): Promise<StaffMember | null>;
  findStaffByUser(tenantId: string, userId: string): Promise<StaffMember | null>;

  /** Removes a person who was never asked to an event, with their days off. False when they have any history. */
  deleteStaff(tenantId: string, id: string): Promise<boolean>;
  listLeave(tenantId: string, opts?: { staffId?: string; onOrAfter?: string }): Promise<StaffLeave[]>;
  addLeave(tenantId: string, input: { staffId: string; fromDate: string; toDate: string; note?: string }): Promise<StaffLeave>;
  removeLeave(tenantId: string, id: string): Promise<boolean>;

  saveEvent(details: EventDetails): Promise<EventDetails>;
  getEvent(tenantId: string, orderId: string): Promise<EventDetails | null>;
  listEvents(tenantId: string, orderIds: string[]): Promise<EventDetails[]>;
  patchEvent(tenantId: string, orderId: string, patch: Partial<Pick<EventDetails, "eventType" | "emirate" | "venue" | "guests" | "depositMinor" | "requirements" | "allocationStartedAt" | "shortageAlertedAt">> & { clearShortage?: boolean }): Promise<EventDetails | null>;

  listAssignments(tenantId: string, filter?: AssignmentFilter): Promise<StaffAssignment[]>;
  getAssignment(tenantId: string, id: string): Promise<StaffAssignment | null>;
  /** One row per person per event: asking again reopens the same row as "invited". */
  invite(input: InviteInput): Promise<StaffAssignment>;
  /**
   * Accepts an invitation if, at this instant, the role still has a free place and the person has
   * no other accepted event that overlaps. Serialized per event and per person, so two people
   * answering at once can never overfill a role and one person can never hold two events at once.
   */
  accept(tenantId: string, assignmentId: string, now: Date): Promise<{ outcome: AcceptOutcome; assignment: StaffAssignment | null }>;
  /** Puts a person on an event directly, under the same checks as `accept`. */
  assign(input: Omit<InviteInput, "expiresAt">): Promise<{ outcome: AcceptOutcome; assignment: StaffAssignment | null }>;
  setStatus(tenantId: string, ids: string[], status: AssignmentStatus, now: Date): Promise<number>;
  /** Moves the reserved window of an event's assignments (the event was rescheduled). */
  moveWindow(tenantId: string, orderId: string, startAt: Date, endAt: Date): Promise<void>;
  markSent(tenantId: string, id: string, result: { sentAt?: Date; sendError?: string | null }): Promise<void>;
  markReminded(tenantId: string, ids: string[], now: Date): Promise<void>;
  /** Unanswered invitations past their time, across tenants. */
  dueExpiry(now: Date, limit?: number): Promise<StaffAssignment[]>;
  /** Accepted places starting in (now, until] that were not reminded yet, across tenants. */
  dueReminders(now: Date, until: Date, limit?: number): Promise<StaffAssignment[]>;
  /** Accepted places not yet announced that are still to be worked: they end after `now` and start before `until`. */
  dueDigest(now: Date, until: Date, limit?: number): Promise<StaffAssignment[]>;
}

export class DuplicatePhoneError extends Error {
  constructor() {
    super("another team member already has that number");
    this.name = "DuplicatePhoneError";
  }
}

export class StaffingError extends Error {
  constructor(
    public readonly code: "not_found" | "invalid" | "conflict",
    message: string,
  ) {
    super(message);
    this.name = "StaffingError";
  }
}

/** How a business runs its events; every field has a default from the blueprint. */
export interface EventRules {
  /** Share of the total asked in advance to confirm, 0 to 100. */
  depositPercent: number;
  setupMinutes: number;
  dismantleMinutes: number;
  /** How long an invitation waits for an answer. */
  inviteExpiryMinutes: number;
  /** Invite the team when the customer sends the request, or only once the booking is confirmed. */
  allocateOn: "request" | "confirmed";
  /** "owner": the office puts people on events and they are told, nobody is asked. "invite": the team is asked on WhatsApp and the first to say yes get the places. */
  assign: "owner" | "invite";
  /** Hour of the local day (0 to 23) when people working that day are sent their events. */
  digestHour: number;
  roles: string[];
  /** Who each package needs: offering id to role to head count. */
  staffing: Record<string, Record<string, number>>;
}

/** Where an event's team stands, worked out from its assignments. */
export type StaffingStatus = "not_started" | "allocating" | "partially_staffed" | "fully_staffed" | "shortage" | "not_needed";

export function staffingStatus(requirements: RoleNeed[], assignments: Array<Pick<StaffAssignment, "role" | "status">>, started: boolean): StaffingStatus {
  const needed = requirements.reduce((n, r) => n + r.count, 0);
  if (needed === 0) return "not_needed";
  const accepted = (role: string) => assignments.filter((a) => a.role === role && a.status === "accepted").length;
  const open = requirements.filter((r) => accepted(r.role) < r.count);
  if (open.length === 0) return "fully_staffed";
  if (!started) return "not_started";
  // A role nobody is still being asked for cannot fill by itself: someone has to step in.
  if (open.some((r) => !assignments.some((a) => a.role === r.role && a.status === "invited"))) return "shortage";
  return assignments.some((a) => a.status === "accepted") ? "partially_staffed" : "allocating";
}

/** The reserved window of an event: setup before service, dismantle after. */
export function eventWindow(scheduledAt: string | Date, durationMinutes: number, setupMinutes: number, dismantleMinutes: number): { startAt: Date; endAt: Date } {
  const start = new Date(scheduledAt).getTime();
  return { startAt: new Date(start - setupMinutes * 60_000), endAt: new Date(start + (durationMinutes + dismantleMinutes) * 60_000) };
}

/** Phone numbers are stored as digits only. */
export const phoneDigits = (raw: string): string => raw.replace(/\D/g, "");

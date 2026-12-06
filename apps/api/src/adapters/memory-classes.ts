import {
  type ClassBooking,
  type ClassException,
  ClassFullError,
  type ClassPass,
  type ClassPlan,
  type ClassRepository,
  type ClassSchedule,
  DuplicateSeatError,
  type Participant,
  type ParticipantInput,
  type PlanInput,
  type ScheduleInput,
  type SchedulePatch,
  SEATED,
  type SeatFilter,
  type SeatStatus,
} from "../classes/types";

let seq = 0;
const nextId = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const copy = <T>(v: T): T => structuredClone(v);
/** Drops keys whose value is undefined, so a patch never erases a field it did not name. */
const defined = <T extends object>(patch: T): Partial<T> => Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Classes in process memory, for tests and STORAGE=memory. Single-threaded, so "atomic" is free. */
export class InMemoryClassRepository implements ClassRepository {
  readonly participants: Participant[] = [];
  readonly exceptions: ClassException[] = [];
  readonly bookings: ClassBooking[] = [];
  readonly passes: ClassPass[] = [];
  now: () => Date = () => new Date();

  constructor(
    readonly schedules: ClassSchedule[] = [],
    readonly plans: ClassPlan[] = [],
  ) {}

  async listParticipants(tenantId: string, opts: { customerId?: string; includeInactive?: boolean } = {}): Promise<Participant[]> {
    return this.participants.filter((p) => p.tenantId === tenantId && (!opts.customerId || p.customerId === opts.customerId) && (opts.includeInactive || p.isActive)).map(copy);
  }

  async getParticipant(tenantId: string, id: string): Promise<Participant | null> {
    const p = this.participants.find((x) => x.tenantId === tenantId && x.id === id);
    return p ? copy(p) : null;
  }

  async createParticipant(tenantId: string, customerId: string, input: ParticipantInput): Promise<Participant> {
    const p: Participant = { id: nextId("par"), tenantId, customerId, name: input.name, birthYear: input.birthYear, level: input.level, notes: input.notes, isActive: input.isActive ?? true, createdAt: this.now().toISOString() };
    this.participants.push(p);
    return copy(p);
  }

  async updateParticipant(tenantId: string, id: string, patch: Partial<ParticipantInput>): Promise<Participant | null> {
    const p = this.participants.find((x) => x.tenantId === tenantId && x.id === id);
    if (!p) return null;
    Object.assign(p, defined(patch));
    return copy(p);
  }

  async listSchedules(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<ClassSchedule[]> {
    return this.schedules
      .filter((s) => s.tenantId === tenantId && (opts.includeInactive || s.isActive))
      .sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
      .map(copy);
  }

  async getSchedule(tenantId: string, id: string): Promise<ClassSchedule | null> {
    const s = this.schedules.find((x) => x.tenantId === tenantId && x.id === id);
    return s ? copy(s) : null;
  }

  async createSchedule(tenantId: string, input: ScheduleInput & { id?: string }): Promise<ClassSchedule> {
    const { id, ...rest } = input;
    const s: ClassSchedule = { ...rest, id: id ?? nextId("cls"), tenantId, isActive: input.isActive ?? true };
    this.schedules.push(s);
    return copy(s);
  }

  async updateSchedule(tenantId: string, id: string, patch: SchedulePatch): Promise<ClassSchedule | null> {
    const s = this.schedules.find((x) => x.tenantId === tenantId && x.id === id);
    if (!s) return null;
    for (const [key, value] of Object.entries(patch)) {
      // Null clears a detail; undefined leaves it alone.
      if (value === null) delete (s as unknown as Record<string, unknown>)[key];
      else if (value !== undefined) (s as unknown as Record<string, unknown>)[key] = value;
    }
    return copy(s);
  }

  async listExceptions(tenantId: string, fromDate: string, toDate: string): Promise<ClassException[]> {
    return this.exceptions.filter((e) => e.tenantId === tenantId && e.date >= fromDate && e.date <= toDate).map(copy);
  }

  async addException(tenantId: string, scheduleId: string, date: string, note?: string): Promise<ClassException> {
    const existing = this.exceptions.find((e) => e.tenantId === tenantId && e.scheduleId === scheduleId && e.date === date);
    if (existing) {
      existing.note = note ?? existing.note;
      return copy(existing);
    }
    const e: ClassException = { tenantId, scheduleId, date, note, createdAt: this.now().toISOString() };
    this.exceptions.push(e);
    return copy(e);
  }

  async takeSeat(input: Omit<ClassBooking, "id" | "status" | "createdAt" | "updatedAt">, capacity: number, waitlist: boolean): Promise<ClassBooking> {
    const session = this.bookings.filter((b) => b.tenantId === input.tenantId && b.scheduleId === input.scheduleId && b.date === input.date);
    const mine = session.find((b) => b.participantId === input.participantId && b.status !== "cancelled");
    if (mine) throw new DuplicateSeatError(copy(mine));
    const taken = session.filter((b) => SEATED.includes(b.status)).length;
    if (taken >= capacity && !waitlist) throw new ClassFullError();
    const at = this.now().toISOString();
    const b: ClassBooking = { ...input, id: nextId("seat"), status: taken < capacity ? "booked" : "waitlisted", createdAt: at, updatedAt: at };
    this.bookings.push(b);
    return copy(b);
  }

  async promoteNext(tenantId: string, scheduleId: string, date: string, capacity: number, bookingId?: string, at?: Date): Promise<ClassBooking | null> {
    const session = this.bookings.filter((b) => b.tenantId === tenantId && b.scheduleId === scheduleId && b.date === date);
    if (session.filter((b) => SEATED.includes(b.status)).length >= capacity) return null;
    const next = session.filter((b) => b.status === "waitlisted" && (!bookingId || b.id === bookingId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))[0];
    if (!next) return null;
    next.status = "booked";
    next.promotedAt = next.updatedAt = (at ?? this.now()).toISOString();
    return copy(next);
  }

  async getBooking(tenantId: string, id: string): Promise<ClassBooking | null> {
    const b = this.bookings.find((x) => x.tenantId === tenantId && x.id === id);
    return b ? copy(b) : null;
  }

  async listBookings(tenantId: string, f: SeatFilter = {}): Promise<ClassBooking[]> {
    return this.bookings
      .filter((b) => b.tenantId === tenantId)
      .filter((b) => (!f.scheduleId || b.scheduleId === f.scheduleId) && (!f.date || b.date === f.date))
      .filter((b) => (!f.customerId || b.customerId === f.customerId) && (!f.participantId || b.participantId === f.participantId))
      .filter((b) => !f.statuses || f.statuses.includes(b.status))
      .filter((b) => (!f.from || new Date(b.startAt) >= f.from) && (!f.to || new Date(b.startAt) < f.to))
      .filter((b) => (!f.createdFrom || new Date(b.createdAt) >= f.createdFrom) && (!f.createdTo || new Date(b.createdAt) < f.createdTo))
      .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.createdAt.localeCompare(b.createdAt))
      .map(copy);
  }

  async updateBooking(tenantId: string, id: string, patch: Partial<Pick<ClassBooking, "status" | "passId">>, ifStatus?: SeatStatus[]): Promise<ClassBooking | null> {
    const b = this.bookings.find((x) => x.tenantId === tenantId && x.id === id);
    if (!b || (ifStatus && !ifStatus.includes(b.status))) return null;
    if (patch.status) b.status = patch.status;
    if ("passId" in patch) b.passId = patch.passId;
    b.updatedAt = this.now().toISOString();
    return copy(b);
  }

  async listPlans(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<ClassPlan[]> {
    return this.plans.filter((p) => p.tenantId === tenantId && (opts.includeInactive || p.isActive)).sort((a, b) => a.sortOrder - b.sortOrder).map(copy);
  }

  async getPlan(tenantId: string, id: string): Promise<ClassPlan | null> {
    const p = this.plans.find((x) => x.tenantId === tenantId && x.id === id);
    return p ? copy(p) : null;
  }

  async createPlan(tenantId: string, input: PlanInput & { id?: string }): Promise<ClassPlan> {
    const { id, ...rest } = input;
    const p: ClassPlan = { ...rest, id: id ?? nextId("plan"), tenantId, offeringIds: input.offeringIds ?? [], sortOrder: input.sortOrder ?? this.plans.filter((x) => x.tenantId === tenantId).length, isActive: input.isActive ?? true };
    this.plans.push(p);
    return copy(p);
  }

  async updatePlan(tenantId: string, id: string, patch: Partial<PlanInput>): Promise<ClassPlan | null> {
    const p = this.plans.find((x) => x.tenantId === tenantId && x.id === id);
    if (!p) return null;
    Object.assign(p, defined(patch));
    return copy(p);
  }

  async listPasses(tenantId: string, opts: { customerId?: string; participantId?: string } = {}): Promise<ClassPass[]> {
    return this.passes
      .filter((p) => p.tenantId === tenantId && (!opts.customerId || p.customerId === opts.customerId) && (!opts.participantId || p.participantId === opts.participantId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(copy);
  }

  async getPass(tenantId: string, id: string): Promise<ClassPass | null> {
    const p = this.passes.find((x) => x.tenantId === tenantId && x.id === id);
    return p ? copy(p) : null;
  }

  async createPass(input: Omit<ClassPass, "id" | "sessionsUsed" | "status" | "createdAt">): Promise<ClassPass> {
    const p: ClassPass = { ...input, id: nextId("pass"), sessionsUsed: 0, status: "active", createdAt: this.now().toISOString() };
    this.passes.push(p);
    return copy(p);
  }

  async setPassStatus(tenantId: string, id: string, status: ClassPass["status"]): Promise<ClassPass | null> {
    const p = this.passes.find((x) => x.tenantId === tenantId && x.id === id);
    if (!p) return null;
    p.status = status;
    return copy(p);
  }

  async usePass(tenantId: string, id: string, delta: 1 | -1): Promise<ClassPass | null> {
    const p = this.passes.find((x) => x.tenantId === tenantId && x.id === id);
    if (!p) return null;
    if (delta === 1 && (p.status !== "active" || (p.sessionsTotal !== null && p.sessionsUsed >= p.sessionsTotal))) return null;
    p.sessionsUsed = Math.max(0, p.sessionsUsed + delta);
    return copy(p);
  }
}

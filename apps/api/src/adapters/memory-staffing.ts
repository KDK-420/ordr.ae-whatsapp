import { overlaps } from "@ordr/domain";
import { type AcceptOutcome, type AssignmentFilter, type AssignmentStatus, DuplicatePhoneError, type EventDetails, type InviteInput, type StaffAssignment, type StaffInput, type StaffingRepository, type StaffLeave, type StaffMember } from "../staffing/types";

let seq = 0;
const nextId = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const copy = <T>(v: T): T => structuredClone(v);
const defined = <T extends object>(patch: T): Partial<T> => Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as Partial<T>;

/** Event staffing in process memory, for tests and STORAGE=memory. Single-threaded, so "atomic" is free. */
export class InMemoryStaffingRepository implements StaffingRepository {
  readonly leave: StaffLeave[] = [];
  readonly events: EventDetails[] = [];
  readonly assignments: StaffAssignment[] = [];

  constructor(readonly staff: StaffMember[] = []) {}

  async listStaff(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<StaffMember[]> {
    return this.staff.filter((s) => s.tenantId === tenantId && (opts.includeInactive || s.isActive)).map(copy);
  }

  async getStaff(tenantId: string, id: string): Promise<StaffMember | null> {
    const s = this.staff.find((x) => x.tenantId === tenantId && x.id === id);
    return s ? copy(s) : null;
  }

  async findStaffByPhone(tenantId: string, phone: string): Promise<StaffMember | null> {
    const s = this.staff.find((x) => x.tenantId === tenantId && x.phone === phone);
    return s ? copy(s) : null;
  }

  async createStaff(tenantId: string, input: StaffInput): Promise<StaffMember> {
    if (this.staff.some((s) => s.tenantId === tenantId && s.phone === input.phone)) throw new DuplicatePhoneError();
    const row: StaffMember = { id: nextId("stf"), tenantId, name: input.name, phone: input.phone, roles: [...input.roles], language: input.language ?? undefined, notes: input.notes ?? undefined, isActive: input.isActive ?? true, createdAt: new Date().toISOString() };
    this.staff.push(row);
    return copy(row);
  }

  async linkUser(tenantId: string, id: string, userId: string | null): Promise<StaffMember | null> {
    const row = this.staff.find((s) => s.tenantId === tenantId && s.id === id);
    if (!row) return null;
    if (userId) row.userId = userId;
    else delete row.userId;
    return copy(row);
  }

  async findStaffByUser(tenantId: string, userId: string): Promise<StaffMember | null> {
    const s = this.staff.find((x) => x.tenantId === tenantId && x.userId === userId);
    return s ? copy(s) : null;
  }

  async deleteStaff(tenantId: string, id: string): Promise<boolean> {
    if (this.assignments.some((a) => a.tenantId === tenantId && a.staffId === id)) return false;
    const at = this.staff.findIndex((s) => s.tenantId === tenantId && s.id === id);
    if (at < 0) return false;
    this.staff.splice(at, 1);
    for (let i = this.leave.length - 1; i >= 0; i--) if (this.leave[i]!.staffId === id) this.leave.splice(i, 1);
    return true;
  }

  async updateStaff(tenantId: string, id: string, patch: Partial<StaffInput>): Promise<StaffMember | null> {
    const row = this.staff.find((s) => s.tenantId === tenantId && s.id === id);
    if (!row) return null;
    if (patch.phone && this.staff.some((s) => s.tenantId === tenantId && s.id !== id && s.phone === patch.phone)) throw new DuplicatePhoneError();
    const { language, notes, ...rest } = patch;
    Object.assign(row, defined(rest));
    if (language !== undefined) row.language = language ?? undefined;
    if (notes !== undefined) row.notes = notes ?? undefined;
    return copy(row);
  }

  async listLeave(tenantId: string, opts: { staffId?: string; onOrAfter?: string } = {}): Promise<StaffLeave[]> {
    return this.leave.filter((l) => l.tenantId === tenantId && (!opts.staffId || l.staffId === opts.staffId) && (!opts.onOrAfter || l.toDate >= opts.onOrAfter)).sort((a, b) => a.fromDate.localeCompare(b.fromDate)).map(copy);
  }

  async addLeave(tenantId: string, input: { staffId: string; fromDate: string; toDate: string; note?: string }): Promise<StaffLeave> {
    const row: StaffLeave = { id: nextId("lv"), tenantId, ...input };
    this.leave.push(row);
    return copy(row);
  }

  async removeLeave(tenantId: string, id: string): Promise<boolean> {
    const i = this.leave.findIndex((l) => l.tenantId === tenantId && l.id === id);
    if (i < 0) return false;
    this.leave.splice(i, 1);
    return true;
  }

  async saveEvent(details: EventDetails): Promise<EventDetails> {
    const i = this.events.findIndex((e) => e.orderId === details.orderId);
    if (i >= 0) this.events[i] = copy(details);
    else this.events.push(copy(details));
    return copy(details);
  }

  async getEvent(tenantId: string, orderId: string): Promise<EventDetails | null> {
    const e = this.events.find((x) => x.tenantId === tenantId && x.orderId === orderId);
    return e ? copy(e) : null;
  }

  async listEvents(tenantId: string, orderIds: string[]): Promise<EventDetails[]> {
    return this.events.filter((e) => e.tenantId === tenantId && orderIds.includes(e.orderId)).map(copy);
  }

  async patchEvent(tenantId: string, orderId: string, patch: Parameters<StaffingRepository["patchEvent"]>[2]): Promise<EventDetails | null> {
    const row = this.events.find((e) => e.tenantId === tenantId && e.orderId === orderId);
    if (!row) return null;
    const { clearShortage, ...rest } = patch;
    Object.assign(row, defined(rest));
    if (clearShortage) delete row.shortageAlertedAt;
    return copy(row);
  }

  async listAssignments(tenantId: string, filter: AssignmentFilter = {}): Promise<StaffAssignment[]> {
    return this.assignments
      .filter(
        (a) =>
          a.tenantId === tenantId &&
          (!filter.orderId || a.orderId === filter.orderId) &&
          (!filter.orderIds || filter.orderIds.includes(a.orderId)) &&
          (!filter.staffId || a.staffId === filter.staffId) &&
          (!filter.statuses || filter.statuses.includes(a.status)) &&
          (!filter.from || new Date(a.endAt) > filter.from) &&
          (!filter.to || new Date(a.startAt) < filter.to),
      )
      .sort((a, b) => a.startAt.localeCompare(b.startAt) || a.invitedAt.localeCompare(b.invitedAt))
      .map(copy);
  }

  async getAssignment(tenantId: string, id: string): Promise<StaffAssignment | null> {
    const a = this.assignments.find((x) => x.tenantId === tenantId && x.id === id);
    return a ? copy(a) : null;
  }

  async invite(input: InviteInput): Promise<StaffAssignment> {
    const fresh = { role: input.role, status: "invited" as const, source: "auto" as const, startAt: input.startAt.toISOString(), endAt: input.endAt.toISOString(), invitedAt: input.now.toISOString(), expiresAt: input.expiresAt.toISOString() };
    let row = this.assignments.find((a) => a.orderId === input.orderId && a.staffId === input.staffId);
    if (row) {
      Object.assign(row, fresh);
      delete row.respondedAt;
      delete row.sentAt;
      delete row.sendError;
      delete row.remindedAt;
    } else {
      row = { id: nextId("asg"), tenantId: input.tenantId, orderId: input.orderId, staffId: input.staffId, ...fresh };
      this.assignments.push(row);
    }
    return copy(row);
  }

  /** Why the person cannot take the place right now, or null when they can. */
  private blocked(tenantId: string, orderId: string, staffId: string, role: string, startAt: Date, endAt: Date): Exclude<AcceptOutcome, "accepted" | "gone"> | null {
    const need = this.events.find((e) => e.orderId === orderId)?.requirements.find((r) => r.role === role)?.count ?? 0;
    const taken = this.assignments.filter((a) => a.orderId === orderId && a.role === role && a.status === "accepted" && a.staffId !== staffId).length;
    if (taken >= need) return "full";
    const busy = this.assignments.some((a) => a.tenantId === tenantId && a.staffId === staffId && a.orderId !== orderId && a.status === "accepted" && overlaps(startAt, endAt, new Date(a.startAt), new Date(a.endAt)));
    return busy ? "conflict" : null;
  }

  async accept(tenantId: string, assignmentId: string, now: Date): Promise<{ outcome: AcceptOutcome; assignment: StaffAssignment | null }> {
    const row = this.assignments.find((a) => a.tenantId === tenantId && a.id === assignmentId);
    if (!row || row.status !== "invited") return { outcome: "gone", assignment: row ? copy(row) : null };
    const why = this.blocked(tenantId, row.orderId, row.staffId, row.role, new Date(row.startAt), new Date(row.endAt));
    if (why) return { outcome: why, assignment: copy(row) };
    row.status = "accepted";
    row.respondedAt = now.toISOString();
    return { outcome: "accepted", assignment: copy(row) };
  }

  async assign(input: Omit<InviteInput, "expiresAt">): Promise<{ outcome: AcceptOutcome; assignment: StaffAssignment | null }> {
    const why = this.blocked(input.tenantId, input.orderId, input.staffId, input.role, input.startAt, input.endAt);
    if (why) return { outcome: why, assignment: null };
    const placed = { role: input.role, status: "accepted" as const, source: "manual" as const, startAt: input.startAt.toISOString(), endAt: input.endAt.toISOString(), respondedAt: input.now.toISOString() };
    let row = this.assignments.find((a) => a.orderId === input.orderId && a.staffId === input.staffId);
    if (row) {
      Object.assign(row, placed);
      delete row.expiresAt;
      delete row.remindedAt;
    } else {
      row = { id: nextId("asg"), tenantId: input.tenantId, orderId: input.orderId, staffId: input.staffId, invitedAt: input.now.toISOString(), ...placed };
      this.assignments.push(row);
    }
    return { outcome: "accepted", assignment: copy(row) };
  }

  async setStatus(tenantId: string, ids: string[], status: AssignmentStatus, now: Date): Promise<number> {
    let n = 0;
    for (const a of this.assignments) {
      if (a.tenantId !== tenantId || !ids.includes(a.id)) continue;
      a.status = status;
      a.respondedAt = now.toISOString();
      n += 1;
    }
    return n;
  }

  async moveWindow(tenantId: string, orderId: string, startAt: Date, endAt: Date): Promise<void> {
    for (const a of this.assignments) {
      if (a.tenantId !== tenantId || a.orderId !== orderId) continue;
      a.startAt = startAt.toISOString();
      a.endAt = endAt.toISOString();
      delete a.remindedAt;
    }
  }

  async markSent(tenantId: string, id: string, result: { sentAt?: Date; sendError?: string | null }): Promise<void> {
    const a = this.assignments.find((x) => x.tenantId === tenantId && x.id === id);
    if (!a) return;
    if (result.sentAt) a.sentAt = result.sentAt.toISOString();
    if (result.sendError === null) delete a.sendError;
    else if (result.sendError !== undefined) a.sendError = result.sendError;
  }

  async markReminded(tenantId: string, ids: string[], now: Date): Promise<void> {
    for (const a of this.assignments) if (a.tenantId === tenantId && ids.includes(a.id)) a.remindedAt = now.toISOString();
  }

  async dueExpiry(now: Date, limit = 200): Promise<StaffAssignment[]> {
    return this.assignments.filter((a) => a.status === "invited" && a.expiresAt && new Date(a.expiresAt) <= now).slice(0, limit).map(copy);
  }

  async dueDigest(now: Date, until: Date, limit = 500): Promise<StaffAssignment[]> {
    return this.assignments.filter((a) => a.status === "accepted" && !a.remindedAt && new Date(a.endAt) > now && new Date(a.startAt) <= until).slice(0, limit).map(copy);
  }

  async dueReminders(now: Date, until: Date, limit = 200): Promise<StaffAssignment[]> {
    return this.assignments.filter((a) => a.status === "accepted" && !a.remindedAt && new Date(a.startAt) > now && new Date(a.startAt) <= until).slice(0, limit).map(copy);
  }
}

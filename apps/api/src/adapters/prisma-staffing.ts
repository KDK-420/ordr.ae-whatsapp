import { Prisma, type PrismaClient } from "@prisma/client";
import { type AcceptOutcome, type AssignmentFilter, type AssignmentStatus, DuplicatePhoneError, type EventDetails, type InviteInput, type RoleNeed, type StaffAssignment, type StaffInput, type StaffingRepository, type StaffLeave, type StaffMember } from "../staffing/types";

type StaffRow = Prisma.StaffMemberGetPayload<Record<string, never>>;
type LeaveRow = Prisma.StaffLeaveGetPayload<Record<string, never>>;
type EventRow = Prisma.EventBookingGetPayload<Record<string, never>>;
type AssignmentRow = Prisma.StaffAssignmentGetPayload<Record<string, never>>;
type Tx = Prisma.TransactionClient;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const needs = (v: unknown): RoleNeed[] => (Array.isArray(v) ? v.flatMap((x) => (x && typeof x === "object" && typeof (x as RoleNeed).role === "string" && Number.isInteger((x as RoleNeed).count) ? [{ role: (x as RoleNeed).role, count: (x as RoleNeed).count }] : [])) : []);
const toStaff = (r: StaffRow): StaffMember => ({ id: r.id, tenantId: r.tenantId, name: r.name, phone: r.phone, roles: strings(r.roles), language: r.language ?? undefined, notes: r.notes ?? undefined, isActive: r.isActive, userId: r.userId ?? undefined, createdAt: r.createdAt.toISOString() });
const toLeave = (r: LeaveRow): StaffLeave => ({ id: r.id, tenantId: r.tenantId, staffId: r.staffId, fromDate: r.fromDate, toDate: r.toDate, note: r.note ?? undefined });
const toEvent = (r: EventRow): EventDetails => ({ orderId: r.orderId, tenantId: r.tenantId, eventType: r.eventType, emirate: r.emirate, venue: r.venue, guests: r.guests ?? undefined, depositMinor: r.depositMinor, requirements: needs(r.requirements), setupMinutes: r.setupMinutes, dismantleMinutes: r.dismantleMinutes, allocationStartedAt: r.allocationStartedAt?.toISOString(), shortageAlertedAt: r.shortageAlertedAt?.toISOString() });
const toAssignment = (r: AssignmentRow): StaffAssignment => ({ id: r.id, tenantId: r.tenantId, orderId: r.orderId, staffId: r.staffId, role: r.role, status: r.status as AssignmentStatus, source: r.source === "manual" ? "manual" : "auto", startAt: r.startAt.toISOString(), endAt: r.endAt.toISOString(), invitedAt: r.invitedAt.toISOString(), respondedAt: r.respondedAt?.toISOString(), expiresAt: r.expiresAt?.toISOString(), sentAt: r.sentAt?.toISOString(), sendError: r.sendError ?? undefined, remindedAt: r.remindedAt?.toISOString() });

const isUnique = (err: unknown): boolean => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

export class PrismaStaffingRepository implements StaffingRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listStaff(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<StaffMember[]> {
    const rows = await this.prisma.staffMember.findMany({ where: { tenantId, ...(opts.includeInactive ? {} : { isActive: true }) }, orderBy: [{ name: "asc" }, { createdAt: "asc" }] });
    return rows.map(toStaff);
  }

  async getStaff(tenantId: string, id: string): Promise<StaffMember | null> {
    const r = await this.prisma.staffMember.findFirst({ where: { tenantId, id } });
    return r ? toStaff(r) : null;
  }

  async findStaffByPhone(tenantId: string, phone: string): Promise<StaffMember | null> {
    const r = await this.prisma.staffMember.findUnique({ where: { tenantId_phone: { tenantId, phone } } });
    return r ? toStaff(r) : null;
  }

  async createStaff(tenantId: string, input: StaffInput): Promise<StaffMember> {
    try {
      return toStaff(await this.prisma.staffMember.create({ data: { tenantId, name: input.name, phone: input.phone, roles: input.roles as Prisma.InputJsonValue, language: input.language ?? null, notes: input.notes ?? null, isActive: input.isActive ?? true } }));
    } catch (err) {
      if (isUnique(err)) throw new DuplicatePhoneError();
      throw err;
    }
  }

  async linkUser(tenantId: string, id: string, userId: string | null): Promise<StaffMember | null> {
    if (!(await this.prisma.staffMember.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    return toStaff(await this.prisma.staffMember.update({ where: { id }, data: { userId } }));
  }

  async findStaffByUser(tenantId: string, userId: string): Promise<StaffMember | null> {
    const r = await this.prisma.staffMember.findFirst({ where: { tenantId, userId } });
    return r ? toStaff(r) : null;
  }

  async deleteStaff(tenantId: string, id: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      if ((await tx.staffAssignment.count({ where: { tenantId, staffId: id } })) > 0) return false;
      await tx.staffLeave.deleteMany({ where: { tenantId, staffId: id } });
      return (await tx.staffMember.deleteMany({ where: { tenantId, id } })).count > 0;
    });
  }

  async updateStaff(tenantId: string, id: string, patch: Partial<StaffInput>): Promise<StaffMember | null> {
    if (!(await this.prisma.staffMember.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    const data: Prisma.StaffMemberUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.phone !== undefined) data.phone = patch.phone;
    if (patch.roles !== undefined) data.roles = patch.roles as Prisma.InputJsonValue;
    if (patch.language !== undefined) data.language = patch.language;
    if (patch.notes !== undefined) data.notes = patch.notes;
    if (patch.isActive !== undefined) data.isActive = patch.isActive;
    try {
      return toStaff(await this.prisma.staffMember.update({ where: { id }, data }));
    } catch (err) {
      if (isUnique(err)) throw new DuplicatePhoneError();
      throw err;
    }
  }

  async listLeave(tenantId: string, opts: { staffId?: string; onOrAfter?: string } = {}): Promise<StaffLeave[]> {
    const rows = await this.prisma.staffLeave.findMany({ where: { tenantId, ...(opts.staffId ? { staffId: opts.staffId } : {}), ...(opts.onOrAfter ? { toDate: { gte: opts.onOrAfter } } : {}) }, orderBy: { fromDate: "asc" } });
    return rows.map(toLeave);
  }

  async addLeave(tenantId: string, input: { staffId: string; fromDate: string; toDate: string; note?: string }): Promise<StaffLeave> {
    return toLeave(await this.prisma.staffLeave.create({ data: { tenantId, staffId: input.staffId, fromDate: input.fromDate, toDate: input.toDate, note: input.note ?? null } }));
  }

  async removeLeave(tenantId: string, id: string): Promise<boolean> {
    return (await this.prisma.staffLeave.deleteMany({ where: { tenantId, id } })).count > 0;
  }

  async saveEvent(d: EventDetails): Promise<EventDetails> {
    const data = { eventType: d.eventType, emirate: d.emirate, venue: d.venue, guests: d.guests ?? null, depositMinor: d.depositMinor, requirements: d.requirements as unknown as Prisma.InputJsonValue, setupMinutes: d.setupMinutes, dismantleMinutes: d.dismantleMinutes };
    return toEvent(await this.prisma.eventBooking.upsert({ where: { orderId: d.orderId }, update: data, create: { orderId: d.orderId, tenantId: d.tenantId, ...data } }));
  }

  async getEvent(tenantId: string, orderId: string): Promise<EventDetails | null> {
    const r = await this.prisma.eventBooking.findFirst({ where: { tenantId, orderId } });
    return r ? toEvent(r) : null;
  }

  async listEvents(tenantId: string, orderIds: string[]): Promise<EventDetails[]> {
    if (orderIds.length === 0) return [];
    return (await this.prisma.eventBooking.findMany({ where: { tenantId, orderId: { in: orderIds } } })).map(toEvent);
  }

  async patchEvent(tenantId: string, orderId: string, patch: Parameters<StaffingRepository["patchEvent"]>[2]): Promise<EventDetails | null> {
    if (!(await this.prisma.eventBooking.findFirst({ where: { tenantId, orderId }, select: { orderId: true } }))) return null;
    const data: Prisma.EventBookingUpdateInput = {};
    if (patch.eventType !== undefined) data.eventType = patch.eventType;
    if (patch.emirate !== undefined) data.emirate = patch.emirate;
    if (patch.venue !== undefined) data.venue = patch.venue;
    if (patch.guests !== undefined) data.guests = patch.guests;
    if (patch.depositMinor !== undefined) data.depositMinor = patch.depositMinor;
    if (patch.requirements !== undefined) data.requirements = patch.requirements as unknown as Prisma.InputJsonValue;
    if (patch.allocationStartedAt !== undefined) data.allocationStartedAt = new Date(patch.allocationStartedAt);
    if (patch.shortageAlertedAt !== undefined) data.shortageAlertedAt = new Date(patch.shortageAlertedAt);
    if (patch.clearShortage) data.shortageAlertedAt = null;
    return toEvent(await this.prisma.eventBooking.update({ where: { orderId }, data }));
  }

  async listAssignments(tenantId: string, filter: AssignmentFilter = {}): Promise<StaffAssignment[]> {
    if (filter.orderIds && filter.orderIds.length === 0) return [];
    const rows = await this.prisma.staffAssignment.findMany({
      where: {
        tenantId,
        ...(filter.orderId ? { orderId: filter.orderId } : {}),
        ...(filter.orderIds ? { orderId: { in: filter.orderIds } } : {}),
        ...(filter.staffId ? { staffId: filter.staffId } : {}),
        ...(filter.statuses ? { status: { in: filter.statuses } } : {}),
        ...(filter.from ? { endAt: { gt: filter.from } } : {}),
        ...(filter.to ? { startAt: { lt: filter.to } } : {}),
      },
      orderBy: [{ startAt: "asc" }, { invitedAt: "asc" }],
    });
    return rows.map(toAssignment);
  }

  async getAssignment(tenantId: string, id: string): Promise<StaffAssignment | null> {
    const r = await this.prisma.staffAssignment.findFirst({ where: { tenantId, id } });
    return r ? toAssignment(r) : null;
  }

  async invite(input: InviteInput): Promise<StaffAssignment> {
    const fresh = { role: input.role, status: "invited", source: "auto", startAt: input.startAt, endAt: input.endAt, invitedAt: input.now, expiresAt: input.expiresAt, respondedAt: null, sentAt: null, sendError: null, remindedAt: null };
    return toAssignment(await this.prisma.staffAssignment.upsert({ where: { orderId_staffId: { orderId: input.orderId, staffId: input.staffId } }, update: fresh, create: { tenantId: input.tenantId, orderId: input.orderId, staffId: input.staffId, ...fresh } }));
  }

  /**
   * Locks the event, then the person. Every acceptance for the event waits on the first lock, so
   * the head count below is exact; every acceptance by the person waits on the second, so the
   * overlap check is exact. Always in that order, so two transactions cannot lock each other out.
   */
  private async blocked(tx: Tx, tenantId: string, orderId: string, staffId: string, role: string, startAt: Date, endAt: Date): Promise<Exclude<AcceptOutcome, "accepted" | "gone"> | null> {
    await tx.$queryRaw`SELECT "orderId" FROM "EventBooking" WHERE "orderId" = ${orderId} FOR UPDATE`;
    await tx.$queryRaw`SELECT "id" FROM "StaffMember" WHERE "id" = ${staffId} FOR UPDATE`;
    const event = await tx.eventBooking.findFirst({ where: { tenantId, orderId }, select: { requirements: true } });
    const need = needs(event?.requirements).find((r) => r.role === role)?.count ?? 0;
    const taken = await tx.staffAssignment.count({ where: { tenantId, orderId, role, status: "accepted", staffId: { not: staffId } } });
    if (taken >= need) return "full";
    const busy = await tx.staffAssignment.count({ where: { tenantId, staffId, orderId: { not: orderId }, status: "accepted", startAt: { lt: endAt }, endAt: { gt: startAt } } });
    return busy > 0 ? "conflict" : null;
  }

  async accept(tenantId: string, assignmentId: string, now: Date): Promise<{ outcome: AcceptOutcome; assignment: StaffAssignment | null }> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.staffAssignment.findFirst({ where: { tenantId, id: assignmentId } });
      if (!before) return { outcome: "gone" as const, assignment: null };
      const why = before.status === "invited" ? await this.blocked(tx, tenantId, before.orderId, before.staffId, before.role, before.startAt, before.endAt) : null;
      // Read again under the locks: the invitation may have been closed while this one waited.
      const row = await tx.staffAssignment.findFirst({ where: { tenantId, id: assignmentId } });
      if (!row || row.status !== "invited") return { outcome: "gone" as const, assignment: row ? toAssignment(row) : null };
      if (why) return { outcome: why, assignment: toAssignment(row) };
      return { outcome: "accepted" as const, assignment: toAssignment(await tx.staffAssignment.update({ where: { id: row.id }, data: { status: "accepted", respondedAt: now } })) };
    });
  }

  async assign(input: Omit<InviteInput, "expiresAt">): Promise<{ outcome: AcceptOutcome; assignment: StaffAssignment | null }> {
    return this.prisma.$transaction(async (tx) => {
      const why = await this.blocked(tx, input.tenantId, input.orderId, input.staffId, input.role, input.startAt, input.endAt);
      if (why) return { outcome: why, assignment: null };
      const placed = { role: input.role, status: "accepted", source: "manual", startAt: input.startAt, endAt: input.endAt, respondedAt: input.now, expiresAt: null, remindedAt: null };
      const row = await tx.staffAssignment.upsert({ where: { orderId_staffId: { orderId: input.orderId, staffId: input.staffId } }, update: placed, create: { tenantId: input.tenantId, orderId: input.orderId, staffId: input.staffId, invitedAt: input.now, ...placed } });
      return { outcome: "accepted" as const, assignment: toAssignment(row) };
    });
  }

  async setStatus(tenantId: string, ids: string[], status: AssignmentStatus, now: Date): Promise<number> {
    if (ids.length === 0) return 0;
    return (await this.prisma.staffAssignment.updateMany({ where: { tenantId, id: { in: ids } }, data: { status, respondedAt: now } })).count;
  }

  async moveWindow(tenantId: string, orderId: string, startAt: Date, endAt: Date): Promise<void> {
    await this.prisma.staffAssignment.updateMany({ where: { tenantId, orderId }, data: { startAt, endAt, remindedAt: null } });
  }

  async markSent(tenantId: string, id: string, result: { sentAt?: Date; sendError?: string | null }): Promise<void> {
    await this.prisma.staffAssignment.updateMany({ where: { tenantId, id }, data: { ...(result.sentAt ? { sentAt: result.sentAt } : {}), ...(result.sendError !== undefined ? { sendError: result.sendError } : {}) } });
  }

  async markReminded(tenantId: string, ids: string[], now: Date): Promise<void> {
    if (ids.length) await this.prisma.staffAssignment.updateMany({ where: { tenantId, id: { in: ids } }, data: { remindedAt: now } });
  }

  async dueExpiry(now: Date, limit = 200): Promise<StaffAssignment[]> {
    return (await this.prisma.staffAssignment.findMany({ where: { status: "invited", expiresAt: { lte: now } }, orderBy: { expiresAt: "asc" }, take: limit })).map(toAssignment);
  }

  async dueDigest(now: Date, until: Date, limit = 500): Promise<StaffAssignment[]> {
    return (await this.prisma.staffAssignment.findMany({ where: { status: "accepted", remindedAt: null, endAt: { gt: now }, startAt: { lte: until } }, orderBy: { startAt: "asc" }, take: limit })).map(toAssignment);
  }

  async dueReminders(now: Date, until: Date, limit = 200): Promise<StaffAssignment[]> {
    return (await this.prisma.staffAssignment.findMany({ where: { status: "accepted", remindedAt: null, startAt: { gt: now, lte: until } }, orderBy: { startAt: "asc" }, take: limit })).map(toAssignment);
  }
}

import { Prisma, type PrismaClient } from "@prisma/client";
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

type ParticipantRow = { id: string; tenantId: string; customerId: string; name: string; birthYear: number | null; level: string | null; notes: string | null; isActive: boolean; createdAt: Date };
type ScheduleRow = { id: string; tenantId: string; offeringId: string; resourceId: string | null; weekday: number; startTime: string; durationMinutes: number; capacity: number; minAge: number | null; maxAge: number | null; level: string | null; startsOn: string | null; endsOn: string | null; isActive: boolean };
type BookingRow = { id: string; tenantId: string; scheduleId: string; date: string; startAt: Date; customerId: string; participantId: string; conversationId: string | null; status: string; passId: string | null; source: string; createdBy: string | null; promotedAt: Date | null; createdAt: Date; updatedAt: Date };
type PlanRow = { id: string; tenantId: string; name: unknown; sessions: number | null; validDays: number; priceMinor: number; offeringIds: unknown; sortOrder: number; isActive: boolean };
type PassRow = { id: string; tenantId: string; customerId: string; participantId: string; planId: string | null; name: string; sessionsTotal: number | null; sessionsUsed: number; validFrom: string; validUntil: string; offeringIds: unknown; pricePaidMinor: number; status: string; createdBy: string | null; createdAt: Date };

const ids = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const toParticipant = (r: ParticipantRow): Participant => ({ id: r.id, tenantId: r.tenantId, customerId: r.customerId, name: r.name, birthYear: r.birthYear ?? undefined, level: r.level ?? undefined, notes: r.notes ?? undefined, isActive: r.isActive, createdAt: r.createdAt.toISOString() });
const toSchedule = (r: ScheduleRow): ClassSchedule => ({ id: r.id, tenantId: r.tenantId, offeringId: r.offeringId, resourceId: r.resourceId ?? undefined, weekday: r.weekday, startTime: r.startTime, durationMinutes: r.durationMinutes, capacity: r.capacity, minAge: r.minAge ?? undefined, maxAge: r.maxAge ?? undefined, level: r.level ?? undefined, startsOn: r.startsOn ?? undefined, endsOn: r.endsOn ?? undefined, isActive: r.isActive });
const toBooking = (r: BookingRow): ClassBooking => ({ id: r.id, tenantId: r.tenantId, scheduleId: r.scheduleId, date: r.date, startAt: r.startAt.toISOString(), customerId: r.customerId, participantId: r.participantId, conversationId: r.conversationId ?? undefined, status: r.status as SeatStatus, passId: r.passId ?? undefined, source: r.source, createdBy: r.createdBy ?? undefined, promotedAt: r.promotedAt?.toISOString(), createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() });
const toPlan = (r: PlanRow): ClassPlan => ({ id: r.id, tenantId: r.tenantId, name: (r.name ?? {}) as Record<string, string>, sessions: r.sessions, validDays: r.validDays, priceMinor: r.priceMinor, offeringIds: ids(r.offeringIds), sortOrder: r.sortOrder, isActive: r.isActive });
const toPass = (r: PassRow): ClassPass => ({ id: r.id, tenantId: r.tenantId, customerId: r.customerId, participantId: r.participantId, planId: r.planId ?? undefined, name: r.name, sessionsTotal: r.sessionsTotal, sessionsUsed: r.sessionsUsed, validFrom: r.validFrom, validUntil: r.validUntil, offeringIds: ids(r.offeringIds), pricePaidMinor: r.pricePaidMinor, status: r.status as ClassPass["status"], createdBy: r.createdBy ?? undefined, createdAt: r.createdAt.toISOString() });

/** A patch value: undefined leaves the column alone, anything else (including null) is written. */
const set = <T>(v: T | undefined): { set: true; value: T | null } | null => (v === undefined ? null : { set: true, value: v ?? null });

export class PrismaClassRepository implements ClassRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listParticipants(tenantId: string, opts: { customerId?: string; includeInactive?: boolean } = {}): Promise<Participant[]> {
    const rows = await this.prisma.classParticipant.findMany({ where: { tenantId, ...(opts.customerId ? { customerId: opts.customerId } : {}), ...(opts.includeInactive ? {} : { isActive: true }) }, orderBy: { createdAt: "asc" } });
    return rows.map(toParticipant);
  }

  async getParticipant(tenantId: string, id: string): Promise<Participant | null> {
    const r = await this.prisma.classParticipant.findFirst({ where: { tenantId, id } });
    return r ? toParticipant(r) : null;
  }

  async createParticipant(tenantId: string, customerId: string, input: ParticipantInput): Promise<Participant> {
    return toParticipant(await this.prisma.classParticipant.create({ data: { tenantId, customerId, name: input.name, birthYear: input.birthYear ?? null, level: input.level ?? null, notes: input.notes ?? null, isActive: input.isActive ?? true } }));
  }

  async updateParticipant(tenantId: string, id: string, patch: Partial<ParticipantInput>): Promise<Participant | null> {
    if (!(await this.prisma.classParticipant.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    const data: Prisma.ClassParticipantUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.birthYear !== undefined) data.birthYear = patch.birthYear;
    if (patch.level !== undefined) data.level = patch.level;
    if (patch.notes !== undefined) data.notes = patch.notes;
    if (patch.isActive !== undefined) data.isActive = patch.isActive;
    return toParticipant(await this.prisma.classParticipant.update({ where: { id }, data }));
  }

  async listSchedules(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<ClassSchedule[]> {
    const rows = await this.prisma.classSchedule.findMany({ where: { tenantId, ...(opts.includeInactive ? {} : { isActive: true }) }, orderBy: [{ weekday: "asc" }, { startTime: "asc" }] });
    return rows.map(toSchedule);
  }

  async getSchedule(tenantId: string, id: string): Promise<ClassSchedule | null> {
    const r = await this.prisma.classSchedule.findFirst({ where: { tenantId, id } });
    return r ? toSchedule(r) : null;
  }

  async createSchedule(tenantId: string, input: ScheduleInput & { id?: string }): Promise<ClassSchedule> {
    return toSchedule(
      await this.prisma.classSchedule.create({
        data: { ...(input.id ? { id: input.id } : {}), tenantId, offeringId: input.offeringId, resourceId: input.resourceId ?? null, weekday: input.weekday, startTime: input.startTime, durationMinutes: input.durationMinutes, capacity: input.capacity, minAge: input.minAge ?? null, maxAge: input.maxAge ?? null, level: input.level ?? null, startsOn: input.startsOn ?? null, endsOn: input.endsOn ?? null, isActive: input.isActive ?? true },
      }),
    );
  }

  async updateSchedule(tenantId: string, id: string, patch: SchedulePatch): Promise<ClassSchedule | null> {
    if (!(await this.prisma.classSchedule.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    const data: Prisma.ClassScheduleUpdateInput = {};
    for (const key of ["offeringId", "weekday", "startTime", "durationMinutes", "capacity", "isActive"] as const) if (patch[key] !== undefined) Object.assign(data, { [key]: patch[key] });
    for (const key of ["resourceId", "minAge", "maxAge", "level", "startsOn", "endsOn"] as const) {
      const v = set(patch[key]);
      if (v) Object.assign(data, { [key]: v.value });
    }
    return toSchedule(await this.prisma.classSchedule.update({ where: { id }, data }));
  }

  async listExceptions(tenantId: string, fromDate: string, toDate: string): Promise<ClassException[]> {
    const rows = await this.prisma.classException.findMany({ where: { tenantId, date: { gte: fromDate, lte: toDate } } });
    return rows.map((r) => ({ tenantId: r.tenantId, scheduleId: r.scheduleId, date: r.date, note: r.note ?? undefined, createdAt: r.createdAt.toISOString() }));
  }

  async addException(tenantId: string, scheduleId: string, date: string, note?: string): Promise<ClassException> {
    const r = await this.prisma.classException.upsert({ where: { scheduleId_date: { scheduleId, date } }, create: { tenantId, scheduleId, date, note: note ?? null }, update: note === undefined ? {} : { note } });
    return { tenantId: r.tenantId, scheduleId: r.scheduleId, date: r.date, note: r.note ?? undefined, createdAt: r.createdAt.toISOString() };
  }

  async takeSeat(input: Omit<ClassBooking, "id" | "status" | "createdAt" | "updatedAt">, capacity: number, waitlist: boolean): Promise<ClassBooking> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        // Everyone booking into this weekly slot queues on its row, so two people can never both take the last seat.
        await tx.$queryRaw`SELECT "id" FROM "ClassSchedule" WHERE "id" = ${input.scheduleId} FOR UPDATE`;
        const mine = await tx.classBooking.findFirst({ where: { tenantId: input.tenantId, scheduleId: input.scheduleId, date: input.date, participantId: input.participantId, status: { not: "cancelled" } } });
        if (mine) throw new DuplicateSeatError(toBooking(mine));
        const taken = await tx.classBooking.count({ where: { tenantId: input.tenantId, scheduleId: input.scheduleId, date: input.date, status: { in: SEATED } } });
        if (taken >= capacity && !waitlist) throw new ClassFullError();
        return toBooking(
          await tx.classBooking.create({
            data: { tenantId: input.tenantId, scheduleId: input.scheduleId, date: input.date, startAt: new Date(input.startAt), customerId: input.customerId, participantId: input.participantId, conversationId: input.conversationId ?? null, status: taken < capacity ? "booked" : "waitlisted", passId: input.passId ?? null, source: input.source, createdBy: input.createdBy ?? null },
          }),
        );
      });
    } catch (err) {
      // The partial unique index is the last line of defence against the same participant twice.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        const mine = await this.prisma.classBooking.findFirst({ where: { tenantId: input.tenantId, scheduleId: input.scheduleId, date: input.date, participantId: input.participantId, status: { not: "cancelled" } } });
        if (mine) throw new DuplicateSeatError(toBooking(mine));
      }
      throw err;
    }
  }

  async promoteNext(tenantId: string, scheduleId: string, date: string, capacity: number, bookingId?: string, at?: Date): Promise<ClassBooking | null> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "ClassSchedule" WHERE "id" = ${scheduleId} FOR UPDATE`;
      const taken = await tx.classBooking.count({ where: { tenantId, scheduleId, date, status: { in: SEATED } } });
      if (taken >= capacity) return null;
      const next = await tx.classBooking.findFirst({ where: { tenantId, scheduleId, date, status: "waitlisted", ...(bookingId ? { id: bookingId } : {}) }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
      if (!next) return null;
      return toBooking(await tx.classBooking.update({ where: { id: next.id }, data: { status: "booked", promotedAt: at ?? new Date() } }));
    });
  }

  async getBooking(tenantId: string, id: string): Promise<ClassBooking | null> {
    const r = await this.prisma.classBooking.findFirst({ where: { tenantId, id } });
    return r ? toBooking(r) : null;
  }

  async listBookings(tenantId: string, f: SeatFilter = {}): Promise<ClassBooking[]> {
    const rows = await this.prisma.classBooking.findMany({
      where: {
        tenantId,
        ...(f.scheduleId ? { scheduleId: f.scheduleId } : {}),
        ...(f.date ? { date: f.date } : {}),
        ...(f.customerId ? { customerId: f.customerId } : {}),
        ...(f.participantId ? { participantId: f.participantId } : {}),
        ...(f.statuses ? { status: { in: f.statuses } } : {}),
        ...(f.from || f.to ? { startAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lt: f.to } : {}) } } : {}),
        ...(f.createdFrom || f.createdTo ? { createdAt: { ...(f.createdFrom ? { gte: f.createdFrom } : {}), ...(f.createdTo ? { lt: f.createdTo } : {}) } } : {}),
      },
      orderBy: [{ startAt: "asc" }, { createdAt: "asc" }],
    });
    return rows.map(toBooking);
  }

  async updateBooking(tenantId: string, id: string, patch: Partial<Pick<ClassBooking, "status" | "passId">>, ifStatus?: SeatStatus[]): Promise<ClassBooking | null> {
    // One conditional statement: of two callers changing the same place, only one gets a row back.
    const changed = await this.prisma.classBooking.updateMany({
      where: { tenantId, id, ...(ifStatus ? { status: { in: ifStatus } } : {}) },
      data: { ...(patch.status ? { status: patch.status } : {}), ...("passId" in patch ? { passId: patch.passId ?? null } : {}) },
    });
    return changed.count === 0 ? null : this.getBooking(tenantId, id);
  }

  async listPlans(tenantId: string, opts: { includeInactive?: boolean } = {}): Promise<ClassPlan[]> {
    const rows = await this.prisma.classPlan.findMany({ where: { tenantId, ...(opts.includeInactive ? {} : { isActive: true }) }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
    return rows.map(toPlan);
  }

  async getPlan(tenantId: string, id: string): Promise<ClassPlan | null> {
    const r = await this.prisma.classPlan.findFirst({ where: { tenantId, id } });
    return r ? toPlan(r) : null;
  }

  async createPlan(tenantId: string, input: PlanInput & { id?: string }): Promise<ClassPlan> {
    const sortOrder = input.sortOrder ?? (await this.prisma.classPlan.count({ where: { tenantId } }));
    return toPlan(await this.prisma.classPlan.create({ data: { ...(input.id ? { id: input.id } : {}), tenantId, name: input.name, sessions: input.sessions, validDays: input.validDays, priceMinor: input.priceMinor, offeringIds: input.offeringIds ?? [], sortOrder, isActive: input.isActive ?? true } }));
  }

  async updatePlan(tenantId: string, id: string, patch: Partial<PlanInput>): Promise<ClassPlan | null> {
    if (!(await this.prisma.classPlan.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    const data: Prisma.ClassPlanUpdateInput = {};
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.sessions !== undefined) data.sessions = patch.sessions;
    if (patch.validDays !== undefined) data.validDays = patch.validDays;
    if (patch.priceMinor !== undefined) data.priceMinor = patch.priceMinor;
    if (patch.offeringIds !== undefined) data.offeringIds = patch.offeringIds;
    if (patch.sortOrder !== undefined) data.sortOrder = patch.sortOrder;
    if (patch.isActive !== undefined) data.isActive = patch.isActive;
    return toPlan(await this.prisma.classPlan.update({ where: { id }, data }));
  }

  async listPasses(tenantId: string, opts: { customerId?: string; participantId?: string } = {}): Promise<ClassPass[]> {
    const rows = await this.prisma.classPass.findMany({ where: { tenantId, ...(opts.customerId ? { customerId: opts.customerId } : {}), ...(opts.participantId ? { participantId: opts.participantId } : {}) }, orderBy: { createdAt: "desc" } });
    return rows.map(toPass);
  }

  async getPass(tenantId: string, id: string): Promise<ClassPass | null> {
    const r = await this.prisma.classPass.findFirst({ where: { tenantId, id } });
    return r ? toPass(r) : null;
  }

  async createPass(input: Omit<ClassPass, "id" | "sessionsUsed" | "status" | "createdAt">): Promise<ClassPass> {
    return toPass(
      await this.prisma.classPass.create({
        data: { tenantId: input.tenantId, customerId: input.customerId, participantId: input.participantId, planId: input.planId ?? null, name: input.name, sessionsTotal: input.sessionsTotal, validFrom: input.validFrom, validUntil: input.validUntil, offeringIds: input.offeringIds, pricePaidMinor: input.pricePaidMinor, createdBy: input.createdBy ?? null },
      }),
    );
  }

  async setPassStatus(tenantId: string, id: string, status: ClassPass["status"]): Promise<ClassPass | null> {
    if (!(await this.prisma.classPass.findFirst({ where: { tenantId, id }, select: { id: true } }))) return null;
    return toPass(await this.prisma.classPass.update({ where: { id }, data: { status } }));
  }

  async usePass(tenantId: string, id: string, delta: 1 | -1): Promise<ClassPass | null> {
    // One statement, so two bookings can never both take a pass's last session.
    const changed =
      delta === 1
        ? await this.prisma.$executeRaw`UPDATE "ClassPass" SET "sessionsUsed" = "sessionsUsed" + 1, "updatedAt" = NOW() WHERE "id" = ${id} AND "tenantId" = ${tenantId} AND "status" = 'active' AND ("sessionsTotal" IS NULL OR "sessionsUsed" < "sessionsTotal")`
        : await this.prisma.$executeRaw`UPDATE "ClassPass" SET "sessionsUsed" = GREATEST(0, "sessionsUsed" - 1), "updatedAt" = NOW() WHERE "id" = ${id} AND "tenantId" = ${tenantId}`;
    return changed === 0 ? null : this.getPass(tenantId, id);
  }
}

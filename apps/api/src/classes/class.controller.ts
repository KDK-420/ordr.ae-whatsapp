import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import { AuthGuard, CurrentUser } from "../auth/auth.guard";
import type { AuthUser } from "../auth/auth.service";
import { ClassError, ClassService } from "./class.service";

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) throw new BadRequestException(res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return res.data;
}

/** Turns the service's refusals into answers the screen can show. */
function rethrow(err: unknown): never {
  if (err instanceof ClassError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "invalid") throw new BadRequestException(err.message);
    throw new ConflictException(err.message);
  }
  throw err;
}

const actor = (user: AuthUser) => `user:${user.email}`;
const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use HH:MM");
const Localized = z.record(z.string().min(2).max(5), z.string().trim().min(1).max(120));

const ScheduleSchema = z.object({
  offeringId: z.string().min(1),
  resourceId: z.string().min(1).optional(),
  weekday: z.number().int().min(0).max(6),
  startTime: Time,
  durationMinutes: z.number().int().min(10).max(480),
  capacity: z.number().int().min(1).max(500),
  minAge: z.number().int().min(0).max(120).optional(),
  maxAge: z.number().int().min(0).max(120).optional(),
  level: z.string().trim().max(60).optional(),
  startsOn: DateKey.optional(),
  endsOn: DateKey.optional(),
  isActive: z.boolean().optional(),
});
/** A change to a class time: null clears the coach, an age limit, the level or a date. */
const SchedulePatchSchema = ScheduleSchema.partial().extend({ resourceId: z.string().min(1).nullable().optional(), minAge: z.number().int().min(0).max(120).nullable().optional(), maxAge: z.number().int().min(0).max(120).nullable().optional(), level: z.string().trim().max(60).nullable().optional(), startsOn: DateKey.nullable().optional(), endsOn: DateKey.nullable().optional() });
const ParticipantSchema = z.object({ name: z.string().trim().min(2).max(80), birthYear: z.number().int().min(1900).max(2100).optional(), level: z.string().trim().max(60).optional(), notes: z.string().trim().max(300).optional(), isActive: z.boolean().optional() });
const PlanSchema = z.object({ name: Localized, sessions: z.number().int().min(1).max(1000).nullable(), validDays: z.number().int().min(1).max(730), priceMinor: z.number().int().min(0).max(100_000_000), offeringIds: z.array(z.string().min(1)).max(100).optional(), sortOrder: z.number().int().optional(), isActive: z.boolean().optional() });

/**
 * Staff side of group classes: the timetable, each session's list of participants, attendance,
 * participants and their passes. Only for verticals with the "classes" module; for everyone
 * else these addresses answer 403.
 */
@Controller("merchant/classes")
@UseGuards(AuthGuard)
export class ClassController {
  constructor(@Inject(ClassService) private readonly classes: ClassService) {}

  private async gate(user: AuthUser, ownerOnly = false): Promise<void> {
    if (!(await this.classes.enabled(user.tenantId))) throw new ForbiddenException("classes are not part of this business type");
    if (ownerOnly && user.role !== "owner") throw new ForbiddenException("only owners can change this");
  }

  @Get()
  async timetable(@CurrentUser() user: AuthUser) {
    await this.gate(user);
    return this.classes.timetable(user.tenantId);
  }

  @Patch("policy")
  async updatePolicy(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.gate(user, true);
    const patch = parse(z.object({ requirePass: z.boolean(), cancelCutoffMinutes: z.number().int().min(0).max(7 * 24 * 60), waitlist: z.boolean(), bookAheadDays: z.number().int().min(1).max(90) }).partial(), body);
    return this.classes.updatePolicy(user.tenantId, patch).catch(rethrow);
  }

  @Post("schedules")
  @HttpCode(201)
  async createSchedule(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.gate(user, true);
    return this.classes.createSchedule(user.tenantId, parse(ScheduleSchema, body)).catch(rethrow);
  }

  @Patch("schedules/:id")
  async updateSchedule(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.gate(user, true);
    return this.classes.updateSchedule(user.tenantId, id, parse(SchedulePatchSchema, body)).catch(rethrow);
  }

  @Get("sessions")
  async sessions(@CurrentUser() user: AuthUser, @Query("from") from?: string, @Query("to") to?: string) {
    await this.gate(user);
    const range = parse(z.object({ from: DateKey, to: DateKey }), { from, to });
    return { sessions: await this.classes.sessions(user.tenantId, range.from, range.to).catch(rethrow) };
  }

  @Get("sessions/:scheduleId/:date")
  async roster(@CurrentUser() user: AuthUser, @Param("scheduleId") scheduleId: string, @Param("date") date: string) {
    await this.gate(user);
    return this.classes.roster(user.tenantId, scheduleId, parse(DateKey, date)).catch(rethrow);
  }

  @Post("sessions/:scheduleId/:date/cancel")
  @HttpCode(200)
  async cancelSession(@CurrentUser() user: AuthUser, @Param("scheduleId") scheduleId: string, @Param("date") date: string, @Body() body: unknown) {
    await this.gate(user);
    const input = parse(z.object({ note: z.string().trim().max(200).optional() }), body ?? {});
    return this.classes.cancelSession(user.tenantId, scheduleId, parse(DateKey, date), input.note).catch(rethrow);
  }

  /** Staff put a participant into a session, past the booking window and the age limits if they choose. */
  @Post("bookings")
  @HttpCode(201)
  async book(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.gate(user);
    const input = parse(z.object({ scheduleId: z.string().min(1), date: DateKey, participantId: z.string().min(1), joinWaitlist: z.boolean().optional() }), body);
    return this.classes.book({ ...input, tenantId: user.tenantId, source: "dashboard", staff: true, actor: actor(user) }).catch(rethrow);
  }

  @Post("bookings/:id/cancel")
  @HttpCode(200)
  async cancel(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.gate(user);
    return this.classes.cancel({ tenantId: user.tenantId, bookingId: id, staff: true }).catch(rethrow);
  }

  @Post("bookings/:id/attendance")
  @HttpCode(200)
  async attendance(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.gate(user);
    const input = parse(z.object({ status: z.enum(["attended", "no_show", "booked"]) }), body);
    return this.classes.markAttendance(user.tenantId, id, input.status).catch(rethrow);
  }

  @Get("participants")
  async participants(@CurrentUser() user: AuthUser) {
    await this.gate(user);
    return { participants: await this.classes.allParticipants(user.tenantId) };
  }

  @Post("participants")
  @HttpCode(201)
  async addParticipant(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.gate(user);
    const input = parse(ParticipantSchema.extend({ phone: z.string().trim().min(8).max(30), parentName: z.string().trim().max(80).optional() }), body);
    return this.classes.addParticipantByPhone(user.tenantId, input).catch(rethrow);
  }

  @Patch("participants/:id")
  async updateParticipant(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.gate(user);
    return this.classes.updateParticipant(user.tenantId, id, parse(ParticipantSchema.partial(), body)).catch(rethrow);
  }

  @Post("plans")
  @HttpCode(201)
  async createPlan(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.gate(user, true);
    return this.classes.createPlan(user.tenantId, parse(PlanSchema, body)).catch(rethrow);
  }

  @Patch("plans/:id")
  async updatePlan(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    await this.gate(user, true);
    return this.classes.updatePlan(user.tenantId, id, parse(PlanSchema.partial(), body)).catch(rethrow);
  }

  /** Records that a pass was sold. Payment itself is taken by staff, outside this system. */
  @Post("passes")
  @HttpCode(201)
  async issuePass(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    await this.gate(user);
    const input = parse(z.object({ participantId: z.string().min(1), planId: z.string().min(1).optional(), name: z.string().trim().max(80).optional(), sessions: z.number().int().min(1).max(1000).nullable().optional(), validDays: z.number().int().min(1).max(730).optional(), validFrom: DateKey.optional(), pricePaidMinor: z.number().int().min(0).max(100_000_000).optional() }), body);
    return this.classes.issuePass(user.tenantId, input, actor(user)).catch(rethrow);
  }

  @Post("passes/:id/cancel")
  @HttpCode(200)
  async cancelPass(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.gate(user, true);
    return this.classes.cancelPass(user.tenantId, id).catch(rethrow);
  }
}

import { BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Inject, NotFoundException, Param, Patch, Post, UseGuards } from "@nestjs/common";
import { localized } from "@ordr/domain";
import { z } from "zod";
import { AuthGuard, CrewAllowed, CurrentUser } from "../auth/auth.guard";
import { hashPassword } from "../auth/password";
import { temporaryPassword } from "../merchant/users.controller";
import type { AuthUser } from "../auth/auth.service";
import type { OrderRepository, UserRepository } from "../ports";
import { TOKENS } from "../tokens";
import { BookingError } from "../scheduling/scheduling.service";
import { EventService } from "./event.service";
import { StaffingService } from "./staffing.service";
import { StaffingError } from "./types";
import { phoneInput } from "../phone-input";

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const res = schema.safeParse(body);
  if (!res.success) throw new BadRequestException(res.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "));
  return res.data;
}

/** Turns the service's refusals into answers the screen can show. */
function rethrow(err: unknown): never {
  if (err instanceof StaffingError) {
    if (err.code === "not_found") throw new NotFoundException(err.message);
    if (err.code === "invalid") throw new BadRequestException(err.message);
    throw new ConflictException(err.message);
  }
  throw err;
}

const DateKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
const Role = z.string().trim().min(1).max(40);
const StaffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  phone: phoneInput("must be a phone number in international format"),
  roles: z.array(Role).min(1).max(10),
  language: z.enum(["en", "ar"]).nullable().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  isActive: z.boolean().optional(),
});
const LeaveSchema = z.object({ fromDate: DateKey, toDate: DateKey, note: z.string().trim().max(200).optional() });
const RulesSchema = z.object({
  depositPercent: z.number().int().min(0).max(100),
  setupMinutes: z.number().int().min(0).max(600),
  dismantleMinutes: z.number().int().min(0).max(600),
  inviteExpiryMinutes: z.number().int().min(5).max(7 * 24 * 60),
  allocateOn: z.enum(["request", "confirmed"]),
  assign: z.enum(["owner", "invite"]),
  digestHour: z.number().int().min(0).max(23),
  roles: z.array(Role).min(1).max(12),
  staffing: z.record(z.string().min(1).max(60), z.record(Role, z.number().int().min(0).max(50))),
});
const DetailsSchema = z.object({
  eventType: z.string().trim().min(1).max(60),
  emirate: z.string().trim().min(1).max(60),
  venue: z.string().trim().min(3).max(200),
  guests: z.number().int().min(1).max(100_000),
  depositMinor: z.number().int().min(0).max(100_000_000),
  requirements: z.array(z.object({ role: Role, count: z.number().int().min(0).max(50) })).max(12),
});

/**
 * The office side of event staffing: the team and their days off, the event rules, and each
 * event's places. Only for business types with the "staffing" module.
 */
@Controller("merchant/events")
@UseGuards(AuthGuard)
export class StaffingController {
  constructor(
    @Inject(StaffingService) private readonly staffing: StaffingService,
    @Inject(EventService) private readonly events: EventService,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.UserRepository) private readonly users: UserRepository,
  ) {}

  private owner(user: AuthUser): void {
    if (user.role !== "owner") throw new ForbiddenException("only owners can change this");
  }

  /** The team with their days off and what each person is on from now on. */
  @Get("team")
  async team(@CurrentUser() user: AuthUser) {
    const rules = await this.staffing.rules(user.tenantId).catch(rethrow);
    const [staff, leave, upcoming] = await Promise.all([this.staffing.listStaff(user.tenantId), this.staffing.listLeave(user.tenantId), this.staffing.upcomingAssignments(user.tenantId)]);
    const orderIds = [...new Set(upcoming.map((a) => a.orderId))];
    const [orders, details] = await Promise.all([Promise.all(orderIds.map((id) => this.orders.findById(user.tenantId, id))), this.staffing.detailsFor(user.tenantId, orderIds)]);
    const assignments = upcoming.flatMap((a) => {
      const order = orders.find((o) => o?.id === a.orderId);
      const d = details.find((x) => x.orderId === a.orderId);
      return order?.scheduledAt ? [{ ...a, orderNumber: order.number, orderStatus: order.status, scheduledAt: order.scheduledAt, durationMinutes: order.durationMinutes ?? 0, title: order.items[0]?.title ?? "", venue: d?.venue ?? "", emirate: d?.emirate ?? "" }] : [];
    });
    const emails = new Map((await this.users.listByTenant(user.tenantId)).filter((u) => u.role === "crew" && u.isActive).map((u) => [u.id, u.email]));
    return { staff: staff.map((s) => ({ ...s, loginEmail: s.userId ? emails.get(s.userId) : undefined })), leave, assignments, roles: rules.roles, assign: rules.assign };
  }

  @Post("team")
  @HttpCode(201)
  createStaff(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    this.owner(user);
    return this.staffing.saveStaff(user.tenantId, null, parse(StaffSchema, body)).catch(rethrow);
  }

  @Patch("team/:id")
  updateStaff(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    this.owner(user);
    return this.staffing.saveStaff(user.tenantId, id, parse(StaffSchema.partial(), body)).catch(rethrow);
  }

  @Delete("team/:id")
  @HttpCode(204)
  async removeStaff(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    this.owner(user);
    await this.staffing.removeStaff(user.tenantId, id).catch(rethrow);
  }

  /** Gives a team member a login that shows only their roster. The temporary password is shown once. */
  @Post("team/:id/login")
  @HttpCode(201)
  async createLogin(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    this.owner(user);
    const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email().max(200) }), body);
    const person = (await this.staffing.listStaff(user.tenantId)).find((s) => s.id === id);
    if (!person) throw new NotFoundException("team member not found");
    if (person.userId) throw new ConflictException("this person already has a login");
    if (await this.users.findByEmail(email)) throw new ConflictException("an account with this email already exists");
    const password = temporaryPassword();
    const created = await this.users.create({ tenantId: user.tenantId, email, name: person.name, role: "crew", passwordHash: hashPassword(password) });
    await this.staffing.linkLogin(user.tenantId, id, created.id);
    return { email: created.email, temporaryPassword: password };
  }

  /** A new temporary password for a team member's login. */
  @Post("team/:id/login/reset")
  @HttpCode(200)
  async resetLogin(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    this.owner(user);
    const person = (await this.staffing.listStaff(user.tenantId)).find((s) => s.id === id);
    if (!person?.userId) throw new NotFoundException("this person has no login");
    const password = temporaryPassword();
    await this.users.update(person.userId, { passwordHash: hashPassword(password) });
    return { temporaryPassword: password };
  }

  /** Takes the login away; the person stays on the team. */
  @Delete("team/:id/login")
  @HttpCode(204)
  async removeLogin(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    this.owner(user);
    const person = (await this.staffing.listStaff(user.tenantId)).find((s) => s.id === id);
    if (!person?.userId) return;
    await this.users.update(person.userId, { isActive: false });
    await this.staffing.linkLogin(user.tenantId, id, null);
  }

  /** The signed-in team member's own events. Owners and staff get an empty roster. */
  @Get("roster")
  @CrewAllowed()
  async roster(@CurrentUser() user: AuthUser) {
    return (await this.staffing.roster(user.tenantId, user.id).catch(rethrow)) ?? { person: null, events: [] };
  }

  @Post("team/:id/leave")
  @HttpCode(201)
  addLeave(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    return this.staffing.addLeave(user.tenantId, { staffId: id, ...parse(LeaveSchema, body) }).catch(rethrow);
  }

  @Delete("leave/:id")
  @HttpCode(204)
  async removeLeave(@CurrentUser() user: AuthUser, @Param("id") id: string) {
    await this.staffing.removeLeave(user.tenantId, id).catch(rethrow);
  }

  /** The event rules with the packages they give head counts for. */
  @Get("rules")
  async rules(@CurrentUser() user: AuthUser) {
    const rules = await this.staffing.rules(user.tenantId).catch(rethrow);
    const packages = (await this.events.packages(user.tenantId)).map((o) => ({ id: o.id, name: localized(o.name, "en"), durationMinutes: o.durationMinutes ?? 0, priceMinor: o.priceMinor, currency: o.currency }));
    return { rules, packages };
  }

  @Patch("rules")
  async saveRules(@CurrentUser() user: AuthUser, @Body() body: unknown) {
    this.owner(user);
    const rules = await this.staffing.saveRules(user.tenantId, parse(RulesSchema.partial(), body)).catch(rethrow);
    return { rules };
  }

  /** One event with its money and team, and who could be put on it. */
  @Get("orders/:orderId")
  async event(@CurrentUser() user: AuthUser, @Param("orderId") orderId: string) {
    const order = await this.orders.findById(user.tenantId, orderId);
    if (!order) throw new NotFoundException("event not found");
    const view = (await this.events.views(user.tenantId, [order])).get(orderId);
    if (!view) throw new NotFoundException("event not found");
    return { event: view, candidates: await this.staffing.candidates(user.tenantId, orderId).catch(rethrow), assign: (await this.staffing.rules(user.tenantId).catch(rethrow)).assign };
  }

  @Patch("orders/:orderId")
  async updateEvent(@CurrentUser() user: AuthUser, @Param("orderId") orderId: string, @Body() body: unknown) {
    await this.staffing.updateDetails(user.tenantId, orderId, parse(DetailsSchema.partial(), body)).catch(rethrow);
    return this.event(user, orderId);
  }

  /**
   * The office moves an event to another day or time, for a customer who asked by phone or in
   * person. Same checks as the customer's own move: the new time must be free, and the team is
   * asked again for it.
   */
  @Post("orders/:orderId/move")
  @HttpCode(200)
  async move(@CurrentUser() user: AuthUser, @Param("orderId") orderId: string, @Body() body: unknown) {
    const { startAt } = parse(z.object({ startAt: z.string().datetime({ offset: true }) }), body);
    const order = await this.orders.findById(user.tenantId, orderId);
    // Only events: other bookings are moved from their own screens.
    if (!order || !(await this.events.views(user.tenantId, [order])).has(orderId)) throw new NotFoundException("event not found");
    await this.events.move(user.tenantId, order.customerId, orderId, new Date(startAt), `user:${user.email}`).catch((err: unknown) => {
      if (err instanceof BookingError) {
        if (err.code === "not_found") throw new NotFoundException("event not found");
        throw new ConflictException(err.message);
      }
      throw err;
    });
    return this.event(user, orderId);
  }

  /** Starts asking the team, or asks again those whose invitation ran out. */
  @Post("orders/:orderId/invite")
  @HttpCode(200)
  async invite(@CurrentUser() user: AuthUser, @Param("orderId") orderId: string) {
    const result = await this.staffing.allocate(user.tenantId, orderId, { again: true }).catch(rethrow);
    return { ...result, ...(await this.event(user, orderId)) };
  }

  @Post("orders/:orderId/assign")
  @HttpCode(200)
  async assign(@CurrentUser() user: AuthUser, @Param("orderId") orderId: string, @Body() body: unknown) {
    const { staffId, role } = parse(z.object({ staffId: z.string().min(1), role: Role }), body);
    await this.staffing.assign(user.tenantId, orderId, staffId, role).catch(rethrow);
    return this.event(user, orderId);
  }

  /** The office records a team member's answer (they phoned, or said it in person). */
  @Post("assignments/:id/respond")
  @HttpCode(200)
  async respond(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    const { accept } = parse(z.object({ accept: z.boolean() }), body);
    const { outcome, assignment } = await this.staffing.respond(user.tenantId, id, accept).catch(rethrow);
    if (!assignment) throw new NotFoundException("assignment not found");
    return { outcome, ...(await this.event(user, assignment.orderId)) };
  }

  @Post("assignments/:id/release")
  @HttpCode(200)
  async release(@CurrentUser() user: AuthUser, @Param("id") id: string, @Body() body: unknown) {
    const { orderId } = parse(z.object({ orderId: z.string().min(1) }), body);
    await this.staffing.release(user.tenantId, id).catch(rethrow);
    return this.event(user, orderId);
  }
}

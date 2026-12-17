import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { type DomainEvent, isTerminal, localDateKey, type Order, overlaps, type Tenant } from "@ordr/domain";
import type { Blueprint } from "@ordr/flow-schema";
import { buttons, type InboundContent, type MessageSender, type OutboundMessage, text } from "@ordr/whatsapp";
import type { AppConfig } from "../config";
import { handoffNumbers } from "../conversation/handoff-notifier";
import type { BlueprintRegistry, ConversationRepository, EventBus, OrderRepository, TenantRepository } from "../ports";
import { isDemoWaId } from "../simulator/demo-number";
import { STAFF_DAILY_PURPOSE, STAFF_INVITE_PURPOSE, STAFF_UPDATE_PURPOSE, TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import { dayOf, type EventBrief, parseReply, placeOf, STAFF_COPY, timesLine } from "./copy";
import { eventRules, requirementsFor, roleId, roleLabel } from "./rules";
import {
  DuplicatePhoneError,
  type EventDetails,
  type EventRules,
  eventWindow,
  phoneDigits,
  type RoleNeed,
  type StaffAssignment,
  type StaffInput,
  StaffingError,
  type StaffingRepository,
  type StaffingStatus,
  staffingStatus,
  type StaffLeave,
  type StaffMember,
} from "./types";

/** Meta allows free-form messages only within 24 hours of the recipient's last message. */
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** The team is reminded this long before they report. */
const REMIND_AHEAD_MS = 24 * 60 * 60 * 1000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface RoleProgress extends RoleNeed {
  accepted: number;
  invited: number;
}

/** An event's team as the office sees it. */
export interface EventStaffing {
  status: StaffingStatus;
  /** When the team reports and when it is free again. */
  reportAt: string;
  endAt: string;
  roles: RoleProgress[];
  assignments: Array<StaffAssignment & { staffName: string; staffPhone: string }>;
}

/** Whether a person could take a place on an event, and if not, why. */
export interface Candidate {
  staff: StaffMember;
  roles: string[];
  available: boolean;
  reason?: "on_leave" | "busy" | "on_event";
}

/** One event on a team member's roster. No prices, no customer details. */
export interface RosterEvent {
  assignmentId: string;
  orderId: string;
  number: number;
  title: string;
  status: string;
  role: string;
  /** The local date of the service. */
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

interface Recipient {
  phone: string;
  name?: string;
  language?: string;
}

interface Notice {
  body: string;
  /** Answer buttons. The same ids come back from a tap on the template's buttons outside the 24 hour window. */
  buttons?: Array<{ id: string; title: string }>;
  template: { purpose: string; values: Record<string, string | number> };
}

/**
 * Staffs events. When a booking comes in it works out who the package needs, invites every
 * team member who is free on WhatsApp and takes their yes or no. A person is free when they
 * are active, can fill the role, are not on leave and have no accepted event that overlaps the
 * reserved window (setup, service, dismantle). An unanswered invitation reserves nobody; the
 * first people to accept get the places, checked by the repository in one locked step. All of
 * this is plain rules: the assistant never decides who works.
 */
@Injectable()
export class StaffingService implements OnModuleInit {
  private readonly logger = new Logger(StaffingService.name);
  /** Overridable clock so tests can pin "now". */
  now: () => Date = () => new Date();

  constructor(
    @Inject(TOKENS.StaffingRepository) private readonly repo: StaffingRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(TOKENS.MessageSender) private readonly sender: MessageSender,
    @Inject(TOKENS.EventBus) private readonly bus: EventBus,
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TemplateService) private readonly templates: TemplateService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe("order.status_changed", (event) => this.onStatusChanged(event));
    this.bus.subscribe("order.rescheduled", (event) => this.onRescheduled(event));
  }

  // -------------------------------------------------------------------------
  // Rules
  // -------------------------------------------------------------------------

  /** The tenant with its blueprint, or null when this kind of business does not staff events. */
  private async scope(tenantId: string): Promise<{ tenant: Tenant; blueprint: Blueprint } | null> {
    const tenant = await this.tenants.findById(tenantId);
    const blueprint = tenant ? this.blueprints.get(tenant.blueprintId) : undefined;
    return tenant && blueprint && blueprint.dashboardModules.includes("staffing") ? { tenant, blueprint } : null;
  }

  private async required(tenantId: string): Promise<{ tenant: Tenant; blueprint: Blueprint }> {
    const scope = await this.scope(tenantId);
    if (!scope) throw new StaffingError("invalid", "this business does not staff events");
    return scope;
  }

  async rules(tenantId: string): Promise<EventRules> {
    const { tenant, blueprint } = await this.required(tenantId);
    return eventRules(blueprint.settings as Record<string, unknown>, tenant.settings);
  }

  /** Saves the owner's event rules. The gap kept between two events on one station follows setup and dismantle. */
  async saveRules(tenantId: string, patch: Partial<EventRules>): Promise<EventRules> {
    const { tenant, blueprint } = await this.required(tenantId);
    const current = eventRules(blueprint.settings as Record<string, unknown>, tenant.settings);
    const next = eventRules({}, { events: { ...current, ...patch } });
    await this.tenants.updateSettings(tenantId, { events: next, bufferMinutes: next.setupMinutes + next.dismantleMinutes });
    return next;
  }

  // -------------------------------------------------------------------------
  // The team
  // -------------------------------------------------------------------------

  listStaff(tenantId: string): Promise<StaffMember[]> {
    return this.repo.listStaff(tenantId, { includeInactive: true });
  }

  async saveStaff(tenantId: string, id: string | null, input: Partial<StaffInput>): Promise<StaffMember> {
    await this.required(tenantId);
    const patch: Partial<StaffInput> = { ...input };
    if (patch.name !== undefined) {
      patch.name = patch.name.trim();
      if (!patch.name) throw new StaffingError("invalid", "a name is needed");
    }
    if (patch.phone !== undefined) {
      patch.phone = phoneDigits(patch.phone);
      if (patch.phone.length < 8 || patch.phone.length > 15) throw new StaffingError("invalid", "the WhatsApp number must be in international format, like +971 50 123 4567");
    }
    if (patch.roles !== undefined) {
      patch.roles = [...new Set(patch.roles.map(roleId).filter(Boolean))];
      if (patch.roles.length === 0) throw new StaffingError("invalid", "choose at least one role");
    }
    try {
      if (id) {
        const updated = await this.repo.updateStaff(tenantId, id, patch);
        if (!updated) throw new StaffingError("not_found", "team member not found");
        return updated;
      }
      if (!patch.name || !patch.phone || !patch.roles) throw new StaffingError("invalid", "name, WhatsApp number and at least one role are needed");
      return await this.repo.createStaff(tenantId, { name: patch.name, phone: patch.phone, roles: patch.roles, language: patch.language, notes: patch.notes, isActive: patch.isActive });
    } catch (err) {
      if (err instanceof DuplicatePhoneError) throw new StaffingError("conflict", err.message);
      throw err;
    }
  }

  /** Removes someone added by mistake. A person who was ever asked to an event stays on record and can only be made inactive. */
  /** Ties a dashboard login to a team member (null removes the tie). */
  async linkLogin(tenantId: string, id: string, userId: string | null): Promise<void> {
    if (!(await this.repo.linkUser(tenantId, id, userId))) throw new StaffingError("not_found", "team member not found");
  }

  async removeStaff(tenantId: string, id: string): Promise<void> {
    await this.required(tenantId);
    if (!(await this.repo.getStaff(tenantId, id))) throw new StaffingError("not_found", "team member not found");
    if (!(await this.repo.deleteStaff(tenantId, id))) throw new StaffingError("conflict", "this person has been asked to events, so they stay on record; make them inactive instead");
  }

  listLeave(tenantId: string, fromDate?: string): Promise<StaffLeave[]> {
    return this.repo.listLeave(tenantId, { onOrAfter: fromDate });
  }

  async addLeave(tenantId: string, input: { staffId: string; fromDate: string; toDate: string; note?: string }): Promise<StaffLeave> {
    if (!DATE.test(input.fromDate) || !DATE.test(input.toDate) || input.toDate < input.fromDate) throw new StaffingError("invalid", "choose a first and a last day, the last not before the first");
    if (!(await this.repo.getStaff(tenantId, input.staffId))) throw new StaffingError("not_found", "team member not found");
    return this.repo.addLeave(tenantId, { staffId: input.staffId, fromDate: input.fromDate, toDate: input.toDate, note: input.note?.trim() || undefined });
  }

  async removeLeave(tenantId: string, id: string): Promise<void> {
    if (!(await this.repo.removeLeave(tenantId, id))) throw new StaffingError("not_found", "that time off was not found");
  }

  /** What each person is on from now on: for the Team screen. */
  upcomingAssignments(tenantId: string): Promise<StaffAssignment[]> {
    return this.repo.listAssignments(tenantId, { statuses: ["invited", "accepted"], from: this.now() });
  }

  // -------------------------------------------------------------------------
  // Events
  // -------------------------------------------------------------------------

  details(tenantId: string, orderId: string): Promise<EventDetails | null> {
    return this.repo.getEvent(tenantId, orderId);
  }

  detailsFor(tenantId: string, orderIds: string[]): Promise<EventDetails[]> {
    return this.repo.listEvents(tenantId, orderIds);
  }

  saveDetails(details: EventDetails): Promise<EventDetails> {
    return this.repo.saveEvent(details);
  }

  /** The team of several events at once, for the board and the calendar. */
  async staffingFor(tenantId: string, orders: Order[], events: EventDetails[]): Promise<Map<string, EventStaffing>> {
    const out = new Map<string, EventStaffing>();
    if (events.length === 0) return out;
    const [assignments, staff] = await Promise.all([this.repo.listAssignments(tenantId, { orderIds: events.map((e) => e.orderId) }), this.repo.listStaff(tenantId, { includeInactive: true })]);
    const people = new Map(staff.map((s) => [s.id, s]));
    for (const event of events) {
      const order = orders.find((o) => o.id === event.orderId);
      if (!order?.scheduledAt) continue;
      const mine = assignments.filter((a) => a.orderId === event.orderId);
      const window = eventWindow(order.scheduledAt, order.durationMinutes ?? 0, event.setupMinutes, event.dismantleMinutes);
      out.set(event.orderId, {
        status: staffingStatus(event.requirements, mine, !!event.allocationStartedAt),
        reportAt: window.startAt.toISOString(),
        endAt: window.endAt.toISOString(),
        roles: event.requirements.map((r) => ({ ...r, accepted: mine.filter((a) => a.role === r.role && a.status === "accepted").length, invited: mine.filter((a) => a.role === r.role && a.status === "invited").length })),
        assignments: mine.map((a) => ({ ...a, staffName: people.get(a.staffId)?.name ?? "", staffPhone: people.get(a.staffId)?.phone ?? "" })),
      });
    }
    return out;
  }

  /** Everyone on the team with whether they could work this event, for assigning by hand. */
  async candidates(tenantId: string, orderId: string): Promise<Candidate[]> {
    const { tenant } = await this.required(tenantId);
    const { order, event } = await this.load(tenantId, orderId);
    const window = eventWindow(order.scheduledAt!, order.durationMinutes ?? 0, event.setupMinutes, event.dismantleMinutes);
    const [staff, leave, busy, mine] = await Promise.all([this.repo.listStaff(tenantId), this.repo.listLeave(tenantId), this.repo.listAssignments(tenantId, { statuses: ["accepted"], from: window.startAt, to: window.endAt }), this.repo.listAssignments(tenantId, { orderId })]);
    const day = localDateKey(new Date(order.scheduledAt!), tenant.timezone || "Asia/Dubai");
    return staff.map((s) => {
      const reason = mine.some((a) => a.staffId === s.id && a.status === "accepted") ? ("on_event" as const) : onLeave(leave, s.id, day) ? ("on_leave" as const) : busy.some((a) => a.staffId === s.id && a.orderId !== orderId) ? ("busy" as const) : undefined;
      return { staff: s, roles: s.roles, available: !reason, reason };
    });
  }

  /**
   * Invites everyone who is free for each role that still has a place. Safe to call again: people
   * already asked or on the event are skipped, and those who said no are not asked twice.
   * `again` also re-asks people whose invitation ran out or was closed, and sends the message
   * once more to someone it never reached (no approved template at the time, say).
   */
  async allocate(tenantId: string, orderId: string, opts: { again?: boolean } = {}): Promise<{ invited: number }> {
    const scope = await this.scope(tenantId);
    if (!scope) return { invited: 0 };
    const order = await this.orders.findById(tenantId, orderId);
    const event = await this.repo.getEvent(tenantId, orderId);
    if (!order?.scheduledAt || !event || isTerminal(scope.blueprint.orderStates, order.status)) return { invited: 0 };
    const rules = eventRules(scope.blueprint.settings as Record<string, unknown>, scope.tenant.settings);
    // The owner puts people on events by hand: nobody is asked, nothing is sent until someone is assigned.
    if (rules.assign === "owner") return { invited: 0 };
    const now = this.now();
    const window = eventWindow(order.scheduledAt, order.durationMinutes ?? 0, event.setupMinutes, event.dismantleMinutes);
    const [staff, leave, busy, mine] = await Promise.all([this.repo.listStaff(tenantId), this.repo.listLeave(tenantId), this.repo.listAssignments(tenantId, { statuses: ["accepted"], from: window.startAt, to: window.endAt }), this.repo.listAssignments(tenantId, { orderId })]);
    const day = localDateKey(new Date(order.scheduledAt), scope.tenant.timezone || "Asia/Dubai");
    // An invitation never outlives the event it is for.
    const expiresAt = new Date(Math.min(now.getTime() + rules.inviteExpiryMinutes * 60_000, window.startAt.getTime()));
    const asked = new Map(mine.map((a) => [a.staffId, a.status]));
    const brief = this.brief(order, event, scope.tenant);
    let invited = 0;
    for (const need of event.requirements) {
      const open = need.count - mine.filter((a) => a.role === need.role && a.status === "accepted").length;
      if (open <= 0) continue;
      for (const person of staff) {
        if (!person.roles.includes(need.role)) continue;
        const before = asked.get(person.id);
        if (before === "invited" && opts.again) {
          const unsent = mine.find((a) => a.staffId === person.id && a.role === need.role && a.status === "invited" && a.sendError);
          if (unsent && (await this.sendInvitation(scope.tenant, person, unsent, brief))) invited += 1;
        }
        if (before === "invited" || before === "accepted" || before === "declined" || before === "released") continue;
        if ((before === "expired" || before === "closed") && !opts.again) continue;
        if (onLeave(leave, person.id, day) || busy.some((a) => a.staffId === person.id && a.orderId !== orderId)) continue;
        if (expiresAt <= now) continue;
        const assignment = await this.repo.invite({ tenantId, orderId, staffId: person.id, role: need.role, startAt: window.startAt, endAt: window.endAt, expiresAt, now });
        asked.set(person.id, "invited");
        invited += 1;
        await this.sendInvitation(scope.tenant, person, assignment, brief);
      }
    }
    if (!event.allocationStartedAt) await this.repo.patchEvent(tenantId, orderId, { allocationStartedAt: now.toISOString() });
    this.logger.log(`event #${order.number}: ${invited} invitation(s) sent`);
    await this.evaluate(tenantId, orderId);
    return { invited };
  }

  /**
   * A team member's answer, from WhatsApp or entered by the office. Yes takes the place only if
   * it is still free at this instant; no gives it up, also after having accepted.
   */
  async respond(tenantId: string, assignmentId: string, yes: boolean, opts: { staffId?: string; quiet?: boolean } = {}): Promise<{ outcome: "accepted" | "declined" | "full" | "conflict" | "gone"; assignment: StaffAssignment | null }> {
    const scope = await this.required(tenantId);
    const before = await this.repo.getAssignment(tenantId, assignmentId);
    if (!before || (opts.staffId && before.staffId !== opts.staffId)) return { outcome: "gone", assignment: null };
    const [order, event, person] = await Promise.all([this.orders.findById(tenantId, before.orderId), this.repo.getEvent(tenantId, before.orderId), this.repo.getStaff(tenantId, before.staffId)]);
    if (!order?.scheduledAt || !event || !person) return { outcome: "gone", assignment: before };
    const brief = this.brief(order, event, scope.tenant);
    const say = (body: string) => (opts.quiet ? Promise.resolve() : this.tell(scope.tenant, person, { body, template: this.update(scope.tenant, brief, body, person.language) }).then(() => undefined));
    const now = this.now();

    if (!yes) {
      if (before.status !== "invited" && before.status !== "accepted") {
        await say(STAFF_COPY.gone(person.language));
        return { outcome: "gone", assignment: before };
      }
      await this.repo.setStatus(tenantId, [before.id], "declined", now);
      await say(STAFF_COPY.declined(brief, person.language));
      if (before.status === "accepted") {
        // Someone who was on the event pulled out: ask the others again and tell the office.
        await this.alertOffice(scope.tenant, brief, `${person.name} can no longer work event #${order.number} on ${dayOf(brief)} (${roleLabel(before.role)}). The rest of the team is being asked.`);
        await this.allocate(tenantId, order.id, { again: true });
      } else {
        await this.evaluate(tenantId, order.id);
      }
      return { outcome: "declined", assignment: await this.repo.getAssignment(tenantId, before.id) };
    }

    if (before.status === "accepted") {
      await say(STAFF_COPY.alreadyOn(brief, person.language));
      return { outcome: "accepted", assignment: before };
    }
    if (isTerminal(scope.blueprint.orderStates, order.status)) {
      await say(STAFF_COPY.gone(person.language));
      return { outcome: "gone", assignment: before };
    }
    const { outcome, assignment } = await this.repo.accept(tenantId, before.id, now);
    if (outcome === "accepted") await say(STAFF_COPY.accepted(brief, person.language));
    else if (outcome === "full") await say(STAFF_COPY.full(brief, person.language));
    else if (outcome === "conflict") await say(STAFF_COPY.conflict(brief, person.language));
    else await say(STAFF_COPY.gone(person.language));
    // A place that cannot be taken is not left open in the person's name.
    if (outcome === "full" || outcome === "conflict") await this.repo.setStatus(tenantId, [before.id], "closed", now);
    await this.evaluate(tenantId, order.id);
    return { outcome, assignment: outcome === "accepted" ? assignment : await this.repo.getAssignment(tenantId, before.id) };
  }

  /** The office puts a person on an event. The same checks as an acceptance apply. */
  async assign(tenantId: string, orderId: string, staffId: string, role: string): Promise<StaffAssignment> {
    const scope = await this.required(tenantId);
    const { order, event } = await this.load(tenantId, orderId);
    if (isTerminal(scope.blueprint.orderStates, order.status)) throw new StaffingError("invalid", "this event is over or cancelled");
    const person = await this.repo.getStaff(tenantId, staffId);
    if (!person || !person.isActive) throw new StaffingError("not_found", "team member not found");
    if (!person.roles.includes(role)) throw new StaffingError("invalid", `${person.name} is not set up as ${roleLabel(role).toLowerCase()}`);
    if (!event.requirements.some((r) => r.role === role)) throw new StaffingError("invalid", `this event does not need a ${roleLabel(role).toLowerCase()}`);
    const day = localDateKey(new Date(order.scheduledAt!), scope.tenant.timezone || "Asia/Dubai");
    if (onLeave(await this.repo.listLeave(tenantId, { staffId }), staffId, day)) throw new StaffingError("conflict", `${person.name} is off that day`);
    const window = eventWindow(order.scheduledAt!, order.durationMinutes ?? 0, event.setupMinutes, event.dismantleMinutes);
    const { outcome, assignment } = await this.repo.assign({ tenantId, orderId, staffId, role, startAt: window.startAt, endAt: window.endAt, now: this.now() });
    if (outcome === "full") throw new StaffingError("conflict", `every ${roleLabel(role).toLowerCase()} place on this event is taken`);
    if (outcome === "conflict") throw new StaffingError("conflict", `${person.name} is on another event at that time`);
    if (!assignment) throw new StaffingError("conflict", "that could not be done");
    if (!event.allocationStartedAt) await this.repo.patchEvent(tenantId, orderId, { allocationStartedAt: this.now().toISOString() });
    const brief = this.brief(order, event, scope.tenant);
    const owner = eventRules(scope.blueprint.settings as Record<string, unknown>, scope.tenant.settings).assign === "owner";
    const body = owner ? STAFF_COPY.assigned(brief, role, person.language) : STAFF_COPY.accepted(brief, person.language);
    const told = await this.tell(scope.tenant, person, { body, template: this.update(scope.tenant, brief, body, person.language) });
    await this.repo.markSent(tenantId, assignment.id, told.ok ? { sentAt: this.now(), sendError: null } : { sendError: told.error ?? "could not be sent" });
    // An event that is today has just been announced to them: the morning message must not say it again.
    const tz = scope.tenant.timezone || "Asia/Dubai";
    if (owner && localDateKey(new Date(order.scheduledAt!), tz) === localDateKey(this.now(), tz)) await this.repo.markReminded(tenantId, [assignment.id], this.now());
    await this.evaluate(tenantId, orderId);
    return assignment;
  }

  /** The office takes a person off an event (or withdraws an open invitation) and the others are asked again. */
  async release(tenantId: string, assignmentId: string): Promise<void> {
    const scope = await this.required(tenantId);
    const row = await this.repo.getAssignment(tenantId, assignmentId);
    if (!row) throw new StaffingError("not_found", "assignment not found");
    if (row.status !== "accepted" && row.status !== "invited") return;
    await this.repo.setStatus(tenantId, [row.id], row.status === "accepted" ? "released" : "closed", this.now());
    const [order, event, person] = await Promise.all([this.orders.findById(tenantId, row.orderId), this.repo.getEvent(tenantId, row.orderId), this.repo.getStaff(tenantId, row.staffId)]);
    if (order?.scheduledAt && event && person && row.status === "accepted") {
      const brief = this.brief(order, event, scope.tenant);
      const body = STAFF_COPY.takenOff(brief, person.language);
      await this.tell(scope.tenant, person, { body, template: this.update(scope.tenant, brief, body, person.language) });
    }
    await this.allocate(tenantId, row.orderId, { again: true });
  }

  /** Changes what the office knows about an event. New head counts re-open or close places. */
  async updateDetails(tenantId: string, orderId: string, patch: Partial<Pick<EventDetails, "eventType" | "emirate" | "venue" | "guests" | "depositMinor" | "requirements">>): Promise<EventDetails> {
    await this.required(tenantId);
    const { order } = await this.load(tenantId, orderId);
    const clean = { ...patch };
    if (clean.requirements) clean.requirements = clean.requirements.map((r) => ({ role: roleId(r.role), count: Math.max(0, Math.min(50, Math.round(r.count))) })).filter((r) => r.role && r.count > 0);
    if (clean.depositMinor !== undefined) clean.depositMinor = Math.max(0, Math.min(order.totalMinor, Math.round(clean.depositMinor)));
    const updated = await this.repo.patchEvent(tenantId, orderId, clean);
    if (!updated) throw new StaffingError("not_found", "event not found");
    if (clean.requirements) {
      if (updated.allocationStartedAt) await this.allocate(tenantId, orderId);
      else await this.evaluate(tenantId, orderId);
    }
    return updated;
  }

  // -------------------------------------------------------------------------
  // WhatsApp replies
  // -------------------------------------------------------------------------

  /**
   * A message that reached the business number. Returns true when it was a team member answering
   * an invitation, so the assistant stays out of it. Anything else a team member writes is left
   * to the normal conversation.
   */
  async handleInbound(input: { tenant: Tenant; from: string; content: InboundContent }): Promise<boolean> {
    const tapped = input.content.kind === "button" && input.content.id.startsWith("staff:") ? input.content.id.split(":") : null;
    const typed = input.content.kind === "text" ? parseReply(input.content.text) : null;
    if (!tapped && !typed) return false;
    const scope = await this.scope(input.tenant.id);
    if (!scope) return false;
    const person = await this.repo.findStaffByPhone(input.tenant.id, phoneDigits(input.from));
    if (!person) {
      if (!tapped) return false;
      // A button from an invitation, pressed by a number that is not on the team (a forwarded message).
      await this.tell(scope.tenant, { phone: input.from }, { body: STAFF_COPY.gone(), template: { purpose: STAFF_UPDATE_PURPOSE, values: {} } });
      return true;
    }
    if (tapped) {
      await this.respond(input.tenant.id, tapped[2] ?? "", tapped[1] === "yes", { staffId: person.id });
      return true;
    }
    const mine = await this.repo.listAssignments(input.tenant.id, { staffId: person.id, statuses: ["invited", "accepted"], from: this.now() });
    if (mine.length === 0) return false;
    const say = (body: string) => this.tell(scope.tenant, person, { body, template: { purpose: STAFF_UPDATE_PURPOSE, values: {} } });
    const numbers = new Map<string, number>();
    for (const a of mine) {
      const o = await this.orders.findById(input.tenant.id, a.orderId);
      if (o) numbers.set(a.id, o.number);
    }
    let target: StaffAssignment | undefined;
    if (typed!.number !== undefined) {
      target = mine.find((a) => numbers.get(a.id) === typed!.number);
      if (!target) {
        await say(STAFF_COPY.unknownNumber(typed!.number, person.language));
        return true;
      }
    } else {
      const open = mine.filter((a) => a.status === "invited");
      // A bare "no" never drops an event the person already accepted; that needs its number.
      if (open.length === 0) return false;
      if (open.length > 1) {
        await say(STAFF_COPY.whichOne(open.map((a) => numbers.get(a.id) ?? 0).filter(Boolean), person.language));
        return true;
      }
      target = open[0]!;
    }
    await this.respond(input.tenant.id, target.id, typed!.yes, { staffId: person.id });
    return true;
  }

  // -------------------------------------------------------------------------
  // What happens to the booking
  // -------------------------------------------------------------------------

  async onStatusChanged(event: DomainEvent): Promise<void> {
    const to = (event.payload as { to?: string }).to;
    const scope = await this.scope(event.tenantId);
    if (!scope || !to) return;
    const orderId = event.subject.id;
    const details = await this.repo.getEvent(event.tenantId, orderId);
    if (!details) return;
    if (to === "cancelled" || to === "rejected") {
      await this.standDown(scope.tenant, orderId, details);
      return;
    }
    if (to === "confirmed" && !details.allocationStartedAt) await this.allocate(event.tenantId, orderId);
  }

  /** The event is off: everyone on it is told and every open invitation is closed. */
  private async standDown(tenant: Tenant, orderId: string, details: EventDetails): Promise<void> {
    const [order, rows] = await Promise.all([this.orders.findById(tenant.id, orderId), this.repo.listAssignments(tenant.id, { orderId, statuses: ["invited", "accepted"] })]);
    if (!order?.scheduledAt || rows.length === 0) return;
    const now = this.now();
    await this.repo.setStatus(tenant.id, rows.filter((a) => a.status === "accepted").map((a) => a.id), "released", now);
    await this.repo.setStatus(tenant.id, rows.filter((a) => a.status === "invited").map((a) => a.id), "closed", now);
    const brief = this.brief(order, details, tenant);
    for (const a of rows) {
      const person = await this.repo.getStaff(tenant.id, a.staffId);
      if (!person) continue;
      const body = STAFF_COPY.cancelled(brief, person.language);
      await this.tell(tenant, person, { body, template: this.update(tenant, brief, body, person.language) });
    }
    this.logger.log(`event #${order.number} called off: ${rows.length} team member(s) told`);
  }

  /** The event moved: whoever can still make it stays and is told; the rest come off and the places are offered again. */
  async onRescheduled(event: DomainEvent): Promise<void> {
    const scope = await this.scope(event.tenantId);
    if (!scope) return;
    const orderId = event.subject.id;
    const [order, details] = await Promise.all([this.orders.findById(event.tenantId, orderId), this.repo.getEvent(event.tenantId, orderId)]);
    if (!order?.scheduledAt || !details) return;
    const tenant = scope.tenant;
    const now = this.now();
    const window = eventWindow(order.scheduledAt, order.durationMinutes ?? 0, details.setupMinutes, details.dismantleMinutes);
    const rows = await this.repo.listAssignments(tenant.id, { orderId, statuses: ["invited", "accepted"] });
    if (rows.length === 0 && !details.allocationStartedAt) return;
    await this.repo.moveWindow(tenant.id, orderId, window.startAt, window.endAt);
    // Open invitations describe the old time: close them and ask again below.
    await this.repo.setStatus(tenant.id, rows.filter((a) => a.status === "invited").map((a) => a.id), "closed", now);
    const [leave, busy] = await Promise.all([this.repo.listLeave(tenant.id), this.repo.listAssignments(tenant.id, { statuses: ["accepted"], from: window.startAt, to: window.endAt })]);
    const day = localDateKey(new Date(order.scheduledAt), tenant.timezone || "Asia/Dubai");
    const brief = this.brief(order, details, tenant);
    for (const a of rows.filter((x) => x.status === "accepted")) {
      const person = await this.repo.getStaff(tenant.id, a.staffId);
      const clash = onLeave(leave, a.staffId, day) || busy.some((b) => b.staffId === a.staffId && b.orderId !== orderId && overlaps(window.startAt, window.endAt, new Date(b.startAt), new Date(b.endAt)));
      if (clash) await this.repo.setStatus(tenant.id, [a.id], "released", now);
      if (!person) continue;
      const body = clash ? STAFF_COPY.movedAway(brief, person.language) : STAFF_COPY.moved(brief, person.language);
      await this.tell(tenant, person, { body, template: this.update(tenant, brief, body, person.language) });
    }
    await this.allocate(tenant.id, orderId, { again: true });
  }

  /** Run by the worker every minute: invitations that ran out, and reminders the day before. */
  async tick(now = this.now()): Promise<{ expired: number; reminded: number }> {
    const out = { expired: 0, reminded: 0 };
    const due = await this.repo.dueExpiry(now);
    const events = new Map<string, string>();
    for (const a of due) {
      await this.repo.setStatus(a.tenantId, [a.id], "expired", now);
      events.set(a.orderId, a.tenantId);
      out.expired += 1;
    }
    for (const [orderId, tenantId] of events) await this.evaluate(tenantId, orderId);

    for (const a of await this.repo.dueReminders(now, new Date(now.getTime() + REMIND_AHEAD_MS))) {
      const scope = await this.scope(a.tenantId);
      const [order, details, person] = await Promise.all([this.orders.findById(a.tenantId, a.orderId), this.repo.getEvent(a.tenantId, a.orderId), this.repo.getStaff(a.tenantId, a.staffId)]);
      // Only a confirmed event is worth a reminder; one still waiting for its advance payment may not happen.
      if (!scope || !order?.scheduledAt || !details || !person || order.status !== "confirmed") continue;
      // Where the owner assigns, people are told that morning instead (see digest).
      if (eventRules(scope.blueprint.settings as Record<string, unknown>, scope.tenant.settings).assign === "owner") continue;
      const brief = this.brief(order, details, scope.tenant);
      const body = STAFF_COPY.reminder(brief, person.language);
      const sent = await this.tell(scope.tenant, person, { body, template: this.update(scope.tenant, brief, body, person.language) });
      // Marked either way: a reminder that cannot be delivered is not retried every minute until the event starts.
      await this.repo.markReminded(a.tenantId, [a.id], now);
      if (sent.ok) out.reminded += 1;
    }
    out.reminded += await this.digest(now);
    return out;
  }

  /**
   * The morning message: once the business's digest hour has come, each person working today is
   * sent their events. Only where the owner assigns; one message per person, however many events.
   */
  async digest(now = this.now()): Promise<number> {
    const due = await this.repo.dueDigest(now, new Date(now.getTime() + 36 * 60 * 60_000));
    const byTenant = new Map<string, StaffAssignment[]>();
    for (const a of due) byTenant.set(a.tenantId, [...(byTenant.get(a.tenantId) ?? []), a]);
    let sent = 0;
    for (const [tenantId, rows] of byTenant) {
      const scope = await this.scope(tenantId);
      if (!scope) continue;
      const rules = eventRules(scope.blueprint.settings as Record<string, unknown>, scope.tenant.settings);
      if (rules.assign !== "owner") continue;
      const tz = scope.tenant.timezone || "Asia/Dubai";
      const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: tz }).format(now));
      if (hour < rules.digestHour) continue;
      const today = localDateKey(now, tz);
      const byPerson = new Map<string, Array<{ assignment: StaffAssignment; order: Order; details: EventDetails }>>();
      for (const a of rows) {
        const [order, details] = await Promise.all([this.orders.findById(tenantId, a.orderId), this.repo.getEvent(tenantId, a.orderId)]);
        if (!order?.scheduledAt || !details || (order.status !== "confirmed" && order.status !== "in_progress")) continue;
        if (localDateKey(new Date(order.scheduledAt), tz) !== today) continue;
        byPerson.set(a.staffId, [...(byPerson.get(a.staffId) ?? []), { assignment: a, order, details }]);
      }
      for (const [staffId, items] of byPerson) {
        const person = await this.repo.getStaff(tenantId, staffId);
        if (!person?.isActive) continue;
        items.sort((x, y) => x.order.scheduledAt!.localeCompare(y.order.scheduledAt!));
        const lines = items.map((i) => STAFF_COPY.digestLine(this.brief(i.order, i.details, scope.tenant), i.assignment.role, person.language));
        const result = await this.tell(scope.tenant, person, {
          body: STAFF_COPY.digest(person.name, lines, person.language),
          template: { purpose: STAFF_DAILY_PURPOSE, values: { name: person.name.split(" ")[0] ?? person.name, tenant: scope.tenant.name, events: lines.join(" | ") } },
        });
        // Marked either way, as the reminders are: an undeliverable message is not retried every minute.
        await this.repo.markReminded(tenantId, items.map((i) => i.assignment.id), now);
        if (result.ok) sent += 1;
      }
    }
    return sent;
  }

  /** What a signed-in team member sees: their own events from now on, with who else is on each. */
  async roster(tenantId: string, userId: string): Promise<{ person: { id: string; name: string; roles: string[] }; events: RosterEvent[] } | null> {
    const scope = await this.scope(tenantId);
    const person = await this.repo.findStaffByUser(tenantId, userId);
    if (!scope || !person) return null;
    const tz = scope.tenant.timezone || "Asia/Dubai";
    const mine = await this.repo.listAssignments(tenantId, { staffId: person.id, statuses: ["accepted"], from: this.now() });
    const staff = new Map((await this.repo.listStaff(tenantId, { includeInactive: true })).map((s) => [s.id, s]));
    const events: RosterEvent[] = [];
    for (const a of mine) {
      const [order, details] = await Promise.all([this.orders.findById(tenantId, a.orderId), this.repo.getEvent(tenantId, a.orderId)]);
      if (!order?.scheduledAt || !details || isTerminal(scope.blueprint.orderStates, order.status)) continue;
      const brief = this.brief(order, details, scope.tenant);
      const team = (await this.repo.listAssignments(tenantId, { orderId: a.orderId, statuses: ["accepted"] })).filter((x) => x.staffId !== person.id);
      events.push({
        assignmentId: a.id,
        orderId: order.id,
        number: order.number,
        title: brief.packageTitle,
        status: order.status,
        role: a.role,
        date: localDateKey(brief.serviceAt, tz),
        reportAt: brief.reportAt.toISOString(),
        serviceAt: brief.serviceAt.toISOString(),
        serviceEnd: brief.serviceEnd.toISOString(),
        venue: details.venue,
        emirate: details.emirate,
        eventType: details.eventType,
        guests: details.guests,
        team: team.map((x) => ({ name: staff.get(x.staffId)?.name ?? "", role: x.role })),
      });
    }
    events.sort((x, y) => x.reportAt.localeCompare(y.reportAt));
    return { person: { id: person.id, name: person.name, roles: person.roles }, events };
  }

  /**
   * Tidies up after any change: a role that is full closes its other invitations, and a role
   * nobody is left to ask for is reported to the office once.
   */
  private async evaluate(tenantId: string, orderId: string): Promise<StaffingStatus> {
    const scope = await this.scope(tenantId);
    const [order, event] = await Promise.all([this.orders.findById(tenantId, orderId), this.repo.getEvent(tenantId, orderId)]);
    if (!scope || !order?.scheduledAt || !event) return "not_started";
    let rows = await this.repo.listAssignments(tenantId, { orderId });
    const surplus = rows.filter((a) => a.status === "invited" && rows.filter((x) => x.role === a.role && x.status === "accepted").length >= (event.requirements.find((r) => r.role === a.role)?.count ?? 0));
    if (surplus.length) {
      await this.repo.setStatus(tenantId, surplus.map((a) => a.id), "closed", this.now());
      rows = await this.repo.listAssignments(tenantId, { orderId });
    }
    const status = staffingStatus(event.requirements, rows, !!event.allocationStartedAt);
    if (status === "shortage" && !event.shortageAlertedAt && !isTerminal(scope.blueprint.orderStates, order.status)) {
      const brief = this.brief(order, event, scope.tenant);
      const missing = event.requirements
        .map((r) => ({ role: r.role, open: r.count - rows.filter((a) => a.role === r.role && a.status === "accepted").length }))
        .filter((r) => r.open > 0)
        .map((r) => `${r.open} ${roleLabel(r.role).toLowerCase()}`)
        .join(", ");
      await this.repo.patchEvent(tenantId, orderId, { shortageAlertedAt: this.now().toISOString() });
      await this.alertOffice(scope.tenant, brief, `Event #${order.number} on ${dayOf(brief)} still needs ${missing} and nobody else is free to ask. Assign someone here: ${this.config.PUBLIC_BASE_URL.replace(/\/$/, "")}/orders`);
    } else if (status !== "shortage" && event.shortageAlertedAt) {
      await this.repo.patchEvent(tenantId, orderId, { clearShortage: true });
    }
    return status;
  }

  // -------------------------------------------------------------------------
  // Messages
  // -------------------------------------------------------------------------

  private async load(tenantId: string, orderId: string): Promise<{ order: Order; event: EventDetails }> {
    const [order, event] = await Promise.all([this.orders.findById(tenantId, orderId), this.repo.getEvent(tenantId, orderId)]);
    if (!order?.scheduledAt || !event) throw new StaffingError("not_found", "event not found");
    return { order, event };
  }

  private brief(order: Order, event: EventDetails, tenant: Tenant): EventBrief {
    const window = eventWindow(order.scheduledAt!, order.durationMinutes ?? 0, event.setupMinutes, event.dismantleMinutes);
    const serviceAt = new Date(order.scheduledAt!);
    return { number: order.number, packageTitle: order.items[0]?.title ?? "", emirate: event.emirate, venue: event.venue, reportAt: window.startAt, serviceAt, serviceEnd: new Date(serviceAt.getTime() + (order.durationMinutes ?? 0) * 60_000), tz: tenant.timezone || "Asia/Dubai" };
  }

  /** The values of the `ordr_staff_update` template for a notice outside the 24 hour window. */
  private update(tenant: Tenant, brief: EventBrief, message: string, language?: string): Notice["template"] {
    return { purpose: STAFF_UPDATE_PURPOSE, values: { tenant: tenant.name, number: brief.number, when: dayOf(brief, language), message } };
  }

  /** Sends the invitation and records whether it went out. Returns whether it did. */
  private async sendInvitation(tenant: Tenant, person: StaffMember, assignment: StaffAssignment, brief: EventBrief): Promise<boolean> {
    const result = await this.tell(tenant, person, {
      body: STAFF_COPY.invite(brief, assignment.role, person.language),
      buttons: [
        { id: `staff:yes:${assignment.id}`, title: STAFF_COPY.yesButton(person.language) },
        { id: `staff:no:${assignment.id}`, title: STAFF_COPY.noButton(person.language) },
      ],
      template: { purpose: STAFF_INVITE_PURPOSE, values: { tenant: tenant.name, number: brief.number, when: dayOf(brief, person.language), place: placeOf(brief), times: timesLine(brief, person.language), role: roleLabel(assignment.role, person.language) } },
    });
    await this.repo.markSent(tenant.id, assignment.id, result.ok ? { sentAt: this.now(), sendError: null } : { sendError: result.error ?? "could not be sent" });
    return result.ok;
  }

  /** Tells the office numbers (the same ones alerted when the assistant hands a chat over). */
  private async alertOffice(tenant: Tenant, brief: EventBrief, message: string): Promise<void> {
    const numbers = handoffNumbers(tenant.settings);
    if (numbers.length === 0) {
      this.logger.log(`tenant ${tenant.id}: no office numbers set; staffing alert shown on the dashboard only: ${message}`);
      return;
    }
    for (const phone of numbers) await this.tell(tenant, { phone }, { body: message, template: this.update(tenant, brief, message) });
  }

  /**
   * One WhatsApp message to a team member or the office: free text (with buttons when given)
   * inside the 24 hour window, the approved template outside it. Never throws: the caller
   * records whether it went out, so the office can see who was not reached.
   */
  private async tell(tenant: Tenant, to: Recipient, notice: Notice): Promise<{ ok: boolean; error?: string }> {
    const ctx = await this.tenants.findContextById(tenant.id);
    const phone = phoneDigits(to.phone);
    // An example person has a made-up number: there is nobody to reach, with or without a WhatsApp number, so nothing is missing.
    if (!ctx || ctx.channel.provider === "web") return isDemoWaId(phone) ? { ok: true } : { ok: false, error: "no WhatsApp number is connected yet" };
    const language = to.language ?? tenant.defaultLanguage;
    try {
      const lastInbound = isDemoWaId(phone) ? this.now() : (await this.conversations.lastInboundAtByWaId(tenant.id, [phone])).get(phone);
      const inWindow = !!lastInbound && this.now().getTime() - lastInbound.getTime() <= SERVICE_WINDOW_MS;
      let message: OutboundMessage;
      if (inWindow) {
        message = notice.buttons ? buttons(notice.body, notice.buttons) : text(notice.body);
      } else {
        const tpl = await this.templates.approved(tenant.id, notice.template.purpose, language, [tenant.defaultLanguage, "en"]);
        if (!tpl) {
          this.logger.warn(`tenant ${tenant.id}: +${phone} is outside the 24h window and no approved "${notice.template.purpose}" template exists; message not sent`);
          return { ok: false, error: "they have not written to this number in the last 24 hours and the WhatsApp template is not approved yet" };
        }
        message = this.templates.render(tpl, notice.template.values, notice.buttons?.map((b) => b.id));
      }
      const { providerMessageId } = await this.sender.send({ phoneNumberId: ctx.channel.phoneNumberId, accessToken: ctx.channel.accessToken, to: phone }, message);
      await this.keep(tenant, ctx.channel.id, phone, to.name, message, providerMessageId);
      return { ok: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`tenant ${tenant.id}: message to +${phone} failed: ${error}`);
      return { ok: false, error };
    }
  }

  /** Keeps what was sent in that person's thread, so the office can read it in the inbox. */
  private async keep(tenant: Tenant, channelId: string, phone: string, name: string | undefined, message: OutboundMessage, providerMessageId: string): Promise<void> {
    try {
      const customer = await this.conversations.upsertCustomer(tenant.id, phone, name);
      const conversation = await this.conversations.getOrCreateOpenConversation(tenant.id, customer.id, channelId);
      await this.conversations.recordMessage({ tenantId: tenant.id, conversationId: conversation.id, direction: "out", providerMessageId, kind: message.type === "template" ? `template.${message.template.name}` : message.type === "interactive" ? `interactive.${message.interactive.type}` : message.type, payload: message, createdAt: this.now() });
    } catch (err) {
      this.logger.warn(`tenant ${tenant.id}: sent to +${phone} but could not keep it in the thread: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
}

/** Whether the person is off on that local date. */
function onLeave(leave: StaffLeave[], staffId: string, day: string): boolean {
  return leave.some((l) => l.staffId === staffId && l.fromDate <= day && day <= l.toDate);
}

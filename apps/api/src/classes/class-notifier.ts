import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import type { DomainEvent } from "@ordr/domain";
import { type MessageSender, type OutboundMessage, text } from "@ordr/whatsapp";
import { t } from "../actions/copy";
import type { CatalogRepository, ConversationRepository, EventBus, TenantRepository } from "../ports";
import { formatWhen } from "../scheduling/format";
import { BOOKING_REMINDER_PURPOSE, CLASS_UPDATE_PURPOSE, TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import { CLASS_CANCELLED_EVENT, CLASS_PROMOTED_EVENT, CLASS_REMINDER_EVENT } from "./class.service";
import type { ClassBooking, ClassRepository } from "./types";

/** Meta allows free-form messages only within 24 hours of the customer's last message. */
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

const COPY = {
  reminder: { en: "Reminder: {{participant}} has {{program}} at {{tenant}} on {{when}}. Reply here if they cannot make it.", ar: "تذكير: لدى {{participant}} حصة {{program}} في {{tenant}} في {{when}}. راسلنا هنا إذا تعذر الحضور." },
  promoted: { en: "Good news: a place opened up. {{participant}} is now booked for {{program}} on {{when}}. Reply here if they can no longer make it.", ar: "خبر سار: توفر مكان. تم حجز {{participant}} في حصة {{program}} في {{when}}. راسلنا هنا إذا تعذر الحضور." },
  promotedShort: { en: "a place opened up and {{participant}} is now booked. Reply here if they cannot make it.", ar: "توفر مكان وتم حجز {{participant}}. راسلنا هنا إذا تعذر الحضور." },
  cancelled: { en: "{{program}} on {{when}} is cancelled, so {{participant}}'s place is released.", ar: "أُلغيت حصة {{program}} في {{when}}، وتم إلغاء حجز {{participant}}." },
  cancelledShort: { en: "this session is cancelled and {{participant}}'s place is released.", ar: "أُلغيت هذه الحصة وتم إلغاء حجز {{participant}}." },
  reason: { en: "Reason: {{note}}", ar: "السبب: {{note}}" },
} as const;

/**
 * Tells parents about their class places: a reminder before a session, a place that opened up
 * from the waiting list, a session the academy called off. Plain text inside WhatsApp's 24 hour
 * window, an approved template outside it; with no approved template the message is logged and
 * skipped, never an error.
 */
@Injectable()
export class ClassNotifier implements OnModuleInit {
  private readonly logger = new Logger(ClassNotifier.name);

  constructor(
    @Inject(TOKENS.EventBus) private readonly bus: EventBus,
    @Inject(TOKENS.ClassRepository) private readonly repo: ClassRepository,
    @Inject(TOKENS.CatalogRepository) private readonly catalog: CatalogRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.MessageSender) private readonly sender: MessageSender,
    @Inject(TemplateService) private readonly templates: TemplateService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe(CLASS_REMINDER_EVENT, (event) => this.onEvent(event));
    this.bus.subscribe(CLASS_PROMOTED_EVENT, (event) => this.onEvent(event));
    this.bus.subscribe(CLASS_CANCELLED_EVENT, (event) => this.onEvent(event));
  }

  async onEvent(event: DomainEvent, now = new Date()): Promise<void> {
    const payload = event.payload as { startAt?: string; note?: string };
    const booking = await this.repo.getBooking(event.tenantId, event.subject.id);
    if (!booking) return;
    if (event.type === CLASS_REMINDER_EVENT) {
      // Re-read at delivery: a cancelled place, a session called off or one already under way gets no reminder.
      if (booking.status !== "booked" || payload.startAt !== booking.startAt || new Date(booking.startAt) <= now) return;
      if ((await this.repo.listExceptions(event.tenantId, booking.date, booking.date)).some((e) => e.scheduleId === booking.scheduleId)) return;
    } else if (event.type === CLASS_PROMOTED_EVENT) {
      if (booking.status !== "booked") return;
    }
    const [participant, schedule, customer] = await Promise.all([this.repo.getParticipant(event.tenantId, booking.participantId), this.repo.getSchedule(event.tenantId, booking.scheduleId), this.conversations.findCustomerById(booking.customerId)]);
    // Walk-in and web identities have no WhatsApp number to write to.
    if (!customer || !/^\d{8,15}$/.test(customer.waId)) return;
    const conversation = booking.conversationId ? await this.conversations.findConversationById(booking.conversationId) : null;
    const ctx = (conversation ? await this.tenants.findContextByChannelId(conversation.channelId) : null) ?? (await this.tenants.findContextById(event.tenantId));
    if (!ctx) {
      this.logger.warn(`class place ${booking.id}: tenant ${event.tenantId} has no active channel; message skipped`);
      return;
    }
    const language = customer.language ?? ctx.tenant.defaultLanguage;
    const program = schedule ? await this.catalog.getOffering(event.tenantId, schedule.offeringId) : null;
    const vars = {
      participant: participant?.name ?? customer.name ?? "",
      program: program ? (program.name[language] ?? program.name[ctx.tenant.defaultLanguage] ?? Object.values(program.name)[0] ?? "") : "",
      tenant: ctx.tenant.name,
      when: formatWhen(new Date(booking.startAt), ctx.tenant.timezone || "Asia/Dubai", language),
    };
    const lastInbound = conversation?.lastInboundAt ?? (await this.conversations.lastInboundAtByWaId(event.tenantId, [customer.waId])).get(customer.waId);
    const inWindow = !!lastInbound && now.getTime() - lastInbound.getTime() <= SERVICE_WINDOW_MS;

    const built = await this.build(event.type, booking, vars, payload.note, language, inWindow, ctx.tenant.defaultLanguage);
    if (!built) {
      this.logger.warn(`class place ${booking.id}: ${customer.waId} is outside the 24h window and no approved template exists; "${event.type}" not sent`);
      return;
    }
    // Throws on failure so the relay retries with backoff.
    const { providerMessageId } = await this.sender.send({ phoneNumberId: ctx.channel.phoneNumberId, accessToken: ctx.channel.accessToken, to: customer.waId }, built.message);
    if (conversation) await this.conversations.recordMessage({ tenantId: event.tenantId, conversationId: conversation.id, direction: "out", providerMessageId, kind: built.kind, payload: built.message, createdAt: now });
    this.logger.log(`class place ${booking.id}: told ${customer.waId} (${event.type}, ${built.kind})`);
  }

  private async build(type: string, booking: ClassBooking, vars: Record<string, string>, note: string | undefined, language: string, inWindow: boolean, fallback: string): Promise<{ message: OutboundMessage; kind: string } | null> {
    const reason = note ? ` ${t(COPY.reason, language, { note })}` : "";
    if (inWindow) {
      const body = type === CLASS_REMINDER_EVENT ? t(COPY.reminder, language, vars) : type === CLASS_PROMOTED_EVENT ? t(COPY.promoted, language, vars) : `${t(COPY.cancelled, language, vars)}${reason}`;
      return { message: text(body), kind: "text" };
    }
    if (type === CLASS_REMINDER_EVENT) {
      const tpl = await this.templates.approved(booking.tenantId, BOOKING_REMINDER_PURPOSE, language, [fallback, "en"]);
      return tpl ? { message: this.templates.render(tpl, { tenant: vars.tenant!, when: vars.when! }), kind: `template.${tpl.name}` } : null;
    }
    const tpl = await this.templates.approved(booking.tenantId, CLASS_UPDATE_PURPOSE, language, [fallback, "en"]);
    if (!tpl) return null;
    const message = type === CLASS_PROMOTED_EVENT ? t(COPY.promotedShort, language, vars) : `${t(COPY.cancelledShort, language, vars)}${reason}`;
    return { message: this.templates.render(tpl, { tenant: vars.tenant!, className: vars.program!, when: vars.when!, message }), kind: `template.${tpl.name}` };
  }
}

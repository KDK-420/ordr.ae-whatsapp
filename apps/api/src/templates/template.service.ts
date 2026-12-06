import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { type OutboundMessage, template as templateMessage } from "@ordr/whatsapp";
import { normalizeStatus } from "../adapters/templates";
import type { BlueprintRegistry, MessageTemplateRecord, TemplateApi, TemplateRepository, TenantRepository } from "../ports";
import { TOKENS } from "../tokens";

export const ORDER_STATUS_PURPOSE = "order_status";
export const BOOKING_REMINDER_PURPOSE = "booking_reminder";
export const HANDOFF_ALERT_PURPOSE = "handoff_alert";
/** A change to a class place the customer did not ask for: moved up from the waiting list, or the session was called off. */
export const CLASS_UPDATE_PURPOSE = "class_update";

/** The day's sales, sent to the owner once a day when they turn it on. */
export const DAILY_SUMMARY_PURPOSE = "daily_summary";

/** An invitation to work an event, sent to a team member outside the 24 hour window. */
export const STAFF_INVITE_PURPOSE = "staff_invite";
/** Anything else about an event for the team or the office: a reminder, a change, a place nobody could fill. */
export const STAFF_UPDATE_PURPOSE = "staff_update";

/**
 * Templates tenants need. Bodies use Meta's positional placeholders. One with a `module` is only
 * for verticals that have that dashboard module, so a restaurant never submits class messages.
 */
export const DEFAULT_TEMPLATES: Array<{ purpose: string; name: string; category: string; parameters: string[]; bodies: Record<string, string>; examples: string[]; module?: string }> = [
  {
    purpose: ORDER_STATUS_PURPOSE,
    name: "ordr_order_status",
    category: "UTILITY",
    parameters: ["orderNumber", "status", "total"],
    bodies: {
      en: "Order #{{1}} is {{2}}. Total {{3}}. Reply here if you have any question.",
      ar: "الطلب رقم {{1}} حالته: {{2}}. الإجمالي {{3}}. راسلنا هنا إذا كان لديك أي سؤال.",
    } as Record<string, string>,
    examples: ["42", "confirmed", "AED 34.00"],
  },
  {
    purpose: BOOKING_REMINDER_PURPOSE,
    name: "ordr_booking_reminder",
    category: "UTILITY",
    parameters: ["tenant", "when"],
    bodies: {
      en: "Reminder: your booking at {{1}} is on {{2}}. Reply here if you need to change it.",
      ar: "تذكير: حجزك في {{1}} في {{2}}. راسلنا هنا إذا أردت تغييره.",
    } as Record<string, string>,
    examples: ["Demo Salon", "Tue 20 Oct, 11:00"],
  },
  {
    purpose: HANDOFF_ALERT_PURPOSE,
    name: "ordr_handoff_alert",
    category: "UTILITY",
    parameters: ["customer", "preview", "url"],
    bodies: {
      en: "{{1}} needs a person: \"{{2}}\". Reply in the inbox: {{3}}",
      ar: "{{1}} يحتاج إلى شخص: \"{{2}}\". الرد من صندوق الوارد: {{3}}",
    } as Record<string, string>,
    examples: ["Sara (+971500000000)", "I want to speak to someone", "https://app.ordr.ae/inbox"],
  },
  {
    purpose: CLASS_UPDATE_PURPOSE,
    module: "classes",
    name: "ordr_class_update",
    category: "UTILITY",
    parameters: ["tenant", "className", "when", "message"],
    bodies: {
      en: "Update from {{1}} about {{2}} on {{3}}: {{4}}",
      ar: "تحديث من {{1}} بخصوص {{2}} في {{3}}: {{4}}",
    } as Record<string, string>,
    examples: ["Demo Academy", "Kids Foil Beginners", "Mon 7 Dec, 17:00", "this session is cancelled and Adam's place is released."],
  },
  {
    purpose: DAILY_SUMMARY_PURPOSE,
    name: "ordr_daily_summary",
    category: "UTILITY",
    parameters: ["tenant", "date", "sales", "count", "collected", "unpaid"],
    bodies: {
      en: "Here is the daily summary for {{1}} on {{2}}. Total sales were {{3}} from {{4}} sales. Money collected was {{5}} and the amount still unpaid is {{6}}. Open the Reports page in your dashboard for the full details.",
      ar: "هذا هو الملخص اليومي لـ {{1}} بتاريخ {{2}}. إجمالي المبيعات {{3}} من {{4}} عملية بيع. المبلغ المحصّل {{5}} والمبلغ غير المدفوع حتى الآن {{6}}. افتح صفحة التقارير في لوحة التحكم لعرض التفاصيل الكاملة.",
    } as Record<string, string>,
    examples: ["Demo Salon", "Mon 7 Dec", "AED 1,250.00", "14", "AED 980.00", "AED 270.00"],
  },
  {
    purpose: STAFF_INVITE_PURPOSE,
    module: "staffing",
    name: "ordr_staff_invite",
    category: "UTILITY",
    parameters: ["tenant", "number", "when", "place", "times", "role"],
    bodies: {
      en: "New assignment from {{1}}: event {{2}} on {{3}} at {{4}}. {{5}}. Your role: {{6}}. Reply YES {{2}} to accept or NO {{2}} to decline.",
      ar: "مهمة جديدة من {{1}}: المناسبة {{2}} يوم {{3}} في {{4}}. {{5}}. دورك: {{6}}. أرسل نعم {{2}} للقبول أو لا {{2}} للاعتذار.",
    } as Record<string, string>,
    examples: ["Demo Events", "42", "Sun 20 Dec", "Marina Hall, Dubai", "Report 17:00 · Service 18:00 to 23:00", "Barista"],
  },
  {
    purpose: STAFF_UPDATE_PURPOSE,
    module: "staffing",
    name: "ordr_staff_update",
    category: "UTILITY",
    parameters: ["tenant", "number", "when", "message"],
    bodies: {
      en: "Update from {{1}} about event {{2}} on {{3}}: {{4}} Reply here if you have a question.",
      ar: "تحديث من {{1}} بخصوص المناسبة {{2}} يوم {{3}}: {{4}} راسلنا هنا إذا كان لديك أي سؤال.",
    } as Record<string, string>,
    examples: ["Demo Events", "42", "Sun 20 Dec", "The event has been cancelled. You are no longer needed for it."],
  },
];

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateError";
  }
}

@Injectable()
export class TemplateService {
  private readonly logger = new Logger(TemplateService.name);

  constructor(
    @Inject(TOKENS.TemplateRepository) private readonly templates: TemplateRepository,
    @Inject(TOKENS.TemplateApi) private readonly api: TemplateApi,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Optional() @Inject(TOKENS.BlueprintRegistry) private readonly blueprints?: BlueprintRegistry,
  ) {}

  /** The default templates that apply to this tenant's kind of business. */
  async defaultsFor(tenantId: string): Promise<typeof DEFAULT_TEMPLATES> {
    const tenant = await this.tenants.findById(tenantId);
    const modules = (tenant && this.blueprints?.get(tenant.blueprintId)?.dashboardModules) || [];
    return DEFAULT_TEMPLATES.filter((d) => !d.module || modules.includes(d.module));
  }

  list(tenantId: string): Promise<MessageTemplateRecord[]> {
    return this.templates.list(tenantId);
  }

  /** Registers the default templates with Meta for every language the tenant's blueprint speaks. */
  async submitDefaults(tenantId: string, languages: string[]): Promise<MessageTemplateRecord[]> {
    const ctx = await this.tenants.findContextById(tenantId);
    if (!ctx) throw new TemplateError("tenant has no active WhatsApp channel");
    const out: MessageTemplateRecord[] = [];
    for (const def of await this.defaultsFor(tenantId)) {
      for (const language of languages) {
        const body = def.bodies[language];
        if (!body) continue;
        const record = await this.templates.upsert({ tenantId, name: def.name, language, category: def.category, purpose: def.purpose, body, parameters: def.parameters });
        if (record.status === "approved" || record.status === "pending") {
          out.push(record);
          continue;
        }
        try {
          const remote = await this.api.createTemplate(ctx.channel.wabaId, ctx.channel.accessToken, { name: def.name, language, category: def.category, body, examples: def.examples });
          await this.templates.setStatus(record.id, normalizeStatus(remote.status), { metaId: remote.id });
          this.logger.log(`template ${def.name}/${language} submitted for tenant ${tenantId}: ${remote.status}`);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await this.templates.setStatus(record.id, "rejected", { rejectedReason: message });
          this.logger.warn(`template ${def.name}/${language} submission failed for tenant ${tenantId}: ${message}`);
        }
        out.push(...(await this.templates.list(tenantId)).filter((t) => t.id === record.id));
      }
    }
    return out;
  }

  /** Pulls the current review status of every known template from Meta. */
  async sync(tenantId: string): Promise<MessageTemplateRecord[]> {
    const ctx = await this.tenants.findContextById(tenantId);
    if (!ctx) throw new TemplateError("tenant has no active WhatsApp channel");
    const [local, remote] = await Promise.all([this.templates.list(tenantId), this.api.listTemplates(ctx.channel.wabaId, ctx.channel.accessToken)]);
    for (const t of local) {
      const match = remote.find((r) => r.name === t.name && r.language === t.language);
      if (!match) continue;
      const status = normalizeStatus(match.status);
      if (status !== t.status || (match.id && match.id !== t.metaId)) {
        await this.templates.setStatus(t.id, status, { metaId: match.id, rejectedReason: match.rejectedReason });
      }
    }
    return this.templates.list(tenantId);
  }

  /** An approved template for the purpose in the language, else in any of the fallbacks, else null. */
  async approved(tenantId: string, purpose: string, language: string, fallbacks: string[] = []): Promise<MessageTemplateRecord | null> {
    for (const lang of [language, ...fallbacks]) {
      const t = await this.templates.findApproved(tenantId, purpose, lang);
      if (t) return t;
    }
    return null;
  }

  /** Fills a template's positional parameters, in the order its `parameters` list names them. */
  render(t: MessageTemplateRecord, values: Record<string, string | number>): OutboundMessage {
    const parameters = t.parameters.map((key) => ({ type: "text", text: String(values[key] ?? "") }));
    return templateMessage(t.name, t.language, parameters.length ? [{ type: "body", parameters }] : undefined);
  }
}

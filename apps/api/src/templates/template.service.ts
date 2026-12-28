import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { type OutboundMessage, template as templateMessage } from "@ordr/whatsapp";
import { normalizeStatus } from "../adapters/templates";
import type { BlueprintRegistry, MessageTemplateRecord, NumberSetupApi, RemoteTemplate, TemplateApi, TemplateRepository, TenantRepository } from "../ports";
import { sampleFlyer } from "../promo/sample-flyer";
import { promoSettings, WEEKLY_OFFERS_PURPOSE } from "../promo/types";
import { TOKENS } from "../tokens";
import { accountActive } from "../operators/types";

export const ORDER_STATUS_PURPOSE = "order_status";
export const BOOKING_REMINDER_PURPOSE = "booking_reminder";
export const HANDOFF_ALERT_PURPOSE = "handoff_alert";
/** The team hears of a new WhatsApp chat: a first message, or the first in a day. */
export const NEW_CHAT_ALERT_PURPOSE = "new_chat_alert";
/** The team hears of a new order from the online shop or the WhatsApp assistant. */
export const NEW_ORDER_ALERT_PURPOSE = "new_order_alert";
/** A change to a class place the customer did not ask for: moved up from the waiting list, or the session was called off. */
export const CLASS_UPDATE_PURPOSE = "class_update";

/** The day's sales, sent to the owner once a day when they turn it on. */
export const DAILY_SUMMARY_PURPOSE = "daily_summary";

/** An invitation to work an event, sent to a team member outside the 24 hour window. */
export const STAFF_INVITE_PURPOSE = "staff_invite";
/** Anything else about an event for the team or the office: a reminder, a change, a place nobody could fill. */
export const STAFF_UPDATE_PURPOSE = "staff_update";
export const STAFF_DAILY_PURPOSE = "staff_daily";

/** While Meta is reviewing, look again this often. */
const REVIEW_CHECK_MS = 5 * 60_000;
/** After Meta refused a submission (a token without the permission, say), try again this often. */
const RETRY_MS = 60 * 60_000;

/**
 * Templates tenants need. Bodies use Meta's positional placeholders, and never start or end with
 * one: Meta refuses such a body with a bare "Invalid parameter". One with a `module` is only
 * for verticals that have that dashboard module, so a restaurant never submits class messages.
 * `buttons` are answer buttons under the message, per language; a tap is read instead of typed words.
 */
export const DEFAULT_TEMPLATES: Array<{ purpose: string; name: string; category: string; parameters: string[]; bodies: Record<string, string>; examples: string[]; module?: string; buttons?: Record<string, string[]>; header?: "image" }> = [
  // The offers flyer: a picture on top, and a button to stop. Only shops with the add-on submit it ("promo").
  {
    purpose: WEEKLY_OFFERS_PURPOSE,
    module: "promo",
    name: "ordr_weekly_offers",
    category: "MARKETING",
    header: "image",
    parameters: ["tenant", "headline"],
    bodies: {
      en: "This week's offers from {{1}}: {{2}}. Reply to this message to order. To stop receiving offers, tap the button below.",
      ar: "عروض هذا الأسبوع من {{1}}: {{2}}. للطلب اكتب لنا رداً على هذه الرسالة. ولإيقاف استلام العروض اضغط الزر في الأسفل.",
    } as Record<string, string>,
    examples: ["Demo Supermarket", "Fresh fruit and vegetables at special prices until Sunday"],
    buttons: { en: ["Stop offers"], ar: ["إيقاف العروض"] },
  },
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
      en: "A chat is waiting for the team. {{1}} needs a person: \"{{2}}\". Open {{3}} to reply.",
      ar: "محادثة بانتظار الفريق. {{1}} يحتاج إلى شخص: \"{{2}}\". افتح {{3}} للرد.",
    } as Record<string, string>,
    examples: ["Sara (+971500000000)", "I want to speak to someone", "https://app.ordr.ae/inbox"],
  },
  {
    purpose: NEW_CHAT_ALERT_PURPOSE,
    name: "ordr_new_chat_alert",
    category: "UTILITY",
    parameters: ["customer", "preview", "url"],
    bodies: {
      en: "New WhatsApp chat. {{1}} wrote: \"{{2}}\". Open {{3}} to see the chat.",
      ar: "محادثة واتساب جديدة. {{1}} كتب: \"{{2}}\". افتح {{3}} لعرض المحادثة.",
    } as Record<string, string>,
    examples: ["Sara (+971500000000)", "Do you have mangoes today?", "https://app.ordr.ae/inbox"],
  },
  {
    purpose: NEW_ORDER_ALERT_PURPOSE,
    name: "ordr_new_order_alert",
    category: "UTILITY",
    parameters: ["number", "customer", "items", "total", "fulfilment", "url"],
    bodies: {
      // Meta refuses a body with too few words for its six values ("Params Words Ratio Exceeds Limit"), so it is written out in full.
      en: "A new order has just come in for the shop. Order number {{1}} was placed by {{2}} with these items: {{3}}. The order total is {{4}}. How it reaches the customer and how it is paid: {{5}}. Please open {{6}} to see the full order and get it ready.",
      ar: "وصل طلب جديد إلى المحل الآن. تم تقديم الطلب رقم {{1}} من العميل {{2}} ويحتوي على المنتجات التالية: {{3}}. إجمالي قيمة الطلب هو {{4}}. طريقة الاستلام أو التوصيل وطريقة الدفع: {{5}}. يرجى فتح {{6}} لعرض تفاصيل الطلب كاملة والبدء في تجهيزه.",
    } as Record<string, string>,
    examples: ["42", "Sara (+971500000000)", "2 × Banana 1 kg, 1 × Mango box", "AED 104.00", "Delivery to Villa 12, Al Shahama, cash on delivery", "https://app.ordr.ae/orders"],
  },
  {
    purpose: CLASS_UPDATE_PURPOSE,
    module: "classes",
    name: "ordr_class_update",
    category: "UTILITY",
    parameters: ["tenant", "className", "when", "message"],
    bodies: {
      en: "Update from {{1}} about {{2}} on {{3}}: {{4}} Reply here if you have a question.",
      ar: "تحديث من {{1}} بخصوص {{2}} في {{3}}: {{4}} راسلنا هنا إذا كان لديك أي سؤال.",
    } as Record<string, string>,
    examples: ["Demo Academy", "Kids Foil Beginners", "Mon 7 Dec, 17:00", "this session is cancelled and Adam's place is released."],
  },
  {
    purpose: DAILY_SUMMARY_PURPOSE,
    name: "ordr_daily_summary",
    category: "UTILITY",
    parameters: ["tenant", "date", "sales", "count", "collected", "unpaid"],
    bodies: {
      en: "Here is the daily summary for {{1}} on {{2}}. Total sales were {{3}} from {{4}} sales. Money collected was {{5}} and the amount still unpaid is {{6}}. Open the Financials page in your dashboard for the full details.",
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
      en: "New assignment from {{1}}: event {{2}} on {{3}} at {{4}}. {{5}}. Your role: {{6}}. Tap Yes or No below to answer.",
      ar: "مهمة جديدة من {{1}}: المناسبة {{2}} يوم {{3}} في {{4}}. {{5}}. دورك: {{6}}. اضغط نعم أو لا في الأسفل للرد.",
    } as Record<string, string>,
    examples: ["Demo Events", "42", "Sun 20 Dec", "Marina Hall, Dubai", "Report 17:00 · Service 18:00 to 23:00", "Barista"],
    buttons: { en: ["Yes, accept", "No, decline"], ar: ["نعم، أقبل", "لا، أعتذر"] },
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
  {
    purpose: STAFF_DAILY_PURPOSE,
    module: "staffing",
    name: "ordr_staff_daily",
    category: "UTILITY",
    parameters: ["name", "tenant", "events"],
    bodies: {
      en: "Good morning {{1}}. Your events today with {{2}}: {{3}} Open your roster on the dashboard for the whole team.",
      ar: "صباح الخير {{1}}. مناسباتك اليوم مع {{2}}: {{3}} افتح جدولك في لوحة التحكم لمعرفة الفريق كاملاً.",
    } as Record<string, string>,
    examples: ["Khalid", "Demo Events", "#42 100 cups, Report 17:00 · Service 18:00 to 23:00, Marina Mall, Dubai (Barista)"],
  },
  // Sales Desk: messages to the company's own sales team, never to its customers.
  {
    purpose: "sales_approval",
    module: "sales",
    name: "ordr_sales_approval",
    category: "UTILITY",
    parameters: ["number", "customer", "requester", "total", "reason"],
    bodies: {
      en: "Quotation {{1}} for {{2}} from {{3}} needs your approval. Total {{4}}. Reason: {{5}}. Tap Approve or Reject below, or reply here to ask for a change.",
      ar: "عرض السعر {{1}} للعميل {{2}} من {{3}} بانتظار موافقتك. الإجمالي {{4}}. السبب: {{5}}. اضغط موافقة أو رفض في الأسفل، أو اكتب هنا لطلب تعديل.",
    } as Record<string, string>,
    examples: ["QT-0042", "Al Noor Contracting LLC", "Arun Nair", "AED 68,040.00", "discount 8% is above the 5% limit"],
    buttons: { en: ["Approve", "Reject"], ar: ["موافقة", "رفض"] },
  },
  {
    purpose: "sales_update",
    module: "sales",
    name: "ordr_sales_update",
    category: "UTILITY",
    parameters: ["tenant", "subject", "message"],
    bodies: {
      en: "Sales desk update from {{1}} about {{2}}: {{3}} Reply here to continue.",
      ar: "تحديث من مكتب المبيعات في {{1}} بخصوص {{2}}: {{3}} اكتب هنا للمتابعة.",
    } as Record<string, string>,
    examples: ["Demo Building Materials", "quotation QT-0042", "Approved by Faisal Rahman. You can send it to the customer now."],
  },
  {
    purpose: "sales_daily",
    module: "sales",
    name: "ordr_sales_daily",
    category: "UTILITY",
    parameters: ["name", "tenant", "summary"],
    bodies: {
      en: "Good day {{1}}. Your sales desk list from {{2}}: {{3}} Reply here to see the details.",
      ar: "مرحباً {{1}}. قائمتك من مكتب المبيعات في {{2}}: {{3}} اكتب هنا لعرض التفاصيل.",
    } as Record<string, string>,
    examples: ["Arun", "Demo Building Materials", "3 follow-ups due today, 1 overdue, 2 quotations waiting for an answer."],
  },
];

/** The answer buttons under a template, in order; none for most. They are part of what Meta reviews. */
export const templateButtons = (name: string, language: string): string[] => DEFAULT_TEMPLATES.find((d) => d.name === name)?.buttons?.[language] ?? [];

/** A template with its answer buttons, for the screens that show it. */
export const withButtons = <T extends { name: string; language: string }>(t: T): T & { buttons: string[] } => ({ ...t, buttons: templateButtons(t.name, t.language) });

export class TemplateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TemplateError";
  }
}

@Injectable()
export class TemplateService {
  private readonly logger = new Logger(TemplateService.name);
  /** When each tenant's templates were last sent to or checked with Meta by the housekeeping. */
  private readonly triedAt = new Map<string, number>();

  constructor(
    @Inject(TOKENS.TemplateRepository) private readonly templates: TemplateRepository,
    @Inject(TOKENS.TemplateApi) private readonly api: TemplateApi,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Optional() @Inject(TOKENS.BlueprintRegistry) private readonly blueprints?: BlueprintRegistry,
    /** Uploads the example picture a template with a picture header is reviewed with. */
    @Optional() @Inject(TOKENS.NumberSetupApi) private readonly uploads?: NumberSetupApi,
  ) {}

  /** The default templates that apply to this tenant's kind of business, and to the add-ons it has. */
  async defaultsFor(tenantId: string): Promise<typeof DEFAULT_TEMPLATES> {
    const tenant = await this.tenants.findById(tenantId);
    const modules = [...((tenant && this.blueprints?.get(tenant.blueprintId)?.dashboardModules) || [])];
    if (tenant && promoSettings(tenant.settings).monthlyLimit > 0) modules.push("promo");
    return DEFAULT_TEMPLATES.filter((d) => !d.module || modules.includes(d.module));
  }

  list(tenantId: string): Promise<MessageTemplateRecord[]> {
    return this.templates.list(tenantId);
  }

  /** The languages the tenant's kind of business speaks. */
  async languagesFor(tenantId: string): Promise<string[]> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) return [];
    return this.blueprints?.get(tenant.blueprintId)?.languages ?? [tenant.defaultLanguage];
  }

  /**
   * Registers the default templates with Meta in each language. Numbers of one WhatsApp Business
   * Account share its templates, so one Meta already has (sent in for another business, or by
   * hand) is not sent again: its review status is taken as it stands.
   */
  async submitDefaults(tenantId: string, languages: string[]): Promise<MessageTemplateRecord[]> {
    const ctx = await this.tenants.findContextById(tenantId);
    if (!ctx) throw new TemplateError("tenant has no active WhatsApp channel");
    let remote: RemoteTemplate[] = [];
    try {
      remote = await this.api.listTemplates(ctx.channel.wabaId, ctx.channel.accessToken);
    } catch (err) {
      this.logger.warn(`could not read the templates Meta has for tenant ${tenantId}: ${err instanceof Error ? err.message : String(err)}`);
    }
    const ids: string[] = [];
    for (const def of await this.defaultsFor(tenantId)) {
      for (const language of languages) {
        const body = def.bodies[language];
        if (!body) continue;
        const record = await this.templates.upsert({ tenantId, name: def.name, language, category: def.category, purpose: def.purpose, body, parameters: def.parameters });
        ids.push(record.id);
        const known = remote.find((r) => r.name === def.name && r.language === language);
        if (known) {
          const status = normalizeStatus(known.status);
          if (status !== record.status || (known.id && known.id !== record.metaId) || known.rejectedReason !== record.rejectedReason) await this.templates.setStatus(record.id, status, { metaId: known.id, rejectedReason: known.rejectedReason });
          continue;
        }
        if (record.status === "approved" || record.status === "pending") continue;
        try {
          // A picture header is reviewed with an example picture, uploaded to Meta first.
          let headerImageHandle: string | undefined;
          if (def.header === "image") {
            if (!this.uploads) throw new Error("no way to upload the example picture");
            headerImageHandle = await this.uploads.uploadProfilePicture(await this.uploads.appId(ctx.channel.accessToken), ctx.channel.accessToken, sampleFlyer());
          }
          const created = await this.api.createTemplate(ctx.channel.wabaId, ctx.channel.accessToken, { name: def.name, language, category: def.category, body, examples: def.examples, buttons: def.buttons?.[language], headerImageHandle });
          await this.templates.setStatus(record.id, normalizeStatus(created.status), { metaId: created.id });
          this.logger.log(`template ${def.name}/${language} submitted for tenant ${tenantId}: ${created.status}`);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          await this.templates.setStatus(record.id, "rejected", { rejectedReason: message });
          this.logger.warn(`template ${def.name}/${language} submission failed for tenant ${tenantId}: ${message}`);
        }
      }
    }
    const byId = new Map((await this.templates.list(tenantId)).map((t) => [t.id, t]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  /**
   * Sends Meta every default template it does not have yet and reads back where each one stands.
   * Never throws: a business without a number, or a refusal by Meta, comes back as `error` or on
   * the template itself.
   */
  async ensure(tenantId: string): Promise<{ templates: MessageTemplateRecord[]; error?: string }> {
    try {
      await this.submitDefaults(tenantId, await this.languagesFor(tenantId));
      return { templates: await this.templates.list(tenantId) };
    } catch (err) {
      const error = err instanceof TemplateError ? "no WhatsApp number is connected yet" : err instanceof Error ? err.message : String(err);
      if (!(err instanceof TemplateError)) this.logger.warn(`templates for tenant ${tenantId} could not be sent to Meta: ${error}`);
      return { templates: await this.templates.list(tenantId).catch(() => []), error };
    }
  }

  /**
   * Housekeeping, so nobody has to press a button: a business with a number gets its templates
   * sent to Meta, and one waiting for review learns the outcome. Returns how many were looked at.
   */
  async tick(now = new Date()): Promise<number> {
    let looked = 0;
    for (const { tenant } of await this.tenants.list()) {
      if (!accountActive(tenant.settings)) continue;
      // Asked per tenant: the list gives a tenant's oldest channel, which is often the website chat and not its WhatsApp number.
      if (!(await this.tenants.findContextById(tenant.id))) continue;
      const every = await this.dueEvery(tenant.id);
      if (every === null || now.getTime() - (this.triedAt.get(tenant.id) ?? 0) < every) continue;
      this.triedAt.set(tenant.id, now.getTime());
      await this.ensure(tenant.id);
      looked++;
    }
    return looked;
  }

  /** How often the housekeeping should look at this tenant's templates; null when all of them are settled. */
  private async dueEvery(tenantId: string): Promise<number | null> {
    const languages = await this.languagesFor(tenantId);
    const status = new Map((await this.templates.list(tenantId)).map((t) => [`${t.name}/${t.language}`, t.status]));
    const wanted = (await this.defaultsFor(tenantId)).flatMap((d) => languages.filter((l) => d.bodies[l]).map((l) => status.get(`${d.name}/${l}`) ?? "draft"));
    if (wanted.includes("pending")) return REVIEW_CHECK_MS;
    if (wanted.includes("draft") || wanted.includes("rejected")) return RETRY_MS;
    return null;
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
      if (status !== t.status || (match.id && match.id !== t.metaId) || match.rejectedReason !== t.rejectedReason) {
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

  /**
   * Fills a template's positional parameters, in the order its `parameters` list names them.
   * `replies` are what the answer buttons send back when tapped, in the order of the buttons.
   */
  render(t: MessageTemplateRecord, values: Record<string, string | number>, replies: string[] = [], headerImageUrl?: string): OutboundMessage {
    const parameters = t.parameters.map((key) => ({ type: "text", text: String(values[key] ?? "") }));
    const components: Array<Record<string, unknown>> = [];
    if (headerImageUrl) components.push({ type: "header", parameters: [{ type: "image", image: { link: headerImageUrl } }] });
    if (parameters.length) components.push({ type: "body", parameters });
    templateButtons(t.name, t.language).forEach((label, index) => components.push({ type: "button", sub_type: "quick_reply", index: String(index), parameters: [{ type: "payload", payload: replies[index] ?? label }] }));
    return templateMessage(t.name, t.language, components.length ? components : undefined);
  }
}

import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Tenant } from "@ordr/domain";
import { buttons, document, type MessageSender, type OutboundMessage, text } from "@ordr/whatsapp";
import type { AppConfig } from "../config";
import type { ConversationRepository, TenantRepository } from "../ports";
import { isDemoWaId } from "../simulator/demo-number";
import { TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import { signedFilePath } from "./files";
import { phoneDigits } from "./types";

const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Anything about the desk for a team member outside the 24 hour window: a reminder, a decision. */
export const SALES_UPDATE_PURPOSE = "sales_update";
/** A quotation waiting for a manager, with Approve and Reject buttons. */
export const SALES_APPROVAL_PURPOSE = "sales_approval";
/** The morning list of follow-ups, and the manager's summary of the day. */
export const SALES_DAILY_PURPOSE = "sales_daily";

export interface SalesNotice {
  body: string;
  /** Up to three answer buttons, shown inside the 24 hour window. */
  buttons?: Array<{ id: string; title: string }>;
  /** What to send when the person has not written in the last 24 hours. */
  template: { purpose: string; values: Record<string, string | number> };
  /** A stored file to send right after the words (inside the window only). */
  file?: { id: string; filename: string; caption?: string };
}

/**
 * WhatsApp messages from the desk to its own team: an approval request to a manager, the answer
 * to the agent, the morning list. Free text inside the 24 hour window, the approved template
 * outside it. Never throws; the caller is told whether the message went out.
 */
@Injectable()
export class SalesNotifier {
  private readonly logger = new Logger(SalesNotifier.name);
  now: () => Date = () => new Date();

  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.MessageSender) private readonly sender: MessageSender,
    @Inject(TemplateService) private readonly templates: TemplateService,
  ) {}

  private secret(): string {
    return this.config.AUTH_SECRET ?? this.config.META_APP_SECRET;
  }

  /** A web address for a private file that works for a few minutes: long enough for WhatsApp to fetch it. */
  fileUrl(tenantId: string, fileId: string): string {
    return `${this.config.PUBLIC_BASE_URL.replace(/\/$/, "")}${signedFilePath(this.secret(), tenantId, fileId, this.now())}`;
  }

  fileDocument(tenantId: string, file: { id: string; filename: string; caption?: string }): OutboundMessage {
    return document({ link: this.fileUrl(tenantId, file.id) }, { filename: file.filename, caption: file.caption });
  }

  async tell(tenant: Tenant, to: { phone: string; name?: string; language?: string }, notice: SalesNotice): Promise<{ ok: boolean; error?: string }> {
    const ctx = await this.tenants.findContextById(tenant.id);
    const phone = phoneDigits(to.phone);
    // An example person has a made-up number: there is nobody to reach, so nothing is missing.
    if (!ctx || ctx.channel.provider === "web") return isDemoWaId(phone) ? { ok: true } : { ok: false, error: "no WhatsApp number is connected yet" };
    const language = to.language ?? tenant.defaultLanguage;
    try {
      const lastInbound = isDemoWaId(phone) ? this.now() : (await this.conversations.lastInboundAtByWaId(tenant.id, [phone])).get(phone);
      const inWindow = !!lastInbound && this.now().getTime() - lastInbound.getTime() <= SERVICE_WINDOW_MS;
      const messages: OutboundMessage[] = [];
      if (inWindow) {
        messages.push(notice.buttons?.length ? buttons(notice.body.slice(0, 1024), notice.buttons.slice(0, 3)) : text(notice.body));
        if (notice.file) messages.push(this.fileDocument(tenant.id, notice.file));
      } else {
        const tpl = await this.templates.approved(tenant.id, notice.template.purpose, language, [tenant.defaultLanguage, "en"]);
        if (!tpl) {
          this.logger.warn(`tenant ${tenant.id}: +${phone} is outside the 24h window and no approved "${notice.template.purpose}" template exists; message not sent`);
          return { ok: false, error: "they have not written to this number in the last 24 hours and the WhatsApp template is not approved yet" };
        }
        messages.push(this.templates.render(tpl, notice.template.values, notice.buttons?.map((b) => b.id)));
      }
      const customer = await this.conversations.upsertCustomer(tenant.id, phone, to.name);
      const conversation = await this.conversations.getOrCreateOpenConversation(tenant.id, customer.id, ctx.channel.id);
      for (const message of messages) {
        const { providerMessageId } = await this.sender.send({ phoneNumberId: ctx.channel.phoneNumberId, accessToken: ctx.channel.accessToken, to: phone }, message);
        await this.conversations
          .recordMessage({ tenantId: tenant.id, conversationId: conversation.id, direction: "out", providerMessageId, kind: message.type === "template" ? `template.${message.template.name}` : message.type === "interactive" ? `interactive.${message.interactive.type}` : message.type, payload: message, createdAt: this.now() })
          .catch((err: unknown) => this.logger.warn(`tenant ${tenant.id}: sent to +${phone} but could not keep it in the thread: ${err instanceof Error ? err.message : String(err)}`));
      }
      return { ok: true };
    } catch (err) {
      const error = err instanceof Error ? err.message : String(err);
      this.logger.error(`tenant ${tenant.id}: message to +${phone} failed: ${error}`);
      return { ok: false, error };
    }
  }
}

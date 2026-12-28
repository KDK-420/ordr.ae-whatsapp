import { Inject, Injectable, Logger } from "@nestjs/common";
import { formatMoney, localDateKey, type Tenant } from "@ordr/domain";
import { type MessageSender, type OutboundMessage, text } from "@ordr/whatsapp";
import type { ConversationRepository, TenantRepository } from "../ports";
import { DAILY_SUMMARY_PURPOSE, TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import { ReportsService } from "./reports.service";
import { accountActive } from "../operators/types";

/** Meta allows free-form messages only within 24 hours of the recipient's last message. */
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
export const MAX_SUMMARY_NUMBERS = 3;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export interface DailySummarySettings {
  enabled: boolean;
  /** Local time of day it is sent, "21:00". */
  time: string;
  /** Owners' WhatsApp numbers, E.164 digits. */
  numbers: string[];
  /** The local date it was last sent for, so it goes out once a day. */
  lastSent?: string;
}

/** `tenant.settings.dailySummary`, cleaned and completed with defaults. */
export function dailySummarySettings(settings: Record<string, unknown>): DailySummarySettings {
  const raw = (settings.dailySummary && typeof settings.dailySummary === "object" ? settings.dailySummary : {}) as Record<string, unknown>;
  const numbers: string[] = [];
  for (const n of Array.isArray(raw.numbers) ? raw.numbers : []) {
    if (typeof n !== "string") continue;
    const digits = n.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 15 && !numbers.includes(digits)) numbers.push(digits);
  }
  return {
    enabled: raw.enabled === true,
    time: typeof raw.time === "string" && TIME.test(raw.time) ? raw.time : "21:00",
    numbers: numbers.slice(0, MAX_SUMMARY_NUMBERS),
    lastSent: typeof raw.lastSent === "string" ? raw.lastSent : undefined,
  };
}

/**
 * Sends the owner the day's numbers on WhatsApp, once a day at the time they chose: sales, money
 * collected and what is still unpaid. Inside the 24-hour window it is a plain message; outside it,
 * Meta only delivers the approved "daily summary" template.
 */
@Injectable()
export class DailySummaryService {
  private readonly logger = new Logger(DailySummaryService.name);

  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.MessageSender) private readonly sender: MessageSender,
    @Inject(TemplateService) private readonly templates: TemplateService,
    @Inject(ReportsService) private readonly reports: ReportsService,
  ) {}

  /** Sends every summary that is due. Resolves to how many businesses were sent theirs. */
  async tick(now = new Date()): Promise<number> {
    let sent = 0;
    for (const { tenant } of await this.tenants.list()) {
      if (!accountActive(tenant.settings)) continue;
      const s = dailySummarySettings(tenant.settings);
      if (!s.enabled || s.numbers.length === 0) continue;
      const tz = tenant.timezone || "Asia/Dubai";
      const today = localDateKey(now, tz);
      const clock = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
      if (s.lastSent === today || clock < s.time) continue;
      // Marked first: a summary that fails is not retried every minute for the rest of the day.
      await this.tenants.updateSettings(tenant.id, { dailySummary: { ...s, lastSent: today } });
      try {
        if (await this.send(tenant, s.numbers, today, now)) sent += 1;
      } catch (err) {
        this.logger.error(`daily summary for ${tenant.slug} failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return sent;
  }

  /** The day's numbers as the owner reads them. */
  async summary(tenant: Tenant, date: string): Promise<{ values: Record<string, string>; body: string }> {
    const t = await this.reports.totals(tenant, date, date);
    const money = (minor: number) => formatMoney(minor, t.currency);
    const day = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`));
    const values = { tenant: tenant.name, date: day, sales: money(t.salesMinor), count: String(t.count), collected: money(t.collectedMinor), unpaid: money(t.unpaidMinor) };
    const lines = [`${tenant.name}, ${day}`, `Sales: ${values.sales} (${t.count} ${t.count === 1 ? "sale" : "sales"})`, `Collected: ${values.collected}`, `Still unpaid: ${values.unpaid}`];
    if (t.refundedMinor) lines.push(`Refunded: ${money(t.refundedMinor)}`);
    if (t.cancelled) lines.push(`Cancelled: ${t.cancelled}`);
    if (t.expensesMinor) lines.push(`Expenses: ${money(t.expensesMinor)}`);
    return { values, body: lines.join("\n") };
  }

  private async send(tenant: Tenant, numbers: string[], date: string, now: Date): Promise<boolean> {
    const ctx = await this.tenants.findContextById(tenant.id);
    if (!ctx) {
      this.logger.warn(`daily summary for ${tenant.slug}: no active WhatsApp number; not sent`);
      return false;
    }
    const { values, body } = await this.summary(tenant, date);
    const lastInbound = await this.conversations.lastInboundAtByWaId(tenant.id, numbers);
    let delivered = false;
    for (const to of numbers) {
      const at = lastInbound.get(to);
      let message: OutboundMessage;
      if (at && now.getTime() - at.getTime() <= SERVICE_WINDOW_MS) message = text(body);
      else {
        const tpl = await this.templates.approved(tenant.id, DAILY_SUMMARY_PURPOSE, tenant.defaultLanguage, ["en"]);
        if (!tpl) {
          this.logger.warn(`daily summary for ${tenant.slug}: ${to} is outside the 24h window and no approved "${DAILY_SUMMARY_PURPOSE}" template exists; not sent`);
          continue;
        }
        message = this.templates.render(tpl, values);
      }
      try {
        await this.sender.send({ phoneNumberId: ctx.channel.phoneNumberId, accessToken: ctx.channel.accessToken, to }, message);
        delivered = true;
      } catch (err) {
        this.logger.error(`daily summary for ${tenant.slug}: sending to ${to} failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return delivered;
  }
}

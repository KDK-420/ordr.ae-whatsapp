import { Inject, Injectable } from "@nestjs/common";
import { localDateKey, type Tenant, zonedToUtc } from "@ordr/domain";
import type { AppConfig } from "../config";
import type { AgentRunRepository, ConversationRepository, MessageLogEntry, ModelUsage, TenantRepository } from "../ports";
import { TOKENS } from "../tokens";
import { webChannelId } from "../webchat/webchat.service";
import { priceOf, tokenCostUsd } from "./prices";

/** A chat is one customer's conversation: it starts with a message from them and lasts this long. */
export const CHAT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** What the platform pays, used to turn tokens and messages into money. */
export interface UsageRates {
  usdToAed: number;
  /** Meta, per free-form WhatsApp message beyond the free monthly allowance of a number. */
  serviceRateAed: number;
  /** Meta, per template message (reminders, class notices). */
  templateRateAed: number;
  /** Free-form messages Meta does not charge for, per number per month. */
  freeServiceMessages: number;
}

export interface TenantUsage {
  tenantId: string;
  name: string;
  slug: string;
  blueprintId: string;
  /** Conversations customers started in the month, by where they wrote. This is what a plan is sold on. */
  chats: { whatsapp: number; web: number; total: number };
  messages: {
    /** Messages from customers, on WhatsApp and on the web chat. */
    inbound: number;
    /** Free-form WhatsApp messages sent (bot and staff), and how many of them are beyond the free allowance. */
    service: number;
    serviceBilled: number;
    /** WhatsApp template messages sent. */
    template: number;
    /** Messages sent on the web chat: no Meta fee. */
    web: number;
  };
  ai: {
    replies: number;
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
    models: string[];
    /** Replies recorded before cache tokens were kept (their cost is understated) and replies on a model with no known price (not costed). */
    repliesWithoutCacheCount: number;
    repliesNotPriced: number;
  };
  /** Dirhams. `perChat` is null when there were no chats. */
  cost: { ai: number; meta: number; total: number; perChat: number | null };
}

export interface UsageReport {
  /** "2026-12". Each business's month runs in its own timezone. */
  month: string;
  rates: UsageRates;
  tenants: TenantUsage[];
  totals: Pick<TenantUsage, "chats" | "cost"> & { replies: number };
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** The month after "2026-12" is "2027-01". */
function nextMonth(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

/**
 * Chats that started in [from, to) from one thread's customer messages (oldest first). A message
 * opens a chat unless one opened less than 24 hours before it. `entries` must reach back one
 * window before `from`, so a chat that began just before the month is not counted again inside it.
 */
export function countChats(times: Date[], from: Date): number {
  let opened: number | undefined;
  let chats = 0;
  for (const at of times) {
    const t = at.getTime();
    if (opened !== undefined && t - opened < CHAT_WINDOW_MS) continue;
    opened = t;
    if (t >= from.getTime()) chats += 1;
  }
  return chats;
}

/**
 * What each business used in a month and what that cost the platform: chats, WhatsApp messages
 * and the assistant's tokens. It is the meter for plans sold by number of chats, and the check
 * that a plan's price covers its cost.
 */
@Injectable()
export class UsageService {
  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.AgentRunRepository) private readonly runs: AgentRunRepository,
    @Inject(TOKENS.Config) private readonly config: AppConfig,
  ) {}

  /** Overridable in tests. */
  now: () => Date = () => new Date();

  get rates(): UsageRates {
    return { usdToAed: this.config.USD_TO_AED, serviceRateAed: this.config.META_SERVICE_RATE_AED, templateRateAed: this.config.META_TEMPLATE_RATE_AED, freeServiceMessages: this.config.META_FREE_SERVICE_MESSAGES };
  }

  static isMonth(value: string): boolean {
    return MONTH.test(value);
  }

  /** Every business for one month ("2026-12"; this month when omitted), busiest first. */
  async report(month?: string): Promise<UsageReport> {
    const m = month ?? localDateKey(this.now(), "Asia/Dubai").slice(0, 7);
    const all = await this.tenants.list();
    const tenants: TenantUsage[] = [];
    for (const { tenant } of all) tenants.push(await this.forTenant(tenant, m));
    tenants.sort((a, b) => b.chats.total - a.chats.total || b.cost.total - a.cost.total || a.name.localeCompare(b.name));
    const sum = (pick: (t: TenantUsage) => number): number => tenants.reduce((n, t) => n + pick(t), 0);
    const chats = { whatsapp: sum((t) => t.chats.whatsapp), web: sum((t) => t.chats.web), total: sum((t) => t.chats.total) };
    const total = round2(sum((t) => t.cost.total));
    return {
      month: m,
      rates: this.rates,
      tenants,
      totals: { chats, replies: sum((t) => t.ai.replies), cost: { ai: round2(sum((t) => t.cost.ai)), meta: round2(sum((t) => t.cost.meta)), total, perChat: chats.total ? round2(total / chats.total) : null } },
    };
  }

  async forTenant(tenant: Tenant, month: string): Promise<TenantUsage> {
    const from = zonedToUtc(`${month}-01`, "00:00", tenant.timezone);
    const to = zonedToUtc(`${nextMonth(month)}-01`, "00:00", tenant.timezone);
    const [log, models, web] = await Promise.all([
      this.conversations.messageLog(tenant.id, new Date(from.getTime() - CHAT_WINDOW_MS), to),
      this.runs.usage(tenant.id, from, to),
      this.tenants.findByPhoneNumberId(webChannelId(tenant.id)),
    ]);
    const webChannel = web?.channel?.id;
    const rates = this.rates;

    const chats = this.chats(log, from, webChannel);
    const inMonth = log.filter((m) => m.at >= from);
    // Meta charges for what it delivered: a message it refused is not counted. The free allowance is per number.
    const sent = inMonth.filter((m) => m.direction === "out" && m.status !== "failed");
    const perNumber = new Map<string, number>();
    let template = 0;
    let webOut = 0;
    for (const m of sent) {
      if (m.channelId === webChannel) webOut += 1;
      else if (m.kind === "template") template += 1;
      else perNumber.set(m.channelId, (perNumber.get(m.channelId) ?? 0) + 1);
    }
    const service = [...perNumber.values()].reduce((n, c) => n + c, 0);
    const serviceBilled = [...perNumber.values()].reduce((n, c) => n + Math.max(0, c - rates.freeServiceMessages), 0);

    const ai = this.ai(models);
    const aiAed = ai.usd * rates.usdToAed;
    const metaAed = serviceBilled * rates.serviceRateAed + template * rates.templateRateAed;
    const total = aiAed + metaAed;
    return {
      tenantId: tenant.id,
      name: tenant.name,
      slug: tenant.slug,
      blueprintId: tenant.blueprintId,
      chats,
      messages: { inbound: inMonth.filter((m) => m.direction === "in").length, service, serviceBilled, template, web: webOut },
      ai: ai.totals,
      cost: { ai: round2(aiAed), meta: round2(metaAed), total: round2(total), perChat: chats.total ? round2(total / chats.total) : null },
    };
  }

  private chats(log: MessageLogEntry[], from: Date, webChannel: string | undefined): TenantUsage["chats"] {
    const threads = new Map<string, { web: boolean; times: Date[] }>();
    for (const m of log) {
      if (m.direction !== "in") continue;
      const t = threads.get(m.conversationId) ?? { web: m.channelId === webChannel, times: [] };
      t.times.push(m.at);
      threads.set(m.conversationId, t);
    }
    let whatsapp = 0;
    let web = 0;
    for (const t of threads.values()) {
      const n = countChats(t.times, from);
      if (t.web) web += n;
      else whatsapp += n;
    }
    return { whatsapp, web, total: whatsapp + web };
  }

  private ai(models: ModelUsage[]): { totals: TenantUsage["ai"]; usd: number } {
    const totals: TenantUsage["ai"] = { replies: 0, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, models: [], repliesWithoutCacheCount: 0, repliesNotPriced: 0 };
    let usd = 0;
    for (const m of models) {
      totals.replies += m.replies;
      totals.inputTokens += m.inputTokens;
      totals.outputTokens += m.outputTokens;
      totals.cacheReadTokens += m.cacheReadTokens;
      totals.cacheWriteTokens += m.cacheWriteTokens;
      totals.repliesWithoutCacheCount += m.repliesWithoutCacheCount;
      const used = m.inputTokens + m.outputTokens + m.cacheReadTokens + m.cacheWriteTokens;
      // A reply that failed before the model answered has no tokens and no model: nothing to cost.
      if (used === 0) continue;
      totals.models.push(m.model);
      const p = priceOf(m.model);
      if (p) usd += tokenCostUsd(p, m);
      else totals.repliesNotPriced += m.replies;
    }
    totals.models.sort();
    return { totals, usd };
  }
}

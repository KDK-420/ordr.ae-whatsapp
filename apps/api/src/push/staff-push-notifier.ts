import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { type DomainEvent, formatMoney, type Order } from "@ordr/domain";
import type { HandedOverPayload } from "../conversation/conversation.service";
import { type AlertLang, alertLanguages, clipPreview } from "../conversation/handoff-notifier";
import { itemsLine } from "../conversation/staff-alerts";
import type { ConversationRepository, DeviceTokenRecord, DeviceTokenRepository, EventBus, OrderRepository, TenantRepository } from "../ports";
import { TOKENS } from "../tokens";
import type { ExpoPushMessage, ExpoPushSender } from "./expo-push";

const BODY_MAX = 180;
const clip = (s: string, max = BODY_MAX) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > max ? `${one.slice(0, max - 1).trimEnd()}…` : one;
};

const WORDS: Record<AlertLang, { newOrder: (n: number) => string; needsPerson: (who: string) => string; openInbox: string }> = {
  en: { newOrder: (n) => `New order #${n}`, needsPerson: (who) => `${who} needs a person`, openInbox: "Open the chats to reply" },
  ar: { newOrder: (n) => `طلب جديد #${n}`, needsPerson: (who) => `${who} يطلب موظفاً`, openInbox: "افتح المحادثات للرد" },
};

/**
 * Notifies the staff phone apps of a shop (the tokens they registered at POST /merchant/devices)
 * of a new order and of a chat the bot handed to a person. A shop with no registered phone gets
 * nothing, so this changes nothing for shops that never installed an app. Dead tokens Expo
 * reports are deleted; other failures are logged and not retried: a push is a nudge, and the
 * WhatsApp alert and the orders board still carry the news.
 */
@Injectable()
export class StaffPushNotifier implements OnModuleInit {
  private readonly logger = new Logger(StaffPushNotifier.name);

  constructor(
    @Inject(TOKENS.EventBus) private readonly bus: EventBus,
    @Inject(TOKENS.ExpoPushSender) private readonly sender: ExpoPushSender,
    @Inject(TOKENS.DeviceTokenRepository) private readonly devices: DeviceTokenRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe("order.placed", (event) => this.onOrderPlaced(event));
    // A card order counts once it is paid: before that it is only a payment page.
    this.bus.subscribe("order.status_changed", (event) => {
      const p = event.payload as { from?: string; to?: string };
      return p.from === "pending_payment" && p.to === "paid" ? this.onOrderPlaced(event, true) : Promise.resolve();
    });
    this.bus.subscribe("conversation.handed_over", (event) => this.onHandedOver(event));
  }

  async onOrderPlaced(event: DomainEvent, paid = false): Promise<void> {
    const targets = await this.devices.listByTenant(event.tenantId);
    if (targets.length === 0) return;
    const order = await this.orders.findById(event.tenantId, event.subject.id);
    // Till sales are rung up by the team itself; bookings and stays have their own calendar.
    if (!order || order.kind !== "order" || order.source === "pos") return;
    if (!paid && order.status === "pending_payment") return;
    const customer = await this.conversations.findCustomerById(order.customerId);
    const who = order.contactName?.trim() || customer?.name?.trim() || (order.contactPhone ? order.contactPhone : customer?.waId ? `+${customer.waId}` : "");
    const body = clip([who, formatMoney(order.totalMinor, order.currency), itemsLine(order)].filter(Boolean).join(" · "));
    const data = { kind: "staff", type: "order", orderId: order.id, orderNumber: order.number };
    await this.push(event.tenantId, targets, `order #${order.number}`, (lang) => ({ title: WORDS[lang].newOrder(order.number), body, data }));
  }

  async onHandedOver(event: DomainEvent): Promise<void> {
    const targets = await this.devices.listByTenant(event.tenantId);
    if (targets.length === 0) return;
    const p = event.payload as HandedOverPayload;
    const who = p.customerName?.trim() || `+${p.waId}`;
    const data = { kind: "staff", type: "handoff", conversationId: p.conversationId };
    await this.push(event.tenantId, targets, `handoff ${p.conversationId}`, (lang) => ({ title: WORDS[lang].needsPerson(who), body: clip(clipPreview(p.preview)) || WORDS[lang].openInbox, data }));
  }

  /** Each phone in its own language, else the shop's team language, else the shop's language. */
  private async push(tenantId: string, targets: DeviceTokenRecord[], what: string, make: (lang: AlertLang) => Omit<ExpoPushMessage, "to">): Promise<void> {
    const ctx = await this.tenants.findContextById(tenantId);
    const fallback: AlertLang = (ctx && alertLanguages(ctx.tenant.settings)?.[0]) || (ctx?.tenant.defaultLanguage === "ar" ? "ar" : "en");
    const messages = targets.map((t) => ({ to: t.token, ...make(t.language ?? fallback) }));
    let results;
    try {
      results = await this.sender.send(messages);
    } catch (err) {
      this.logger.warn(`${what}: phone push failed: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    let pruned = 0;
    for (const r of results) {
      if (r.status === "gone") {
        await this.devices.remove(r.token);
        pruned += 1;
      } else if (r.status === "error") this.logger.warn(`${what}: phone push failed: ${r.message}`);
    }
    const delivered = results.filter((r) => r.status === "ok").length;
    this.logger.log(`${what}: pushed to ${delivered} of ${targets.length} phone(s)${pruned ? `, ${pruned} dead token(s) removed` : ""}`);
  }
}

import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { type DomainEvent, formatMoney, type Order } from "@ordr/domain";
import { type MessageSender, type OutboundMessage, text } from "@ordr/whatsapp";
import type { AppConfig } from "../config";
import type { ConversationRepository, EventBus, OrderRepository, TenantContext, TenantRepository } from "../ports";
import { NEW_CHAT_ALERT_PURPOSE, NEW_ORDER_ALERT_PURPOSE, TemplateService } from "../templates/template.service";
import { TOKENS } from "../tokens";
import { alertPlace, clipPreview, customerLabel, handoffNumbers } from "./handoff-notifier";

/** Meta allows free-form messages only within 24 hours of the recipient's last message. */
const SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;
/** A customer who has not written for this long starts a new chat when they write again. */
export const NEW_CHAT_GAP_MS = 24 * 60 * 60 * 1000;
/** Template values must stay one short line; Meta refuses new lines in them. */
const VALUE_MAX = 300;

export interface ChatStartedPayload {
  conversationId: string;
  customerName?: string;
  waId: string;
  channelId: string;
  /** The customer's first message, or a media preview such as "Voice note: …". */
  preview: string;
}

/** Which staff alerts a shop turned on, from the `staffAlerts` tenant setting. Both are off unless set. */
export function staffAlerts(settings: Record<string, unknown>): { newOrders: boolean; newChats: boolean } {
  const raw = settings.staffAlerts && typeof settings.staffAlerts === "object" ? (settings.staffAlerts as Record<string, unknown>) : {};
  return { newOrders: raw.newOrders === true, newChats: raw.newChats === true };
}

/** True when this message opens a chat: the customer never wrote before, or not for a day. */
export function startsChat(previousInboundAt: Date | undefined | null, at: Date): boolean {
  return !previousInboundAt || at.getTime() - previousInboundAt.getTime() >= NEW_CHAT_GAP_MS;
}

const oneLine = (s: string) => {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > VALUE_MAX ? `${flat.slice(0, VALUE_MAX - 1)}…` : flat;
};

type Lang = "en" | "ar";

const WORDS: Record<Lang, Record<string, string>> = {
  en: {
    newOrder: "New order",
    customer: "Customer",
    total: "Total",
    delivery: "Delivery",
    pickup: "Pickup at the shop",
    map: "Map",
    notes: "Notes",
    open: "Open the order",
    cash: "cash",
    cashDelivery: "cash on delivery",
    cashPickup: "pay at pickup",
    paidCard: "paid by card",
    viaWeb: "online shop",
    viaWhatsapp: "WhatsApp",
    newChat: "New WhatsApp chat",
    wrote: "wrote",
    openChat: "Open the chat",
    openIn: "Open",
  },
  ar: {
    newOrder: "طلب جديد",
    customer: "العميل",
    total: "الإجمالي",
    delivery: "توصيل",
    pickup: "استلام من المحل",
    map: "الموقع",
    notes: "ملاحظات",
    open: "افتح الطلب",
    cash: "نقداً",
    cashDelivery: "الدفع عند التوصيل",
    cashPickup: "الدفع عند الاستلام",
    paidCard: "مدفوع بالبطاقة",
    viaWeb: "المتجر الإلكتروني",
    viaWhatsapp: "واتساب",
    newChat: "محادثة واتساب جديدة",
    wrote: "كتب",
    openChat: "افتح المحادثة",
    openIn: "افتح",
  },
};

/** "2 × Banana 1 kg, 1 × Mango box (Large)". */
export function itemsLine(order: Pick<Order, "items">): string {
  return order.items.map((i) => `${i.quantity} × ${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ""}`).join(", ");
}

function paymentWords(order: Order, w: Record<string, string>): string {
  if (order.paymentStatus === "paid") return w.paidCard!;
  if (!order.paymentMethod || order.paymentMethod === "cash") return order.fulfillmentType === "delivery" ? w.cashDelivery! : w.cashPickup!;
  return order.paymentMethod;
}

function mapLink(order: Order): string | null {
  const at = order.deliveryLocation;
  if (!at || (at.latitude === 0 && at.longitude === 0)) return null;
  return `https://maps.google.com/?q=${at.latitude},${at.longitude}`;
}

/** The free text a staff member reads inside the 24 hour window: everything needed to pack and send the order. */
export function orderAlertText(order: Order, who: string, url: string, lang: Lang, place: string | null = null): string {
  const w = WORDS[lang];
  const via = order.source === "web" ? w.viaWeb : w.viaWhatsapp;
  const lines = order.items.map((i) => `• ${i.quantity} × ${i.title}${i.variantTitle ? ` (${i.variantTitle})` : ""} = ${formatMoney(i.lineTotalMinor, order.currency)}`);
  const where =
    order.fulfillmentType === "delivery"
      ? [`${w.delivery}: ${order.deliveryLocation?.address?.trim() || "-"}`, mapLink(order) ? `${w.map}: ${mapLink(order)}` : null]
      : [w.pickup];
  return [
    `🛒 ${w.newOrder} #${order.number} (${via})`,
    `${w.customer}: ${who}`,
    ...lines,
    `${w.total}: ${formatMoney(order.totalMinor, order.currency)} · ${paymentWords(order, w)}`,
    ...where,
    order.notes?.trim() ? `${w.notes}: ${order.notes.trim()}` : null,
    place ? `${w.openIn} ${place}` : `${w.open}: ${url}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The fifth template value: how the order reaches the customer and how it is paid, in one line. */
export function fulfilmentLine(order: Order, lang: Lang): string {
  const w = WORDS[lang];
  const how = order.fulfillmentType === "delivery" ? `${w.delivery}: ${order.deliveryLocation?.address?.trim() || "-"}${mapLink(order) ? ` ${mapLink(order)}` : ""}` : w.pickup;
  return `${how}, ${paymentWords(order, w)}`;
}

/**
 * Tells the shop's team on WhatsApp about a new chat and about a new order from the online shop
 * or the WhatsApp assistant, when the shop turned that on (`staffAlerts`). The numbers are the
 * shop's alert list (`handoffNumbers`). Like the handoff alert: a text inside the 24 hour window,
 * the approved template outside it; one number failing does not stop the others, and a transport
 * error is rethrown after trying them all so the outbox retries.
 */
@Injectable()
export class StaffAlertNotifier implements OnModuleInit {
  private readonly logger = new Logger(StaffAlertNotifier.name);

  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.EventBus) private readonly bus: EventBus,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.ConversationRepository) private readonly conversations: ConversationRepository,
    @Inject(TOKENS.OrderRepository) private readonly orders: OrderRepository,
    @Inject(TOKENS.MessageSender) private readonly sender: MessageSender,
    @Inject(TemplateService) private readonly templates: TemplateService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe("conversation.started", (event) => this.onChatStarted(event));
    this.bus.subscribe("order.placed", (event) => this.onOrderPlaced(event));
    // A card order is placed when it is paid: before that it is only a payment page.
    this.bus.subscribe("order.status_changed", (event) => {
      const p = event.payload as { from?: string; to?: string };
      return p.from === "pending_payment" && p.to === "paid" ? this.onOrderPlaced(event) : Promise.resolve();
    });
  }

  private base(): string {
    return this.config.PUBLIC_BASE_URL.replace(/\/$/, "");
  }

  async onChatStarted(event: DomainEvent): Promise<void> {
    const payload = event.payload as ChatStartedPayload;
    const ctx = await this.tenants.findContextByChannelId(payload.channelId);
    if (!ctx || ctx.channel.provider !== "meta_cloud" || !staffAlerts(ctx.tenant.settings).newChats) return;
    const numbers = handoffNumbers(ctx.tenant.settings);
    // A team member writing to the shop's number is not a customer.
    if (numbers.includes(payload.waId)) return;
    const lang: Lang = ctx.tenant.defaultLanguage === "ar" ? "ar" : "en";
    const w = WORDS[lang];
    const place = alertPlace(ctx.tenant.settings, "chats");
    const values = { customer: customerLabel(payload.customerName, payload.waId), preview: clipPreview(payload.preview), url: place ?? `${this.base()}/inbox` };
    const body = `💬 ${w.newChat}: ${values.customer} ${w.wrote}: "${values.preview}"\n${place ? `${w.openIn} ${place}` : `${w.openChat}: ${values.url}`}`;
    await this.alert(ctx, numbers, `chat ${payload.conversationId}`, body, NEW_CHAT_ALERT_PURPOSE, values, lang);
  }

  async onOrderPlaced(event: DomainEvent): Promise<void> {
    const order = await this.orders.findById(event.tenantId, event.subject.id);
    // Till sales are rung up by the team itself; bookings and stays have their own calendar.
    if (!order || order.kind !== "order" || order.source === "pos") return;
    const conversation = order.conversationId ? await this.conversations.findConversationById(order.conversationId) : null;
    const byChannel = conversation ? await this.tenants.findContextByChannelId(conversation.channelId) : null;
    const ctx = (byChannel?.channel.provider === "meta_cloud" ? byChannel : null) ?? (await this.tenants.findContextById(order.tenantId));
    if (!ctx || !staffAlerts(ctx.tenant.settings).newOrders) return;
    const customer = await this.conversations.findCustomerById(order.customerId);
    const phone = order.contactPhone?.replace(/\D/g, "") || customer?.waId || "";
    const who = phone ? customerLabel(order.contactName ?? customer?.name, phone) : (order.contactName ?? customer?.name ?? "-");
    const lang: Lang = ctx.tenant.defaultLanguage === "ar" ? "ar" : "en";
    const place = alertPlace(ctx.tenant.settings, "orders");
    const url = `${this.base()}/orders`;
    const values = { number: order.number, customer: oneLine(who), items: oneLine(itemsLine(order)), total: formatMoney(order.totalMinor, order.currency), fulfilment: oneLine(fulfilmentLine(order, lang)), url: place ?? url };
    await this.alert(ctx, handoffNumbers(ctx.tenant.settings), `order #${order.number}`, orderAlertText(order, who, url, lang, place), NEW_ORDER_ALERT_PURPOSE, values, lang);
  }

  private async alert(ctx: TenantContext, numbers: string[], what: string, body: string, purpose: string, values: Record<string, string | number>, lang: Lang): Promise<void> {
    if (numbers.length === 0) {
      this.logger.log(`${what}: no alert numbers set for tenant ${ctx.tenant.id}; team not alerted`);
      return;
    }
    const lastInbound = await this.conversations.lastInboundAtByWaId(ctx.tenant.id, numbers);
    let failure: unknown;
    for (const to of numbers) {
      const at = lastInbound.get(to);
      let message: OutboundMessage;
      let kind: string;
      if (at && Date.now() - at.getTime() <= SERVICE_WINDOW_MS) {
        message = text(body);
        kind = "text";
      } else {
        const tpl = await this.templates.approved(ctx.tenant.id, purpose, lang, ["en", "ar"]);
        if (!tpl) {
          this.logger.warn(`${what}: ${to} is outside the 24h window and no approved "${purpose}" template exists; not alerted`);
          continue;
        }
        message = this.templates.render(tpl, values);
        kind = `template.${tpl.name}`;
      }
      try {
        await this.sender.send({ phoneNumberId: ctx.channel.phoneNumberId, accessToken: ctx.channel.accessToken, to }, message);
        this.logger.log(`${what}: alerted ${to} (${kind})`);
      } catch (err) {
        this.logger.error(`${what}: alert to ${to} failed: ${err instanceof Error ? err.message : String(err)}`);
        failure ??= err;
      }
    }
    if (failure) throw failure;
  }
}

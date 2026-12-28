/** The offers flyer: a picture and a line, sent on WhatsApp to the customers who asked for the shop's offers. */
import { call } from "@/lib/api";

export interface FlyerView {
  id: string;
  headline: string;
  imageUrl: string;
  sendAt: string;
  /** The day and time on the shop's clock. */
  date: string;
  time: string;
  repeatWeekly: boolean;
  status: "scheduled" | "sending" | "sent" | "cancelled" | "failed";
  note: string | null;
  /** Customers on the list when sending began. */
  audience: number;
  /** Customers left out because the month's allowance ran out. */
  skipped: number;
  createdByName: string | null;
  sent: number;
  delivered: number;
  read: number;
  failed: number;
}

export interface PromoOverview {
  /** False until the platform gives the shop an allowance. */
  enabled: boolean;
  monthlyLimit: number;
  usedThisMonth: number;
  subscribers: number;
  /** Where the offers message stands with WhatsApp; null before it was sent in. */
  template: { status: string; reason: string | null } | null;
  number: string | null;
  joinLink: string | null;
  timezone: string;
  flyers: FlyerView[];
}

export interface Subscriber {
  waId: string;
  name: string | null;
  source: "whatsapp" | "website" | "staff";
  sourceNote: string | null;
  subscribedAt: string;
}

export interface FlyerInput {
  headline: string;
  imageUrl: string;
  date: string;
  time: string;
  repeatWeekly: boolean;
}

const json = (method: string, body?: unknown): RequestInit => ({ method, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });

export const getPromo = () => call<PromoOverview>("/merchant/promo");
export const createFlyer = (input: FlyerInput) => call<FlyerView>("/merchant/promo/flyers", json("POST", input));
export const editFlyer = (id: string, input: Partial<FlyerInput>) => call<FlyerView>(`/merchant/promo/flyers/${encodeURIComponent(id)}`, json("PATCH", input));
export const cancelFlyer = (id: string) => call<FlyerView>(`/merchant/promo/flyers/${encodeURIComponent(id)}/cancel`, json("POST"));
export const testFlyer = (id: string, phone: string) => call<{ to: string }>(`/merchant/promo/flyers/${encodeURIComponent(id)}/test`, json("POST", { phone }));
export const getSubscribers = (q?: string) => call<{ total: number; subscribers: Subscriber[] }>(`/merchant/promo/subscribers${q ? `?q=${encodeURIComponent(q)}` : ""}`);
export const addSubscriber = (input: { phone: string; name?: string }) => call<{ added: boolean; waId: string }>("/merchant/promo/subscribers", json("POST", { ...input, agreed: true }));
export const removeSubscriber = (waId: string) => call<void>(`/merchant/promo/subscribers/${encodeURIComponent(waId)}`, json("DELETE"));

/** For platform operators: a shop's allowance of flyers a month. Zero switches the add-on off. */
export interface AdminPromo {
  monthlyLimit: number;
  usedThisMonth: number;
  subscribers: number;
  template: { status: string; reason: string | null } | null;
  slabs: number[];
}
export const getTenantPromo = (tenantId: string) => call<AdminPromo>(`/merchant/admin/tenants/${encodeURIComponent(tenantId)}/promo`);
export const setTenantPromo = (tenantId: string, monthlyLimit: number) => call<{ monthlyLimit: number }>(`/merchant/admin/tenants/${encodeURIComponent(tenantId)}/promo`, json("POST", { monthlyLimit }));

/** Today's date on a clock in the given timezone, as YYYY-MM-DD, moved by a number of days. */
export function dayIn(timezone: string, addDays = 0, now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(now.getTime() + addDays * 86_400_000));
  return parts;
}

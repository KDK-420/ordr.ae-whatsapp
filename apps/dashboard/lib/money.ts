import { call } from "./api";

export type PaymentMethod = "cash" | "card" | "online" | "transfer" | "other";
/** What staff choose from when they write a payment down. "online" is what the checkout page records by itself. */
export const DESK_METHODS: PaymentMethod[] = ["cash", "card", "transfer", "other"];
export const METHOD_LABEL: Record<string, string> = { cash: "Cash", card: "Card", online: "Online", transfer: "Bank transfer", other: "Other" };

export interface MoneyEntry {
  id: string;
  kind: "payment" | "refund";
  method: PaymentMethod;
  amountMinor: number;
  reference?: string;
  note?: string;
  createdBy?: string;
  createdAt: string;
}
/** Where a sale stands: what it costs, what came in, what went back, what is still owed. */
export interface MoneyView {
  totalMinor: number;
  paidMinor: number;
  refundedMinor: number;
  /** Still owed: money given back does not make it owed again. */
  dueMinor: number;
  /** The most that can still be recorded as received. */
  payableMinor: number;
  refundableMinor: number;
  entries: MoneyEntry[];
}
export interface PayInput {
  method: PaymentMethod;
  amountMinor?: number;
  reference?: string;
  note?: string;
}
/** An order or booking, a class pass, or one class place. */
export type MoneyTarget = "orders" | "passes" | "places";

const json = (body: unknown, method = "POST"): RequestInit => ({ method, body: JSON.stringify(body) });
/** Paying an order answers with the order too; the money is what the panel needs. */
const view = (r: MoneyView | { money: MoneyView }): MoneyView => ("money" in r ? r.money : r);

export const getMoney = (target: MoneyTarget, id: string) => call<MoneyView>(`/merchant/money/${target}/${id}`);
export const recordPayment = async (target: MoneyTarget, id: string, input: PayInput) => view(await call<MoneyView | { money: MoneyView }>(`/merchant/money/${target}/${id}/payments`, json(input)));
export const recordRefund = async (target: MoneyTarget, id: string, input: PayInput) => view(await call<MoneyView | { money: MoneyView }>(`/merchant/money/${target}/${id}/refunds`, json(input)));
/** What each place in one class session costs, has paid and still owes. Places taken from a pass are not in it. */
export interface SessionFee {
  feeMinor: number;
  paidMinor: number;
  refundedMinor: number;
  dueMinor: number;
}
export const getSessionMoney = (scheduleId: string, date: string) => call<Record<string, SessionFee>>(`/merchant/money/sessions?scheduleId=${encodeURIComponent(scheduleId)}&date=${date}`);
export const getPassesMoney = (ids: string[]) => (ids.length ? call<Record<string, { totalMinor: number; paidMinor: number; refundedMinor: number; dueMinor: number }>>(`/merchant/money/passes?ids=${ids.map(encodeURIComponent).join(",")}`) : Promise.resolve({}));

export interface Expense {
  id: string;
  date: string;
  category: string;
  amountMinor: number;
  vatMinor: number;
  vendor?: string;
  note?: string;
  createdAt: string;
}
export type ExpenseInput = Pick<Expense, "date" | "category" | "amountMinor"> & Partial<Pick<Expense, "vatMinor" | "vendor" | "note">>;
export const listExpenses = (from: string, to: string) => call<Expense[]>(`/merchant/money/expenses?from=${from}&to=${to}`);
export const addExpense = (input: ExpenseInput) => call<Expense>("/merchant/money/expenses", json(input));
export const updateExpense = (id: string, input: ExpenseInput) => call<Expense>(`/merchant/money/expenses/${id}`, json(input, "PUT"));
export const deleteExpense = (id: string) => call<void>(`/merchant/money/expenses/${id}`, { method: "DELETE" });

export interface ReportTotals {
  salesMinor: number;
  discountMinor: number;
  deliveryFeeMinor: number;
  vatMinor: number;
  netMinor: number;
  count: number;
  averageMinor: number;
  cancelled: number;
  collectedMinor: number;
  refundedMinor: number;
  /** The VAT inside the money given back. */
  refundVatMinor: number;
  unpaidMinor: number;
  expensesMinor: number;
  profitMinor: number;
}
export interface ReportGroup {
  key: string;
  label: string;
  count: number;
  salesMinor: number;
}
export interface FinancialReport {
  from: string;
  to: string;
  timezone: string;
  currency: string;
  blueprintId: string;
  totals: ReportTotals;
  previous: { from: string; to: string; totals: ReportTotals };
  byDay: Array<{ date: string; salesMinor: number; count: number; collectedMinor: number }>;
  bySource: ReportGroup[];
  byType: ReportGroup[];
  byMethod: Array<{ method: string; amountMinor: number; count: number; refundedMinor: number }>;
  topItems: Array<{ title: string; quantity: number; salesMinor: number }>;
  byBranch?: ReportGroup[];
  byFulfilment?: ReportGroup[];
  byResource?: ReportGroup[];
  classes?: { passMinor: number; passCount: number; singleMinor: number; singleCount: number; byProgram: ReportGroup[] };
  stays?: { nights: number; salesMinor: number; averageNightMinor: number; byProperty: ReportGroup[] };
  expensesByCategory: ReportGroup[];
  vat: { onSalesMinor: number; onRefundsMinor: number; onExpensesMinor: number; dueMinor: number; taxableSalesMinor: number };
  unpaid: Array<{ key: string; ref: string; type: string; at: string; customerId: string; customerName?: string; dueMinor: number }>;
}
export const getFinancialReport = (from: string, to: string) => call<FinancialReport>(`/merchant/reports/financial?from=${from}&to=${to}`);
/** One payment or refund of the period, with who it was from. */
export interface PaymentRow {
  id: string;
  at: string;
  kind: "payment" | "refund";
  /** "#12" for an order or booking, "Pass" or "Class" for class money. */
  ref: string;
  orderId?: string;
  customerName?: string;
  method: PaymentMethod;
  amountMinor: number;
  reference?: string;
  note?: string;
  createdBy?: string;
}
export interface PaymentsView {
  from: string;
  to: string;
  timezone: string;
  currency: string;
  receivedMinor: number;
  refundedMinor: number;
  count: number;
  refundCount: number;
  /** Newest first. */
  payments: PaymentRow[];
}
export const getPayments = (from: string, to: string) => call<PaymentsView>(`/merchant/reports/payments?from=${from}&to=${to}`);
/** A same-origin link the browser downloads: sales, payments or expenses of the period as a spreadsheet. */
export const exportUrl = (kind: "sales" | "payments" | "expenses", from: string, to: string) => `/merchant/reports/export?kind=${kind}&from=${from}&to=${to}`;
export interface MerchantSales {
  from: string;
  to: string;
  tenants: Array<{ tenantId: string; name: string; slug: string; blueprintId: string; currency: string; totals: ReportTotals }>;
}
export const getMerchantSales = (from: string, to: string) => call<MerchantSales>(`/merchant/admin/reports/merchants?from=${from}&to=${to}`);

/** "150", "150.5" or "1,250.00" as minor units; null when it is not an amount. */
export function toMinor(text: string): number | null {
  const clean = text.replace(/[,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}
export const fromMinor = (minor: number): string => (minor / 100).toFixed(2);

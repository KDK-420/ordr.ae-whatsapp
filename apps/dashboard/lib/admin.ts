/** Client for the admin area (platform operators). Same origin; the operator's own cookie travels with each call. */
import { call, type ProductGroup } from "./api";

export const OPERATOR_ROLES = ["owner", "support", "finance", "readonly"] as const;
export type OperatorRole = (typeof OPERATOR_ROLES)[number];

export const ROLE_LABELS: Record<OperatorRole, string> = { owner: "Owner", support: "Support", finance: "Finance", readonly: "Read only" };
export const ROLE_NOTES: Record<OperatorRole, string> = {
  owner: "Everything, including the team and archiving merchants.",
  support: "Merchants and WhatsApp numbers: create, edit, suspend and open for support. No sales figures.",
  finance: "Reads merchants and numbers and sees sales. Changes nothing.",
  readonly: "Reads merchants, numbers, sales and the activity record. Changes nothing.",
};

export type Permission =
  | "account.own"
  | "merchants.read"
  | "merchants.write"
  | "merchants.suspend"
  | "merchants.archive"
  | "merchants.open"
  | "numbers.read"
  | "numbers.write"
  | "sales.read"
  | "audit.read"
  | "operators.manage";

export interface Operator {
  id: string;
  email: string;
  name: string;
  role: OperatorRole;
  isActive: boolean;
  twoStep: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface OperatorSession {
  operator: Operator;
  permissions: Permission[];
  recoveryCodesLeft: number;
}

export type SignInStart = { step: "code"; challenge: string } | { step: "enroll"; challenge: string; secret: string; otpauthUrl: string };

const post = <T>(path: string, body?: unknown) => call<T>(path, { method: "POST", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
const patch = <T>(path: string, body: unknown) => call<T>(path, { method: "PATCH", body: JSON.stringify(body) });
const id = encodeURIComponent;

export const operatorSignIn = (email: string, password: string) => post<SignInStart>("/merchant/admin/auth/sign-in", { email, password });
export const operatorCode = (challenge: string, code: string) => post<{ operator: Operator; recoveryCodes?: string[] }>("/merchant/admin/auth/code", { challenge, code });
export const operatorSignOut = () => post<void>("/merchant/admin/auth/sign-out");
export const operatorMe = () => call<OperatorSession>("/merchant/admin/me");
export const changeOperatorPassword = (currentPassword: string, newPassword: string) => post<{ operator: Operator }>("/merchant/admin/me/password", { currentPassword, newPassword });
export const newRecoveryCodes = (code: string) => post<{ recoveryCodes: string[] }>("/merchant/admin/me/recovery-codes", { code });
export const signOutEverywhere = () => post<void>("/merchant/admin/me/sign-out-everywhere");

export const listOperators = () => call<{ operators: Operator[] }>("/merchant/admin/operators");
export const createOperator = (input: { email: string; name: string; role: OperatorRole }) => post<{ operator: Operator; temporaryPassword: string }>("/merchant/admin/operators", input);
export const updateOperator = (operatorId: string, input: { name?: string; role?: OperatorRole; isActive?: boolean }) => patch<Operator>(`/merchant/admin/operators/${id(operatorId)}`, input);
export const resetOperatorPassword = (operatorId: string) => post<{ email: string; temporaryPassword: string }>(`/merchant/admin/operators/${id(operatorId)}/reset-password`);
export const resetOperatorTwoStep = (operatorId: string) => post<Operator>(`/merchant/admin/operators/${id(operatorId)}/reset-two-step`);

export interface AuditEntry {
  id: string;
  at: string;
  operatorId: string | null;
  operatorEmail: string;
  action: string;
  tenantId: string | null;
  targetId: string | null;
  summary: string;
  detail: Record<string, unknown>;
  ok: boolean;
  ip: string | null;
}
export function listAudit(query: { tenantId?: string; operatorId?: string; action?: string; before?: string; limit?: number } = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") q.set(k, String(v));
  const qs = q.toString();
  return call<{ entries: AuditEntry[] }>(`/merchant/admin/audit${qs ? `?${qs}` : ""}`);
}

export type AccountStatus = "active" | "suspended" | "archived";
export const STATUS_LABELS: Record<AccountStatus, string> = { active: "Active", suspended: "Suspended", archived: "Archived" };

export interface MerchantLine {
  id: string;
  name: string;
  slug: string;
  blueprintId: string;
  blueprintName: string;
  group: ProductGroup;
  status: AccountStatus;
  isDemo: boolean;
  number: string | null;
  owners: Array<{ email: string; name: string }>;
  users: number;
  createdAt: string | null;
}

export interface MerchantUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
}

export interface MerchantDetail {
  tenant: { id: string; name: string; slug: string; blueprintId: string; blueprintName: string; defaultLanguage: string; timezone: string; createdAt: string | null };
  account: { status: AccountStatus; reason: string; changedAt: string | null; changedBy: string | null };
  contact: { name: string; phone: string; email: string };
  demo: { isDemo: boolean; retired: boolean };
  modules: string[];
  numbers: Array<{ id: string; displayPhone: string; label: string | null; phoneNumberId: string }>;
  /** The WhatsApp number the merchant answers on when it is not one from the pool. */
  channel: { displayPhone: string; phoneNumberId: string } | null;
  users: MerchantUser[];
  notes: Array<{ id: string; body: string; operatorName: string; createdAt: string }>;
  links: { dashboard: string; store: string };
}

const tenant = (tenantId: string, rest = "") => `/merchant/admin/tenants/${id(tenantId)}${rest}`;
export const listMerchants = () => call<{ merchants: MerchantLine[] }>("/merchant/admin/merchants");
export const getMerchant = (tenantId: string) => call<MerchantDetail>(tenant(tenantId));
export const updateMerchant = (tenantId: string, input: { name?: string; defaultLanguage?: string; timezone?: string; contact?: { name?: string; phone?: string; email?: string } }) => patch<MerchantDetail>(tenant(tenantId), input);
export const setMerchantStatus = (tenantId: string, status: AccountStatus, reason: string) => post<MerchantDetail>(tenant(tenantId, "/status"), { status, reason });
export const addMerchantUser = (tenantId: string, input: { email: string; name: string; role: "owner" | "staff" }) => post<{ user: MerchantUser; temporaryPassword: string }>(tenant(tenantId, "/users"), input);
export const updateMerchantUser = (tenantId: string, userId: string, input: { name?: string; role?: "owner" | "staff"; isActive?: boolean }) => patch<MerchantUser>(tenant(tenantId, `/users/${id(userId)}`), input);
export const resetMerchantUserPassword = (tenantId: string, userId: string) => post<{ email: string; temporaryPassword: string }>(tenant(tenantId, `/users/${id(userId)}/reset-password`));
export const addMerchantNote = (tenantId: string, body: string) => post<MerchantDetail["notes"][number]>(tenant(tenantId, "/notes"), { body });
export const openMerchant = (tenantId: string, reason: string) => post<{ expiresAt: string }>(tenant(tenantId, "/open"), { reason });
export const merchantExportUrl = (tenantId: string) => tenant(tenantId, "/export");

export const when = (iso: string | null): string => (iso ? new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "never");
export const day = (iso: string | null): string => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

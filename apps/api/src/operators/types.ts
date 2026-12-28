/**
 * The people who run the platform. An operator belongs to no business: it is a separate account,
 * with its own sign-in (password plus a code from an authenticator app), its own session cookie
 * and a role that says what it may do. Everything an operator changes is written to the audit
 * record.
 */

/**
 * owner: everything, including the other operators. support: merchants, their users and numbers,
 * and opening a merchant's dashboard. finance: reads merchants and the sales figures.
 * readonly: sees everything, changes nothing.
 */
export const OPERATOR_ROLES = ["owner", "support", "finance", "readonly"] as const;
export type OperatorRole = (typeof OPERATOR_ROLES)[number];

export const PERMISSIONS = [
  /** Their own password, recovery codes and sessions. Every role has it. */
  "account.own",
  "merchants.read",
  /** Create a merchant, edit it, its modules, users, numbers' assignment, notes and templates. */
  "merchants.write",
  /** Suspend and reactivate. */
  "merchants.suspend",
  /** Archive a merchant, and download its data. */
  "merchants.archive",
  /** Open a merchant's dashboard as its owner, for support. */
  "merchants.open",
  "numbers.read",
  "numbers.write",
  "sales.read",
  "audit.read",
  "operators.manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const GRANTS: Record<OperatorRole, readonly Permission[]> = {
  owner: PERMISSIONS,
  support: ["account.own", "merchants.read", "merchants.write", "merchants.suspend", "merchants.open", "numbers.read", "numbers.write"],
  finance: ["account.own", "merchants.read", "numbers.read", "sales.read"],
  readonly: ["account.own", "merchants.read", "numbers.read", "sales.read", "audit.read"],
};

export const permissionsOf = (role: OperatorRole): readonly Permission[] => GRANTS[role] ?? [];
export const can = (role: OperatorRole, permission: Permission): boolean => permissionsOf(role).includes(permission);

export interface OperatorRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: OperatorRole;
  isActive: boolean;
  /** The authenticator secret, sealed (see secret-box.ts). Set at enrolment; in use once `totpEnabledAt` is set. */
  totpSecret: string | null;
  totpEnabledAt: Date | null;
  /** The last 30-second step a code was accepted for, so a code cannot be used twice. */
  totpLastStep: number | null;
  /** SHA-256 of each unused recovery code. */
  recoveryCodes: string[];
  /** Raised to sign the operator out everywhere: older sessions stop working. */
  sessionVersion: number;
  failedAttempts: number;
  lockedUntil: Date | null;
  /** Signed in with a password somebody else set; must choose their own before doing anything else. */
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export type OperatorPatch = Partial<Omit<OperatorRecord, "id" | "createdAt">>;

export interface OperatorRepository {
  findById(id: string): Promise<OperatorRecord | null>;
  findByEmail(email: string): Promise<OperatorRecord | null>;
  list(): Promise<OperatorRecord[]>;
  create(input: { email: string; name: string; role: OperatorRole; passwordHash: string; mustChangePassword?: boolean }): Promise<OperatorRecord>;
  update(id: string, patch: OperatorPatch): Promise<OperatorRecord | null>;
}

/** What the admin area may know about an operator: never the password or the authenticator secret. */
export interface PublicOperator {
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

export const publicOperator = (o: OperatorRecord): PublicOperator => ({
  id: o.id,
  email: o.email,
  name: o.name,
  role: o.role,
  isActive: o.isActive,
  twoStep: !!o.totpEnabledAt,
  mustChangePassword: o.mustChangePassword,
  lastLoginAt: o.lastLoginAt?.toISOString() ?? null,
  createdAt: o.createdAt.toISOString(),
});

export interface AuditEntry {
  id: string;
  at: Date;
  /** Null for a sign-in attempt with an email no operator has. */
  operatorId: string | null;
  operatorEmail: string;
  /** What was done, as "area.verb": "merchant.suspend", "operator.create", "auth.sign_in". */
  action: string;
  tenantId: string | null;
  /** The other thing the action was about: a user, a number, another operator. */
  targetId: string | null;
  /** One line a person can read. */
  summary: string;
  /** The request's fields, with secrets removed. */
  detail: Record<string, unknown>;
  ok: boolean;
  ip: string | null;
}

export type NewAuditEntry = Omit<AuditEntry, "id" | "at"> & { at?: Date };

export interface AuditQuery {
  tenantId?: string;
  operatorId?: string;
  /** Matches the start of the action, so "merchant." finds every merchant change. */
  action?: string;
  /** Entries older than this, for the next page. */
  before?: Date;
  limit?: number;
}

export interface AuditRepository {
  add(entry: NewAuditEntry): Promise<AuditEntry>;
  list(query: AuditQuery): Promise<AuditEntry[]>;
}

/** A note an operator leaves on a merchant, for the rest of the team. Notes are kept, not edited. */
export interface TenantNote {
  id: string;
  tenantId: string;
  operatorId: string;
  operatorName: string;
  body: string;
  createdAt: Date;
}

export interface TenantNoteRepository {
  add(note: Omit<TenantNote, "id" | "createdAt">): Promise<TenantNote>;
  list(tenantId: string, limit?: number): Promise<TenantNote[]>;
}

/** Whether a merchant is served. Kept in tenant.settings.account, next to the other per-tenant switches. */
export const ACCOUNT_STATUSES = ["active", "suspended", "archived"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface AccountState {
  status: AccountStatus;
  /** Why it was suspended or archived. For the team, never shown to the merchant. */
  reason: string;
  changedAt: string | null;
  changedBy: string | null;
}

export function accountState(settings: Record<string, unknown>): AccountState {
  const raw = settings.account;
  if (!raw || typeof raw !== "object") return { status: "active", reason: "", changedAt: null, changedBy: null };
  const s = raw as Record<string, unknown>;
  const status = (ACCOUNT_STATUSES as readonly string[]).includes(s.status as string) ? (s.status as AccountStatus) : "active";
  return { status, reason: typeof s.reason === "string" ? s.reason : "", changedAt: typeof s.changedAt === "string" ? s.changedAt : null, changedBy: typeof s.changedBy === "string" ? s.changedBy : null };
}

/** A suspended or archived merchant serves nothing: no sign-in, no public pages, no replies on WhatsApp. */
export const accountActive = (settings: Record<string, unknown>): boolean => accountState(settings).status === "active";

/** Who to call at the merchant. Kept in tenant.settings.contact. */
export interface MerchantContact {
  name: string;
  phone: string;
  email: string;
}

export function merchantContact(settings: Record<string, unknown>): MerchantContact {
  const s = (settings.contact && typeof settings.contact === "object" ? settings.contact : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  return { name: text(s.name), phone: text(s.phone), email: text(s.email) };
}

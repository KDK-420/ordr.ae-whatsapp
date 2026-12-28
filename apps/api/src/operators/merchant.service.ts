import { Inject, Injectable, Optional } from "@nestjs/common";
import type { Tenant } from "@ordr/domain";
import { AuthService, type LoginResult } from "../auth/auth.service";
import { hashPassword } from "../auth/password";
import type { BlueprintRegistry, CatalogRepository, ConversationRepository, NumberPoolRepository, OrderRepository, TenantRepository, UserRecord, UserRepository } from "../ports";
import { demoSettings } from "../suite/types";
import { TOKENS } from "../tokens";
import { AuditService } from "./audit.service";
import { temporaryOperatorPassword } from "./operator.service";
import { type AccountState, type AccountStatus, accountState, type MerchantContact, merchantContact, type OperatorRecord, type TenantNote, type TenantNoteRepository } from "./types";

export class MerchantError extends Error {
  constructor(
    readonly code: "not_found" | "conflict" | "invalid",
    message: string,
  ) {
    super(message);
  }
}

export interface MerchantUser {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
}

export interface MerchantLine {
  id: string;
  name: string;
  slug: string;
  blueprintId: string;
  /** The business type as people read it, and which of the two product groups it is sold under. */
  blueprintName: string;
  group: "small_business" | "enterprise";
  status: AccountStatus;
  isDemo: boolean;
  number: string | null;
  owners: Array<{ email: string; name: string }>;
  users: number;
  createdAt: string | null;
}

export interface MerchantDetail {
  tenant: { id: string; name: string; slug: string; blueprintId: string; blueprintName: string; defaultLanguage: string; timezone: string; createdAt: string | null };
  account: AccountState;
  contact: MerchantContact;
  demo: { isDemo: boolean; retired: boolean };
  modules: string[];
  numbers: Array<{ id: string; displayPhone: string; label: string | null; phoneNumberId: string }>;
  /** The WhatsApp number the merchant answers on, when it has one that did not come from the pool (older merchants). */
  channel: { displayPhone: string; phoneNumberId: string } | null;
  users: MerchantUser[];
  notes: Array<{ id: string; body: string; operatorName: string; createdAt: string }>;
  links: { dashboard: string; store: string };
}

const publicUser = (u: UserRecord): MerchantUser => ({ id: u.id, email: u.email, name: u.name, role: u.role, isActive: u.isActive, lastLoginAt: u.lastLoginAt?.toISOString() ?? null });
const noteLine = (n: TenantNote) => ({ id: n.id, body: n.body, operatorName: n.operatorName, createdAt: n.createdAt.toISOString() });

/** How many of each record an export carries at most. Said in the file itself, so a cut is never silent. */
const EXPORT_LIMIT = 5000;

/** What an operator does to one merchant: its details, whether it is served, its people, and looking at it as its owner. */
@Injectable()
export class MerchantService {
  constructor(
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Inject(TOKENS.UserRepository) private readonly users: UserRepository,
    @Inject(TOKENS.NumberPoolRepository) private readonly numbers: NumberPoolRepository,
    @Inject(TOKENS.BlueprintRegistry) private readonly blueprints: BlueprintRegistry,
    @Inject(TOKENS.TenantNoteRepository) private readonly notes: TenantNoteRepository,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Optional() @Inject(TOKENS.CatalogRepository) private readonly catalog?: CatalogRepository,
    @Optional() @Inject(TOKENS.OrderRepository) private readonly orders?: OrderRepository,
    @Optional() @Inject(TOKENS.ConversationRepository) private readonly conversations?: ConversationRepository,
  ) {}

  /** Every merchant, newest first, with what the list needs. */
  async list(): Promise<MerchantLine[]> {
    const rows = await this.tenants.list();
    const pool = await this.numbers.list();
    return Promise.all(
      rows.map(async ({ tenant, channel, createdAt }) => {
        const users = await this.users.listByTenant(tenant.id);
        const pooled = pool.find((n) => n.tenantId === tenant.id);
        const blueprint = this.blueprints.get(tenant.blueprintId);
        return {
          id: tenant.id,
          name: tenant.name,
          slug: tenant.slug,
          blueprintId: tenant.blueprintId,
          blueprintName: blueprint?.name ?? tenant.blueprintId,
          group: blueprint?.productGroup ?? "small_business",
          status: accountState(tenant.settings).status,
          isDemo: demoSettings(tenant.settings).isDemo,
          number: pooled?.displayPhone ?? (channel && channel.provider !== "web" ? channel.displayPhone : null),
          owners: users.filter((u) => u.role === "owner" && u.isActive).map((u) => ({ email: u.email, name: u.name })),
          users: users.filter((u) => u.isActive).length,
          createdAt: createdAt?.toISOString() ?? null,
        };
      }),
    );
  }

  async detail(tenantId: string): Promise<MerchantDetail> {
    const tenant = await this.must(tenantId);
    const createdAt = (await this.tenants.list()).find((r) => r.tenant.id === tenantId)?.createdAt ?? null;
    const [users, pool, notes, live] = await Promise.all([this.users.listByTenant(tenantId), this.numbers.list(), this.notes.list(tenantId, 100), this.tenants.findContextById(tenantId)]);
    const pooled = pool.filter((n) => n.tenantId === tenantId);
    const modules = Array.isArray(tenant.settings.modules) ? (tenant.settings.modules as unknown[]).filter((m): m is string => typeof m === "string") : [];
    return {
      tenant: { id: tenant.id, name: tenant.name, slug: tenant.slug, blueprintId: tenant.blueprintId, blueprintName: this.blueprints.get(tenant.blueprintId)?.name ?? tenant.blueprintId, defaultLanguage: tenant.defaultLanguage, timezone: tenant.timezone, createdAt: createdAt?.toISOString() ?? null },
      account: accountState(tenant.settings),
      contact: merchantContact(tenant.settings),
      demo: demoSettings(tenant.settings),
      modules,
      numbers: pooled.map((n) => ({ id: n.id, displayPhone: n.displayPhone, label: n.label ?? null, phoneNumberId: n.phoneNumberId })),
      channel: live && live.channel.provider !== "web" && !pooled.some((n) => n.phoneNumberId === live.channel.phoneNumberId) ? { displayPhone: live.channel.displayPhone, phoneNumberId: live.channel.phoneNumberId } : null,
      users: users.map(publicUser),
      notes: notes.map(noteLine),
      links: { dashboard: `https://${tenant.slug}.ordr.ae/login`, store: `https://${tenant.slug}.ordr.ae` },
    };
  }

  async updateProfile(tenantId: string, patch: { name?: string; defaultLanguage?: string; timezone?: string; contact?: Partial<MerchantContact> }): Promise<MerchantDetail> {
    const tenant = await this.must(tenantId);
    if (patch.timezone !== undefined) {
      try {
        new Intl.DateTimeFormat("en", { timeZone: patch.timezone });
      } catch {
        throw new MerchantError("invalid", `"${patch.timezone}" is not a time zone`);
      }
    }
    if (patch.name !== undefined || patch.defaultLanguage !== undefined || patch.timezone !== undefined) await this.tenants.updateProfile(tenantId, { name: patch.name?.trim(), defaultLanguage: patch.defaultLanguage, timezone: patch.timezone });
    if (patch.contact) await this.tenants.updateSettings(tenantId, { contact: { ...merchantContact(tenant.settings), ...patch.contact } });
    return this.detail(tenantId);
  }

  /**
   * Suspend, reactivate or archive. Suspended and archived both stop everything the merchant's
   * customers and staff can reach; archived also gives its WhatsApp numbers back to the pool.
   * Nothing is deleted in either case.
   */
  async setStatus(tenantId: string, status: AccountStatus, reason: string, operator: OperatorRecord): Promise<MerchantDetail> {
    const tenant = await this.must(tenantId);
    const current = accountState(tenant.settings);
    if (current.status === status) throw new MerchantError("conflict", `this merchant is already ${status}`);
    if (status !== "active" && reason.trim().length < 3) throw new MerchantError("invalid", "say why, so the rest of the team knows");
    const state: AccountState = { status, reason: status === "active" ? "" : reason.trim(), changedAt: new Date().toISOString(), changedBy: operator.email };
    await this.tenants.updateSettings(tenantId, { account: state });
    this.auth.forgetAccount(tenantId);
    if (status === "archived") {
      for (const n of (await this.numbers.list()).filter((x) => x.tenantId === tenantId)) {
        await this.tenants.detachChannel(n.phoneNumberId);
        await this.numbers.setTenant(n.id, null);
      }
    }
    return this.detail(tenantId);
  }

  // ---- the merchant's people ----

  async addUser(tenantId: string, input: { email: string; name: string; role: "owner" | "staff" }): Promise<{ user: MerchantUser; temporaryPassword: string }> {
    await this.must(tenantId);
    const email = input.email.trim().toLowerCase();
    if (await this.users.findByEmail(email)) throw new MerchantError("conflict", `${email} already has an account`);
    const password = temporaryOperatorPassword();
    const user = await this.users.create({ tenantId, email, name: input.name.trim(), role: input.role, passwordHash: hashPassword(password) });
    return { user: publicUser(user), temporaryPassword: password };
  }

  /** A business keeps at least one owner who can sign in. Limited logins (crew, agent) keep their kind. */
  async updateUser(tenantId: string, userId: string, patch: { name?: string; role?: "owner" | "staff"; isActive?: boolean }): Promise<MerchantUser> {
    const user = await this.user(tenantId, userId);
    if (patch.role !== undefined && patch.role !== user.role && user.role !== "owner" && user.role !== "staff") throw new MerchantError("invalid", `a ${user.role} login cannot become ${patch.role}; add a new login for that`);
    const losesOwner = user.role === "owner" && user.isActive && ((patch.role !== undefined && patch.role !== "owner") || patch.isActive === false);
    if (losesOwner) {
      const owners = (await this.users.listByTenant(tenantId)).filter((u) => u.role === "owner" && u.isActive);
      if (owners.length <= 1) throw new MerchantError("invalid", "this is the only owner; make someone else an owner first");
    }
    const saved = await this.users.update(userId, { ...(patch.name !== undefined ? { name: patch.name.trim() } : {}), ...(patch.role !== undefined ? { role: patch.role } : {}), ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}) });
    return publicUser(saved ?? user);
  }

  async resetUserPassword(tenantId: string, userId: string): Promise<{ email: string; temporaryPassword: string }> {
    const user = await this.user(tenantId, userId);
    const password = temporaryOperatorPassword();
    await this.users.update(user.id, { passwordHash: hashPassword(password) });
    return { email: user.email, temporaryPassword: password };
  }

  // ---- notes ----

  async addNote(tenantId: string, body: string, operator: OperatorRecord) {
    await this.must(tenantId);
    return noteLine(await this.notes.add({ tenantId, operatorId: operator.id, operatorName: operator.name, body: body.trim() }));
  }

  // ---- looking at the merchant as its owner ----

  /**
   * Opens the merchant's dashboard for an operator, as the merchant's first active owner. The
   * reason is required and the opening is written to the record before the session exists.
   */
  async open(tenantId: string, reason: string, operator: OperatorRecord, ip: string | null): Promise<LoginResult> {
    const tenant = await this.must(tenantId);
    if (reason.trim().length < 5) throw new MerchantError("invalid", "say why you are opening this merchant");
    const owner = (await this.users.listByTenant(tenantId)).find((u) => u.role === "owner" && u.isActive);
    if (!owner) throw new MerchantError("conflict", "this merchant has no active owner to open it as; add one first");
    const written = await this.audit.record({ id: operator.id, email: operator.email }, "merchant.open", `Opened ${tenant.name} as ${owner.email}: ${reason.trim()}`, { tenantId, targetId: owner.id, detail: { reason: reason.trim() }, ip });
    // Looking into a merchant without a trace is the one thing this must never do.
    if (!written) throw new MerchantError("conflict", "the record could not be written, so the merchant was not opened; try again");
    return this.auth.supportSession(owner, operator);
  }

  // ---- export ----

  /** The merchant's own data as one JSON document. Never passwords, never WhatsApp access tokens. */
  async export(tenantId: string): Promise<Record<string, unknown>> {
    const detail = await this.detail(tenantId);
    const [categories, offerings, orders, conversations] = await Promise.all([
      this.catalog?.listAllCategories(tenantId) ?? [],
      this.catalog?.listAllOfferings(tenantId) ?? [],
      this.orders?.listRecent(tenantId, { limit: EXPORT_LIMIT }) ?? [],
      this.conversations?.listConversations(tenantId, { limit: EXPORT_LIMIT }) ?? [],
    ]);
    const customers = new Map<string, unknown>();
    for (const c of conversations) if (c.customer) customers.set(c.customer.id, c.customer);
    return {
      exportedAt: new Date().toISOString(),
      about: {
        includes: ["profile", "account status", "contact", "users (no passwords)", "WhatsApp numbers (no access tokens)", "notes", "catalogue", `the latest ${EXPORT_LIMIT} orders and bookings at most`, `customers of the latest ${EXPORT_LIMIT} conversations at most`],
        notIncluded: ["message history", "payments and expenses", "stock", "pictures (their links are in the catalogue)"],
        truncated: { orders: orders.length >= EXPORT_LIMIT, customers: conversations.length >= EXPORT_LIMIT },
      },
      profile: detail.tenant,
      account: detail.account,
      contact: detail.contact,
      modules: detail.modules,
      users: detail.users,
      numbers: detail.numbers.map((n) => ({ displayPhone: n.displayPhone, label: n.label })),
      notes: detail.notes,
      catalogue: { categories, offerings },
      orders,
      customers: [...customers.values()],
    };
  }

  private async must(tenantId: string): Promise<Tenant> {
    const tenant = await this.tenants.findById(tenantId);
    if (!tenant) throw new MerchantError("not_found", "merchant not found");
    return tenant;
  }

  private async user(tenantId: string, userId: string): Promise<UserRecord> {
    const user = await this.users.findById(userId);
    if (!user || user.tenantId !== tenantId) throw new MerchantError("not_found", "user not found");
    return user;
  }
}

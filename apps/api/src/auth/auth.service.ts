import { Inject, Injectable, Optional, UnauthorizedException } from "@nestjs/common";
import type { AppConfig } from "../config";
import type { TenantRepository, UserRecord, UserRepository, UserRole } from "../ports";
import { accountActive, type OperatorRepository } from "../operators/types";
import { TOKENS } from "../tokens";
import { hashPassword, verifyPassword } from "./password";
import { signToken, verifyToken } from "./token";

export interface AuthUser {
  id: string;
  tenantId: string;
  email: string;
  name: string;
  role: UserRole;
  /** Always false. The platform's operators have their own accounts and sign in at /admin; the field stays for apps that read it. */
  platformAdmin: boolean;
  /** Set when this is a platform operator looking at the business as its owner, for support. */
  support?: { operatorId: string; operatorName: string; operatorEmail: string };
}

export interface LoginResult {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

/** Verified against when the email is unknown, so a failed login costs the same time either way. */
const DUMMY_HASH = hashPassword("not-a-real-password");

const publicUser = (u: UserRecord): AuthUser => ({ id: u.id, tenantId: u.tenantId, email: u.email, name: u.name, role: u.role, platformAdmin: false });

/** How long an answer about a business being open is reused. A suspension reaches every signed-in member of staff within this time. */
const ACCOUNT_CACHE_MS = 15_000;
const SUSPENDED = "this account is suspended; please contact ordr.ae";

@Injectable()
export class AuthService {
  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.UserRepository) private readonly users: UserRepository,
    @Inject(TOKENS.TenantRepository) private readonly tenants: TenantRepository,
    @Optional() @Inject(TOKENS.OperatorRepository) private readonly operators?: OperatorRepository,
  ) {}

  private readonly open = new Map<string, { open: boolean; at: number }>();

  /** False for a business the platform has suspended or archived. */
  private async accountOpen(tenantId: string): Promise<boolean> {
    const known = this.open.get(tenantId);
    if (known && Date.now() - known.at < ACCOUNT_CACHE_MS) return known.open;
    const tenant = await this.tenants.findById(tenantId);
    const open = !!tenant && accountActive(tenant.settings);
    this.open.set(tenantId, { open, at: Date.now() });
    return open;
  }

  /** Called when a business is suspended or reactivated, so the change does not wait for the cache. */
  forgetAccount(tenantId: string): void {
    this.open.delete(tenantId);
  }

  private get secret(): string {
    return this.config.AUTH_SECRET ?? this.config.META_APP_SECRET;
  }

  /** With `slug` (a business's own app), only that business's logins get in; anyone else gets the same answer as a wrong password. */
  async login(email: string, password: string, slug?: string): Promise<LoginResult> {
    const user = await this.users.findByEmail(email);
    const ok = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
    if (!user || !ok || !user.isActive) throw new UnauthorizedException("invalid email or password");
    if (slug !== undefined && (await this.tenants.findById(user.tenantId))?.slug !== slug.toLowerCase()) throw new UnauthorizedException("invalid email or password");
    // Said only to someone who knows the password, so it tells a stranger nothing.
    if (!(await this.accountOpen(user.tenantId))) throw new UnauthorizedException(SUSPENDED);
    const ttl = this.config.AUTH_TOKEN_TTL_SECONDS;
    const token = signToken({ sub: user.id, tenantId: user.tenantId, role: user.role, email: user.email }, this.secret, ttl);
    await this.users.touchLogin(user.id, new Date());
    return { token, expiresAt: new Date(Date.now() + ttl * 1000).toISOString(), user: publicUser(user) };
  }

  /** A fresh token for someone already signed in (mobile apps call this before the old one runs out). */
  async refresh(userId: string): Promise<LoginResult> {
    const user = await this.users.findById(userId);
    if (!user || !user.isActive || !(await this.accountOpen(user.tenantId))) throw new UnauthorizedException("sign in again");
    const ttl = this.config.AUTH_TOKEN_TTL_SECONDS;
    const token = signToken({ sub: user.id, tenantId: user.tenantId, role: user.role, email: user.email }, this.secret, ttl);
    return { token, expiresAt: new Date(Date.now() + ttl * 1000).toISOString(), user: publicUser(user) };
  }

  /** Resolves a token to its user, or null when the token is invalid, expired, or the user is gone. */
  async authenticate(token: string): Promise<AuthUser | null> {
    const claims = verifyToken(token, this.secret);
    if (!claims) return null;
    // An operator's own session is for the admin area only. It never opens a business's dashboard.
    if (claims.aud !== undefined && claims.aud !== "support") return null;
    const user = await this.users.findById(claims.sub);
    if (!user || !user.isActive) return null;
    if (claims.aud === "support") {
      // The session lasts only while the operator behind it is still allowed to hold it.
      const operator = claims.act ? await this.operators?.findById(claims.act) : null;
      if (!operator || !operator.isActive || operator.sessionVersion !== claims.ver || user.tenantId !== claims.tenantId) return null;
      return { ...publicUser(user), support: { operatorId: operator.id, operatorName: operator.name, operatorEmail: operator.email } };
    }
    if (!(await this.accountOpen(user.tenantId))) return null;
    return publicUser(user);
  }

  /**
   * A short session in which an operator sees a business's dashboard as its owner does. It is a
   * token of its own kind: it cannot be refreshed, it ends when the operator's access ends, and it
   * works for a suspended business too, because that is when support most needs to look.
   */
  supportSession(owner: UserRecord, operator: { id: string; name: string; email: string; sessionVersion: number }): LoginResult {
    const ttl = this.config.SUPPORT_SESSION_TTL_SECONDS;
    const token = signToken({ sub: owner.id, tenantId: owner.tenantId, role: owner.role, email: owner.email, aud: "support", act: operator.id, ver: operator.sessionVersion }, this.secret, ttl);
    return { token, expiresAt: new Date(Date.now() + ttl * 1000).toISOString(), user: { ...publicUser(owner), support: { operatorId: operator.id, operatorName: operator.name, operatorEmail: operator.email } } };
  }
}

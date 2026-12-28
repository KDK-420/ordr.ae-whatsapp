import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable, Logger, type OnModuleInit } from "@nestjs/common";
import { hashPassword, verifyPassword } from "../auth/password";
import { signToken, verifyToken } from "../auth/token";
import type { AppConfig } from "../config";
import { TOKENS } from "../tokens";
import { seal, unseal } from "./secret-box";
import { newTotpSecret, otpauthUrl, verifyTotp } from "./totp";
import { OPERATOR_ROLES, type OperatorRecord, type OperatorRepository, type OperatorRole, type PublicOperator, publicOperator } from "./types";

export type OperatorErrorCode = "unauthorized" | "locked" | "forbidden" | "not_found" | "conflict" | "invalid";

export class OperatorError extends Error {
  constructor(
    readonly code: OperatorErrorCode,
    message: string,
  ) {
    super(message);
  }
}

/** After this many wrong passwords or codes in a row, the account waits. */
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCK_MINUTES = 15;
/** Between the password and the code. */
const CHALLENGE_TTL_SECONDS = 5 * 60;
export const MIN_PASSWORD_LENGTH = 12;
const RECOVERY_CODE_COUNT = 8;

const DUMMY_HASH = hashPassword("not-a-real-password");
const WRONG = "wrong email or password";

export type SignInStart =
  | { step: "code"; challenge: string }
  /** First sign-in: the operator adds the account to an authenticator app, then enters a code from it. */
  | { step: "enroll"; challenge: string; secret: string; otpauthUrl: string };

export interface OperatorSession {
  token: string;
  expiresAt: string;
  operator: PublicOperator;
  /** Present once, when two-step sign-in was just switched on. */
  recoveryCodes?: string[];
}

const hashCode = (code: string): string => createHash("sha256").update(code.toLowerCase().replace(/[^a-z0-9]/g, "")).digest("hex");

function newRecoveryCodes(): string[] {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: RECOVERY_CODE_COUNT }, () => {
    const chars = Array.from(randomBytes(12), (b) => alphabet[b % alphabet.length]).join("");
    return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8)}`;
  });
}

/** 16 characters from an unambiguous alphabet; shown once to the owner who set it. */
export function temporaryOperatorPassword(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(randomBytes(16), (b) => alphabet[b % alphabet.length]).join("");
}

@Injectable()
export class OperatorService implements OnModuleInit {
  private readonly logger = new Logger(OperatorService.name);

  constructor(
    @Inject(TOKENS.Config) private readonly config: AppConfig,
    @Inject(TOKENS.OperatorRepository) private readonly operators: OperatorRepository,
  ) {}

  private get secret(): string {
    return this.config.AUTH_SECRET ?? this.config.META_APP_SECRET;
  }

  /**
   * A new installation has no operator, so nobody could create the first one. When there is none
   * and the seed login is configured, that login becomes the first owner. It never touches an
   * installation that already has an operator.
   */
  async onModuleInit(): Promise<void> {
    try {
      const email = this.config.SEED_ADMIN_EMAIL?.trim().toLowerCase();
      if (!email || !this.config.SEED_ADMIN_PASSWORD) return;
      if ((await this.operators.list()).length > 0) return;
      await this.operators.create({ email, name: this.config.SEED_ADMIN_NAME, role: "owner", passwordHash: hashPassword(this.config.SEED_ADMIN_PASSWORD) });
      this.logger.log(`first operator created for ${email}`);
    } catch (err) {
      this.logger.warn(`could not check for a first operator: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // ---- signing in ----

  /** Step one: email and password. Says nothing about which of the two was wrong. */
  async startSignIn(email: string, password: string, now = new Date()): Promise<SignInStart> {
    const operator = await this.operators.findByEmail(email);
    if (operator && this.isLocked(operator, now)) throw this.locked(operator, now);
    const ok = verifyPassword(password, operator?.passwordHash ?? DUMMY_HASH);
    if (!operator || !operator.isActive) throw new OperatorError("unauthorized", WRONG);
    if (!ok) {
      await this.countFailure(operator, now);
      throw new OperatorError("unauthorized", WRONG);
    }
    const challenge = signToken({ sub: operator.id, tenantId: "", role: operator.role, email: operator.email, aud: "operator-mfa", ver: operator.sessionVersion }, this.secret, CHALLENGE_TTL_SECONDS, now.getTime());
    if (operator.totpEnabledAt && operator.totpSecret) return { step: "code", challenge };
    // Not enrolled yet. The same pending secret is offered until it is confirmed, so reloading the page does not change the QR code.
    let secret = operator.totpSecret ? unseal(operator.totpSecret, this.secret) : null;
    if (!secret) {
      secret = newTotpSecret();
      await this.operators.update(operator.id, { totpSecret: seal(secret, this.secret), totpEnabledAt: null, totpLastStep: null });
    }
    return { step: "enroll", challenge, secret, otpauthUrl: otpauthUrl(secret, operator.email) };
  }

  /** Step two: the code from the authenticator app, or one of the recovery codes. */
  async finishSignIn(challenge: string, code: string, now = new Date()): Promise<OperatorSession> {
    const claims = verifyToken(challenge, this.secret, now.getTime());
    if (!claims || claims.aud !== "operator-mfa") throw new OperatorError("unauthorized", "sign in again");
    const operator = await this.operators.findById(claims.sub);
    if (!operator || !operator.isActive || operator.sessionVersion !== claims.ver) throw new OperatorError("unauthorized", "sign in again");
    if (this.isLocked(operator, now)) throw this.locked(operator, now);
    const secret = operator.totpSecret ? unseal(operator.totpSecret, this.secret) : null;
    if (!secret) throw new OperatorError("unauthorized", "sign in again");

    const enrolling = !operator.totpEnabledAt;
    const step = verifyTotp(secret, code, now.getTime(), operator.totpLastStep);
    let recoveryCodes = operator.recoveryCodes;
    if (step === null) {
      const used = enrolling ? -1 : operator.recoveryCodes.indexOf(hashCode(code));
      if (used < 0) {
        await this.countFailure(operator, now);
        throw new OperatorError("unauthorized", "that code is not right");
      }
      recoveryCodes = operator.recoveryCodes.filter((_, i) => i !== used);
    }
    const fresh = enrolling ? newRecoveryCodes() : undefined;
    const saved = await this.operators.update(operator.id, {
      totpEnabledAt: operator.totpEnabledAt ?? now,
      totpLastStep: step ?? operator.totpLastStep,
      recoveryCodes: fresh ? fresh.map(hashCode) : recoveryCodes,
      failedAttempts: 0,
      lockedUntil: null,
      lastLoginAt: now,
    });
    return { ...this.session(saved ?? operator, now), recoveryCodes: fresh };
  }

  /** Whose sign-in a challenge belongs to, for the record of a refused code. */
  challengeEmail(challenge: string): string | null {
    const claims = verifyToken(challenge, this.secret);
    return claims?.aud === "operator-mfa" ? claims.email : null;
  }

  /** The operator behind a session token, or null when the token is not theirs any more. */
  async authenticate(token: string, now = Date.now()): Promise<OperatorRecord | null> {
    const claims = verifyToken(token, this.secret, now);
    if (!claims || claims.aud !== "operator") return null;
    const operator = await this.operators.findById(claims.sub);
    if (!operator || !operator.isActive || operator.sessionVersion !== claims.ver || !operator.totpEnabledAt) return null;
    return operator;
  }

  /** A session without the sign-in steps. For tests and the command line only. */
  session(operator: OperatorRecord, now = new Date()): OperatorSession {
    const ttl = this.config.OPERATOR_SESSION_TTL_SECONDS;
    const token = signToken({ sub: operator.id, tenantId: "", role: operator.role, email: operator.email, aud: "operator", ver: operator.sessionVersion }, this.secret, ttl, now.getTime());
    return { token, expiresAt: new Date(now.getTime() + ttl * 1000).toISOString(), operator: publicOperator(operator) };
  }

  get sessionSeconds(): number {
    return this.config.OPERATOR_SESSION_TTL_SECONDS;
  }

  private isLocked(operator: OperatorRecord, now: Date): boolean {
    return !!operator.lockedUntil && operator.lockedUntil > now;
  }

  private locked(operator: OperatorRecord, now: Date): OperatorError {
    const minutes = Math.max(1, Math.ceil((operator.lockedUntil!.getTime() - now.getTime()) / 60_000));
    return new OperatorError("locked", `too many wrong attempts; try again in ${minutes} minute${minutes === 1 ? "" : "s"}`);
  }

  private async countFailure(operator: OperatorRecord, now: Date): Promise<void> {
    const failedAttempts = operator.failedAttempts + 1;
    const lock = failedAttempts >= MAX_FAILED_ATTEMPTS;
    await this.operators.update(operator.id, { failedAttempts: lock ? 0 : failedAttempts, lockedUntil: lock ? new Date(now.getTime() + LOCK_MINUTES * 60_000) : operator.lockedUntil });
    if (lock) this.logger.warn(`operator ${operator.email} locked for ${LOCK_MINUTES} minutes after ${MAX_FAILED_ATTEMPTS} wrong attempts`);
  }

  // ---- the operator's own account ----

  /** Ends every other session of this operator and returns a new one for this browser. */
  async changePassword(id: string, currentPassword: string, newPassword: string, now = new Date()): Promise<OperatorSession> {
    const operator = await this.must(id);
    if (!verifyPassword(currentPassword, operator.passwordHash)) throw new OperatorError("forbidden", "the current password is wrong");
    this.checkPassword(newPassword);
    if (verifyPassword(newPassword, operator.passwordHash)) throw new OperatorError("invalid", "choose a password you have not used here");
    const saved = await this.operators.update(id, { passwordHash: hashPassword(newPassword), mustChangePassword: false, sessionVersion: operator.sessionVersion + 1 });
    return this.session(saved!, now);
  }

  /** New recovery codes; the old ones stop working. Needs a code from the authenticator app. */
  async replaceRecoveryCodes(id: string, code: string, now = new Date()): Promise<string[]> {
    const operator = await this.must(id);
    const secret = operator.totpSecret ? unseal(operator.totpSecret, this.secret) : null;
    const step = secret ? verifyTotp(secret, code, now.getTime(), operator.totpLastStep) : null;
    if (step === null) throw new OperatorError("forbidden", "that code is not right");
    const codes = newRecoveryCodes();
    await this.operators.update(id, { recoveryCodes: codes.map(hashCode), totpLastStep: step });
    return codes;
  }

  async signOutEverywhere(id: string): Promise<void> {
    const operator = await this.must(id);
    await this.operators.update(id, { sessionVersion: operator.sessionVersion + 1 });
  }

  // ---- managing the team (owners only; the controller checks) ----

  async list(): Promise<PublicOperator[]> {
    return (await this.operators.list()).map(publicOperator);
  }

  async create(input: { email: string; name: string; role: OperatorRole }): Promise<{ operator: PublicOperator; temporaryPassword: string }> {
    this.checkRole(input.role);
    const email = input.email.trim().toLowerCase();
    if (await this.operators.findByEmail(email)) throw new OperatorError("conflict", `${email} is already an operator`);
    const password = temporaryOperatorPassword();
    const operator = await this.operators.create({ email, name: input.name.trim(), role: input.role, passwordHash: hashPassword(password), mustChangePassword: true });
    return { operator: publicOperator(operator), temporaryPassword: password };
  }

  /** There must always be an owner who can sign in, and nobody removes their own access by accident. */
  async update(actorId: string, id: string, patch: { name?: string; role?: OperatorRole; isActive?: boolean }): Promise<PublicOperator> {
    const target = await this.must(id);
    if (patch.role !== undefined) this.checkRole(patch.role);
    const losesOwner = target.role === "owner" && target.isActive && ((patch.role !== undefined && patch.role !== "owner") || patch.isActive === false);
    if (losesOwner) {
      if (target.id === actorId) throw new OperatorError("invalid", "you cannot remove your own owner access; ask another owner");
      const owners = (await this.operators.list()).filter((o) => o.role === "owner" && o.isActive);
      if (owners.length <= 1) throw new OperatorError("invalid", "there must be at least one active owner");
    }
    const stopsAccess = patch.isActive === false || (patch.role !== undefined && patch.role !== target.role);
    const saved = await this.operators.update(id, {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      // A changed role or a deactivation takes effect now, not when the session runs out.
      ...(stopsAccess ? { sessionVersion: target.sessionVersion + 1 } : {}),
    });
    return publicOperator(saved!);
  }

  async resetPassword(id: string): Promise<{ email: string; temporaryPassword: string }> {
    const target = await this.must(id);
    const password = temporaryOperatorPassword();
    await this.operators.update(id, { passwordHash: hashPassword(password), mustChangePassword: true, sessionVersion: target.sessionVersion + 1, failedAttempts: 0, lockedUntil: null });
    return { email: target.email, temporaryPassword: password };
  }

  /** For an operator who lost their phone: they set the authenticator up again at their next sign-in. */
  async resetTwoStep(id: string): Promise<PublicOperator> {
    const target = await this.must(id);
    const saved = await this.operators.update(id, { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [], sessionVersion: target.sessionVersion + 1, failedAttempts: 0, lockedUntil: null });
    return publicOperator(saved!);
  }

  private async must(id: string): Promise<OperatorRecord> {
    const operator = await this.operators.findById(id);
    if (!operator) throw new OperatorError("not_found", "operator not found");
    return operator;
  }

  private checkRole(role: string): void {
    if (!(OPERATOR_ROLES as readonly string[]).includes(role)) throw new OperatorError("invalid", `unknown role "${role}"`);
  }

  private checkPassword(password: string): void {
    if (password.length < MIN_PASSWORD_LENGTH) throw new OperatorError("invalid", `the password needs at least ${MIN_PASSWORD_LENGTH} characters`);
    if (password.length > 200) throw new OperatorError("invalid", "the password is too long");
  }
}

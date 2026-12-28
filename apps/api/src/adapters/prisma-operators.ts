import { Prisma, type PrismaClient } from "@prisma/client";
import type { AuditEntry, AuditQuery, AuditRepository, NewAuditEntry, OperatorPatch, OperatorRecord, OperatorRepository, OperatorRole, TenantNote, TenantNoteRepository } from "../operators/types";
import { OPERATOR_ROLES } from "../operators/types";

type OperatorRow = Prisma.OperatorGetPayload<object>;
type AuditRow = Prisma.AdminAuditGetPayload<object>;

const toOperator = (r: OperatorRow): OperatorRecord => ({
  id: r.id,
  email: r.email,
  name: r.name,
  passwordHash: r.passwordHash,
  // A role this version does not know is treated as the one that can change nothing.
  role: (OPERATOR_ROLES as readonly string[]).includes(r.role) ? (r.role as OperatorRole) : "readonly",
  isActive: r.isActive,
  totpSecret: r.totpSecret,
  totpEnabledAt: r.totpEnabledAt,
  totpLastStep: r.totpLastStep,
  recoveryCodes: Array.isArray(r.recoveryCodes) ? (r.recoveryCodes as unknown[]).filter((c): c is string => typeof c === "string") : [],
  sessionVersion: r.sessionVersion,
  failedAttempts: r.failedAttempts,
  lockedUntil: r.lockedUntil,
  mustChangePassword: r.mustChangePassword,
  lastLoginAt: r.lastLoginAt,
  createdAt: r.createdAt,
});

const toAudit = (r: AuditRow): AuditEntry => ({
  id: r.id,
  at: r.at,
  operatorId: r.operatorId,
  operatorEmail: r.operatorEmail,
  action: r.action,
  tenantId: r.tenantId,
  targetId: r.targetId,
  summary: r.summary,
  detail: r.detail && typeof r.detail === "object" && !Array.isArray(r.detail) ? (r.detail as Record<string, unknown>) : {},
  ok: r.ok,
  ip: r.ip,
});

export class PrismaOperatorRepository implements OperatorRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findById(id: string): Promise<OperatorRecord | null> {
    const row = await this.prisma.operator.findUnique({ where: { id } });
    return row ? toOperator(row) : null;
  }

  async findByEmail(email: string): Promise<OperatorRecord | null> {
    const row = await this.prisma.operator.findUnique({ where: { email: email.trim().toLowerCase() } });
    return row ? toOperator(row) : null;
  }

  async list(): Promise<OperatorRecord[]> {
    return (await this.prisma.operator.findMany({ orderBy: { createdAt: "asc" } })).map(toOperator);
  }

  async create(input: { email: string; name: string; role: OperatorRole; passwordHash: string; mustChangePassword?: boolean }): Promise<OperatorRecord> {
    return toOperator(await this.prisma.operator.create({ data: { email: input.email.trim().toLowerCase(), name: input.name, role: input.role, passwordHash: input.passwordHash, mustChangePassword: input.mustChangePassword ?? false } }));
  }

  async update(id: string, patch: OperatorPatch): Promise<OperatorRecord | null> {
    try {
      return toOperator(await this.prisma.operator.update({ where: { id }, data: { ...patch, email: patch.email?.trim().toLowerCase() } }));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") return null;
      throw err;
    }
  }
}

export class PrismaAuditRepository implements AuditRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async add(entry: NewAuditEntry): Promise<AuditEntry> {
    return toAudit(
      await this.prisma.adminAudit.create({
        data: { at: entry.at, operatorId: entry.operatorId, operatorEmail: entry.operatorEmail, action: entry.action, tenantId: entry.tenantId, targetId: entry.targetId, summary: entry.summary, detail: entry.detail as Prisma.InputJsonValue, ok: entry.ok, ip: entry.ip },
      }),
    );
  }

  async list(query: AuditQuery): Promise<AuditEntry[]> {
    const rows = await this.prisma.adminAudit.findMany({
      where: { tenantId: query.tenantId, operatorId: query.operatorId, action: query.action ? { startsWith: query.action } : undefined, at: query.before ? { lt: query.before } : undefined },
      orderBy: [{ at: "desc" }, { id: "desc" }],
      take: query.limit ?? 50,
    });
    return rows.map(toAudit);
  }
}

export class PrismaTenantNoteRepository implements TenantNoteRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async add(note: Omit<TenantNote, "id" | "createdAt">): Promise<TenantNote> {
    return this.prisma.tenantNote.create({ data: note });
  }

  async list(tenantId: string, limit = 100): Promise<TenantNote[]> {
    return this.prisma.tenantNote.findMany({ where: { tenantId }, orderBy: { createdAt: "desc" }, take: limit });
  }
}

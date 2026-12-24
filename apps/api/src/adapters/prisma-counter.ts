import type { PrismaClient } from "@prisma/client";
import type { CounterRepository, CounterSessionRecord, CounterStaffRecord } from "../ports";

const toStaff = (r: { id: string; tenantId: string; number: number; name: string; pinHash: string; isActive: boolean; sortOrder: number }): CounterStaffRecord => ({
  id: r.id,
  tenantId: r.tenantId,
  number: r.number,
  name: r.name,
  pinHash: r.pinHash,
  isActive: r.isActive,
  sortOrder: r.sortOrder,
});

const toSession = (r: { id: string; tenantId: string; staffId: string | null; userId: string | null; csrf: string; createdAt: Date; lastSeenAt: Date }): CounterSessionRecord => ({
  id: r.id,
  tenantId: r.tenantId,
  staffId: r.staffId ?? undefined,
  userId: r.userId ?? undefined,
  csrf: r.csrf,
  createdAt: r.createdAt.toISOString(),
  lastSeenAt: r.lastSeenAt.toISOString(),
});

export class PrismaCounterRepository implements CounterRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listStaff(tenantId: string): Promise<CounterStaffRecord[]> {
    const rows = await this.prisma.counterStaff.findMany({ where: { tenantId }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
    return rows.map(toStaff);
  }

  async findStaffByNumber(tenantId: string, number: number): Promise<CounterStaffRecord | null> {
    const r = await this.prisma.counterStaff.findUnique({ where: { tenantId_number: { tenantId, number } } });
    return r ? toStaff(r) : null;
  }

  async findStaffById(id: string): Promise<CounterStaffRecord | null> {
    const r = await this.prisma.counterStaff.findUnique({ where: { id } });
    return r ? toStaff(r) : null;
  }

  async createSession(input: { tenantId: string; staffId?: string; userId?: string; tokenHash: string; csrf: string }): Promise<CounterSessionRecord> {
    const r = await this.prisma.counterSession.create({ data: { tenantId: input.tenantId, staffId: input.staffId ?? null, userId: input.userId ?? null, tokenHash: input.tokenHash, csrf: input.csrf } });
    return toSession(r);
  }

  async findSessionByTokenHash(tokenHash: string): Promise<CounterSessionRecord | null> {
    const r = await this.prisma.counterSession.findUnique({ where: { tokenHash } });
    return r ? toSession(r) : null;
  }

  async touchSession(id: string, at: Date): Promise<void> {
    await this.prisma.counterSession.updateMany({ where: { id }, data: { lastSeenAt: at } });
  }

  async deleteSession(id: string): Promise<void> {
    await this.prisma.counterSession.deleteMany({ where: { id } });
  }

  async recordFailure(input: { tenantId: string; who: string; ip: string; at: Date }): Promise<void> {
    await this.prisma.counterSignInAttempt.create({ data: { tenantId: input.tenantId, who: input.who, ip: input.ip, at: input.at } });
  }

  async countFailures(tenantId: string, ip: string, since: Date, who?: string): Promise<number> {
    return this.prisma.counterSignInAttempt.count({ where: { tenantId, ip, at: { gte: since }, ...(who ? { who } : {}) } });
  }

  async clearFailures(tenantId: string, ip: string, who: string): Promise<void> {
    await this.prisma.counterSignInAttempt.deleteMany({ where: { tenantId, ip, who } });
  }

  async catalogVersion(tenantId: string): Promise<string> {
    const [offering, category] = await Promise.all([
      this.prisma.offering.aggregate({ where: { tenantId }, _max: { updatedAt: true } }),
      this.prisma.category.aggregate({ where: { tenantId }, _max: { updatedAt: true } }),
    ]);
    const newest = Math.max(offering._max.updatedAt?.getTime() ?? 0, category._max.updatedAt?.getTime() ?? 0);
    return String(Math.floor(newest / 1000));
  }
}

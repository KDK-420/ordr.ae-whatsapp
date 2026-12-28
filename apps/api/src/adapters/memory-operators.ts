import { randomUUID } from "node:crypto";
import type { AuditEntry, AuditQuery, AuditRepository, NewAuditEntry, OperatorPatch, OperatorRecord, OperatorRepository, OperatorRole, TenantNote, TenantNoteRepository } from "../operators/types";

/** Operators in process memory, for tests and the dev servers. Same rules as the database. */
export class InMemoryOperatorRepository implements OperatorRepository {
  readonly operators: OperatorRecord[] = [];

  async findById(id: string): Promise<OperatorRecord | null> {
    const o = this.operators.find((x) => x.id === id);
    return o ? { ...o, recoveryCodes: [...o.recoveryCodes] } : null;
  }

  async findByEmail(email: string): Promise<OperatorRecord | null> {
    const key = email.trim().toLowerCase();
    const o = this.operators.find((x) => x.email === key);
    return o ? { ...o, recoveryCodes: [...o.recoveryCodes] } : null;
  }

  async list(): Promise<OperatorRecord[]> {
    return this.operators.map((o) => ({ ...o, recoveryCodes: [...o.recoveryCodes] })).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  }

  async create(input: { email: string; name: string; role: OperatorRole; passwordHash: string; mustChangePassword?: boolean }): Promise<OperatorRecord> {
    const email = input.email.trim().toLowerCase();
    if (this.operators.some((o) => o.email === email)) throw new Error(`operator ${email} already exists`);
    const operator: OperatorRecord = {
      id: `op_${randomUUID()}`,
      email,
      name: input.name,
      passwordHash: input.passwordHash,
      role: input.role,
      isActive: true,
      totpSecret: null,
      totpEnabledAt: null,
      totpLastStep: null,
      recoveryCodes: [],
      sessionVersion: 1,
      failedAttempts: 0,
      lockedUntil: null,
      mustChangePassword: input.mustChangePassword ?? false,
      lastLoginAt: null,
      createdAt: new Date(),
    };
    this.operators.push(operator);
    return { ...operator };
  }

  async update(id: string, patch: OperatorPatch): Promise<OperatorRecord | null> {
    const o = this.operators.find((x) => x.id === id);
    if (!o) return null;
    Object.assign(o, patch);
    return { ...o, recoveryCodes: [...o.recoveryCodes] };
  }
}

export class InMemoryAuditRepository implements AuditRepository {
  readonly entries: AuditEntry[] = [];

  async add(entry: NewAuditEntry): Promise<AuditEntry> {
    const saved: AuditEntry = { ...entry, id: `aud_${randomUUID()}`, at: entry.at ?? new Date() };
    this.entries.push(saved);
    return saved;
  }

  async list(query: AuditQuery): Promise<AuditEntry[]> {
    return this.entries
      .filter((e) => (!query.tenantId || e.tenantId === query.tenantId) && (!query.operatorId || e.operatorId === query.operatorId) && (!query.action || e.action.startsWith(query.action)) && (!query.before || e.at < query.before))
      .sort((a, b) => b.at.getTime() - a.at.getTime() || this.entries.indexOf(b) - this.entries.indexOf(a))
      .slice(0, query.limit ?? 50);
  }
}

export class InMemoryTenantNoteRepository implements TenantNoteRepository {
  readonly notes: TenantNote[] = [];

  async add(note: Omit<TenantNote, "id" | "createdAt">): Promise<TenantNote> {
    const saved: TenantNote = { ...note, id: `note_${randomUUID()}`, createdAt: new Date() };
    this.notes.push(saved);
    return saved;
  }

  async list(tenantId: string, limit = 100): Promise<TenantNote[]> {
    return this.notes.filter((n) => n.tenantId === tenantId).reverse().slice(0, limit);
  }
}

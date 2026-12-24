import type { CounterRepository, CounterSessionRecord, CounterStaffRecord } from "../ports";

let seq = 0;
const nextId = (p: string) => `${p}_${++seq}`;

export class InMemoryCounterRepository implements CounterRepository {
  /** What `catalogVersion` answers; tests set it to prove the screen reloads on a change. */
  version = "0";
  readonly staff: CounterStaffRecord[] = [];
  readonly sessions: Array<CounterSessionRecord & { tokenHash: string }> = [];
  readonly failures: Array<{ tenantId: string; who: string; ip: string; at: Date }> = [];

  constructor(staff: CounterStaffRecord[] = []) {
    this.staff.push(...staff);
  }

  async listStaff(tenantId: string): Promise<CounterStaffRecord[]> {
    return this.staff
      .filter((s) => s.tenantId === tenantId)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      .map((s) => ({ ...s }));
  }

  async findStaffByNumber(tenantId: string, number: number): Promise<CounterStaffRecord | null> {
    const s = this.staff.find((x) => x.tenantId === tenantId && x.number === number);
    return s ? { ...s } : null;
  }

  async findStaffById(id: string): Promise<CounterStaffRecord | null> {
    const s = this.staff.find((x) => x.id === id);
    return s ? { ...s } : null;
  }

  async createSession(input: { tenantId: string; staffId?: string; userId?: string; tokenHash: string; csrf: string }): Promise<CounterSessionRecord> {
    const now = new Date().toISOString();
    const s = { id: nextId("cs"), ...input, createdAt: now, lastSeenAt: now };
    this.sessions.push(s);
    const { tokenHash: _t, ...rec } = s;
    return { ...rec };
  }

  async findSessionByTokenHash(tokenHash: string): Promise<CounterSessionRecord | null> {
    const s = this.sessions.find((x) => x.tokenHash === tokenHash);
    if (!s) return null;
    const { tokenHash: _t, ...rec } = s;
    return { ...rec };
  }

  async touchSession(id: string, at: Date): Promise<void> {
    const s = this.sessions.find((x) => x.id === id);
    if (s) s.lastSeenAt = at.toISOString();
  }

  async deleteSession(id: string): Promise<void> {
    const i = this.sessions.findIndex((x) => x.id === id);
    if (i >= 0) this.sessions.splice(i, 1);
  }

  async recordFailure(input: { tenantId: string; who: string; ip: string; at: Date }): Promise<void> {
    this.failures.push({ ...input });
  }

  async countFailures(tenantId: string, ip: string, since: Date, who?: string): Promise<number> {
    return this.failures.filter((f) => f.tenantId === tenantId && f.ip === ip && f.at >= since && (who === undefined || f.who === who)).length;
  }

  async catalogVersion(_tenantId: string): Promise<string> {
    return this.version;
  }

  async clearFailures(tenantId: string, ip: string, who: string): Promise<void> {
    for (let i = this.failures.length - 1; i >= 0; i--) {
      const f = this.failures[i];
      if (f && f.tenantId === tenantId && f.ip === ip && f.who === who) this.failures.splice(i, 1);
    }
  }
}

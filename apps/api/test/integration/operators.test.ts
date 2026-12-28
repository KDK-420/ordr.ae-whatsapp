import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaTenantRepository, PrismaUserRepository } from "../../src/adapters/prisma";
import { PrismaAuditRepository, PrismaOperatorRepository, PrismaTenantNoteRepository } from "../../src/adapters/prisma-operators";

const prisma = new PrismaClient();
const suffix = Date.now().toString(36);
const tenantIds: string[] = [];

afterAll(async () => {
  await prisma.adminAudit.deleteMany({ where: { operatorEmail: { endsWith: `${suffix}@x.test` } } });
  await prisma.operator.deleteMany({ where: { email: { endsWith: `${suffix}@x.test` } } });
  await prisma.tenantNote.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.user.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await prisma.$disconnect();
});

describe("Prisma operators, the record and merchant notes", () => {
  it("stores an operator, its two-step state and its lock", async () => {
    const operators = new PrismaOperatorRepository(prisma);
    const made = await operators.create({ email: `  Ops-${suffix}@X.test `, name: "Ops", role: "support", passwordHash: "h", mustChangePassword: true });
    expect(made).toMatchObject({ email: `ops-${suffix}@x.test`, role: "support", isActive: true, mustChangePassword: true, totpSecret: null, totpEnabledAt: null, recoveryCodes: [], sessionVersion: 1, failedAttempts: 0 });
    expect((await operators.findByEmail(`OPS-${suffix}@x.test`))?.id).toBe(made.id);

    const until = new Date(Date.now() + 60_000);
    const saved = await operators.update(made.id, { totpSecret: "sealed", totpEnabledAt: new Date(), totpLastStep: 56_000_000, recoveryCodes: ["a", "b"], sessionVersion: 3, lockedUntil: until, role: "owner" });
    expect(saved).toMatchObject({ totpSecret: "sealed", totpLastStep: 56_000_000, recoveryCodes: ["a", "b"], sessionVersion: 3, role: "owner" });
    expect(saved!.lockedUntil!.getTime()).toBe(until.getTime());
    expect((await operators.update(made.id, { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [], lockedUntil: null }))?.totpEnabledAt).toBeNull();
    expect((await operators.list()).some((o) => o.id === made.id)).toBe(true);
    expect(await operators.update("nope", { name: "x" })).toBeNull();
    await expect(operators.create({ email: `ops-${suffix}@x.test`, name: "Twice", role: "owner", passwordHash: "h" })).rejects.toThrow();
  });

  it("keeps the record newest first and filters it", async () => {
    const audit = new PrismaAuditRepository(prisma);
    const who = { operatorId: null, operatorEmail: `audit-${suffix}@x.test`, targetId: null, ip: "10.0.0.1" };
    const t0 = Date.now() - 10_000;
    await audit.add({ ...who, at: new Date(t0), action: "merchant.update", tenantId: `ten-${suffix}`, summary: "one", detail: { name: "A" }, ok: true });
    await audit.add({ ...who, at: new Date(t0 + 1000), action: "merchant.status", tenantId: `ten-${suffix}`, summary: "two", detail: {}, ok: false });
    await audit.add({ ...who, at: new Date(t0 + 2000), action: "number.add", tenantId: null, summary: "three", detail: {}, ok: true });

    const mine = (await audit.list({ limit: 200 })).filter((e) => e.operatorEmail === who.operatorEmail);
    expect(mine.map((e) => e.summary)).toEqual(["three", "two", "one"]);
    expect(mine[2]).toMatchObject({ detail: { name: "A" }, ok: true, ip: "10.0.0.1" });
    expect((await audit.list({ tenantId: `ten-${suffix}` })).map((e) => e.summary)).toEqual(["two", "one"]);
    expect((await audit.list({ tenantId: `ten-${suffix}`, action: "merchant.st" })).map((e) => e.summary)).toEqual(["two"]);
    expect((await audit.list({ tenantId: `ten-${suffix}`, before: new Date(t0 + 1000) })).map((e) => e.summary)).toEqual(["one"]);
    expect(await audit.list({ tenantId: `ten-${suffix}`, limit: 1 })).toHaveLength(1);
  });

  it("keeps notes per merchant, renames a merchant and remembers the last sign-in", async () => {
    const tenants = new PrismaTenantRepository(prisma, 0);
    const t = await tenants.create({ name: "Notes", slug: `notes-${suffix}`, blueprintId: "grocery" });
    tenantIds.push(t.id);
    const notes = new PrismaTenantNoteRepository(prisma);
    await notes.add({ tenantId: t.id, operatorId: "op1", operatorName: "Ops", body: "first" });
    await notes.add({ tenantId: t.id, operatorId: "op1", operatorName: "Ops", body: "second" });
    expect((await notes.list(t.id)).map((n) => n.body)).toEqual(["second", "first"]);
    expect(await notes.list("someone-else")).toEqual([]);

    expect(await tenants.updateProfile(t.id, { name: "Notes & Co", timezone: "Asia/Riyadh" })).toMatchObject({ name: "Notes & Co", timezone: "Asia/Riyadh", defaultLanguage: "en", slug: `notes-${suffix}` });
    expect(await tenants.updateProfile("nope", { name: "x" })).toBeNull();
    expect((await tenants.list()).find((r) => r.tenant.id === t.id)?.createdAt).toBeInstanceOf(Date);

    const users = new PrismaUserRepository(prisma);
    const u = await users.create({ tenantId: t.id, email: `owner-${suffix}@x.test`, name: "O", role: "owner", passwordHash: "h" });
    expect(u.lastLoginAt).toBeNull();
    const at = new Date();
    await users.touchLogin(u.id, at);
    expect((await users.findById(u.id))?.lastLoginAt?.getTime()).toBe(at.getTime());
  });
});

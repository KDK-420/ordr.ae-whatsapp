import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaStaffingRepository } from "../../src/adapters/prisma-staffing";
import { DuplicatePhoneError } from "../../src/staffing/types";

const prisma = new PrismaClient();
const repo = new PrismaStaffingRepository(prisma);
const suffix = Date.now().toString(36);
let tenantId = "";
const NOW = new Date("2026-12-07T04:00:00.000Z");
/** Sunday 20 December: report 17:00, pack up by 23:30 Dubai time. */
const window = { startAt: new Date("2026-12-20T13:00:00.000Z"), endAt: new Date("2026-12-20T19:30:00.000Z") };
const expiresAt = new Date(NOW.getTime() + 180 * 60_000);

beforeAll(async () => {
  tenantId = (await prisma.tenant.create({ data: { name: "Staffing IT", slug: `staffing-it-${suffix}`, blueprintId: "events" } })).id;
});

afterAll(async () => {
  const where = { tenantId };
  await prisma.staffAssignment.deleteMany({ where });
  await prisma.staffLeave.deleteMany({ where });
  await prisma.eventBooking.deleteMany({ where });
  await prisma.staffMember.deleteMany({ where });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.$disconnect();
});

const event = (orderId: string, baristas: number) => repo.saveEvent({ orderId, tenantId, eventType: "Wedding", emirate: "Dubai", venue: "Example Ballroom", depositMinor: 80000, requirements: [{ role: "barista", count: baristas }], setupMinutes: 60, dismantleMinutes: 30 });
const person = (n: number) => repo.createStaff(tenantId, { name: `Barista ${n}`, phone: `00055509${suffix.slice(-4)}${n}`.replace(/\D/g, "0"), roles: ["barista"] });

describe("Event staffing on Postgres", () => {
  it("keeps the team, their days off and an event's details", async () => {
    const a = await person(1);
    expect(a).toMatchObject({ name: "Barista 1", roles: ["barista"], isActive: true });
    await expect(repo.createStaff(tenantId, { name: "Twin", phone: a.phone, roles: ["assistant"] })).rejects.toBeInstanceOf(DuplicatePhoneError);
    expect(await repo.findStaffByPhone(tenantId, a.phone)).toMatchObject({ id: a.id });
    expect((await repo.updateStaff(tenantId, a.id, { roles: ["barista", "supervisor"], language: "ar" }))!).toMatchObject({ roles: ["barista", "supervisor"], language: "ar" });

    const leave = await repo.addLeave(tenantId, { staffId: a.id, fromDate: "2026-12-24", toDate: "2026-12-26", note: "Family" });
    expect(await repo.listLeave(tenantId, { onOrAfter: "2026-12-25" })).toHaveLength(1);
    expect(await repo.listLeave(tenantId, { onOrAfter: "2026-12-27" })).toHaveLength(0);
    expect(await repo.removeLeave(tenantId, leave.id)).toBe(true);

    const saved = await event(`ord_a_${suffix}`, 2);
    expect(saved).toMatchObject({ venue: "Example Ballroom", depositMinor: 80000, requirements: [{ role: "barista", count: 2 }], setupMinutes: 60 });
    const patched = await repo.patchEvent(tenantId, saved.orderId, { venue: "Example Garden", shortageAlertedAt: NOW.toISOString() });
    expect(patched).toMatchObject({ venue: "Example Garden", shortageAlertedAt: NOW.toISOString() });
    expect((await repo.patchEvent(tenantId, saved.orderId, { clearShortage: true }))!.shortageAlertedAt).toBeUndefined();
    expect(await repo.getEvent("another-tenant", saved.orderId)).toBeNull();
  });

  it("never overfills a role when everyone says yes at the same moment", async () => {
    const orderId = `ord_race_${suffix}`;
    await event(orderId, 2);
    const people = await Promise.all([11, 12, 13, 14, 15].map(person));
    const invites = await Promise.all(people.map((p) => repo.invite({ tenantId, orderId, staffId: p.id, role: "barista", ...window, expiresAt, now: NOW })));
    expect(invites.every((i) => i.status === "invited")).toBe(true);
    // Asking again does not add a second row for the same person.
    expect((await repo.invite({ tenantId, orderId, staffId: people[0]!.id, role: "barista", ...window, expiresAt, now: NOW })).id).toBe(invites[0]!.id);

    const outcomes = (await Promise.all(invites.map((i) => repo.accept(tenantId, i.id, NOW)))).map((r) => r.outcome);
    expect(outcomes.filter((o) => o === "accepted")).toHaveLength(2);
    expect(outcomes.filter((o) => o === "full")).toHaveLength(3);
    expect(await repo.listAssignments(tenantId, { orderId, statuses: ["accepted"] })).toHaveLength(2);
    // A second yes from someone already on it changes nothing: there is no open invitation left to take.
    const on = (await repo.listAssignments(tenantId, { orderId, statuses: ["accepted"] }))[0]!;
    expect((await repo.accept(tenantId, on.id, NOW)).outcome).toBe("gone");
    expect(await repo.listAssignments(tenantId, { orderId, statuses: ["accepted"] })).toHaveLength(2);
  });

  it("never puts one person on two events that overlap, however the answers arrive", async () => {
    const [first, second, later] = [`ord_x_${suffix}`, `ord_y_${suffix}`, `ord_z_${suffix}`];
    await Promise.all([event(first, 1), event(second, 1), event(later, 1)]);
    const p = await person(21);
    const overlap = { startAt: new Date("2026-12-20T15:00:00.000Z"), endAt: new Date("2026-12-20T21:00:00.000Z") };
    const nextDay = { startAt: new Date("2026-12-21T13:00:00.000Z"), endAt: new Date("2026-12-21T19:30:00.000Z") };
    const a = await repo.invite({ tenantId, orderId: first, staffId: p.id, role: "barista", ...window, expiresAt, now: NOW });
    const b = await repo.invite({ tenantId, orderId: second, staffId: p.id, role: "barista", ...overlap, expiresAt, now: NOW });
    const c = await repo.invite({ tenantId, orderId: later, staffId: p.id, role: "barista", ...nextDay, expiresAt, now: NOW });

    const [ra, rb] = await Promise.all([repo.accept(tenantId, a.id, NOW), repo.accept(tenantId, b.id, NOW)]);
    expect([ra.outcome, rb.outcome].sort()).toEqual(["accepted", "conflict"]);
    // The next day is free.
    expect((await repo.accept(tenantId, c.id, NOW)).outcome).toBe("accepted");
    // Assigning by hand runs the same check.
    const loser = ra.outcome === "accepted" ? second : first;
    const loserWindow = ra.outcome === "accepted" ? overlap : window;
    expect((await repo.assign({ tenantId, orderId: loser, staffId: p.id, role: "barista", ...loserWindow, now: NOW })).outcome).toBe("conflict");

    // An invitation that ran out, or an event that was called off, cannot be accepted any more.
    const q = await person(22);
    const late = await repo.invite({ tenantId, orderId: loser, staffId: q.id, role: "barista", ...loserWindow, expiresAt, now: NOW });
    expect((await repo.dueExpiry(new Date(expiresAt.getTime() + 60_000))).some((x) => x.id === late.id)).toBe(true);
    await repo.setStatus(tenantId, [late.id], "expired", NOW);
    expect((await repo.accept(tenantId, late.id, NOW)).outcome).toBe("gone");
    // Reminders: accepted places that start within the day ahead, once.
    const due = await repo.dueReminders(new Date("2026-12-19T16:00:00.000Z"), new Date("2026-12-20T16:00:00.000Z"));
    const mine = due.filter((x) => x.tenantId === tenantId && x.staffId === p.id);
    expect(mine).toHaveLength(1);
    await repo.markReminded(tenantId, mine.map((x) => x.id), NOW);
    expect((await repo.dueReminders(new Date("2026-12-19T16:00:00.000Z"), new Date("2026-12-20T16:00:00.000Z"))).filter((x) => x.staffId === p.id)).toHaveLength(0);
  });
});

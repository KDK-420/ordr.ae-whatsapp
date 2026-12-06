import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClassRepository } from "../../src/adapters/prisma-classes";
import { ClassFullError, DuplicateSeatError } from "../../src/classes/types";

const prisma = new PrismaClient();
const repo = new PrismaClassRepository(prisma);
const suffix = Date.now().toString(36);
let tenantId = "";
let scheduleId = "";
const customerId = `cus_cls_${suffix}`;
const date = "2026-12-07";
const startAt = "2026-12-07T13:00:00.000Z";

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: "Classes IT", slug: `classes-it-${suffix}`, blueprintId: "academy" } });
  tenantId = tenant.id;
  scheduleId = (await repo.createSchedule(tenantId, { offeringId: `cls_it_${suffix}`, weekday: 1, startTime: "17:00", durationMinutes: 60, capacity: 3, minAge: 7, level: "Beginner" })).id;
});

afterAll(async () => {
  const where = { tenantId };
  await prisma.classBooking.deleteMany({ where });
  await prisma.classPass.deleteMany({ where });
  await prisma.classPlan.deleteMany({ where });
  await prisma.classException.deleteMany({ where });
  await prisma.classSchedule.deleteMany({ where });
  await prisma.classParticipant.deleteMany({ where });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.$disconnect();
});

const seat = (participantId: string) => ({ tenantId, scheduleId, date, startAt, customerId, participantId, source: "whatsapp" });

describe("Group classes on Postgres", () => {
  it("stores the timetable, participants, plans and called-off sessions", async () => {
    const stored = await repo.getSchedule(tenantId, scheduleId);
    expect(stored).toMatchObject({ weekday: 1, startTime: "17:00", capacity: 3, minAge: 7, level: "Beginner", isActive: true });
    expect(stored!.maxAge).toBeUndefined();
    expect((await repo.updateSchedule(tenantId, scheduleId, { capacity: 3, level: "Starter" }))!.level).toBe("Starter");
    expect(await repo.getSchedule("someone_else", scheduleId)).toBeNull();

    const child = await repo.createParticipant(tenantId, customerId, { name: "Lina", birthYear: 2017 });
    expect(await repo.listParticipants(tenantId, { customerId })).toMatchObject([{ id: child.id, name: "Lina", birthYear: 2017, isActive: true }]);
    await repo.updateParticipant(tenantId, child.id, { isActive: false });
    expect(await repo.listParticipants(tenantId, { customerId })).toHaveLength(0);
    expect(await repo.listParticipants(tenantId, { customerId, includeInactive: true })).toHaveLength(1);

    const plan = await repo.createPlan(tenantId, { name: { en: "10 sessions", ar: "10 حصص" }, sessions: 10, validDays: 90, priceMinor: 80000 });
    expect(await repo.listPlans(tenantId)).toMatchObject([{ id: plan.id, sessions: 10, offeringIds: [], isActive: true }]);

    await repo.addException(tenantId, scheduleId, "2026-12-14", "Hall closed");
    await repo.addException(tenantId, scheduleId, "2026-12-14", "National day");
    expect(await repo.listExceptions(tenantId, "2026-12-01", "2026-12-31")).toMatchObject([{ scheduleId, date: "2026-12-14", note: "National day" }]);
    expect(await repo.listExceptions(tenantId, "2026-12-15", "2026-12-31")).toHaveLength(0);
  });

  it("never seats more than the class holds when many book at the same moment, and queues the rest", async () => {
    const people = await Promise.all(Array.from({ length: 8 }, (_, i) => repo.createParticipant(tenantId, customerId, { name: `Fencer ${i}` })));
    const results = await Promise.all(people.map((p) => repo.takeSeat(seat(p.id), 3, true)));
    expect(results.filter((b) => b.status === "booked")).toHaveLength(3);
    expect(results.filter((b) => b.status === "waitlisted")).toHaveLength(5);

    // The same person cannot hold two places in one session; with the waiting list off, a full class refuses.
    await expect(repo.takeSeat(seat(people[0]!.id), 3, true)).rejects.toBeInstanceOf(DuplicateSeatError);
    const late = await repo.createParticipant(tenantId, customerId, { name: "Latecomer" });
    await expect(repo.takeSeat(seat(late.id), 3, false)).rejects.toBeInstanceOf(ClassFullError);

    // No seat free: nobody moves up. One cancels: exactly the longest-waiting moves up, once.
    expect(await repo.promoteNext(tenantId, scheduleId, date, 3)).toBeNull();
    const seated = results.find((b) => b.status === "booked")!;
    await repo.updateBooking(tenantId, seated.id, { status: "cancelled" });
    const waiting = results.filter((b) => b.status === "waitlisted").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const moved = await Promise.all([repo.promoteNext(tenantId, scheduleId, date, 3), repo.promoteNext(tenantId, scheduleId, date, 3)]);
    expect(moved.filter(Boolean)).toHaveLength(1);
    expect(moved.find(Boolean)!.id).toBe(waiting[0]!.id);
    expect(await repo.listBookings(tenantId, { scheduleId, date, statuses: ["booked"] })).toHaveLength(3);

    // Someone who cancelled may book again; their old row stays as history.
    const again = await repo.takeSeat(seat(seated.participantId), 3, true);
    expect(again.status).toBe("waitlisted");
    expect(await repo.listBookings(tenantId, { participantId: seated.participantId })).toHaveLength(2);
    // By the day a place was booked, whenever its session is.
    expect((await repo.listBookings(tenantId, { createdFrom: new Date(Date.now() - 60_000), createdTo: new Date(Date.now() + 60_000) })).length).toBeGreaterThan(0);
    expect(await repo.listBookings(tenantId, { createdFrom: new Date(Date.now() + 60_000) })).toEqual([]);
    expect(await repo.listBookings(tenantId, { createdTo: new Date(Date.now() - 60_000) })).toEqual([]);
    expect(await repo.listBookings(tenantId, { from: new Date("2026-12-07T00:00:00Z"), to: new Date("2026-12-08T00:00:00Z"), statuses: ["waitlisted"] })).toHaveLength(5);
  });

  it("lets only one of several callers change a place, and promotes the person named", async () => {
    const own = (await repo.createSchedule(tenantId, { offeringId: `cls_it_${suffix}`, weekday: 3, startTime: "17:00", durationMinutes: 60, capacity: 1 })).id;
    const place = (participantId: string) => ({ tenantId, scheduleId: own, date: "2026-12-09", startAt: "2026-12-09T13:00:00.000Z", customerId, participantId, source: "whatsapp" });
    const [a, b, c] = await Promise.all(["A", "B", "C"].map((n) => repo.createParticipant(tenantId, customerId, { name: `Racer ${n}` })));
    const seated = await repo.takeSeat(place(a!.id), 1, true);
    const second = await repo.takeSeat(place(b!.id), 1, true);
    const third = await repo.takeSeat(place(c!.id), 1, true);

    // Six cancellations of the same place at once: one gets the row, five get nothing.
    const cancelled = await Promise.all(Array.from({ length: 6 }, () => repo.updateBooking(tenantId, seated.id, { status: "cancelled" }, ["booked"])));
    expect(cancelled.filter(Boolean)).toHaveLength(1);
    // A pass is attached only while the place is still booked.
    expect(await repo.updateBooking(tenantId, seated.id, { passId: "pass_x" }, ["booked"])).toBeNull();
    expect((await repo.getBooking(tenantId, seated.id))!.passId).toBeUndefined();

    // The caller chose the third in the queue (the second has no pass): that one moves up, stamped with the time given.
    const at = new Date("2026-12-09T12:30:00.000Z");
    expect(await repo.promoteNext(tenantId, own, "2026-12-09", 1, third.id, at)).toMatchObject({ id: third.id, status: "booked", promotedAt: at.toISOString() });
    expect(await repo.promoteNext(tenantId, own, "2026-12-09", 1, second.id, at)).toBeNull();
    expect((await repo.getBooking(tenantId, second.id))!).toMatchObject({ status: "waitlisted" });
    expect((await repo.getBooking(tenantId, second.id))!.promotedAt).toBeUndefined();
  });

  it("takes sessions from a pass one at a time and never below zero", async () => {
    const fencer = await repo.createParticipant(tenantId, customerId, { name: "Pass holder" });
    const pass = await repo.createPass({ tenantId, customerId, participantId: fencer.id, name: "3 sessions", sessionsTotal: 3, validFrom: "2026-12-01", validUntil: "2027-03-01", offeringIds: [], pricePaidMinor: 30000, createdBy: "user:it" });
    expect(pass).toMatchObject({ sessionsUsed: 0, status: "active", sessionsTotal: 3 });

    const taken = await Promise.all(Array.from({ length: 6 }, () => repo.usePass(tenantId, pass.id, 1)));
    expect(taken.filter(Boolean)).toHaveLength(3);
    expect((await repo.getPass(tenantId, pass.id))!.sessionsUsed).toBe(3);
    expect((await repo.usePass(tenantId, pass.id, -1))!.sessionsUsed).toBe(2);

    await repo.setPassStatus(tenantId, pass.id, "cancelled");
    expect(await repo.usePass(tenantId, pass.id, 1)).toBeNull();
    expect(await repo.listPasses(tenantId, { participantId: fencer.id })).toMatchObject([{ id: pass.id, status: "cancelled", sessionsUsed: 2 }]);

    // An unlimited pass has no total to run out of.
    const open = await repo.createPass({ tenantId, customerId, participantId: fencer.id, name: "Monthly", sessionsTotal: null, validFrom: "2026-12-01", validUntil: "2026-12-31", offeringIds: [], pricePaidMinor: 65000 });
    expect((await repo.usePass(tenantId, open.id, 1))!.sessionsUsed).toBe(1);
  });
});

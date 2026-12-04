import { getBlueprint } from "@ordr/blueprints";
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { PrismaConversationRepository, PrismaNumberPoolRepository, PrismaTenantRepository, PrismaUserRepository } from "../../src/adapters/prisma";
import { PrismaClassRepository } from "../../src/adapters/prisma-classes";
import { PrismaCatalogRepository, PrismaResourceRepository } from "../../src/adapters/prisma-catalog";
import { PrismaPropertyRepository } from "../../src/adapters/prisma-stays";
import { PrismaInventoryRepository, PrismaSuiteRepository } from "../../src/adapters/prisma-suite";
import { AdminService } from "../../src/admin/admin.service";
import { ClassService } from "../../src/classes/class.service";

const prisma = new PrismaClient();
const suffix = Date.now().toString(36);
const created: string[] = [];

afterAll(async () => {
  const where = { tenantId: { in: created } };
  await prisma.classBooking.deleteMany({ where });
  await prisma.classPass.deleteMany({ where });
  await prisma.classPlan.deleteMany({ where });
  await prisma.classSchedule.deleteMany({ where });
  await prisma.classParticipant.deleteMany({ where });
  await prisma.resource.deleteMany({ where });
  await prisma.customer.deleteMany({ where });
  await prisma.stockMovement.deleteMany({ where });
  await prisma.stockLevel.deleteMany({ where });
  await prisma.recipeLine.deleteMany({ where });
  await prisma.supplier.deleteMany({ where });
  await prisma.stockItem.deleteMany({ where });
  await prisma.branch.deleteMany({ where });
  await prisma.offering.deleteMany({ where });
  await prisma.category.deleteMany({ where });
  await prisma.user.deleteMany({ where });
  await prisma.tenant.deleteMany({ where: { id: { in: created } } });
  await prisma.$disconnect();
});

describe("Admin: a merchant created with the coffee shop demo, on Postgres", () => {
  it("gets its own menu, stations, stock and every recipe line, including the ones that depend on an option", async () => {
    const inventory = new PrismaInventoryRepository(prisma);
    const suite = new PrismaSuiteRepository(prisma);
    const catalog = new PrismaCatalogRepository(prisma);
    const admin = new AdminService(new PrismaTenantRepository(prisma, 0), new PrismaUserRepository(prisma), catalog, new PrismaResourceRepository(prisma), new PrismaPropertyRepository(prisma), new PrismaNumberPoolRepository(prisma), { get: getBlueprint }, suite, inventory);

    const { tenant } = await admin.createTenant({ name: `Harbour Coffee ${suffix}`, blueprintId: "restaurant", ownerEmail: `owner-${suffix}@harbour.test`, ownerName: "Hana", demoSet: "coffee", swatch: "ocean", modules: ["pos", "kds", "inventory"] });
    created.push(tenant.id);
    expect(tenant.settings).toMatchObject({ modules: ["pos", "kds", "inventory"], theme: { swatch: "ocean" }, vatInclusive: false });

    const offerings = await catalog.listAllOfferings(tenant.id);
    expect(offerings).toHaveLength(14);
    const latte = offerings.find((o) => o.name.en === "Latte")!;
    const optionIds = new Set(latte.modifierGroups.flatMap((g) => g.options.map((o) => o.id)));
    const large = latte.modifierGroups.flatMap((g) => g.options).find((o) => o.name.en === "Large")!;

    // Stored names come back with their languages reordered; the recipes must still find their options.
    const recipes = await inventory.recipes(tenant.id);
    expect(recipes).toHaveLength(60);
    const forLatte = recipes.filter((r) => r.offeringId === latte.id);
    expect(forLatte.filter((r) => r.modifierOptionId).every((r) => optionIds.has(r.modifierOptionId!))).toBe(true);
    expect(forLatte.find((r) => r.modifierOptionId === large.id && r.appliesTo === "takeaway")).toBeDefined();

    const [branch] = await suite.listBranches(tenant.id);
    const categoryIds = new Set((await catalog.listCategories(tenant.id)).map((c) => c.id));
    expect(branch!.stations.map((s) => [s.name, s.categoryIds.length, s.categoryIds.every((c) => categoryIds.has(c))])).toEqual([["Bar", 2, true], ["Bakery", 2, true]]);

    const items = await inventory.listItems(tenant.id);
    expect(items).toHaveLength(16);
    const levels = await inventory.levels(tenant.id, branch!.id);
    const beans = items.find((i) => i.name.startsWith("Arabica"))!;
    expect(levels.get(beans.id)).toBe(24_000);
    expect(await inventory.listSuppliers(tenant.id)).toHaveLength(3);
  });
});
describe("Admin: a merchant created as an academy, on Postgres", () => {
  it("gets class programs that stay classes, a timetable on its own ids, and can take a booking on a pass", async () => {
    const catalog = new PrismaCatalogRepository(prisma);
    const resources = new PrismaResourceRepository(prisma);
    const tenants = new PrismaTenantRepository(prisma, 0);
    const classRepo = new PrismaClassRepository(prisma);
    const admin = new AdminService(tenants, new PrismaUserRepository(prisma), catalog, resources, new PrismaPropertyRepository(prisma), new PrismaNumberPoolRepository(prisma), { get: getBlueprint }, new PrismaSuiteRepository(prisma), new PrismaInventoryRepository(prisma), classRepo);

    const { tenant } = await admin.createTenant({ name: `Blade Academy ${suffix}`, blueprintId: "academy", ownerEmail: `owner-${suffix}@blade.test`, ownerName: "Sami" });
    created.push(tenant.id);
    expect(tenant.settings).toMatchObject({ profile: { address: "Sports Hall, Level 1, Example Sports Centre, Dubai" } });

    const noBus = { publish: async () => undefined, subscribe: () => undefined } as never;
    const noOutbox = { schedule: async () => undefined, append: async () => undefined } as never;
    const classes = new ClassService(classRepo, tenants, catalog, resources, new PrismaConversationRepository(prisma), { get: getBlueprint }, noBus, noOutbox);
    // Monday 7 December 2026, 08:00 in Dubai.
    classes.now = () => new Date("2026-12-07T04:00:00Z");

    const t = await classes.timetable(tenant.id);
    expect(t.programs.map((p) => [p.name.en, p.type])).toEqual([["Kids Foil Beginners", "class"], ["Junior Épée", "class"], ["Adult Sabre", "class"]]);
    expect(t.schedules).toHaveLength(7);
    expect(t.schedules.every((s) => t.programs.some((p) => p.id === s.offeringId) && t.coaches.some((c) => c.id === s.resourceId))).toBe(true);
    expect(t.plans.map((p) => p.name.en)).toEqual(["10 sessions", "Monthly unlimited", "Term, twice a week"]);

    const kidsMonday = (await classes.bookable(tenant.id)).find((s) => s.program.name.en === "Kids Foil Beginners" && s.date === "2026-12-07")!;
    expect(kidsMonday).toMatchObject({ startAt: "2026-12-07T13:00:00.000Z", capacity: 12, seatsLeft: 12, coach: { name: { en: "Coach Omar" } } });
    const child = await classes.addParticipantByPhone(tenant.id, { name: "Lina", birthYear: 2017, phone: "0501112233", parentName: "Huda" });
    await classes.issuePass(tenant.id, { participantId: child.id, planId: t.plans[0]!.id });
    const { booking, pass } = await classes.book({ tenantId: tenant.id, scheduleId: kidsMonday.scheduleId, date: kidsMonday.date, participantId: child.id, customerId: child.customerId, source: "whatsapp" });
    expect(booking.status).toBe("booked");
    expect(pass).toMatchObject({ sessionsLeft: 9 });
    const roster = await classes.roster(tenant.id, kidsMonday.scheduleId, kidsMonday.date);
    expect(roster.session).toMatchObject({ booked: 1, seatsLeft: 11 });
    expect(roster.seats[0]).toMatchObject({ participant: { name: "Lina" }, customer: { name: "Huda", phone: "971501112233" }, pass: { sessionsLeft: 9 } });
    // The coach is teaching then, so that hour is busy for private lessons.
    expect(await classes.busy(tenant.id, new Date("2026-12-07T12:00:00Z"), new Date("2026-12-07T15:00:00Z"))).toHaveLength(1);
  });

  it("loads sample families, passes and a fortnight of class places when asked", async () => {
    const catalog = new PrismaCatalogRepository(prisma);
    const resources = new PrismaResourceRepository(prisma);
    const tenants = new PrismaTenantRepository(prisma, 0);
    const classRepo = new PrismaClassRepository(prisma);
    const conversations = new PrismaConversationRepository(prisma);
    const admin = new AdminService(tenants, new PrismaUserRepository(prisma), catalog, resources, new PrismaPropertyRepository(prisma), new PrismaNumberPoolRepository(prisma), { get: getBlueprint }, new PrismaSuiteRepository(prisma), new PrismaInventoryRepository(prisma), classRepo, conversations);
    const { tenant } = await admin.createTenant({ name: `Sample Academy ${suffix}`, blueprintId: "academy", ownerEmail: `owner-${suffix}@sample.test`, ownerName: "Demo", sampleBookings: true });
    created.push(tenant.id);

    const noBus = { publish: async () => undefined, subscribe: () => undefined } as never;
    const noOutbox = { schedule: async () => undefined, append: async () => undefined } as never;
    const classes = new ClassService(classRepo, tenants, catalog, resources, conversations, { get: getBlueprint }, noBus, noOutbox);
    const people = await classes.allParticipants(tenant.id);
    expect(people).toHaveLength(17);
    expect(people.every((p) => p.customer?.name && p.customer.phone === undefined)).toBe(true);
    // Every session taken from a pass is on a place, and no pass is overdrawn.
    const seats = await classRepo.listBookings(tenant.id);
    for (const pass of await classRepo.listPasses(tenant.id)) {
      expect(seats.filter((b) => b.passId === pass.id)).toHaveLength(pass.sessionsUsed);
      if (pass.sessionsTotal !== null) expect(pass.sessionsUsed).toBeLessThanOrEqual(pass.sessionsTotal);
    }
    const now = new Date();
    expect(seats.filter((b) => new Date(b.startAt) <= now).every((b) => b.status === "attended" || b.status === "no_show")).toBe(true);
    expect(seats.filter((b) => new Date(b.startAt) > now).every((b) => b.status === "booked" || b.status === "waitlisted")).toBe(true);
    expect(seats.some((b) => b.status === "waitlisted")).toBe(true);
  });
});


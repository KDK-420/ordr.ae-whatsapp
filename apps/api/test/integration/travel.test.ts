import { getBlueprint } from "@ordr/blueprints";
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, expect, it } from "vitest";
import { InMemoryHandoffRequestRepository } from "../../src/adapters/memory";
import { PrismaTenantRepository } from "../../src/adapters/prisma";
import { InMemoryEventBus, InMemoryOutboxStore } from "../../src/adapters/memory-catalog";
import { PrismaCatalogRepository, PrismaOrderRepository } from "../../src/adapters/prisma-catalog";
import { PrismaTravelRepository } from "../../src/adapters/prisma-travel";
import { OrderService } from "../../src/orders/order.service";
import { TravelDeskService } from "../../src/travel/travel.service";

const prisma = new PrismaClient();
let tenantId = "";
let customerId = "";

beforeAll(async () => {
  const tenant = await prisma.tenant.create({ data: { name: "Travel IT", slug: `travel-it-${Date.now().toString(36)}`, blueprintId: "travel" } });
  tenantId = tenant.id;
  customerId = (await prisma.customer.create({ data: { tenantId, waId: "0005559901", name: "Example" } })).id;
});
afterAll(async () => {
  await prisma.travelRequest.deleteMany({ where: { tenantId } });
  await prisma.order.deleteMany({ where: { tenantId } });
  await prisma.customer.deleteMany({ where: { tenantId } });
  await prisma.tenant.delete({ where: { id: tenantId } });
  await prisma.$disconnect();
});

it("keeps a travel request, its price and its line total in Postgres", async () => {
  const orders = new PrismaOrderRepository(prisma);
  const service = new OrderService(orders, new PrismaTenantRepository(prisma), { get: getBlueprint }, new InMemoryEventBus(), new InMemoryOutboxStore());
  const travel = new TravelDeskService(new PrismaTravelRepository(prisma), orders, new PrismaCatalogRepository(prisma), service, new InMemoryHandoffRequestRepository());
  const soon = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
  const { order } = await travel.request({ tenantId, customerId, details: { service: "flight", from: "Dubai", to: "Cairo", departOn: soon, adults: 1 }, language: "en" });
  expect(order).toMatchObject({ status: "requested", totalMinor: 0, fulfillmentType: "travel" });

  await travel.quote(tenantId, order.id, { totalMinor: 98000, summary: "Direct, one bag", validUntil: soon }, "test");
  const [mine] = await travel.mine(tenantId, customerId);
  expect(mine).toMatchObject({ order: { status: "quoted", totalMinor: 98000, subtotalMinor: 98000, items: [{ unitPriceMinor: 98000, lineTotalMinor: 98000 }] }, quote: { summary: "Direct, one bag" }, details: { to: "Cairo" } });
  expect((await travel.accept(tenantId, customerId, order.number)).order.status).toBe("approved");
  expect(await new PrismaTravelRepository(prisma).get("another-tenant", order.id)).toBeNull();
});

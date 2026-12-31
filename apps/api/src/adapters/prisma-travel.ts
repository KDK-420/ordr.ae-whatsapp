import { Prisma, type PrismaClient } from "@prisma/client";
import type { TravelDetails, TravelQuote, TravelRepository, TravelRequest } from "../travel/types";

type Row = Prisma.TravelRequestGetPayload<Record<string, never>>;
const toRequest = (r: Row): TravelRequest => ({ orderId: r.orderId, tenantId: r.tenantId, details: r.details as unknown as TravelDetails, ...(r.quote ? { quote: r.quote as unknown as TravelQuote } : {}) });

export class PrismaTravelRepository implements TravelRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async save(request: TravelRequest): Promise<TravelRequest> {
    const data = { details: request.details as unknown as Prisma.InputJsonValue, quote: request.quote ? (request.quote as unknown as Prisma.InputJsonValue) : Prisma.JsonNull };
    return toRequest(await this.prisma.travelRequest.upsert({ where: { orderId: request.orderId }, create: { orderId: request.orderId, tenantId: request.tenantId, ...data }, update: data }));
  }

  async get(tenantId: string, orderId: string): Promise<TravelRequest | null> {
    const row = await this.prisma.travelRequest.findFirst({ where: { tenantId, orderId } });
    return row ? toRequest(row) : null;
  }

  async list(tenantId: string, orderIds: string[]): Promise<TravelRequest[]> {
    return (await this.prisma.travelRequest.findMany({ where: { tenantId, orderId: { in: orderIds } } })).map(toRequest);
  }
}

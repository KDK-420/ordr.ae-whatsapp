import type { TravelRepository, TravelRequest } from "../travel/types";

/** Travel request details in process memory, for tests and STORAGE=memory. */
export class InMemoryTravelRepository implements TravelRepository {
  private readonly rows = new Map<string, TravelRequest>();

  async save(request: TravelRequest): Promise<TravelRequest> {
    this.rows.set(request.orderId, structuredClone(request));
    return structuredClone(request);
  }

  async get(tenantId: string, orderId: string): Promise<TravelRequest | null> {
    const r = this.rows.get(orderId);
    return r && r.tenantId === tenantId ? structuredClone(r) : null;
  }

  async list(tenantId: string, orderIds: string[]): Promise<TravelRequest[]> {
    return orderIds.flatMap((id) => {
      const r = this.rows.get(id);
      return r && r.tenantId === tenantId ? [structuredClone(r)] : [];
    });
  }
}

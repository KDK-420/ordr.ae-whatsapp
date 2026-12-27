import { randomUUID } from "node:crypto";
import type { EnquiryRepository, NewWebsiteEnquiry, WebsiteEnquiry } from "../enquiries/types";

/** Website enquiries in process memory, for tests and the dev servers. */
export class InMemoryEnquiryRepository implements EnquiryRepository {
  private readonly rows: WebsiteEnquiry[] = [];
  now: () => Date = () => new Date();

  async create(input: NewWebsiteEnquiry): Promise<WebsiteEnquiry> {
    const row: WebsiteEnquiry = { ...input, id: randomUUID(), handledAt: null, handledBy: null, createdAt: this.now() };
    this.rows.unshift(row);
    return { ...row };
  }

  async list(limit: number): Promise<WebsiteEnquiry[]> {
    return this.rows.slice(0, limit).map((r) => ({ ...r }));
  }

  async countOpen(): Promise<number> {
    return this.rows.filter((r) => !r.handledAt).length;
  }

  async setHandled(id: string, by: string | null): Promise<WebsiteEnquiry | null> {
    const row = this.rows.find((r) => r.id === id);
    if (!row) return null;
    row.handledAt = by ? this.now() : null;
    row.handledBy = by;
    return { ...row };
  }
}

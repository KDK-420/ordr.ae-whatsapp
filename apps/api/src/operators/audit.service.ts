import { Inject, Injectable, Logger } from "@nestjs/common";
import { TOKENS } from "../tokens";
import type { AuditEntry, AuditQuery, AuditRepository, NewAuditEntry } from "./types";

/** Field names whose values never go into the record, whatever the request. */
const SECRET = /pass|token|secret|pin|code|dataurl|authorization/i;

/** A request body as it may be kept: secrets replaced, long text cut, nothing nested deeper than it needs to be. */
export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > 300 ? `${value.slice(0, 300)}…` : value;
  if (typeof value !== "object") return value;
  if (depth >= 3) return "…";
  if (Array.isArray(value)) return value.slice(0, 20).map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) out[k] = SECRET.test(k) ? "[removed]" : redact(v, depth + 1);
  return out;
}

export interface AuditActor {
  id: string | null;
  email: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Inject(TOKENS.AuditRepository) private readonly repo: AuditRepository) {}

  /**
   * Writes one line of the record. It never throws: an action that happened must not turn into an
   * error because the note about it could not be saved. A failure to save is logged loudly instead.
   */
  async record(actor: AuditActor, action: string, summary: string, more: Partial<Pick<NewAuditEntry, "tenantId" | "targetId" | "detail" | "ok" | "ip">> = {}): Promise<AuditEntry | null> {
    try {
      return await this.repo.add({
        operatorId: actor.id,
        operatorEmail: actor.email,
        action,
        summary: summary.slice(0, 500),
        tenantId: more.tenantId ?? null,
        targetId: more.targetId ?? null,
        detail: (redact(more.detail ?? {}) as Record<string, unknown>) ?? {},
        ok: more.ok ?? true,
        ip: more.ip ?? null,
      });
    } catch (err) {
      this.logger.error(`AUDIT NOT SAVED: ${actor.email} ${action} "${summary}": ${err instanceof Error ? err.message : String(err)}`);
      return null;
    }
  }

  list(query: AuditQuery): Promise<AuditEntry[]> {
    return this.repo.list({ ...query, limit: Math.min(Math.max(query.limit ?? 50, 1), 200) });
  }
}

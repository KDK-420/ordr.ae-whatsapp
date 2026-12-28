import {
  applyDecorators,
  type CallHandler,
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  type NestInterceptor,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { catchError, from, mergeMap, type Observable, throwError } from "rxjs";
import { AuditService } from "./audit.service";
import { OperatorService } from "./operator.service";
import { can, type OperatorRecord, type Permission } from "./types";

/** The operator's own cookie. A shop session (ordr_session) is a different cookie and is never accepted here. */
export const OPERATOR_COOKIE = "ordr_admin";

export type OperatorRequest = Request & { operator?: OperatorRecord };

export function operatorToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim();
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === OPERATOR_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/** The caller's address as the proxy in front of the API reports it. */
export function clientIp(req: Request): string | null {
  const forwarded = req.headers["x-forwarded-for"];
  const first = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0]?.trim();
  return first || req.ip || null;
}

const REQUIRES = "ordr:operator-permission";
/** What an operator needs for a route. A route that changes something and names nothing is for owners only. */
export const Requires = (permission: Permission) => SetMetadata(REQUIRES, permission);

const PENDING_OK = "ordr:operator-pending-ok";
/** Marks the few routes an operator may use before choosing their own password. */
export const AllowBeforeOwnPassword = () => SetMetadata(PENDING_OK, true);

const AUDIT = "ordr:operator-audit";
export interface AuditSpec {
  action: string;
  /** The line a person reads later. Gets the route's parameters and the request body. */
  summary?: (params: Record<string, string>, body: Record<string, unknown>) => string;
  /** For the rare route that writes its own line when it succeeds: only a refusal is recorded here. */
  onlyRefusals?: boolean;
}
/** Names an action for the record. Every changing request is recorded even without it. */
export const Audit = (action: string, summary?: AuditSpec["summary"], more: Pick<AuditSpec, "onlyRefusals"> = {}) => SetMetadata(AUDIT, { action, summary, ...more } satisfies AuditSpec);

@Injectable()
export class OperatorGuard implements CanActivate {
  constructor(
    @Inject(OperatorService) private readonly operators: OperatorService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<OperatorRequest>();
    const token = operatorToken(req);
    const operator = token ? await this.operators.authenticate(token) : null;
    if (!operator) throw new UnauthorizedException("operator sign-in required");
    const targets = [context.getHandler(), context.getClass()];
    if (operator.mustChangePassword && !this.reflector.getAllAndOverride<boolean>(PENDING_OK, targets)) throw new ForbiddenException("choose your own password first");
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(REQUIRES, targets);
    const allowed = permission ? can(operator.role, permission) : req.method === "GET" || operator.role === "owner";
    if (!allowed) throw new ForbiddenException("your role does not allow this");
    req.operator = operator;
    return true;
  }
}

/**
 * Records every request that changes something, whether it worked or not: who, what, on which
 * merchant, from where. Routes add a readable name with @Audit; without one the route itself is
 * the name, so nothing an operator does goes unrecorded because somebody forgot a decorator.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<OperatorRequest>();
    const spec = this.reflector.getAllAndOverride<AuditSpec | undefined>(AUDIT, [context.getHandler(), context.getClass()]);
    if (req.method === "GET" && !spec) return next.handle();
    const operator = req.operator;
    if (!operator) return next.handle();
    const params = (req.params ?? {}) as Record<string, string>;
    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
    const route = (req.route as { path?: string } | undefined)?.path ?? req.path;
    const action = spec?.action ?? `${req.method} ${route}`;
    const write = (ok: boolean, error?: string) => {
      let summary = action;
      try {
        summary = spec?.summary?.(params, body) ?? action;
      } catch {
        summary = action;
      }
      return this.audit.record({ id: operator.id, email: operator.email }, action, ok ? summary : `${summary} (refused: ${error ?? "error"})`, {
        tenantId: params.tenantId ?? null,
        targetId: params.userId ?? params.operatorId ?? (params.tenantId ? null : (params.id ?? null)),
        detail: { ...body, ...(error ? { error } : {}) },
        ok,
        ip: clientIp(req),
      });
    };
    // The answer waits for the record, so nothing is reported done that is not also written down.
    return next.handle().pipe(
      mergeMap(async (value: unknown) => {
        if (!spec?.onlyRefusals) await write(true);
        return value;
      }),
      catchError((err: unknown) => from(write(false, err instanceof HttpException ? err.message : "server error")).pipe(mergeMap(() => throwError(() => err)))),
    );
  }
}

/** Everything under the admin area: an operator session, the role's permissions, and the record. */
export const OperatorArea = () => applyDecorators(UseGuards(OperatorGuard), UseInterceptors(AuditInterceptor));

/** The signed-in operator, set by OperatorGuard. */
export const CurrentOperator = createParamDecorator((_data: unknown, context: ExecutionContext): OperatorRecord => {
  const req = context.switchToHttp().getRequest<OperatorRequest>();
  if (!req.operator) throw new UnauthorizedException("operator sign-in required");
  return req.operator;
});

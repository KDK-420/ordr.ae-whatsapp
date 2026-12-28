import { type CanActivate, createParamDecorator, type ExecutionContext, ForbiddenException, Inject, Injectable, Optional, SetMetadata, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { Request } from "express";
import { AuditService } from "../operators/audit.service";
import { AuthService, type AuthUser } from "./auth.service";

/** Cookie set by the login endpoint; the dashboard relies on it, API clients may send a Bearer token instead. */
export const SESSION_COOKIE = "ordr_session";

export type AuthenticatedRequest = Request & { user?: AuthUser };

export function extractToken(req: Request): string | undefined {
  const header = req.headers.authorization;
  if (header?.startsWith("Bearer ")) return header.slice("Bearer ".length).trim();
  const cookies = req.headers.cookie;
  if (!cookies) return undefined;
  for (const part of cookies.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

const CREW_ALLOWED = "ordr:crew-allowed";
/** Marks a route a "crew" login (an event team member) may use. Every other route refuses them. */
export const CrewAllowed = () => SetMetadata(CREW_ALLOWED, true);

const AGENT_ALLOWED = "ordr:agent-allowed";
/** Marks a route an "agent" login (a sales agent) may use: the sales desk and their own account. Every other route refuses them. */
export const AgentAllowed = () => SetMetadata(AGENT_ALLOWED, true);

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(Reflector) private readonly reflector: Reflector,
    @Optional() @Inject(AuditService) private readonly audit?: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = extractToken(req);
    const user = token ? await this.auth.authenticate(token) : null;
    if (!user) throw new UnauthorizedException("sign in required");
    // An operator inside a merchant's dashboard: whatever they change there is written down under their own name.
    if (user.support && req.method !== "GET" && !req.path.startsWith("/merchant/auth/")) {
      const route = (req.route as { path?: string } | undefined)?.path ?? req.path;
      await this.audit?.record({ id: user.support.operatorId, email: user.support.operatorEmail }, "support.change", `In a support session: ${req.method} ${route}`, { tenantId: user.tenantId, detail: (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>, ip: req.ip ?? null });
    }
    if (user.role === "crew" && !this.reflector.getAllAndOverride<boolean>(CREW_ALLOWED, [context.getHandler(), context.getClass()])) throw new ForbiddenException("this login only shows your roster");
    if (user.role === "agent" && !this.reflector.getAllAndOverride<boolean>(AGENT_ALLOWED, [context.getHandler(), context.getClass()])) throw new ForbiddenException("this login only shows the sales desk");
    req.user = user;
    return true;
  }
}

/** The signed-in user, populated by AuthGuard. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext): AuthUser => {
  const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!req.user) throw new UnauthorizedException("sign in required");
  return req.user;
});

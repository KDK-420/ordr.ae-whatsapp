import { Controller, Get, HttpCode, Inject, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import { CounterError, CounterService, signedIn, type CounterSession } from "./counter.service";
import { CounterSaleService } from "./counter-sale.service";
import { counterText, isCounterLang, type CounterLang } from "./counter.i18n";

/** The cookies the shop's screen already sets and reads. */
const SESSION_COOKIE = "veg420pos";
const LANG_COOKIE = "veg420lang";
const SESSION_DAYS = 30;

/**
 * The counter screen's own endpoint. The screen calls `api.php?a=<action>` next to its own page,
 * so the path and the query are the shop's, not ours: keeping them means the screen the staff use
 * every day does not change at all when the shop moves onto ordr.
 *
 * The order of the checks is the shop's too: session, then `X-CSRF` on a POST, then boot and
 * login, which need no sign-in, then everything else behind a 401, then 404.
 */
@Controller("pos")
export class CounterController {
  constructor(
    @Inject(CounterService) private readonly counter: CounterService,
    @Inject(CounterSaleService) private readonly sales: CounterSaleService,
  ) {}

  @Get("api.php")
  async read(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<unknown> {
    return this.handle(req, res, "GET");
  }

  @Post("api.php")
  // The counter answers a post with 200, not Nest's 201: the screen checks the status.
  @HttpCode(200)
  async write(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<unknown> {
    return this.handle(req, res, "POST");
  }

  private async handle(req: Request, res: Response, method: "GET" | "POST"): Promise<unknown> {
    const lang = language(req);
    try {
      const action = typeof req.query.a === "string" ? req.query.a : "";
      // Behind Caddy the browser's host survives in X-Forwarded-Host; the socket host is ours.
      const tenant = await this.counter.counterTenant(header(req, "x-forwarded-host") ?? req.headers.host, lang);

      // A till with no session yet still gets one, because the screen needs a csrf before it posts.
      let session = await this.counter.authenticate(tenant.id, cookie(req, SESSION_COOKIE));
      if (!session) {
        const started = await this.counter.startAnonymous(tenant.id);
        session = started.session;
        setSessionCookie(res, started.token);
      }

      if (method === "POST") this.counter.requireCsrf(session, header(req, "x-csrf"), lang);

      if (action === "boot") return await this.counter.boot(tenant, session, lang);

      if (action === "login" && method === "POST") {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const { csrf, token } = await this.counter.login(tenant, body, addressOf(req), session, lang);
        setSessionCookie(res, token);
        return { ok: true, csrf };
      }

      if (!signedIn(session)) throw new CounterError(401, counterText("Sign in", lang));

      if (action === "logout" && method === "POST") {
        await this.counter.logout(session);
        clearSessionCookie(res);
        return { ok: true };
      }

      if (action === "scan" && method === "GET") {
        const code = typeof req.query.code === "string" ? req.query.code : "";
        return await this.counter.scan(tenant, code, await this.counter.catalogue(tenant), lang);
      }

      if (action === "sale" && method === "POST") {
        const body = (req.body ?? {}) as Record<string, unknown>;
        return await this.sales.sell(tenant, session, await this.counter.catalogue(tenant), body, lang);
      }

      if (action === "day" && method === "GET") {
        return await this.sales.day(tenant);
      }

      // online, status and invoice are not built yet; they answer as unknown actions until
      // they are, rather than pretending to work.
      throw new CounterError(404, counterText("Not found", lang));
    } catch (err) {
      if (err instanceof CounterError) {
        res.status(err.status);
        return { error: err.message };
      }
      throw err;
    }
  }
}

/** The screen's language cookie, defaulting to English as the shop's server does. */
function language(req: Request): CounterLang {
  const value = cookie(req, LANG_COOKIE);
  return isCounterLang(value) ? value : "en";
}

function cookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    return decodeURIComponent(part.slice(eq + 1).trim());
  }
  return undefined;
}

const header = (req: Request, name: string): string | undefined => {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Which connection a wrong try came from. Behind Caddy the real address is the first hop in
 * `X-Forwarded-For`; the socket address is the proxy itself and would lock out every till at once.
 */
function addressOf(req: Request): string {
  const forwarded = header(req, "x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  return first || req.socket.remoteAddress || "unknown";
}

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    // The screen lives under /pos/, so the cookie never travels with any other page of the site.
    path: "/pos/",
    secure: process.env.NODE_ENV === "production",
  };
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(), maxAge: SESSION_DAYS * 86_400_000 });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions());
}

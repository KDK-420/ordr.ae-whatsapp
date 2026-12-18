import type { NextFunction, Request, Response } from "express";

/**
 * Cross-origin access for the developer host only (api.ordr.ae). Mobile and web apps send a Bearer
 * token, never cookies, so any origin may call it; the dashboard host keeps the browser's default
 * same-origin rules, which protect its session cookie.
 */
export function developerCors(apiHost: string) {
  const host = apiHost.toLowerCase();
  return (req: Request, res: Response, next: NextFunction): void => {
    if ((req.hostname ?? "").toLowerCase() !== host) return next();
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Expose-Headers", "Content-Type, Content-Length");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept, Accept-Language");
      res.setHeader("Access-Control-Max-Age", "86400");
      res.status(204).end();
      return;
    }
    next();
  };
}

export const apiHostOf = (config: { API_HOST?: string; SITE_BASE_DOMAIN: string }): string => config.API_HOST ?? `api.${config.SITE_BASE_DOMAIN}`;

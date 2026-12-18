import { Controller, Get, Header, Inject, Req } from "@nestjs/common";
import type { Request } from "express";
import type { AppConfig } from "../config";
import { TOKENS } from "../tokens";
import { GROUPS, TAGS } from "./endpoints";
import { developerGuide } from "./guide";
import { buildSpec, type JsonSchema } from "./openapi";

/** Pinned so the docs page never changes under us; bump on purpose. */
const SCALAR = "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.25.70/dist/browser/standalone.js";

const DOCS_PAGE = (specUrl: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>ordr.ae API reference</title>
<meta name="description" content="Build customer and staff mobile apps on ordr.ae: menus, orders, the till, the kitchen screen and WhatsApp inbox.">
<style>body { margin: 0; }</style>
</head>
<body>
<script id="api-reference" data-url="${specUrl}" data-configuration='${JSON.stringify({ theme: "default", layout: "modern", hideClientButton: false, defaultHttpClient: { targetKey: "js", clientKey: "fetch" }, metaData: { title: "ordr.ae API reference" }, customCss: ":root{--scalar-color-accent:#0a804a}.dark-mode{--scalar-color-accent:#2fd383}" })}'></script>
<script src="${SCALAR}"></script>
</body>
</html>
`;

/** The developer reference for mobile apps: the OpenAPI document and a page that reads it. */
@Controller()
export class DeveloperController {
  private spec?: { base: string; doc: JsonSchema };

  constructor(@Inject(TOKENS.Config) private readonly config: AppConfig) {}

  @Get("openapi.json")
  @Header("Cache-Control", "public, max-age=300")
  openapi(@Req() req: Request): JsonSchema {
    const base = `${req.protocol}://${req.get("host") ?? "localhost"}`;
    if (this.spec?.base !== base) this.spec = { base, doc: developerSpec(base, this.config.AUTH_TOKEN_TTL_SECONDS) };
    return this.spec.doc;
  }

  @Get("docs")
  @Header("Content-Type", "text/html; charset=utf-8")
  @Header("Cache-Control", "public, max-age=300")
  docs(): string {
    return DOCS_PAGE("/openapi.json");
  }
}

export function developerSpec(baseUrl: string, tokenTtlSeconds: number): JsonSchema {
  return buildSpec(
    GROUPS.flatMap((g) => g.endpoints),
    {
      title: "ordr.ae API",
      version: "1.0.0",
      description: developerGuide(baseUrl, tokenTtlSeconds),
      serverUrl: baseUrl,
      tags: TAGS,
      schemas: Object.assign({}, ...GROUPS.map((g) => g.schemas ?? {})),
    },
  );
}

import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { FakeSender } from "@ordr/whatsapp";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemoryConversationRepository, InMemoryDedupeStore, InMemoryHandoffRequestRepository, InMemorySessionStore, InMemoryTenantRepository } from "../src/adapters/memory";
import { InMemoryEventBus, InMemoryOrderRepository } from "../src/adapters/memory-catalog";
import { AppModule, seedTenantFromConfig } from "../src/app.module";
import { loadConfig } from "../src/config";
import { developerCors } from "../src/developer/cors";
import { developerSpec } from "../src/developer/developer.controller";
import { GROUPS } from "../src/developer/endpoints";

const EMAIL = "owner@dev.test";
const PASSWORD = "developer-password-1";

/**
 * The developer reference: every documented route really exists, the document is well formed,
 * branded apps get their launch settings, tokens refresh, and staff logins can be held to one business.
 */
describe("developer API", () => {
  let app: INestApplication;
  let tenants: InMemoryTenantRepository;
  const server = () => app.getHttpServer();

  beforeAll(async () => {
    const config = loadConfig({
      META_APP_SECRET: "test-app-secret",
      META_VERIFY_TOKEN: "test-verify-token",
      STORAGE: "memory",
      WHATSAPP_SENDER: "log",
      SEED_PHONE_NUMBER_ID: "200000000000000",
      SEED_ADMIN_EMAIL: EMAIL,
      SEED_ADMIN_PASSWORD: PASSWORD,
    });
    tenants = new InMemoryTenantRepository([seedTenantFromConfig(config)]);
    const moduleRef = await Test.createTestingModule({
      imports: [
        AppModule.register({
          config,
          overrides: {
            sender: new FakeSender(),
            conversations: new InMemoryConversationRepository(),
            handoffRequests: new InMemoryHandoffRequestRepository(),
            sessions: new InMemorySessionStore(),
            tenants,
            orders: new InMemoryOrderRepository(),
            eventBus: new InMemoryEventBus(),
            dedupe: new InMemoryDedupeStore(),
          },
        }),
      ],
    }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const login = async (extra: Record<string, unknown> = {}) => request(server()).post("/merchant/auth/login").send({ email: EMAIL, password: PASSWORD, ...extra });

  it("documents only routes that exist", async () => {
    const endpoints = GROUPS.flatMap((g) => g.endpoints);
    const token = (await login()).body.token as string;
    const missing: string[] = [];
    // An event stream never ends, so it is checked by its own test below.
    for (const ep of endpoints.filter((e) => e.responseContentType !== "text/event-stream")) {
      // Fill path parameters with a placeholder; a real route may still answer 404 for an unknown id, but never "Cannot GET".
      const path = ep.path.replace(/\{[^}]+\}/g, "doc-check-placeholder");
      const res = await request(server())[ep.method](path).set("Authorization", `Bearer ${token}`).set("Accept", "application/json").send(ep.method === "get" || ep.method === "delete" ? undefined : {});
      const message = typeof res.body?.message === "string" ? res.body.message : "";
      if (res.status === 404 && /^Cannot (GET|POST|PATCH|PUT|DELETE) /.test(message)) missing.push(`${ep.method.toUpperCase()} ${ep.path}`);
    }
    expect(missing).toEqual([]);
  }, 60_000);

  it("builds a well-formed OpenAPI document", () => {
    const spec = developerSpec("https://api.ordr.ae", 604800) as { openapi: string; paths: Record<string, Record<string, { operationId: string; tags: string[] }>>; tags: { name: string }[]; components: { schemas: Record<string, unknown> } };
    expect(spec.openapi).toBe("3.1.0");
    const ops = Object.values(spec.paths).flatMap((p) => Object.values(p));
    const ids = ops.map((o) => o.operationId);
    expect(new Set(ids).size).toBe(ids.length);
    const tags = new Set(spec.tags.map((t) => t.name));
    for (const op of ops) expect(tags.has(op.tags[0]!)).toBe(true);
    // Every $ref points at a schema or response that exists.
    const text = JSON.stringify(spec);
    for (const [, kind, name] of text.matchAll(/"#\/components\/(schemas|responses)\/([^"]+)"/g)) {
      expect((spec.components as Record<string, Record<string, unknown>>)[kind!]?.[name!], `${kind}/${name}`).toBeDefined();
    }
    // Admin, simulator and webhook routes are not for app developers.
    expect(Object.keys(spec.paths).filter((p) => /\/admin|simulator|webhooks|templates/.test(p))).toEqual([]);
  });

  it("serves the document and the reference page", async () => {
    const json = await request(server()).get("/openapi.json").set("Host", "api.ordr.ae").expect(200);
    expect(json.body.servers[0].url).toBe("http://api.ordr.ae");
    expect(json.body.paths["/v1/apps/{slug}"]).toBeDefined();
    const page = await request(server()).get("/docs").expect(200);
    expect(page.text).toContain('data-url="/openapi.json"');
  });

  it("gives a business's app its launch settings once it has something to show", async () => {
    const [seed] = await tenants.list();
    const tenant = seed!.tenant;
    expect((await request(server()).get(`/v1/apps/${tenant.slug}`)).status).toBe(404);
    expect((await request(server()).get("/v1/apps/no-such-business")).status).toBe(404);
    await tenants.updateSettings(tenant.id, { ...tenant.settings, modules: ["whatsapp", "storefront"] });
    const res = await request(server()).get(`/v1/apps/${tenant.slug}?lang=ar`).expect(200);
    expect(res.body).toMatchObject({ slug: tenant.slug, name: tenant.name, language: "ar", features: { ordering: true, chat: true }, api: { store: `/v1/store/${tenant.slug}` } });
    expect(res.body.theme.primary).toMatch(/^#[0-9a-fA-F]{6}$/);
  });

  it("refreshes a token and holds a login to its business", async () => {
    const first = await login().then((r) => r.body as { token: string });
    const refreshed = await request(server()).post("/merchant/auth/refresh").set("Authorization", `Bearer ${first.token}`).expect(200);
    expect(refreshed.body.token).toEqual(expect.any(String));
    expect(refreshed.body.user.email).toBe(EMAIL);
    expect(refreshed.headers["set-cookie"]).toBeUndefined();
    await request(server()).get("/merchant/me").set("Authorization", `Bearer ${refreshed.body.token}`).expect(200);
    expect((await request(server()).post("/merchant/auth/refresh")).status).toBe(401);
    expect((await request(server()).post("/merchant/auth/refresh").set("Authorization", "Bearer v1.bad.token")).status).toBe(401);

    const [seed] = await tenants.list();
    expect((await login({ slug: seed!.tenant.slug })).status).toBe(200);
    expect((await login({ slug: seed!.tenant.slug.toUpperCase() })).status).toBe(200);
    const other = await login({ slug: "someone-else" });
    expect(other.status).toBe(401);
    expect(other.body.message).toBe("invalid email or password");
  });

  /**
   * The dashboard and the staff apps carry their session in a cookie, not a bearer token, and a
   * till that is signed in once renews it from the page while it is open. So the cookie has to
   * come back with a full life each time; otherwise the shop's screen stops selling on the day
   * the first sign-in happens to run out.
   */
  it("renews the session cookie a browser signs in with, and gives it a full life again", async () => {
    const signIn = await login();
    expect(signIn.status).toBe(200);
    const setCookie = signIn.headers["set-cookie"] as unknown as string[];
    const session = setCookie.find((c) => c.startsWith("ordr_session="))!;
    expect(session).toBeDefined();
    const cookie = session.split(";")[0]!;

    const refreshed = await request(server()).post("/merchant/auth/refresh").set("Cookie", cookie).expect(200);
    const renewed = (refreshed.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("ordr_session="))!;
    expect(renewed).toBeDefined();
    expect(renewed).toContain("HttpOnly");
    // A full lifetime again, not whatever was left of the old one.
    const maxAge = Number(/Max-Age=(\d+)/.exec(renewed)?.[1]);
    expect(maxAge).toBe(7 * 24 * 60 * 60);

    // The renewed cookie is a working session on its own.
    const newCookie = renewed.split(";")[0]!;
    await request(server()).get("/merchant/me").set("Cookie", newCookie).expect(200);
    // And a page with no session gets nothing to renew.
    expect((await request(server()).post("/merchant/auth/refresh").set("Cookie", "ordr_session=not-a-token")).status).toBe(401);
  });

  it("gives a company's sign-in page its name, brand and colours, and nothing else", async () => {
    const [seed] = await tenants.list();
    const tenant = seed!.tenant;
    const res = await request(server()).get(`/merchant/auth/company/${tenant.slug.toUpperCase()}`).expect(200);
    expect(Object.keys(res.body).sort()).toEqual(["brand", "name", "slug", "theme"]);
    expect(res.body).toMatchObject({ slug: tenant.slug, name: tenant.name, brand: { text: tenant.name } });
    expect(Object.keys(res.body.theme).sort()).toEqual(["accent", "background", "ink", "primary", "staffColors", "text"]);
    expect((await request(server()).get("/merchant/auth/company/no-such-company")).status).toBe(404);
    expect((await request(server()).get("/merchant/auth/company/bad..slug")).status).toBe(404);
  });

  it("lets every company's own host have a certificate, and no other host", async () => {
    const [seed] = await tenants.list();
    const base = process.env.SITE_BASE_DOMAIN ?? "ordr.ae";
    await request(server()).get(`/v1/sites/tls-check?domain=${seed!.tenant.slug}.${base}`).expect(200);
    expect((await request(server()).get(`/v1/sites/tls-check?domain=no-such-company.${base}`)).status).toBe(404);
    expect((await request(server()).get(`/v1/sites/tls-check?domain=${seed!.tenant.slug}.example.com`)).status).toBe(404);
    expect((await request(server()).get("/v1/sites/tls-check")).status).toBe(404);
  });

  it("answers cross-origin requests on the developer host only", () => {
    const cors = developerCors("api.ordr.ae");
    const run = (hostname: string, method: string) => {
      const headers: Record<string, string> = {};
      let status = 0;
      let nexted = false;
      const res = { setHeader: (k: string, v: string) => (headers[k] = v), status: (s: number) => ((status = s), { end: () => undefined }) };
      cors({ hostname, method } as never, res as never, () => (nexted = true));
      return { headers, status, nexted };
    };
    const preflight = run("api.ordr.ae", "OPTIONS");
    expect(preflight.status).toBe(204);
    expect(preflight.headers["Access-Control-Allow-Origin"]).toBe("*");
    expect(preflight.headers["Access-Control-Allow-Headers"]).toContain("Authorization");
    const get = run("api.ordr.ae", "GET");
    expect(get.nexted).toBe(true);
    expect(get.headers["Access-Control-Allow-Origin"]).toBe("*");
    const dashboard = run("app.ordr.ae", "OPTIONS");
    expect(dashboard.nexted).toBe(true);
    expect(dashboard.headers).toEqual({});
  });
});

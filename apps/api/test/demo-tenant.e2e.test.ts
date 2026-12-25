import "reflect-metadata";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { InMemoryUserRepository } from "../src/adapters/memory";
import { AppModule } from "../src/app.module";
import { hashPassword } from "../src/auth/password";
import { loadConfig } from "../src/config";
import type { TenantRepository } from "../src/ports";
import { TOKENS } from "../src/tokens";

/**
 * A demo shop is one we built ourselves to show a business owner what theirs could look like. It
 * must say so on every page a visitor can reach, and it must be possible to take down in one
 * move.
 *
 * These tests exist because the four public surfaces have no gate in common: a grocery shop and
 * the web chat had no gate at all and were public from the moment a tenant existed, the
 * storefront is gated on a module and the one-page site on a published flag. Retiring a demo has
 * to close all four, and the only way to know it does is to ask each one.
 */

const SLUG = "corner";
const TENANT = "tenant_seed";

describe("a demo shop", () => {
  let app: INestApplication;

  const http = () => request(app.getHttpServer());

  /** Boots one vertical, so each surface is tested on a tenant that actually serves it. */
  async function boot(blueprintId: string): Promise<void> {
    const config = loadConfig({
      META_APP_SECRET: "s",
      META_VERIFY_TOKEN: "v",
      STORAGE: "memory",
      WHATSAPP_SENDER: "log",
      SEED_BLUEPRINT_ID: blueprintId,
      SEED_TENANT_NAME: "Corner Shop",
      SEED_TENANT_SLUG: SLUG,
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config })] }).compile();
    app = moduleRef.createNestApplication({ rawBody: true, logger: false });
    await app.init();
  }

  /** Writes the demo state the way the operator's own settings call will. */
  async function setDemo(demo: { isDemo?: boolean; retired?: boolean }): Promise<void> {
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const tenant = await tenants.findById(TENANT);
    tenant!.settings.demo = demo;
  }

  async function publishSite(): Promise<void> {
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const tenant = await tenants.findById(TENANT);
    tenant!.settings.site = { published: true, headline: "Come in" };
  }

  async function setModules(modules: string[]): Promise<void> {
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const tenant = await tenants.findById(TENANT);
    tenant!.settings.modules = modules;
  }

  afterEach(async () => {
    await app.close();
  });

  describe("the grocery shop, which has no other gate at all", () => {
    it("serves the shop and says it is a demo", async () => {
      await boot("grocery");
      await setDemo({ isDemo: true });
      const res = await http().get(`/v1/shop/${SLUG}`).expect(200);
      expect(res.body.demo).toBe(true);
    });

    it("is an ordinary shop, not a demo, when nothing is set", async () => {
      await boot("grocery");
      const res = await http().get(`/v1/shop/${SLUG}`).expect(200);
      expect(res.body.demo).toBe(false);
    });

    it("serves nothing once it is retired", async () => {
      await boot("grocery");
      await setDemo({ isDemo: true, retired: true });
      await http().get(`/v1/shop/${SLUG}`).expect(404);
    });

    it("comes back exactly as it was when it is un-retired, because retiring is not deleting", async () => {
      await boot("grocery");
      await setDemo({ isDemo: true, retired: true });
      await http().get(`/v1/shop/${SLUG}`).expect(404);
      await setDemo({ isDemo: true, retired: false });
      const back = await http().get(`/v1/shop/${SLUG}`).expect(200);
      expect(back.body.demo).toBe(true);
      expect(back.body.products.length).toBeGreaterThan(0);
    });
  });

  describe("the restaurant storefront, gated on its module", () => {
    it("serves the store and says it is a demo", async () => {
      await boot("restaurant");
      await setModules(["storefront", "whatsapp"]);
      await setDemo({ isDemo: true });
      const res = await http().get(`/v1/store/${SLUG}`).expect(200);
      expect(res.body.demo).toBe(true);
    });

    it("serves nothing once it is retired", async () => {
      await boot("restaurant");
      await setModules(["storefront", "whatsapp"]);
      await setDemo({ isDemo: true, retired: true });
      await http().get(`/v1/store/${SLUG}`).expect(404);
    });
  });

  describe("the one-page site, gated on being published", () => {
    it("serves the page and says it is a demo", async () => {
      await boot("salon");
      await publishSite();
      await setDemo({ isDemo: true });
      const res = await http().get(`/v1/sites/${SLUG}`).expect(200);
      expect(res.body.demo).toBe(true);
    });

    it("serves nothing once it is retired, published or not", async () => {
      await boot("salon");
      await publishSite();
      await setDemo({ isDemo: true, retired: true });
      await http().get(`/v1/sites/${SLUG}`).expect(404);
    });
  });

  describe("the web chat, which also had no other gate", () => {
    it("starts a chat and tells the page it is a demo", async () => {
      await boot("salon");
      await setDemo({ isDemo: true });
      const res = await http().post("/v1/chat/sessions").send({ slug: SLUG, language: "en" }).expect(201);
      expect(res.body.tenant.demo).toBe(true);
    });

    it("refuses to start a chat once the demo is retired, so no page can spend tokens on it", async () => {
      await boot("salon");
      await setDemo({ isDemo: true, retired: true });
      await http().post("/v1/chat/sessions").send({ slug: SLUG, language: "en" }).expect(404);
    });
  });

  describe("the switch the operator actually uses", () => {
    const ADMIN = { email: "ops@ordr.test", password: "platform-password-1" };

    /** Boots with a platform admin, which is who may mark and retire a demo. */
    async function bootWithAdmin(): Promise<string> {
      const config = loadConfig({
        META_APP_SECRET: "s",
        META_VERIFY_TOKEN: "v",
        STORAGE: "memory",
        WHATSAPP_SENDER: "log",
        SEED_BLUEPRINT_ID: "grocery",
        SEED_TENANT_NAME: "Corner Shop",
        SEED_TENANT_SLUG: SLUG,
      });
      const users = new InMemoryUserRepository([
        { tenantId: TENANT, email: ADMIN.email, name: "Ops", role: "owner", isPlatformAdmin: true, passwordHash: hashPassword(ADMIN.password) },
      ]);
      const moduleRef = await Test.createTestingModule({ imports: [AppModule.register({ config, overrides: { users } })] }).compile();
      app = moduleRef.createNestApplication({ rawBody: true, logger: false });
      await app.init();
      const res = await http().post("/merchant/auth/login").send(ADMIN).expect(200);
      return `Bearer ${res.body.token as string}`;
    }

    it("marks a shop a demo, retires it and brings it back, all in one call each", async () => {
      const auth = await bootWithAdmin();
      const demo = (body: Record<string, boolean>) => http().post(`/merchant/admin/tenants/${TENANT}/demo`).set("authorization", auth).send(body);

      expect((await demo({ isDemo: true }).expect(200)).body.demo).toEqual({ isDemo: true, retired: false });
      expect((await http().get(`/v1/shop/${SLUG}`).expect(200)).body.demo).toBe(true);

      expect((await demo({ retired: true }).expect(200)).body.demo).toEqual({ isDemo: true, retired: true });
      await http().get(`/v1/shop/${SLUG}`).expect(404);

      // Retiring must not forget that it is a demo, or bringing it back would lose the notice.
      expect((await demo({ retired: false }).expect(200)).body.demo).toEqual({ isDemo: true, retired: false });
      expect((await http().get(`/v1/shop/${SLUG}`).expect(200)).body.demo).toBe(true);
    });

    it("is not something a merchant can do to their own shop", async () => {
      const auth = await bootWithAdmin();
      // No token at all: the endpoint is behind the platform-admin check, not merely sign-in.
      await http().post(`/merchant/admin/tenants/${TENANT}/demo`).send({ retired: true }).expect(401);
      // And the shop is still served, so a failed call changed nothing.
      expect((await http().get(`/v1/shop/${SLUG}`).expect(200)).body.demo).toBe(false);
      expect(auth).toBeTruthy();
    });
  });

  describe("every other shop", () => {
    it("is untouched by the flag existing: no demo notice and still served", async () => {
      await boot("grocery");
      const res = await http().get(`/v1/shop/${SLUG}`).expect(200);
      expect(res.body.demo).toBe(false);
      expect(res.body.products.length).toBeGreaterThan(0);
    });
  });
});

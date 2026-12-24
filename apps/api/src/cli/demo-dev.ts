/**
 * A demo shop to look at, with nothing behind it but memory. It exists so the demo notice can be
 * seen on a real page before any prospect shop is created: a notice whose whole job is being read
 * is not proven by a test that only checks it is in the markup.
 *
 *   pnpm --filter @ordr/api exec tsx src/cli/demo-dev.ts [grocery|restaurant|salon]
 *
 * Then point the dashboard at it and open http://<slug>.localhost:3001/
 */
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { loadConfig } from "../config";
import type { TenantRepository } from "../ports";
import { TOKENS } from "../tokens";

const VERTICAL = process.argv[2] ?? "grocery";
const SLUG = process.env.DEMO_SLUG ?? "oz-specialty-coffee";
const PORT = Number(process.env.PORT ?? 3000);

void (async () => {
  const config = loadConfig({
    META_APP_SECRET: "demo-dev-secret",
    META_VERIFY_TOKEN: "demo-dev-verify",
    STORAGE: "memory",
    WHATSAPP_SENDER: "log",
    SEED_BLUEPRINT_ID: VERTICAL,
    SEED_TENANT_NAME: "Oz Specialty Coffee",
    SEED_TENANT_SLUG: SLUG,
    SITE_BASE_DOMAIN: "localhost",
  });
  const app = await NestFactory.create(AppModule.register({ config }), { logger: ["error", "warn"] });
  await app.init();

  const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
  const tenant = await tenants.findById("tenant_seed");
  if (!tenant) throw new Error("the seed tenant is missing");
  tenant.settings.demo = { isDemo: true, retired: false };
  tenant.settings.modules = ["storefront", "pos", "whatsapp"];
  tenant.settings.site = { published: true, headline: "Coffee, roasted here" };

  await app.listen(PORT);
  console.log(`\nDemo shop "${tenant.name}" (${VERTICAL}) on :${PORT}, marked as a demo.`);
  console.log(`  storefront  http://${SLUG}.localhost:3001/`);
  console.log(`  chat        http://${SLUG}.localhost:3001/chat/${SLUG}`);
  console.log(`\n  Retire it:  tenant.settings.demo.retired = true (or POST /merchant/admin/tenants/tenant_seed/demo)\n`);
})();

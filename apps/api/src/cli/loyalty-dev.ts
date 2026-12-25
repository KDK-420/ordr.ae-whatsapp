/**
 * A shop with the stamp card switched on, an owner, a worker and a few cards, on nothing but
 * memory — for building the app's Customers tab against the real API before anything is deployed.
 *
 *   pnpm --filter @ordr/api exec tsx src/cli/loyalty-dev.ts
 *
 * Sign in with POST http://localhost:3000/merchant/auth/login {"email","password"} and send the
 * token as "Authorization: Bearer <token>". The accounts are printed on start; they are dev-only
 * fixtures and disappear when the process stops.
 */
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { hashPassword } from "../auth/password";
import { loadConfig } from "../config";
import { LoyaltyService } from "../loyalty/loyalty.service";
import type { TenantRepository, UserRepository } from "../ports";
import { TOKENS } from "../tokens";

const PORT = Number(process.env.PORT ?? 3000);
const OWNER = { email: "owner@stamps.test", password: "owner-pass-1234", name: "Shop Owner" };
const STAFF = { email: "salem@stamps.test", password: "salem-pass-1234", name: "Salem" };

void (async () => {
  const config = loadConfig({
    META_APP_SECRET: "loyalty-dev-secret",
    META_VERIFY_TOKEN: "loyalty-dev-verify",
    STORAGE: "memory",
    WHATSAPP_SENDER: "log",
    SEED_BLUEPRINT_ID: "grocery",
    SEED_TENANT_NAME: "Stamp Shop",
    SEED_TENANT_SLUG: "stamp-shop",
    SITE_BASE_DOMAIN: "localhost",
    SEED_ADMIN_EMAIL: OWNER.email,
    SEED_ADMIN_PASSWORD: OWNER.password,
    SEED_ADMIN_NAME: OWNER.name,
  });
  const app = await NestFactory.create(AppModule.register({ config }), { logger: ["error", "warn"] });
  await app.init();

  const tenant = await app.get<TenantRepository>(TOKENS.TenantRepository).findById("tenant_seed");
  if (!tenant) throw new Error("the seed tenant is missing");
  await app.get<UserRepository>(TOKENS.UserRepository).create({ tenantId: tenant.id, email: STAFF.email, name: STAFF.name, role: "staff", passwordHash: hashPassword(STAFF.password) });

  const loyalty = app.get(LoyaltyService);
  await loyalty.updateSettings(tenant.id, { enabled: true });
  const worker = { userId: "dev", name: STAFF.name };
  const fatima = await loyalty.create(tenant.id, { name: "Fatima Al Mansoori", phone: "0501234567" });
  const ahmed = await loyalty.create(tenant.id, { name: "Ahmed", phone: "0559876543" });
  await loyalty.create(tenant.id, { name: "Walk-in, no phone" });
  // Fatima is one stamp from the reward, Ahmed has three: both states show at once.
  for (let i = 0; i < 9; i += 1) await loyalty.stamp(tenant.id, fatima.id, worker, null, new Date(Date.UTC(2026, 11, 1 + i, 9)));
  for (let i = 0; i < 3; i += 1) await loyalty.stamp(tenant.id, ahmed.id, worker, null, new Date(Date.UTC(2026, 11, 10 + i, 9)));

  await app.listen(PORT);
  console.log(`\nStamp card dev API on http://localhost:${PORT}/merchant/loyalty/...`);
  console.log(`  owner  ${OWNER.email} / ${OWNER.password}`);
  console.log(`  staff  ${STAFF.email} / ${STAFF.password}`);
  console.log(`  cards  1001 Fatima (9 of 10), 1002 Ahmed (3 of 10), 1003 walk-in (0)\n`);
})();

/**
 * A shop with a till, an owner and an employee, on nothing but memory. It exists so the staff
 * sign-in work can be tried the way a shop assistant meets it — sign in on the shop's own
 * address, find the password page, change the password, sign in again with the new one — which
 * is not something a test of the markup can show.
 *
 *   pnpm --filter @ordr/api exec tsx src/cli/staff-dev.ts
 *
 * Then, with the dashboard on :3001:
 *   http://corner-shop.localhost:3001/admin        the staff apps
 *   http://corner-shop.localhost:3001/admin/login  sign in
 *
 * The two accounts and their passwords are printed on start. They are dev-only fixtures, live
 * only in this process's memory, and are gone when it stops.
 */
import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "../app.module";
import { hashPassword } from "../auth/password";
import { loadConfig } from "../config";
import type { TenantRepository, UserRepository } from "../ports";
import { TOKENS } from "../tokens";

const SLUG = process.env.DEV_SLUG ?? "corner-shop";
const PORT = Number(process.env.PORT ?? 3000);

const OWNER = { email: `owner@${SLUG}.test`, password: "owner-pass-1234", name: "Shop Owner" };
const STAFF = { email: `salem@${SLUG}.test`, password: "salem-pass-1234", name: "Salem" };

void (async () => {
  const config = loadConfig({
    META_APP_SECRET: "staff-dev-secret",
    META_VERIFY_TOKEN: "staff-dev-verify",
    STORAGE: "memory",
    WHATSAPP_SENDER: "log",
    SEED_BLUEPRINT_ID: "grocery",
    SEED_TENANT_NAME: "Corner Shop",
    SEED_TENANT_SLUG: SLUG,
    SITE_BASE_DOMAIN: "localhost",
    SEED_ADMIN_EMAIL: OWNER.email,
    SEED_ADMIN_PASSWORD: OWNER.password,
    SEED_ADMIN_NAME: OWNER.name,
  });
  const app = await NestFactory.create(AppModule.register({ config }), { logger: ["error", "warn"] });
  await app.init();

  const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
  const tenant = await tenants.findById("tenant_seed");
  if (!tenant) throw new Error("the seed tenant is missing");
  tenant.settings.modules = (process.env.DEV_MODULES ?? "pos,inventory,storefront").split(",").filter(Boolean);

  // An employee, so the page can be seen as one rather than as the owner.
  const users = app.get<UserRepository>(TOKENS.UserRepository);
  await users.create({ tenantId: tenant.id, email: STAFF.email, name: STAFF.name, role: "staff", passwordHash: hashPassword(STAFF.password) });

  await app.listen(PORT);
  console.log(`\n"${tenant.name}" on :${PORT}. Staff apps: http://${SLUG}.localhost:3001/admin`);
  console.log(`  owner  ${OWNER.email} / ${OWNER.password}`);
  console.log(`  staff  ${STAFF.email} / ${STAFF.password}\n`);
})();

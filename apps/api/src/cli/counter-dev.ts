/**
 * A local counter to try the shop's own screen against, with nothing behind it but memory.
 *
 * It seeds the products and people recorded in the shop's starting data
 * (420Vegetables/docs/counter-api/fixtures/before.json), so a replay of the recorded samples has
 * the same catalogue to answer from. Nothing here runs in production: it exists so the shop's
 * unchanged screen can be pointed at ordr and compared, before any shop data is moved.
 *
 *   pnpm --filter @ordr/api exec tsx src/cli/counter-dev.ts [path to before.json]
 *
 * Then: http://<slug>.localhost:3000/pos/api.php?a=boot
 */
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { NestFactory } from "@nestjs/core";
import type { Category, Offering } from "@ordr/domain";
import { InMemoryUserRepository } from "../adapters/memory";
import { InMemoryCounterRepository } from "../adapters/memory-counter";
import { InMemoryCatalogRepository } from "../adapters/memory-catalog";
import { AppModule } from "../app.module";
import { hashPassword } from "../auth/password";
import { loadConfig } from "../config";
import { COUNTER_GROUPS } from "../counter/counter.i18n";
import type { CounterStaffRecord, TenantRepository } from "../ports";
import { TOKENS } from "../tokens";

const TENANT = "tenant_seed";
const SLUG = process.env.COUNTER_SLUG ?? "corner";
const PORT = Number(process.env.PORT ?? 3000);
/**
  * The owner's ordr user name. The recorded samples sign in as "tester", and the replay checker
  * posts that literally, so the dev counter uses it as given rather than a real email. A real shop
  * has a proper email here; nothing outside this script depends on the shape.
  */
const OWNER_EMAIL = process.env.COUNTER_OWNER_EMAIL ?? "tester";
const OWNER_NAME = process.env.COUNTER_OWNER_NAME ?? "Tester";
const OWNER_PASSWORD = process.env.COUNTER_OWNER_PASSWORD ?? "owner-password-1";
/** "1:1234,2:4321" — the PIN each staff number signs in with. */
const PINS = process.env.COUNTER_PINS ?? "1:1234,2:4321";

const FIXTURE = process.argv[2] ?? `${process.env.HOME}/420Vegetables/docs/counter-api/fixtures/before.json`;

interface FixtureProduct {
  id: string;
  en: string;
  ar: string;
  unit: string;
  cat: string;
  price: number | null;
  plu: string | null;
}
interface Fixture {
  people: Array<{ id?: number; name: string; owner?: string }>;
  products: FixtureProduct[];
}

function read(path: string): Fixture {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Fixture;
  } catch (err) {
    console.error(`Could not read the starting data at ${path}: ${(err as Error).message}`);
    console.error("Pass the path to before.json as the first argument.");
    process.exit(1);
  }
}

function main(): void {
  const fixture = read(FIXTURE);
  const pins = new Map(
    PINS.split(",")
      .map((p) => p.split(":"))
      .filter((p): p is [string, string] => p.length === 2)
      .map(([n, pin]) => [Number(n), pin.trim()]),
  );

  // One category per counter group, so every product lands where the screen expects it.
  const categories: Category[] = COUNTER_GROUPS.map((g, i) => ({
    id: `cat_${g.id}`,
    tenantId: TENANT,
    name: { en: g.en, ar: g.ar },
    counterGroup: g.id,
    sortOrder: i,
    isActive: true,
  }));

  const offerings: Offering[] = fixture.products.map((p, i) => ({
    id: `off_${p.id}`,
    tenantId: TENANT,
    categoryId: `cat_${p.cat}`,
    type: "product",
    name: { en: p.en, ar: p.ar },
    // The product id the screen compares is the shop's, which ordr keeps as the product's code.
    code: p.id,
    priceMinor: p.price === null ? 0 : Math.round(p.price * 100),
    currency: "AED",
    unit: p.unit,
    soldBy: p.unit === "kg" ? "weight" : "piece",
    plu: p.plu ?? undefined,
    sortOrder: i,
    isActive: true,
    modifierGroups: [],
  }));

  const staff: CounterStaffRecord[] = fixture.people
    .filter((p): p is { id: number; name: string } => typeof p.id === "number")
    .map((p) => ({
      id: `staff_${p.id}`,
      tenantId: TENANT,
      number: p.id,
      name: p.name,
      pinHash: hashPassword(pins.get(p.id) ?? "0000"),
      isActive: true,
      sortOrder: p.id,
    }));

  // The one owner, so boot's `people` lists exactly the owner and the staff the samples expect.
  const users = new InMemoryUserRepository([{ tenantId: TENANT, email: OWNER_EMAIL, name: OWNER_NAME, role: "owner", passwordHash: hashPassword(OWNER_PASSWORD) }]);

  const counter = new InMemoryCounterRepository(staff);
  counter.version = String(Math.floor(Date.now() / 1000));

  const config = loadConfig({
    META_APP_SECRET: "counter-dev-secret",
    META_VERIFY_TOKEN: "counter-dev-verify",
    STORAGE: "memory",
    WHATSAPP_SENDER: "log",
    SEED_BLUEPRINT_ID: "grocery",
    SEED_TENANT_NAME: "Counter Dev Shop",
    SEED_TENANT_SLUG: SLUG,
    // The shop is the subdomain, so <slug>.localhost reaches it the way <slug>.ordr.ae will.
    SITE_BASE_DOMAIN: "localhost",
  });

  void (async () => {
    const app = await NestFactory.create(AppModule.register({ config, overrides: { counter, catalog: new InMemoryCatalogRepository(categories, offerings), users } }), { logger: ["error", "warn"] });
    await app.init();

    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const tenant = await tenants.findById(TENANT);
    if (!tenant) throw new Error("the seed tenant is missing");
    tenant.settings.modules = ["pos", "storefront", "whatsapp"];

    await app.listen(PORT);

    const base = `http://${SLUG}.localhost:${PORT}/pos/api.php`;
    console.log(`\nCounter ready, seeded from ${FIXTURE}`);
    console.log(`  products ${offerings.length}   staff ${staff.length}   groups ${categories.length}`);
    console.log(`\n  ${base}?a=boot`);
    console.log(`\n  staff sign-in:  {"staff": <number>, "pin": "<pin>"}   ${[...pins].map(([n, p]) => `${n}:${p}`).join("  ")}`);
    console.log(`  owner sign-in:  {"owner": "${OWNER_EMAIL}", "password": "${OWNER_PASSWORD}"}`);
    console.log(`\n  Wrong tries are remembered for 15 minutes, so start this fresh before a replay:`);
    console.log(`  a second run inside the window is blocked and the lockout samples will differ.\n`);
  })();
}

main();

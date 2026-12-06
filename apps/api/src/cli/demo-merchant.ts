import "reflect-metadata";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import { config as loadEnv } from "dotenv";
import { AdminService } from "../admin/admin.service";
import { AppModule } from "../app.module";
import { loadConfig } from "../config";
import type { TenantRepository } from "../ports";
import { TOKENS } from "../tokens";

loadEnv({ path: [resolve(__dirname, "../../../../.env"), resolve(process.cwd(), ".env")] });

/**
 * Creates one demo merchant with its vertical's demo data and sample requests, the same way the
 * Admin screen does with every demo box ticked. Safe to run again: a merchant whose web address
 * is already taken is left exactly as it is.
 *
 *   DEMO_MERCHANT_NAME="RAZAT Cafe" DEMO_MERCHANT_VERTICAL=events node dist/cli/demo-merchant.js
 *
 * The owner's password is never printed: a platform admin sets one under Admin › the merchant ›
 * reset password, and hands it over privately.
 */
async function main(): Promise<void> {
  const name = (process.env.DEMO_MERCHANT_NAME ?? "").trim();
  const blueprintId = (process.env.DEMO_MERCHANT_VERTICAL ?? "events").trim();
  if (!name) throw new Error("DEMO_MERCHANT_NAME is needed, for example DEMO_MERCHANT_NAME=\"RAZAT Cafe\"");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) throw new Error("the name needs at least one letter or digit");
  const ownerEmail = (process.env.DEMO_MERCHANT_OWNER_EMAIL ?? `owner@${slug}.ordr.ae`).trim().toLowerCase();

  const app = await NestFactory.createApplicationContext(AppModule.register({ config: loadConfig() }), { logger: ["error", "warn"] });
  try {
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const existing = await tenants.findBySlug(slug);
    if (existing) {
      process.stdout.write(`"${existing.name}" already exists at ${slug} (${existing.blueprintId}); nothing was changed.\n`);
      return;
    }
    const { tenant, owner } = await app.get(AdminService).createTenant({ name, blueprintId, ownerEmail, ownerName: process.env.DEMO_MERCHANT_OWNER_NAME?.trim() || `${name} owner`, sampleBookings: true });
    process.stdout.write(`Created "${tenant.name}" (${tenant.blueprintId}) at ${tenant.slug}, owner ${owner.email}. Set the owner's password under Admin, then reset password.\n`);
  } finally {
    await app.close();
  }
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});

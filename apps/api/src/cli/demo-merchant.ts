import "reflect-metadata";
import { resolve } from "node:path";
import { NestFactory } from "@nestjs/core";
import { config as loadEnv } from "dotenv";
import { DEMO_SETS, type DemoSet } from "../actions/demo";
import { AdminService } from "../admin/admin.service";
import { AppModule } from "../app.module";
import { loadConfig } from "../config";
import type { TenantRepository } from "../ports";
import { StaffingService } from "../staffing/staffing.service";
import { TOKENS } from "../tokens";

loadEnv({ path: [resolve(__dirname, "../../../../.env"), resolve(process.cwd(), ".env")] });

/**
 * Creates one demo merchant with its vertical's demo data and sample requests, the same way the
 * Admin screen does with every demo box ticked. Safe to run again: a merchant whose web address
 * is already taken is left exactly as it is.
 *
 *   DEMO_MERCHANT_NAME="RAZAT Cafe" DEMO_MERCHANT_VERTICAL=events node dist/cli/demo-merchant.js
 *
 * DEMO_MERCHANT_TEAM adds real people to an events merchant's team, for trying the WhatsApp
 * invitations: "Name=+971501234567; Name=+971501234568". Each gets every role, so they are asked
 * for any event. Someone whose number is already on the team is left alone. Numbers are not
 * printed in full.
 *
 * DEMO_MERCHANT_SET loads a fuller demo set ("easemytrip" for a travel agency). DEMO_MERCHANT_IS_DEMO=true
 * marks the business as a demo, so its public pages say so: use it for a company that has not signed up.
 *
 * The owner's password is never printed: a platform admin sets one under Admin › the merchant ›
 * reset password, and hands it over privately.
 */
async function main(): Promise<void> {
  const name = (process.env.DEMO_MERCHANT_NAME ?? "").trim();
  const blueprintId = (process.env.DEMO_MERCHANT_VERTICAL ?? "events").trim();
  const set = (process.env.DEMO_MERCHANT_SET ?? "").trim();
  if (set && !(DEMO_SETS as readonly string[]).includes(set)) throw new Error(`DEMO_MERCHANT_SET is one of ${DEMO_SETS.join(", ")}`);
  if (!name) throw new Error("DEMO_MERCHANT_NAME is needed, for example DEMO_MERCHANT_NAME=\"RAZAT Cafe\"");
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) throw new Error("the name needs at least one letter or digit");
  const ownerEmail = (process.env.DEMO_MERCHANT_OWNER_EMAIL ?? `owner@${slug}.ordr.ae`).trim().toLowerCase();

  const app = await NestFactory.createApplicationContext(AppModule.register({ config: loadConfig() }), { logger: ["error", "warn"] });
  try {
    const tenants = app.get<TenantRepository>(TOKENS.TenantRepository);
    const existing = await tenants.findBySlug(slug);
    let tenantId = existing?.id;
    const lines: string[] = [];
    if (existing) {
      lines.push(`"${existing.name}" already exists at ${slug} (${existing.blueprintId}); it was left as it is.`);
    } else {
      const { tenant, owner } = await app.get(AdminService).createTenant({ name, blueprintId, ownerEmail, ownerName: process.env.DEMO_MERCHANT_OWNER_NAME?.trim() || `${name} owner`, sampleBookings: true, demoSet: set ? (set as DemoSet) : undefined, isDemo: process.env.DEMO_MERCHANT_IS_DEMO === "true" });
      tenantId = tenant.id;
      lines.push(`Created "${tenant.name}" (${tenant.blueprintId}) at ${tenant.slug}, owner ${owner.email}. Set the owner's password under Admin, then reset password.`);
    }
    const team = parseTeam(process.env.DEMO_MERCHANT_TEAM ?? "");
    if (team.length && tenantId) lines.push(await addTeam(app.get(StaffingService), tenantId, team));
    // One line, so a caller can show the outcome as it is.
    process.stdout.write(`${lines.join(" ")}\n`);
  } finally {
    await Promise.race([app.close(), new Promise((done) => setTimeout(done, 5000))]);
  }
}

interface Person {
  name: string;
  phone: string;
}

/** "Name=+971501234567; Name=+971501234568" as people; a piece that is not a name and a number stops the run. */
function parseTeam(raw: string): Person[] {
  return raw
    .split(/[;\n]/)
    .map((piece) => piece.trim())
    .filter(Boolean)
    .map((piece) => {
      const at = piece.lastIndexOf("=");
      const person = { name: piece.slice(0, at).trim(), phone: piece.slice(at + 1).replace(/\D/g, "") };
      if (at < 1 || person.name.length < 2 || person.phone.length < 8 || person.phone.length > 15) throw new Error("DEMO_MERCHANT_TEAM needs entries like Name=+971501234567, separated by ;");
      return person;
    });
}

/** Adds the people who are not on the team yet, with every role the business has. Says who, never the full number. */
async function addTeam(staffing: StaffingService, tenantId: string, team: Person[]): Promise<string> {
  const { roles } = await staffing.rules(tenantId);
  const known = new Set((await staffing.listStaff(tenantId)).map((s) => s.phone));
  const added: string[] = [];
  const kept: string[] = [];
  for (const person of team) {
    const shown = `${person.name} (…${person.phone.slice(-3)})`;
    if (known.has(person.phone)) {
      kept.push(shown);
      continue;
    }
    await staffing.saveStaff(tenantId, null, { name: person.name, phone: person.phone, roles, notes: "Added for testing" });
    known.add(person.phone);
    added.push(shown);
  }
  return [added.length ? `Team: added ${added.join(", ")}.` : "", kept.length ? `Already on the team: ${kept.join(", ")}.` : ""].filter(Boolean).join(" ");
}

// Ends the process itself once the work is done: on the server, open connections (Redis, queues) would otherwise keep it alive.
main()
  .then(() => process.exit(0))
  .catch((err) => {
    process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  });

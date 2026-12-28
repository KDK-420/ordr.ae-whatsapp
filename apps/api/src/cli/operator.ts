/**
 * Getting back into the admin area when nobody can sign in. Run on the server, against the
 * database, by someone who already has that access:
 *
 *   node dist/cli/operator.js list
 *   node dist/cli/operator.js create-owner <email> <name>
 *   node dist/cli/operator.js reset-password <email>
 *   node dist/cli/operator.js reset-two-step <email>
 *
 * A new or reset password is printed once and must be changed at the next sign-in.
 */
import { PrismaClient } from "@prisma/client";
import { PrismaOperatorRepository } from "../adapters/prisma-operators";
import { hashPassword } from "../auth/password";
import { temporaryOperatorPassword } from "../operators/operator.service";

async function main(): Promise<void> {
  const [command, emailArg, ...rest] = process.argv.slice(2);
  const prisma = new PrismaClient();
  const operators = new PrismaOperatorRepository(prisma);
  try {
    if (command === "list") {
      for (const o of await operators.list()) console.log(`${o.email}\t${o.role}\t${o.isActive ? "active" : "inactive"}\t${o.totpEnabledAt ? "two-step on" : "two-step not set up"}`);
      return;
    }
    const email = emailArg?.trim().toLowerCase();
    if (!email) throw new Error("usage: operator <list | create-owner | reset-password | reset-two-step> <email> [name]");
    const existing = await operators.findByEmail(email);
    if (command === "create-owner") {
      if (existing) throw new Error(`${email} is already an operator`);
      const password = temporaryOperatorPassword();
      await operators.create({ email, name: rest.join(" ").trim() || "Owner", role: "owner", passwordHash: hashPassword(password), mustChangePassword: true });
      console.log(`Owner created for ${email}. Temporary password: ${password}`);
      return;
    }
    if (!existing) throw new Error(`no operator with the email ${email}`);
    if (command === "reset-password") {
      const password = temporaryOperatorPassword();
      await operators.update(existing.id, { passwordHash: hashPassword(password), mustChangePassword: true, isActive: true, failedAttempts: 0, lockedUntil: null, sessionVersion: existing.sessionVersion + 1 });
      console.log(`Password reset for ${email}. Temporary password: ${password}`);
      return;
    }
    if (command === "reset-two-step") {
      await operators.update(existing.id, { totpSecret: null, totpEnabledAt: null, totpLastStep: null, recoveryCodes: [], failedAttempts: 0, lockedUntil: null, sessionVersion: existing.sessionVersion + 1 });
      console.log(`Two-step sign-in reset for ${email}. They set the authenticator app up again at the next sign-in.`);
      return;
    }
    throw new Error(`unknown command "${command}"`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

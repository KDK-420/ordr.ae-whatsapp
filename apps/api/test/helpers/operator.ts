import type { INestApplication } from "@nestjs/common";
import { hashPassword } from "../../src/auth/password";
import { OperatorService } from "../../src/operators/operator.service";
import type { OperatorRecord, OperatorRepository, OperatorRole } from "../../src/operators/types";
import { TOKENS } from "../../src/tokens";

let n = 0;

/**
 * A platform operator who has finished signing in, for tests that are about something else.
 * The sign-in steps themselves are tested in operators.e2e.test.ts.
 */
export async function operatorAuth(app: INestApplication, role: OperatorRole = "owner"): Promise<{ auth: string; operator: OperatorRecord }> {
  const repo = app.get<OperatorRepository>(TOKENS.OperatorRepository, { strict: false });
  const created = await repo.create({ email: `op-${++n}-${role}@ordr.test`, name: `Op ${role}`, role, passwordHash: hashPassword("operator-password-123") });
  const operator = (await repo.update(created.id, { totpEnabledAt: new Date(), totpSecret: "sealed-elsewhere" }))!;
  return { auth: `Bearer ${app.get(OperatorService, { strict: false }).session(operator).token}`, operator };
}

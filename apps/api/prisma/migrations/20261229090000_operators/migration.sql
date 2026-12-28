-- Operators: the platform's own accounts, separate from every merchant's users. Adds three tables
-- and changes no existing row.

CREATE TABLE "Operator" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'readonly',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "totpSecret" TEXT,
    "totpEnabledAt" TIMESTAMP(3),
    "totpLastStep" INTEGER,
    "recoveryCodes" JSONB NOT NULL DEFAULT '[]',
    "sessionVersion" INTEGER NOT NULL DEFAULT 1,
    "failedAttempts" INTEGER NOT NULL DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Operator_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Operator_email_key" ON "Operator"("email");

CREATE TABLE "AdminAudit" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "operatorId" TEXT,
    "operatorEmail" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "tenantId" TEXT,
    "targetId" TEXT,
    "summary" TEXT NOT NULL,
    "detail" JSONB NOT NULL DEFAULT '{}',
    "ok" BOOLEAN NOT NULL DEFAULT true,
    "ip" TEXT,

    CONSTRAINT "AdminAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AdminAudit_at_idx" ON "AdminAudit"("at");
CREATE INDEX "AdminAudit_tenantId_at_idx" ON "AdminAudit"("tenantId", "at");
CREATE INDEX "AdminAudit_operatorId_at_idx" ON "AdminAudit"("operatorId", "at");

CREATE TABLE "TenantNote" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "operatorId" TEXT NOT NULL,
    "operatorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TenantNote_tenantId_createdAt_idx" ON "TenantNote"("tenantId", "createdAt");

-- The people who ran the platform until now did it from a shop login with a flag on it. Each of
-- them gets an operator account with the same email, name and password, as an owner. Their shop
-- login stays as it is, for the shop. They add the authenticator code the first time they sign in
-- at /admin.
INSERT INTO "Operator" ("id", "email", "name", "passwordHash", "role", "updatedAt")
SELECT 'op_' || u."id", lower(u."email"), u."name", u."passwordHash", 'owner', CURRENT_TIMESTAMP
FROM "User" u
WHERE u."isPlatformAdmin" = true AND u."isActive" = true
ON CONFLICT ("email") DO NOTHING;

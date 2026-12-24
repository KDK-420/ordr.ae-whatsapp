-- The counter's own sign-in: staff with a PIN, a till session that outlives a browser tab, and a
-- record of wrong tries so guessing can be locked out. Owners are not duplicated here; they sign in
-- with their ordr account. Only adds; nothing existing changes.

-- CreateTable
CREATE TABLE "CounterStaff" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CounterStaff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CounterSession" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "staffId" TEXT,
    "userId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "csrf" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CounterSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CounterSignInAttempt" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "who" TEXT NOT NULL,
    "ip" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CounterSignInAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CounterStaff_tenantId_isActive_idx" ON "CounterStaff"("tenantId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "CounterSession_tokenHash_key" ON "CounterSession"("tokenHash");

-- CreateIndex
CREATE INDEX "CounterSession_tenantId_idx" ON "CounterSession"("tenantId");

-- CreateIndex
CREATE INDEX "CounterSignInAttempt_tenantId_ip_at_idx" ON "CounterSignInAttempt"("tenantId", "ip", "at");

-- The counter screen sends a whole number for the staff member, so one is kept per tenant.
CREATE UNIQUE INDEX "CounterStaff_tenantId_number_key" ON "CounterStaff"("tenantId", "number");

-- Which of the counter's six fixed groups a category shows under. Null shows under "more".
ALTER TABLE "Category" ADD COLUMN "counterGroup" TEXT;

-- The counter's own price, which wins over the website price when it is set and above zero.
ALTER TABLE "Offering" ADD COLUMN "shopPriceMinor" INTEGER;

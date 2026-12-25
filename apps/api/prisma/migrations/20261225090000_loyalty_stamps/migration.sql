-- Stamp card (loyalty): a card per customer per shop, every stamp and reward as an event, and
-- each shop's last card number. Only adds; nothing existing changes.
-- CreateTable
CREATE TABLE "LoyaltyCard" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "stamps" INTEGER NOT NULL DEFAULT 0,
    "rewardsUsed" INTEGER NOT NULL DEFAULT 0,
    "lastStampAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoyaltyCard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltyEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "cardId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "note" TEXT,
    "byUserId" TEXT,
    "byName" TEXT,
    "stampsAfter" INTEGER NOT NULL,
    "orderId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LoyaltyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoyaltyCounter" (
    "tenantId" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 1000,

    CONSTRAINT "LoyaltyCounter_pkey" PRIMARY KEY ("tenantId")
);

-- CreateIndex
CREATE INDEX "LoyaltyCard_tenantId_createdAt_idx" ON "LoyaltyCard"("tenantId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyCard_tenantId_number_key" ON "LoyaltyCard"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyCard_tenantId_phone_key" ON "LoyaltyCard"("tenantId", "phone");

-- CreateIndex
CREATE INDEX "LoyaltyEvent_tenantId_cardId_createdAt_idx" ON "LoyaltyEvent"("tenantId", "cardId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LoyaltyEvent_tenantId_orderId_key" ON "LoyaltyEvent"("tenantId", "orderId");


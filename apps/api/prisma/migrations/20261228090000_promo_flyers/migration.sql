-- Offers flyer: scheduled flyers, each flyer sent to each customer, and the customers who agreed
-- to receive offers. Only adds; nothing existing changes.
-- CreateTable
CREATE TABLE "PromoFlyer" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "sendAt" TIMESTAMP(3) NOT NULL,
    "repeatWeekly" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "note" TEXT,
    "audience" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "createdByName" TEXT,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromoFlyer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoSend" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "flyerId" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "providerMessageId" TEXT,
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromoSend_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromoSubscriber" (
    "tenantId" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "name" TEXT,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "sourceNote" TEXT,
    "subscribedAt" TIMESTAMP(3) NOT NULL,
    "stoppedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromoSubscriber_pkey" PRIMARY KEY ("tenantId","waId")
);

-- CreateIndex
CREATE INDEX "PromoFlyer_tenantId_sendAt_idx" ON "PromoFlyer"("tenantId", "sendAt");

-- CreateIndex
CREATE INDEX "PromoFlyer_status_sendAt_idx" ON "PromoFlyer"("status", "sendAt");

-- CreateIndex
CREATE INDEX "PromoSend_tenantId_createdAt_idx" ON "PromoSend"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "PromoSend_providerMessageId_idx" ON "PromoSend"("providerMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "PromoSend_flyerId_waId_key" ON "PromoSend"("flyerId", "waId");

-- CreateIndex
CREATE INDEX "PromoSubscriber_tenantId_status_subscribedAt_idx" ON "PromoSubscriber"("tenantId", "status", "subscribedAt");

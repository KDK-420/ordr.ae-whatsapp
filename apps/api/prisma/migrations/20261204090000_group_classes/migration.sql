-- CreateTable
CREATE TABLE "ClassParticipant" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "birthYear" INTEGER,
    "level" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassSchedule" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "offeringId" TEXT NOT NULL,
    "resourceId" TEXT,
    "weekday" INTEGER NOT NULL,
    "startTime" TEXT NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "minAge" INTEGER,
    "maxAge" INTEGER,
    "level" TEXT,
    "startsOn" TEXT,
    "endsOn" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassException" (
    "scheduleId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClassException_pkey" PRIMARY KEY ("scheduleId","date")
);

-- CreateTable
CREATE TABLE "ClassBooking" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "customerId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "conversationId" TEXT,
    "status" TEXT NOT NULL,
    "passId" TEXT,
    "source" TEXT NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassPlan" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" JSONB NOT NULL,
    "sessions" INTEGER,
    "validDays" INTEGER NOT NULL,
    "priceMinor" INTEGER NOT NULL,
    "offeringIds" JSONB NOT NULL DEFAULT '[]',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassPass" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "participantId" TEXT NOT NULL,
    "planId" TEXT,
    "name" TEXT NOT NULL,
    "sessionsTotal" INTEGER,
    "sessionsUsed" INTEGER NOT NULL DEFAULT 0,
    "validFrom" TEXT NOT NULL,
    "validUntil" TEXT NOT NULL,
    "offeringIds" JSONB NOT NULL DEFAULT '[]',
    "pricePaidMinor" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClassPass_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClassParticipant_tenantId_customerId_idx" ON "ClassParticipant"("tenantId", "customerId");

-- CreateIndex
CREATE INDEX "ClassSchedule_tenantId_weekday_idx" ON "ClassSchedule"("tenantId", "weekday");

-- CreateIndex
CREATE INDEX "ClassException_tenantId_date_idx" ON "ClassException"("tenantId", "date");

-- CreateIndex
CREATE INDEX "ClassBooking_tenantId_scheduleId_date_idx" ON "ClassBooking"("tenantId", "scheduleId", "date");

-- CreateIndex
CREATE INDEX "ClassBooking_tenantId_customerId_startAt_idx" ON "ClassBooking"("tenantId", "customerId", "startAt");

-- CreateIndex
CREATE INDEX "ClassBooking_tenantId_startAt_idx" ON "ClassBooking"("tenantId", "startAt");

-- CreateIndex
CREATE INDEX "ClassPlan_tenantId_sortOrder_idx" ON "ClassPlan"("tenantId", "sortOrder");

-- CreateIndex
CREATE INDEX "ClassPass_tenantId_participantId_idx" ON "ClassPass"("tenantId", "participantId");

-- CreateIndex
CREATE INDEX "ClassPass_tenantId_customerId_idx" ON "ClassPass"("tenantId", "customerId");


-- One live place per participant per session: booked, waiting, attended or no-show. Cancelled
-- rows are history and do not count. Prisma cannot express a partial index, so it lives here.
CREATE UNIQUE INDEX "ClassBooking_live_seat_key" ON "ClassBooking"("scheduleId", "date", "participantId") WHERE "status" <> 'cancelled';

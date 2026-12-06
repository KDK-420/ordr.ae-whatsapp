-- Events and catering: the people who work events, their days off, what an event booking adds
-- to its order, and each person's invitation to an event.
CREATE TABLE "StaffMember" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "roles" JSONB NOT NULL DEFAULT '[]',
    "language" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffMember_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StaffMember_tenantId_phone_key" ON "StaffMember"("tenantId", "phone");
CREATE INDEX "StaffMember_tenantId_isActive_idx" ON "StaffMember"("tenantId", "isActive");

CREATE TABLE "StaffLeave" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "fromDate" TEXT NOT NULL,
    "toDate" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffLeave_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StaffLeave_tenantId_staffId_idx" ON "StaffLeave"("tenantId", "staffId");

CREATE TABLE "EventBooking" (
    "orderId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "emirate" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "guests" INTEGER,
    "depositMinor" INTEGER NOT NULL DEFAULT 0,
    "requirements" JSONB NOT NULL DEFAULT '[]',
    "setupMinutes" INTEGER NOT NULL DEFAULT 0,
    "dismantleMinutes" INTEGER NOT NULL DEFAULT 0,
    "allocationStartedAt" TIMESTAMP(3),
    "shortageAlertedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EventBooking_pkey" PRIMARY KEY ("orderId")
);
CREATE INDEX "EventBooking_tenantId_idx" ON "EventBooking"("tenantId");

CREATE TABLE "StaffAssignment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "staffId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'auto',
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "invitedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "respondedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "sendError" TEXT,
    "remindedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffAssignment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StaffAssignment_orderId_staffId_key" ON "StaffAssignment"("orderId", "staffId");
CREATE INDEX "StaffAssignment_tenantId_orderId_idx" ON "StaffAssignment"("tenantId", "orderId");
CREATE INDEX "StaffAssignment_tenantId_staffId_status_idx" ON "StaffAssignment"("tenantId", "staffId", "status");
CREATE INDEX "StaffAssignment_status_expiresAt_idx" ON "StaffAssignment"("status", "expiresAt");

-- Sales Desk: the sales team, customers and the people there, enquiries, the activity history,
-- quotations with their approval, per-company numbering, assistant drafts and private files.
-- Products gain a unit, a code and a minimum price for price lists. Only adds; nothing existing changes.
-- AlterTable
ALTER TABLE "Offering" ADD COLUMN     "code" TEXT,
ADD COLUMN     "minPriceMinor" INTEGER,
ADD COLUMN     "unit" TEXT;

-- CreateTable
CREATE TABLE "SalesMember" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'agent',
    "discountLimitPercent" DOUBLE PRECISION,
    "language" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "userId" TEXT,
    "standInId" TEXT,
    "awayFrom" TEXT,
    "awayTo" TEXT,
    "lastDigestOn" TEXT,
    "lastSummaryOn" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesAccount" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "domain" TEXT,
    "type" TEXT NOT NULL DEFAULT 'company',
    "industry" TEXT,
    "trn" TEXT,
    "address" TEXT,
    "city" TEXT,
    "ownerId" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "notes" TEXT,
    "source" TEXT,
    "createdByName" TEXT,
    "lastActivityAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesContact" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "phones" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "email" TEXT,
    "emailKey" TEXT,
    "cardFileId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesEnquiry" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "accountId" TEXT NOT NULL,
    "contactId" TEXT,
    "title" TEXT NOT NULL,
    "project" TEXT,
    "location" TEXT,
    "source" TEXT,
    "stage" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "valueMinor" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'AED',
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "ownerId" TEXT,
    "nextFollowUpAt" TIMESTAMP(3),
    "followUpNote" TEXT,
    "followUpRemindedAt" TIMESTAMP(3),
    "lostReason" TEXT,
    "details" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesEnquiry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesActivity" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "enquiryId" TEXT,
    "quotationId" TEXT,
    "kind" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "memberId" TEXT,
    "userId" TEXT,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesQuotation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "accountId" TEXT NOT NULL,
    "contactId" TEXT,
    "enquiryId" TEXT,
    "ownerId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "currency" TEXT NOT NULL DEFAULT 'AED',
    "lines" JSONB NOT NULL DEFAULT '[]',
    "subtotalMinor" INTEGER NOT NULL DEFAULT 0,
    "discountMinor" INTEGER NOT NULL DEFAULT 0,
    "vatRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "vatMinor" INTEGER NOT NULL DEFAULT 0,
    "totalMinor" INTEGER NOT NULL DEFAULT 0,
    "maxDiscountPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "validUntil" TEXT NOT NULL,
    "paymentTerms" TEXT NOT NULL DEFAULT '',
    "deliveryTerms" TEXT NOT NULL DEFAULT '',
    "notes" TEXT,
    "approval" JSONB,
    "pdfFileId" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdByName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SalesQuotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesCounter" (
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "value" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "SalesCounter_pkey" PRIMARY KEY ("tenantId","name")
);

-- CreateTable
CREATE TABLE "SalesDraft" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "inboundMessageId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SalesFile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "filename" TEXT,
    "sizeBytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SalesFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SalesMember_userId_key" ON "SalesMember"("userId");

-- CreateIndex
CREATE INDEX "SalesMember_tenantId_isActive_idx" ON "SalesMember"("tenantId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "SalesMember_tenantId_phone_key" ON "SalesMember"("tenantId", "phone");

-- CreateIndex
CREATE INDEX "SalesAccount_tenantId_nameKey_idx" ON "SalesAccount"("tenantId", "nameKey");

-- CreateIndex
CREATE INDEX "SalesAccount_tenantId_domain_idx" ON "SalesAccount"("tenantId", "domain");

-- CreateIndex
CREATE INDEX "SalesAccount_tenantId_trn_idx" ON "SalesAccount"("tenantId", "trn");

-- CreateIndex
CREATE INDEX "SalesAccount_tenantId_ownerId_idx" ON "SalesAccount"("tenantId", "ownerId");

-- CreateIndex
CREATE INDEX "SalesAccount_tenantId_lastActivityAt_idx" ON "SalesAccount"("tenantId", "lastActivityAt");

-- CreateIndex
CREATE INDEX "SalesContact_tenantId_accountId_idx" ON "SalesContact"("tenantId", "accountId");

-- CreateIndex
CREATE INDEX "SalesContact_tenantId_emailKey_idx" ON "SalesContact"("tenantId", "emailKey");

-- CreateIndex
CREATE INDEX "SalesContact_phones_idx" ON "SalesContact" USING GIN ("phones");

-- CreateIndex
CREATE INDEX "SalesEnquiry_tenantId_status_updatedAt_idx" ON "SalesEnquiry"("tenantId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "SalesEnquiry_tenantId_ownerId_status_idx" ON "SalesEnquiry"("tenantId", "ownerId", "status");

-- CreateIndex
CREATE INDEX "SalesEnquiry_tenantId_accountId_idx" ON "SalesEnquiry"("tenantId", "accountId");

-- CreateIndex
CREATE INDEX "SalesEnquiry_tenantId_nextFollowUpAt_idx" ON "SalesEnquiry"("tenantId", "nextFollowUpAt");

-- CreateIndex
CREATE UNIQUE INDEX "SalesEnquiry_tenantId_number_key" ON "SalesEnquiry"("tenantId", "number");

-- CreateIndex
CREATE INDEX "SalesActivity_tenantId_accountId_at_idx" ON "SalesActivity"("tenantId", "accountId", "at");

-- CreateIndex
CREATE INDEX "SalesActivity_tenantId_enquiryId_at_idx" ON "SalesActivity"("tenantId", "enquiryId", "at");

-- CreateIndex
CREATE INDEX "SalesActivity_tenantId_at_idx" ON "SalesActivity"("tenantId", "at");

-- CreateIndex
CREATE INDEX "SalesQuotation_tenantId_status_createdAt_idx" ON "SalesQuotation"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "SalesQuotation_tenantId_ownerId_status_idx" ON "SalesQuotation"("tenantId", "ownerId", "status");

-- CreateIndex
CREATE INDEX "SalesQuotation_tenantId_accountId_idx" ON "SalesQuotation"("tenantId", "accountId");

-- CreateIndex
CREATE INDEX "SalesQuotation_tenantId_enquiryId_idx" ON "SalesQuotation"("tenantId", "enquiryId");

-- CreateIndex
CREATE UNIQUE INDEX "SalesQuotation_tenantId_seq_revision_key" ON "SalesQuotation"("tenantId", "seq", "revision");

-- CreateIndex
CREATE INDEX "SalesDraft_tenantId_memberId_createdAt_idx" ON "SalesDraft"("tenantId", "memberId", "createdAt");

-- CreateIndex
CREATE INDEX "SalesFile_tenantId_createdAt_idx" ON "SalesFile"("tenantId", "createdAt");


-- Enquiries from the form on the marketing website. Only adds one table; nothing existing changes.
-- CreateTable
CREATE TABLE "WebsiteEnquiry" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "businessType" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "message" TEXT,
    "page" TEXT NOT NULL,
    "lang" TEXT NOT NULL,
    "handledAt" TIMESTAMP(3),
    "handledBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebsiteEnquiry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WebsiteEnquiry_createdAt_idx" ON "WebsiteEnquiry"("createdAt");

-- CreateIndex
CREATE INDEX "WebsiteEnquiry_handledAt_idx" ON "WebsiteEnquiry"("handledAt");

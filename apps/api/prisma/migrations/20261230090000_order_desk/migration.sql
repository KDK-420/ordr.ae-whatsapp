-- Order desk for distributors: the company's product list, customer orders read into drafts, and the original files.

CREATE TABLE "DeskProduct" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "codeKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "pack" TEXT,
    "unit" TEXT,
    "keywords" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeskProduct_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DeskOrder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "customer" TEXT,
    "source" TEXT NOT NULL,
    "filename" TEXT,
    "text" TEXT,
    "cells" JSONB,
    "fileId" TEXT,
    "reader" TEXT NOT NULL,
    "readMs" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "lines" JSONB NOT NULL,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedByName" TEXT,

    CONSTRAINT "DeskOrder_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DeskFile" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "filename" TEXT,
    "data" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeskFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DeskProduct_tenantId_codeKey_key" ON "DeskProduct"("tenantId", "codeKey");
CREATE INDEX "DeskProduct_tenantId_updatedAt_idx" ON "DeskProduct"("tenantId", "updatedAt");
CREATE UNIQUE INDEX "DeskOrder_tenantId_number_key" ON "DeskOrder"("tenantId", "number");
CREATE INDEX "DeskOrder_tenantId_createdAt_idx" ON "DeskOrder"("tenantId", "createdAt");
CREATE INDEX "DeskFile_tenantId_idx" ON "DeskFile"("tenantId");

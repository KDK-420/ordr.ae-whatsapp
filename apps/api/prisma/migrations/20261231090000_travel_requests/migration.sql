-- Travel agencies: what the traveller asked for and the team's price, beside the order that carries the number and status.

CREATE TABLE "TravelRequest" (
    "orderId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "details" JSONB NOT NULL,
    "quote" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TravelRequest_pkey" PRIMARY KEY ("orderId")
);

CREATE INDEX "TravelRequest_tenantId_idx" ON "TravelRequest"("tenantId");

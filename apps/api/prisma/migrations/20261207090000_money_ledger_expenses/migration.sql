-- One ledger of money received and returned, for every kind of business: an entry is for an
-- order or booking, a class pass, or one class place.
ALTER TABLE "OrderPayment" ALTER COLUMN "orderId" DROP NOT NULL;
ALTER TABLE "OrderPayment" ADD COLUMN "passId" TEXT;
ALTER TABLE "OrderPayment" ADD COLUMN "classBookingId" TEXT;
ALTER TABLE "OrderPayment" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'payment';
ALTER TABLE "OrderPayment" ADD COLUMN "note" TEXT;
CREATE INDEX "OrderPayment_tenantId_createdAt_idx" ON "OrderPayment"("tenantId", "createdAt");
CREATE INDEX "OrderPayment_passId_idx" ON "OrderPayment"("passId");
CREATE INDEX "OrderPayment_classBookingId_idx" ON "OrderPayment"("classBookingId");
CREATE INDEX "Order_tenantId_createdAt_idx" ON "Order"("tenantId", "createdAt");
CREATE INDEX "ClassPass_tenantId_createdAt_idx" ON "ClassPass"("tenantId", "createdAt");

-- Passes sold so far were paid to staff outside the system ("price paid"): keep them as paid, by
-- an unknown method, so they do not show as money still owed.
INSERT INTO "OrderPayment" ("id", "tenantId", "passId", "kind", "method", "amountMinor", "note", "createdAt")
SELECT 'pp_' || "id", "tenantId", "id", 'payment', 'other', "pricePaidMinor", 'Recorded when the pass was sold', "createdAt"
FROM "ClassPass" WHERE "pricePaidMinor" > 0;

CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "branchId" TEXT,
    "date" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "vatMinor" INTEGER NOT NULL DEFAULT 0,
    "vendor" TEXT,
    "note" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Expense_tenantId_date_idx" ON "Expense"("tenantId", "date");

-- Grocery lines: an order line can record the amount it sold, and a product can carry the scale
-- number and barcode a shop's scale and scanner use. A measured line keeps quantity 1 and holds its
-- own measure; the price it charges stays in lineTotalMinor, which for a scale label is the price
-- printed on the label rather than a figure recomputed here. Only adds; nothing existing changes.

-- AlterTable
ALTER TABLE "OrderItem" ADD COLUMN     "measure" DOUBLE PRECISION,
ADD COLUMN     "measureUnit" TEXT,
ADD COLUMN     "lineSource" TEXT;

-- AlterTable
ALTER TABLE "Offering" ADD COLUMN     "plu" TEXT,
ADD COLUMN     "sku" TEXT,
ADD COLUMN     "soldBy" TEXT;

-- CreateIndex
-- Null repeats freely in Postgres, so products without a scale number are unaffected; two products
-- in one shop cannot share one, which is the rule the shop's scale-numbers page enforces today.
CREATE UNIQUE INDEX "Offering_tenantId_plu_key" ON "Offering"("tenantId", "plu");

-- CreateIndex
CREATE UNIQUE INDEX "Offering_tenantId_sku_key" ON "Offering"("tenantId", "sku");

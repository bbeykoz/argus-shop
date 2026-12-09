-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'AWAITING_SHIPMENT';

-- AlterEnum
ALTER TYPE "LedgerAccountType" ADD VALUE 'COD_COURIER';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "codRefusedAt" TIMESTAMP(3),
ADD COLUMN     "handoverAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "handoverVersion" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "Order_status_autoRefundAt_idx" ON "Order"("status", "autoRefundAt");

-- CreateIndex
CREATE INDEX "Order_buyerId_fulfillment_status_idx" ON "Order"("buyerId", "fulfillment", "status");

-- Açık sipariş tekilliği kapıda ödemeyi (AWAITING_SHIPMENT) de kapsasın. Yeni enum değeri aynı
-- işlemde kullanılamadığı için koşul kapalı durumlar üzerinden yazılır (ADR-0033).
DROP INDEX "Order_open_listing_key";
CREATE UNIQUE INDEX "Order_open_listing_key" ON "Order"("listingId")
  WHERE "status" NOT IN ('COMPLETED', 'CANCELLED', 'REFUNDED');

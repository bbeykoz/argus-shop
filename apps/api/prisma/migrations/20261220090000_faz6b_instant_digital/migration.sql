-- CreateEnum
CREATE TYPE "DigitalDelivery" AS ENUM ('INSTANT', 'MANUAL', 'ACCOUNT');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "codesViewedAt" TIMESTAMP(3),
ADD COLUMN     "digitalDelivery" "DigitalDelivery",
ADD COLUMN     "quantity" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "DigitalCodeView" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "ip" VARCHAR(64),
    "userAgent" VARCHAR(400),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DigitalCodeView_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DigitalCodeView_orderId_createdAt_idx" ON "DigitalCodeView"("orderId", "createdAt");

-- Adet sınırı veritabanında da (uygulama market ayarıyla daha dar sınırlar).
ALTER TABLE "Order" ADD CONSTRAINT "Order_quantity_check" CHECK ("quantity" BETWEEN 1 AND 100);

-- Dijital kodlu ilanda aynı anda birden çok açık sipariş olabilir: stok kodlarla ayrılır
-- (ADR-0038). Diğer siparişlerde ilan başına tek açık sipariş kuralı sürer (ADR-0032).
DROP INDEX "Order_open_listing_key";
CREATE UNIQUE INDEX "Order_open_listing_key" ON "Order"("listingId")
  WHERE "status" NOT IN ('COMPLETED', 'CANCELLED', 'REFUNDED') AND "fulfillment" <> 'DIGITAL';

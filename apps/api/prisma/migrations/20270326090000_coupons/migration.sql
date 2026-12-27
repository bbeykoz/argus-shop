-- Rakip 2: kuponlar (ADR-0119).
-- CreateEnum
CREATE TYPE "CouponSource" AS ENUM ('STORE', 'PLATFORM');

-- CreateEnum
CREATE TYPE "CouponKind" AS ENUM ('FIXED', 'PERCENT');

-- CreateEnum
CREATE TYPE "CouponRedemptionStatus" AS ENUM ('ACTIVE', 'RELEASED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "couponRedemptionId" UUID,
ADD COLUMN     "discountMinor" BIGINT NOT NULL DEFAULT 0,
ADD COLUMN     "discountSource" "CouponSource";

-- CreateTable
CREATE TABLE "Coupon" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "source" "CouponSource" NOT NULL,
    "storeUserId" UUID,
    "ownerId" UUID,
    "kind" "CouponKind" NOT NULL,
    "amountMinor" BIGINT,
    "percentBps" INTEGER,
    "maxDiscountMinor" BIGINT,
    "minBasketMinor" BIGINT NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "usageLimit" INTEGER,
    "perBuyerLimit" INTEGER NOT NULL DEFAULT 1,
    "listed" BOOLEAN NOT NULL DEFAULT true,
    "disabledAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdByMarket" "Market",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Coupon_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CouponRedemption" (
    "id" UUID NOT NULL,
    "couponId" UUID NOT NULL,
    "buyerId" UUID NOT NULL,
    "status" "CouponRedemptionStatus" NOT NULL DEFAULT 'ACTIVE',
    "discountMinor" BIGINT NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CouponRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Coupon_code_key" ON "Coupon"("code");

-- CreateIndex
CREATE INDEX "Coupon_storeUserId_endsAt_idx" ON "Coupon"("storeUserId", "endsAt");

-- CreateIndex
CREATE INDEX "Coupon_ownerId_endsAt_idx" ON "Coupon"("ownerId", "endsAt");

-- CreateIndex
CREATE INDEX "Coupon_source_endsAt_idx" ON "Coupon"("source", "endsAt");

-- CreateIndex
CREATE INDEX "CouponRedemption_couponId_status_idx" ON "CouponRedemption"("couponId", "status");

-- CreateIndex
CREATE INDEX "CouponRedemption_buyerId_couponId_idx" ON "CouponRedemption"("buyerId", "couponId");

-- CreateIndex
CREATE INDEX "Order_couponRedemptionId_idx" ON "Order"("couponRedemptionId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_couponRedemptionId_fkey" FOREIGN KEY ("couponRedemptionId") REFERENCES "CouponRedemption"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CouponRedemption" ADD CONSTRAINT "CouponRedemption_couponId_fkey" FOREIGN KEY ("couponId") REFERENCES "Coupon"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Tutarlılık güvencesi: tür kendi değerini taşır, mağaza kuponunun mağazası vardır.
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_value_check" CHECK (
    ("kind" = 'FIXED' AND "amountMinor" > 0 AND "percentBps" IS NULL)
    OR ("kind" = 'PERCENT' AND "percentBps" BETWEEN 1 AND 10000 AND "amountMinor" IS NULL)
);
ALTER TABLE "Coupon" ADD CONSTRAINT "Coupon_store_check" CHECK (("source" = 'STORE') = ("storeUserId" IS NOT NULL));
ALTER TABLE "Order" ADD CONSTRAINT "Order_discount_check" CHECK ("discountMinor" >= 0);

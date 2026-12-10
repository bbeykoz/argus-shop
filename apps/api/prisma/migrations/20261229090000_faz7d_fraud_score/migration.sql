-- CreateEnum
CREATE TYPE "RiskOutcome" AS ENUM ('APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "RiskSubject" AS ENUM ('ORDER', 'LISTING');

-- AlterEnum
ALTER TYPE "StaffRole" ADD VALUE 'RISK';

-- AlterEnum
ALTER TYPE "ListingFlagSource" ADD VALUE 'FRAUD';

-- AlterEnum
ALTER TYPE "ListingRejectCode" ADD VALUE 'FRAUD' BEFORE 'OTHER';

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "deviceHash" TEXT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "riskHoldAt" TIMESTAMP(3),
ADD COLUMN     "riskNote" VARCHAR(1000),
ADD COLUMN     "riskOutcome" "RiskOutcome",
ADD COLUMN     "riskReviewedAt" TIMESTAMP(3),
ADD COLUMN     "riskReviewedById" UUID,
ADD COLUMN     "riskReviewedByMarket" "Market",
ADD COLUMN     "riskScore" INTEGER;

-- CreateTable
CREATE TABLE "RiskAssessment" (
    "id" UUID NOT NULL,
    "subject" "RiskSubject" NOT NULL,
    "orderId" UUID,
    "listingId" UUID,
    "userId" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "signals" JSONB NOT NULL,
    "review" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RiskAssessment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RiskAssessment_orderId_key" ON "RiskAssessment"("orderId");

-- CreateIndex
CREATE INDEX "RiskAssessment_listingId_createdAt_idx" ON "RiskAssessment"("listingId", "createdAt");

-- CreateIndex
CREATE INDEX "RiskAssessment_userId_createdAt_idx" ON "RiskAssessment"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Session_ipHash_lastUsedAt_idx" ON "Session"("ipHash", "lastUsedAt");

-- CreateIndex
CREATE INDEX "Session_deviceHash_lastUsedAt_idx" ON "Session"("deviceHash", "lastUsedAt");

-- CreateIndex
CREATE INDEX "Order_riskReviewedAt_riskHoldAt_idx" ON "Order"("riskReviewedAt", "riskHoldAt");


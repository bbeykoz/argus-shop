-- Faz 7a: uyuşmazlık açma, kanıt ve satıcı yanıtı (ADR-0044).

-- CreateEnum
CREATE TYPE "DisputeReason" AS ENUM ('NOT_ARRIVED', 'NOT_AS_DESCRIBED', 'DAMAGED', 'COUNTERFEIT', 'MISSING_PARTS', 'NOT_WORKING');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('AWAITING_SELLER', 'RETURN_PENDING', 'IN_ARBITRATION', 'RESOLVED');

-- CreateEnum
CREATE TYPE "DisputeOutcome" AS ENUM ('FULL_REFUND', 'PARTIAL_REFUND', 'SELLER_FAVOR', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "DisputeParty" AS ENUM ('BUYER', 'SELLER', 'STAFF');

-- CreateEnum
CREATE TYPE "EvidenceKind" AS ENUM ('IMAGE', 'VIDEO');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "notArrivedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "Dispute" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "buyerId" UUID NOT NULL,
    "sellerId" UUID NOT NULL,
    "reason" "DisputeReason" NOT NULL,
    "description" VARCHAR(2000) NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'AWAITING_SELLER',
    "responseDeadline" TIMESTAMP(3) NOT NULL,
    "sellerStatement" VARCHAR(2000),
    "returnAddressEnc" TEXT,
    "respondedAt" TIMESTAMP(3),
    "escalatedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "outcome" "DisputeOutcome",
    "refundMinor" BIGINT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dispute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisputeEvidence" (
    "id" UUID NOT NULL,
    "disputeId" UUID NOT NULL,
    "party" "DisputeParty" NOT NULL,
    "uploaderId" UUID NOT NULL,
    "kind" "EvidenceKind" NOT NULL,
    "key" VARCHAR(300) NOT NULL,
    "contentType" VARCHAR(60) NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisputeEvidence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Dispute_orderId_key" ON "Dispute"("orderId");

-- CreateIndex
CREATE INDEX "Dispute_status_responseDeadline_idx" ON "Dispute"("status", "responseDeadline");

-- CreateIndex
CREATE INDEX "Dispute_buyerId_createdAt_idx" ON "Dispute"("buyerId", "createdAt");

-- CreateIndex
CREATE INDEX "Dispute_sellerId_createdAt_idx" ON "Dispute"("sellerId", "createdAt");

-- CreateIndex
CREATE INDEX "DisputeEvidence_disputeId_createdAt_idx" ON "DisputeEvidence"("disputeId", "createdAt");

-- AddForeignKey
ALTER TABLE "Dispute" ADD CONSTRAINT "Dispute_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputeEvidence" ADD CONSTRAINT "DisputeEvidence_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "Dispute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Faz 6e: aracılı hesap devri, destek görevlisi ve üçlü sipariş sohbeti (ADR-0041).

-- AlterEnum
ALTER TYPE "StaffRole" ADD VALUE 'SUPPORT';

-- CreateEnum
CREATE TYPE "OrderChatSide" AS ENUM ('BUYER', 'SELLER', 'SUPPORT');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "accountSubmittedAt" TIMESTAMP(3),
ADD COLUMN     "mediationVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "supportClaimedAt" TIMESTAMP(3),
ADD COLUMN     "supportId" UUID,
ADD COLUMN     "supportMarket" "Market";

-- CreateTable
CREATE TABLE "OrderMessage" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "side" "OrderChatSide",
    "authorId" UUID,
    "authorMarket" "Market",
    "body" VARCHAR(2000),
    "systemCode" VARCHAR(60),
    "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "redactedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderMessage_orderId_createdAt_id_idx" ON "OrderMessage"("orderId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "OrderMessage_authorMarket_authorId_idx" ON "OrderMessage"("authorMarket", "authorId");

-- CreateIndex
CREATE INDEX "Order_mediated_status_paidAt_idx" ON "Order"("mediated", "status", "paidAt");

-- CreateIndex
CREATE INDEX "Order_supportMarket_supportId_status_idx" ON "Order"("supportMarket", "supportId", "status");

-- AddForeignKey
ALTER TABLE "OrderMessage" ADD CONSTRAINT "OrderMessage_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

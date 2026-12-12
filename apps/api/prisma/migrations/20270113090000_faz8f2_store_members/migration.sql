-- AlterEnum
ALTER TYPE "PromotionMethod" ADD VALUE 'CREDIT';

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "actorId" UUID;

-- AlterTable
ALTER TABLE "PromotionPurchase" ADD COLUMN     "creditGrantId" UUID;

-- CreateTable
CREATE TABLE "StoreCreditGrant" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "plan" VARCHAR(40) NOT NULL,
    "cycleStart" TIMESTAMP(3) NOT NULL,
    "cycleEnd" TIMESTAMP(3) NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "usedMinor" BIGINT NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreCreditGrant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreMember" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreInvite" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "usedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreActivity" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" VARCHAR(60) NOT NULL,
    "targetId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreActivity_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoreCreditGrant_userId_plan_cycleStart_key" ON "StoreCreditGrant"("userId", "plan", "cycleStart");

-- CreateIndex
CREATE INDEX "StoreMember_userId_idx" ON "StoreMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreMember_ownerId_userId_key" ON "StoreMember"("ownerId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreInvite_codeHash_key" ON "StoreInvite"("codeHash");

-- CreateIndex
CREATE INDEX "StoreInvite_ownerId_createdAt_idx" ON "StoreInvite"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "StoreActivity_ownerId_createdAt_idx" ON "StoreActivity"("ownerId", "createdAt");


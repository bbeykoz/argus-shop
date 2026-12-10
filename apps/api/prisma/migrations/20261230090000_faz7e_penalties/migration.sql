-- CreateEnum
CREATE TYPE "PenaltyLevel" AS ENUM ('WARNING', 'RESTRICTION', 'SUSPENSION', 'BAN');

-- CreateEnum
CREATE TYPE "PenaltyReason" AS ENUM ('OFF_PLATFORM', 'FRAUD', 'PROHIBITED_ITEM', 'ILLEGAL_CONTENT', 'IP_INFRINGEMENT', 'HARASSMENT', 'SPAM', 'FAKE_ACCOUNT', 'SELLER_PERFORMANCE', 'OTHER');

-- CreateEnum
CREATE TYPE "PenaltySource" AS ENUM ('MODERATOR', 'AUTOMATED');

-- CreateEnum
CREATE TYPE "PenaltyAppealStatus" AS ENUM ('PENDING', 'UPHELD', 'REVOKED');

-- CreateEnum
CREATE TYPE "DsaNoticeReason" AS ENUM ('ILLEGAL_PRODUCT', 'SCAM', 'IP_INFRINGEMENT', 'HATE_SPEECH', 'PERSONAL_DATA', 'CHILD_SAFETY', 'OTHER');

-- CreateEnum
CREATE TYPE "DsaNoticeStatus" AS ENUM ('UNVERIFIED', 'OPEN', 'RESOLVED');

-- CreateEnum
CREATE TYPE "DsaDecision" AS ENUM ('CONTENT_REMOVED', 'NO_ACTION');

-- AlterEnum
ALTER TYPE "UserStatus" ADD VALUE 'BANNED';

-- CreateTable
CREATE TABLE "Penalty" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "level" "PenaltyLevel" NOT NULL,
    "reason" "PenaltyReason" NOT NULL,
    "statement" VARCHAR(2000),
    "source" "PenaltySource" NOT NULL,
    "listingId" UUID,
    "dsaNoticeId" UUID,
    "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endsAt" TIMESTAMP(3),
    "issuedById" UUID,
    "issuedByMarket" "Market",
    "revokedAt" TIMESTAMP(3),
    "revokedById" UUID,
    "revokedByMarket" "Market",
    "revokeNote" VARCHAR(1000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Penalty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PenaltyAppeal" (
    "id" UUID NOT NULL,
    "penaltyId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "statement" VARCHAR(2000) NOT NULL,
    "status" "PenaltyAppealStatus" NOT NULL DEFAULT 'PENDING',
    "decisionNote" VARCHAR(1000),
    "decidedAt" TIMESTAMP(3),
    "decidedById" UUID,
    "decidedByMarket" "Market",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PenaltyAppeal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DsaNotice" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "reason" "DsaNoticeReason" NOT NULL,
    "explanation" VARCHAR(5000) NOT NULL,
    "reporterName" VARCHAR(100),
    "reporterEmailHash" TEXT NOT NULL,
    "reporterEmailEnc" TEXT NOT NULL,
    "locale" "Locale" NOT NULL,
    "goodFaith" BOOLEAN NOT NULL,
    "ipHash" TEXT,
    "status" "DsaNoticeStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "tokenHash" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "decision" "DsaDecision",
    "decisionNote" VARCHAR(2000),
    "decidedAt" TIMESTAMP(3),
    "decidedById" UUID,
    "decidedByMarket" "Market",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DsaNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Penalty_userId_createdAt_idx" ON "Penalty"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Penalty_endsAt_idx" ON "Penalty"("endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "PenaltyAppeal_penaltyId_key" ON "PenaltyAppeal"("penaltyId");

-- CreateIndex
CREATE INDEX "PenaltyAppeal_status_createdAt_idx" ON "PenaltyAppeal"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "DsaNotice_tokenHash_key" ON "DsaNotice"("tokenHash");

-- CreateIndex
CREATE INDEX "DsaNotice_status_createdAt_idx" ON "DsaNotice"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DsaNotice_reporterEmailHash_createdAt_idx" ON "DsaNotice"("reporterEmailHash", "createdAt");

-- CreateIndex
CREATE INDEX "DsaNotice_listingId_idx" ON "DsaNotice"("listingId");

-- AddForeignKey
ALTER TABLE "Penalty" ADD CONSTRAINT "Penalty_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PenaltyAppeal" ADD CONSTRAINT "PenaltyAppeal_penaltyId_fkey" FOREIGN KEY ("penaltyId") REFERENCES "Penalty"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Mevcut ileti kısıtlamaları (ADR-0025) yaptırım kaydına taşınır: durum artık yaptırımlardan
-- hesaplanır (ADR-0048).
INSERT INTO "Penalty" ("id", "userId", "level", "reason", "source", "startsAt", "endsAt", "createdAt")
SELECT gen_random_uuid(), "id", 'RESTRICTION', 'OFF_PLATFORM', 'AUTOMATED', CURRENT_TIMESTAMP, "restrictedUntil", CURRENT_TIMESTAMP
FROM "User"
WHERE "status" = 'RESTRICTED';

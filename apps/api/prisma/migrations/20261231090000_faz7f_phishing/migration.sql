-- CreateEnum
CREATE TYPE "PhishingSource" AS ENUM ('PERMUTATION', 'CERT_LOG', 'USER_REPORT', 'STAFF');

-- CreateEnum
CREATE TYPE "PhishingDomainStatus" AS ENUM ('NEW', 'CONFIRMED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "TakedownStatus" AS ENUM ('NONE', 'REQUESTED', 'DONE');

-- AlterTable
ALTER TABLE "MessagingStrike" ALTER COLUMN "messageId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PhishingDomain" (
    "id" UUID NOT NULL,
    "domain" TEXT NOT NULL,
    "sources" "PhishingSource"[],
    "status" "PhishingDomainStatus" NOT NULL DEFAULT 'NEW',
    "lookalikeOf" TEXT,
    "addresses" TEXT[],
    "hasMx" BOOLEAN NOT NULL DEFAULT false,
    "reportCount" INTEGER NOT NULL DEFAULT 0,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decisionNote" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decidedById" UUID,
    "decidedByMarket" "Market",
    "takedown" "TakedownStatus" NOT NULL DEFAULT 'NONE',
    "takedownNote" TEXT,
    "takedownAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PhishingDomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PhishingReport" (
    "id" UUID NOT NULL,
    "domainId" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "note" TEXT,
    "ipHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PhishingReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PhishingDomain_domain_key" ON "PhishingDomain"("domain");

-- CreateIndex
CREATE INDEX "PhishingDomain_status_lastSeenAt_idx" ON "PhishingDomain"("status", "lastSeenAt");

-- CreateIndex
CREATE INDEX "PhishingReport_domainId_createdAt_idx" ON "PhishingReport"("domainId", "createdAt");

-- CreateIndex
CREATE INDEX "PhishingReport_ipHash_createdAt_idx" ON "PhishingReport"("ipHash", "createdAt");

-- AddForeignKey
ALTER TABLE "PhishingReport" ADD CONSTRAINT "PhishingReport_domainId_fkey" FOREIGN KEY ("domainId") REFERENCES "PhishingDomain"("id") ON DELETE CASCADE ON UPDATE CASCADE;


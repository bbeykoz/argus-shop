-- CreateEnum
CREATE TYPE "WithdrawalStatus" AS ENUM ('REVIEW', 'PENDING', 'PAID', 'FAILED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ReconciliationIssueKind" AS ENUM ('MISSING_AT_PROVIDER', 'MISSING_LOCALLY', 'AMOUNT_MISMATCH');

-- AlterEnum
ALTER TYPE "LedgerAccountType" ADD VALUE 'PAYOUTS_SENT';

-- CreateTable
CREATE TABLE "Withdrawal" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "feeMinor" BIGINT NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL,
    "status" "WithdrawalStatus" NOT NULL,
    "bankAccountId" UUID NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "providerRef" VARCHAR(120),
    "lastError" VARCHAR(500),
    "reviewedBy" UUID,
    "reviewNote" VARCHAR(500),
    "reviewedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Withdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationRun" (
    "id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "checked" INTEGER NOT NULL DEFAULT 0,
    "issueCount" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ReconciliationRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReconciliationIssue" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "kind" "ReconciliationIssueKind" NOT NULL,
    "entity" VARCHAR(20) NOT NULL,
    "reference" VARCHAR(120) NOT NULL,
    "expectedMinor" BIGINT,
    "actualMinor" BIGINT,
    "currency" CHAR(3) NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReconciliationIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Withdrawal_userId_createdAt_idx" ON "Withdrawal"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Withdrawal_status_createdAt_idx" ON "Withdrawal"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReconciliationRun_day_key" ON "ReconciliationRun"("day");

-- CreateIndex
CREATE INDEX "ReconciliationIssue_resolvedAt_createdAt_idx" ON "ReconciliationIssue"("resolvedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReconciliationIssue_runId_entity_reference_key" ON "ReconciliationIssue"("runId", "entity", "reference");

-- AddForeignKey
ALTER TABLE "Withdrawal" ADD CONSTRAINT "Withdrawal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReconciliationIssue" ADD CONSTRAINT "ReconciliationIssue_runId_fkey" FOREIGN KEY ("runId") REFERENCES "ReconciliationRun"("id") ON DELETE CASCADE ON UPDATE CASCADE;


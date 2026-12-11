-- AlterTable
ALTER TABLE "PaymentCommand" ADD COLUMN "resolvedAt" TIMESTAMP(3),
ADD COLUMN "resolvedById" UUID,
ADD COLUMN "resolutionNote" VARCHAR(500);

-- AlterTable
ALTER TABLE "ReconciliationIssue" ADD COLUMN "resolvedById" UUID,
ADD COLUMN "resolutionNote" VARCHAR(500);

-- CreateIndex
CREATE INDEX "JournalEntry_createdAt_idx" ON "JournalEntry"("createdAt");

-- CreateIndex
CREATE INDEX "OrderEvent_to_createdAt_idx" ON "OrderEvent"("to", "createdAt");

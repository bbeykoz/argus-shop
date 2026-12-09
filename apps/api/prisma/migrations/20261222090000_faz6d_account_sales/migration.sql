-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "accountEnc" TEXT,
ADD COLUMN     "checklistConfirmedAt" TIMESTAMP(3),
ADD COLUMN     "mediated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "payoutHeldAt" TIMESTAMP(3),
ADD COLUMN     "payoutReleaseAt" TIMESTAMP(3),
ADD COLUMN     "payoutReleasedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Order_status_payoutReleaseAt_idx" ON "Order"("status", "payoutReleaseAt");

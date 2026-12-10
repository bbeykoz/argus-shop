-- Faz 7c: hakem, karar, itiraz, kısmi iade ve yolda takılan iade (ADR-0046).

-- CreateEnum
CREATE TYPE "DisputeEscalation" AS ENUM ('SELLER_CONTESTED', 'RETURN_REJECTED', 'RETURN_FAILED', 'RETURN_LOST', 'ACCOUNT_RECOVERED');

-- AlterEnum
ALTER TYPE "StaffRole" ADD VALUE 'ARBITER';

-- AlterEnum
ALTER TYPE "DisputeReason" ADD VALUE 'ACCOUNT_RECOVERED';

-- AlterEnum
ALTER TYPE "DisputeStatus" ADD VALUE 'DECIDED';

-- AlterEnum
ALTER TYPE "ShipmentKind" ADD VALUE 'REDELIVERY';

-- AlterTable
ALTER TABLE "Dispute" ADD COLUMN     "appealDeadline" TIMESTAMP(3),
ADD COLUMN     "appealStatement" VARCHAR(2000),
ADD COLUMN     "appealedAt" TIMESTAMP(3),
ADD COLUMN     "appealedBy" "DisputeParty",
ADD COLUMN     "arbiterClaimedAt" TIMESTAMP(3),
ADD COLUMN     "arbiterId" UUID,
ADD COLUMN     "arbiterMarket" "Market",
ADD COLUMN     "decidedAt" TIMESTAMP(3),
ADD COLUMN     "decidedById" UUID,
ADD COLUMN     "decidedByMarket" "Market",
ADD COLUMN     "decisionOutcome" "DisputeOutcome",
ADD COLUMN     "decisionReason" VARCHAR(2000),
ADD COLUMN     "decisionRefundMinor" BIGINT,
ADD COLUMN     "decisionSendBack" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "escalation" "DisputeEscalation",
ADD COLUMN     "firstArbiterId" UUID,
ADD COLUMN     "firstArbiterMarket" "Market",
ADD COLUMN     "outboundShippingMinor" BIGINT,
ADD COLUMN     "returnMovedAt" TIMESTAMP(3),
ADD COLUMN     "returnShippingParty" "DisputeParty";

-- CreateIndex
CREATE INDEX "Dispute_status_returnMovedAt_idx" ON "Dispute"("status", "returnMovedAt");

-- CreateIndex
CREATE INDEX "Dispute_status_appealDeadline_idx" ON "Dispute"("status", "appealDeadline");

-- CreateIndex
CREATE INDEX "Dispute_status_escalatedAt_idx" ON "Dispute"("status", "escalatedAt");


-- 7a/7b'de hakeme geçenler satıcı itirazıydı; 7b'de alınan iade kargosu ücreti satıcıdandı.
UPDATE "Dispute" SET "escalation" = 'SELLER_CONTESTED'
WHERE "status" = 'IN_ARBITRATION' AND "escalation" IS NULL;
UPDATE "Dispute" SET "returnShippingParty" = 'SELLER'
WHERE "returnShippingMinor" IS NOT NULL AND "returnShippingParty" IS NULL;

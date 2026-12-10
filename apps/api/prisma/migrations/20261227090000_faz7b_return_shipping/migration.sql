-- Faz 7b: uyuşmazlıkta iade kargosu ve satıcının kontrolü (ADR-0045).

-- CreateEnum
CREATE TYPE "ShipmentKind" AS ENUM ('OUTBOUND', 'RETURN');

-- AlterEnum
ALTER TYPE "DisputeStatus" ADD VALUE 'RETURN_IN_TRANSIT';
ALTER TYPE "DisputeStatus" ADD VALUE 'AWAITING_INSPECTION';

-- DropIndex
DROP INDEX "Shipment_orderId_key";

-- AlterTable
ALTER TABLE "Shipment" ADD COLUMN     "kind" "ShipmentKind" NOT NULL DEFAULT 'OUTBOUND';

-- AlterTable
ALTER TABLE "Dispute" ADD COLUMN     "inspectDeadline" TIMESTAMP(3),
ADD COLUMN     "returnDeadline" TIMESTAMP(3),
ADD COLUMN     "returnDeliveredAt" TIMESTAMP(3),
ADD COLUMN     "returnReminderAt" TIMESTAMP(3),
ADD COLUMN     "returnShippingMinor" BIGINT;

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orderId_kind_key" ON "Shipment"("orderId", "kind");

-- CreateIndex
CREATE INDEX "Dispute_status_returnDeadline_idx" ON "Dispute"("status", "returnDeadline");

-- CreateIndex
CREATE INDEX "Dispute_status_inspectDeadline_idx" ON "Dispute"("status", "inspectDeadline");

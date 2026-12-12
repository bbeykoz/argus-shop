-- Faz 8h: araç ve emlak kaporası (ADR-0060).
-- CreateEnum
CREATE TYPE "AppointmentKind" AS ENUM ('NOTARY', 'LAND_REGISTRY');

-- AlterEnum
ALTER TYPE "Fulfillment" ADD VALUE 'DEPOSIT';

-- AlterEnum
ALTER TYPE "DisputeReason" ADD VALUE 'DEAL_NOT_COMPLETED';

-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "depositMinor" BIGINT;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "appointmentAt" TIMESTAMP(3),
ADD COLUMN     "appointmentChanges" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "appointmentKind" "AppointmentKind",
ADD COLUMN     "appointmentNote" VARCHAR(200),
ADD COLUMN     "appointmentReminderAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Order_status_appointmentAt_idx" ON "Order"("status", "appointmentAt");


-- Kapora pozitif; randevu değişiklik sayısı eksi olamaz.
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_depositMinor_check" CHECK ("depositMinor" IS NULL OR "depositMinor" > 0);
ALTER TABLE "Order" ADD CONSTRAINT "Order_appointmentChanges_check" CHECK ("appointmentChanges" >= 0);

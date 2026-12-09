-- CreateEnum
CREATE TYPE "ParcelSize" AS ENUM ('S', 'M', 'L');

-- CreateEnum
CREATE TYPE "ShipmentMode" AS ENUM ('PLATFORM', 'MANUAL');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('CREATED', 'ACCEPTED', 'IN_TRANSIT', 'DELIVERED', 'RETURNED');

-- AlterEnum
ALTER TYPE "ListingStatus" ADD VALUE 'RESERVED';

-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "parcelSize" "ParcelSize" NOT NULL DEFAULT 'M';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryAddressEnc" TEXT,
ADD COLUMN     "parcelSize" "ParcelSize";

-- CreateTable
CREATE TABLE "Shipment" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "carrier" VARCHAR(20) NOT NULL,
    "mode" "ShipmentMode" NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'CREATED',
    "shipmentCode" VARCHAR(40),
    "trackingNumber" VARCHAR(40),
    "labelUrl" VARCHAR(500),
    "providerRef" VARCHAR(120),
    "lastPolledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Shipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShipmentEvent" (
    "id" UUID NOT NULL,
    "shipmentId" UUID NOT NULL,
    "status" "ShipmentStatus" NOT NULL,
    "location" VARCHAR(120),
    "eventKey" VARCHAR(120) NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShipmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShippingWebhookEvent" (
    "provider" VARCHAR(30) NOT NULL,
    "eventId" VARCHAR(120) NOT NULL,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "error" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShippingWebhookEvent_pkey" PRIMARY KEY ("provider","eventId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_orderId_key" ON "Shipment"("orderId");

-- CreateIndex
CREATE INDEX "Shipment_mode_status_lastPolledAt_idx" ON "Shipment"("mode", "status", "lastPolledAt");

-- CreateIndex
CREATE UNIQUE INDEX "Shipment_carrier_trackingNumber_key" ON "Shipment"("carrier", "trackingNumber");

-- CreateIndex
CREATE INDEX "ShipmentEvent_shipmentId_occurredAt_idx" ON "ShipmentEvent"("shipmentId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShipmentEvent_shipmentId_eventKey_key" ON "ShipmentEvent"("shipmentId", "eventKey");

-- AddForeignKey
ALTER TABLE "Shipment" ADD CONSTRAINT "Shipment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShipmentEvent" ADD CONSTRAINT "ShipmentEvent_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Bir ilanda aynı anda tek açık sipariş (rezervasyonun veritabanı güvencesi, ADR-0032).
CREATE UNIQUE INDEX "Order_open_listing_key" ON "Order"("listingId")
  WHERE "status" IN ('PENDING_PAYMENT', 'PAID', 'SHIPPED', 'DELIVERED', 'REFUND_REQUESTED', 'DISPUTED');

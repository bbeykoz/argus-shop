-- CreateEnum
CREATE TYPE "DigitalCodeStatus" AS ENUM ('AVAILABLE', 'RESERVED', 'SOLD');

-- CreateTable
CREATE TABLE "DigitalCode" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "sellerId" UUID NOT NULL,
    "codeEnc" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "hint" VARCHAR(8) NOT NULL,
    "status" "DigitalCodeStatus" NOT NULL DEFAULT 'AVAILABLE',
    "orderId" UUID,
    "uploadId" UUID NOT NULL,
    "reservedAt" TIMESTAMP(3),
    "soldAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DigitalCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DigitalCodeUpload" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "sellerId" UUID NOT NULL,
    "lines" INTEGER NOT NULL,
    "added" INTEGER NOT NULL,
    "duplicates" INTEGER NOT NULL,
    "invalid" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DigitalCodeUpload_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DigitalCode_codeHash_key" ON "DigitalCode"("codeHash");

-- CreateIndex
CREATE INDEX "DigitalCode_listingId_status_createdAt_idx" ON "DigitalCode"("listingId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "DigitalCode_orderId_idx" ON "DigitalCode"("orderId");

-- CreateIndex
CREATE INDEX "DigitalCode_sellerId_status_idx" ON "DigitalCode"("sellerId", "status");

-- CreateIndex
CREATE INDEX "DigitalCodeUpload_listingId_createdAt_idx" ON "DigitalCodeUpload"("listingId", "createdAt");


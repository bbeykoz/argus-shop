-- Rakip farkı 6: alım ilanı ve satıcıların ilan önerileri (ADR-0134).
-- CreateEnum
CREATE TYPE "BuyRequestStatus" AS ENUM ('ACTIVE', 'CLOSED', 'HIDDEN');

-- CreateTable
CREATE TABLE "BuyRequest" (
    "id" UUID NOT NULL,
    "buyerId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "placeId" UUID,
    "title" VARCHAR(100) NOT NULL,
    "description" VARCHAR(2000) NOT NULL DEFAULT '',
    "locale" "Locale" NOT NULL,
    "budgetMinor" BIGINT,
    "currency" CHAR(3) NOT NULL,
    "status" "BuyRequestStatus" NOT NULL DEFAULT 'ACTIVE',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "moderatedAt" TIMESTAMP(3),
    "moderatedById" UUID,
    "moderatedByMarket" "Market",
    "moderationNote" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BuyRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BuyRequestOffer" (
    "requestId" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuyRequestOffer_pkey" PRIMARY KEY ("requestId","listingId")
);

-- CreateTable
CREATE TABLE "BuyRequestReport" (
    "id" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "reason" "ReviewReportReason" NOT NULL,
    "note" VARCHAR(500),
    "status" "ReviewReportStatus" NOT NULL DEFAULT 'OPEN',
    "handledById" UUID,
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BuyRequestReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BuyRequest_status_createdAt_idx" ON "BuyRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BuyRequest_categoryId_status_createdAt_idx" ON "BuyRequest"("categoryId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "BuyRequest_buyerId_createdAt_idx" ON "BuyRequest"("buyerId", "createdAt");

-- CreateIndex
CREATE INDEX "BuyRequestOffer_listingId_createdAt_idx" ON "BuyRequestOffer"("listingId", "createdAt");

-- CreateIndex
CREATE INDEX "BuyRequestReport_status_createdAt_idx" ON "BuyRequestReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BuyRequestReport_reporterId_idx" ON "BuyRequestReport"("reporterId");

-- CreateIndex
CREATE UNIQUE INDEX "BuyRequestReport_requestId_reporterId_key" ON "BuyRequestReport"("requestId", "reporterId");

-- AddForeignKey
ALTER TABLE "BuyRequest" ADD CONSTRAINT "BuyRequest_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyRequest" ADD CONSTRAINT "BuyRequest_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyRequest" ADD CONSTRAINT "BuyRequest_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyRequestOffer" ADD CONSTRAINT "BuyRequestOffer_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BuyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyRequestOffer" ADD CONSTRAINT "BuyRequestOffer_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BuyRequestReport" ADD CONSTRAINT "BuyRequestReport_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BuyRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

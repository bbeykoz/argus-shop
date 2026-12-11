-- CreateEnum
CREATE TYPE "ReportKind" AS ENUM ('COMMISSION', 'SETTLEMENT', 'DAC7');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('PENDING', 'DONE', 'FAILED', 'EXPIRED');

-- CreateTable
CREATE TABLE "ReportExport" (
    "id" UUID NOT NULL,
    "kind" "ReportKind" NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'PENDING',
    "fromDay" DATE NOT NULL,
    "toDay" DATE NOT NULL,
    "locale" VARCHAR(5) NOT NULL,
    "requestedById" UUID NOT NULL,
    "fileKey" VARCHAR(200),
    "rowCount" INTEGER,
    "error" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "ReportExport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SellerTaxInfo" (
    "userId" UUID NOT NULL,
    "birthDateEnc" TEXT NOT NULL,
    "addressEnc" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SellerTaxInfo_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "ReportExport_createdAt_idx" ON "ReportExport"("createdAt");

-- CreateIndex
CREATE INDEX "ReportExport_status_expiresAt_idx" ON "ReportExport"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Order_sellerId_completedAt_idx" ON "Order"("sellerId", "completedAt");

-- AddForeignKey
ALTER TABLE "SellerTaxInfo" ADD CONSTRAINT "SellerTaxInfo_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


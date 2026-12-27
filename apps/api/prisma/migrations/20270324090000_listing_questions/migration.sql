-- Giydirme e3: ilanda herkese açık soru ve cevap (ADR-0108).
-- CreateEnum
CREATE TYPE "QuestionStatus" AS ENUM ('PUBLISHED', 'HIDDEN');

-- CreateTable
CREATE TABLE "ListingQuestion" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "askerId" UUID,
    "text" VARCHAR(500) NOT NULL,
    "locale" "Locale" NOT NULL,
    "status" "QuestionStatus" NOT NULL DEFAULT 'PUBLISHED',
    "answer" VARCHAR(1000),
    "answeredAt" TIMESTAMP(3),
    "moderatedAt" TIMESTAMP(3),
    "moderatedById" UUID,
    "moderatedByMarket" "Market",
    "moderationNote" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ListingQuestion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionReport" (
    "id" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "reason" "ReviewReportReason" NOT NULL,
    "note" VARCHAR(500),
    "status" "ReviewReportStatus" NOT NULL DEFAULT 'OPEN',
    "handledById" UUID,
    "handledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QuestionReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ListingQuestion_listingId_status_createdAt_idx" ON "ListingQuestion"("listingId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ListingQuestion_askerId_createdAt_idx" ON "ListingQuestion"("askerId", "createdAt");

-- CreateIndex
CREATE INDEX "QuestionReport_status_createdAt_idx" ON "QuestionReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "QuestionReport_reporterId_idx" ON "QuestionReport"("reporterId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionReport_questionId_reporterId_key" ON "QuestionReport"("questionId", "reporterId");

-- AddForeignKey
ALTER TABLE "ListingQuestion" ADD CONSTRAINT "ListingQuestion_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionReport" ADD CONSTRAINT "QuestionReport_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "ListingQuestion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

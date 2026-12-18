-- Faz 9a: yasal metinlerin kendisi ve sürüm yayımı (ADR-0066).

-- AlterEnum
ALTER TYPE "LegalDocumentType" ADD VALUE 'COOKIE_POLICY';
ALTER TYPE "LegalDocumentType" ADD VALUE 'DISTANCE_SALES';
ALTER TYPE "LegalDocumentType" ADD VALUE 'PROHIBITED_ITEMS';

-- AlterTable
ALTER TABLE "LegalDocument" ADD COLUMN     "body" TEXT,
ADD COLUMN     "changeSummary" VARCHAR(500),
ADD COLUMN     "publishedById" UUID,
ADD COLUMN     "requiresReconsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "title" VARCHAR(200);

-- CreateIndex
CREATE INDEX "LegalDocument_type_publishedAt_idx" ON "LegalDocument"("type", "publishedAt");

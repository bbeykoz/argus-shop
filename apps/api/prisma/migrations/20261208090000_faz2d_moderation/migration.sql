-- CreateEnum
CREATE TYPE "ListingRejectCode" AS ENUM ('PROHIBITED_ITEM', 'CONTACT_INFO', 'MISLEADING', 'WRONG_CATEGORY', 'DUPLICATE', 'PHOTO_POLICY', 'PRICE', 'OTHER');

-- CreateEnum
CREATE TYPE "ModerationAction" AS ENUM ('BLOCK', 'REVIEW');

-- CreateEnum
CREATE TYPE "ModerationReason" AS ENUM ('WEAPONS', 'DRUGS', 'PRESCRIPTION_DRUGS', 'FAKE_DOCUMENTS', 'COUNTERFEIT', 'PROTECTED_ANIMALS', 'ALCOHOL', 'HUMAN_ORGANS', 'GAMBLING', 'OTHER');

-- CreateEnum
CREATE TYPE "ListingFlagSource" AS ENUM ('TEXT', 'PHOTO_TEXT', 'DUPLICATE_PHOTO');

-- CreateEnum
CREATE TYPE "FlagResolution" AS ENUM ('APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "openFlags" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "rejectCode" "ListingRejectCode";

-- Önceki serbest metin retleri "diğer" nedenle notlu kalır.
UPDATE "Listing" SET "rejectCode" = 'OTHER' WHERE "rejectReason" IS NOT NULL;

-- CreateTable
CREATE TABLE "ModerationRule" (
    "id" UUID NOT NULL,
    "term" VARCHAR(100) NOT NULL,
    "folded" VARCHAR(200) NOT NULL,
    "locale" "Locale",
    "wholeWord" BOOLEAN NOT NULL DEFAULT false,
    "action" "ModerationAction" NOT NULL,
    "reason" "ModerationReason" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModerationRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingFlag" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "source" "ListingFlagSource" NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "field" VARCHAR(100),
    "photoId" UUID,
    "ruleId" UUID,
    "relatedListingId" UUID,
    "excerpt" VARCHAR(300),
    "resolution" "FlagResolution",
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingFlag_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ModerationRule_folded_key" ON "ModerationRule"("folded");

-- CreateIndex
CREATE INDEX "ModerationRule_active_idx" ON "ModerationRule"("active");

-- CreateIndex
CREATE INDEX "ListingFlag_listingId_resolvedAt_idx" ON "ListingFlag"("listingId", "resolvedAt");

-- CreateIndex
CREATE INDEX "Listing_status_openFlags_updatedAt_idx" ON "Listing"("status", "openFlags", "updatedAt");

-- AddForeignKey
ALTER TABLE "ListingFlag" ADD CONSTRAINT "ListingFlag_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;


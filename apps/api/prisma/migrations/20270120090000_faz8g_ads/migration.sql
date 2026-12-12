-- Faz 8g (ADR-0059): doğrudan satılan reklam kampanyaları, görseller ve günlük sayaçlar.
-- CreateEnum
CREATE TYPE "AdSlot" AS ENUM ('HOME_TOP', 'CATEGORY_TOP', 'LISTING_SIDE', 'SITE_POPUP', 'DIGITAL_TOP', 'DIGITAL_LEFT', 'DIGITAL_RIGHT', 'DIGITAL_POPUP', 'DIGITAL_SQUARE_ABOVE', 'DIGITAL_SQUARE_BELOW');

-- CreateEnum
CREATE TYPE "AdFormat" AS ENUM ('BILLBOARD', 'LEADERBOARD', 'MOBILE_BANNER', 'MEDIUM_RECTANGLE', 'SKYSCRAPER', 'POPUP');

-- CreateEnum
CREATE TYPE "AdCampaignStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED');

-- AlterEnum
ALTER TYPE "ReportKind" ADD VALUE 'ADS';

-- CreateTable
CREATE TABLE "AdCampaign" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "advertiser" VARCHAR(200) NOT NULL,
    "payer" VARCHAR(200),
    "contractRef" VARCHAR(100),
    "status" "AdCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "weight" SMALLINT NOT NULL DEFAULT 1,
    "impressionCap" INTEGER,
    "slots" "AdSlot"[],
    "categoryKeys" TEXT[],
    "locales" TEXT[],
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdCreative" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "format" "AdFormat" NOT NULL,
    "locale" VARCHAR(5),
    "imageKey" VARCHAR(300) NOT NULL,
    "width" SMALLINT NOT NULL,
    "height" SMALLINT NOT NULL,
    "alt" VARCHAR(200) NOT NULL,
    "targetUrl" VARCHAR(2000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "AdCreative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdDailyStat" (
    "day" DATE NOT NULL,
    "creativeId" UUID NOT NULL,
    "slot" "AdSlot" NOT NULL,
    "campaignId" UUID NOT NULL,
    "impressions" INTEGER NOT NULL DEFAULT 0,
    "clicks" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "AdDailyStat_pkey" PRIMARY KEY ("day","creativeId","slot")
);

-- CreateIndex
CREATE INDEX "AdCampaign_status_endsAt_idx" ON "AdCampaign"("status", "endsAt");

-- CreateIndex
CREATE INDEX "AdCreative_campaignId_idx" ON "AdCreative"("campaignId");

-- CreateIndex
CREATE INDEX "AdDailyStat_campaignId_day_idx" ON "AdDailyStat"("campaignId", "day");

-- AddForeignKey
ALTER TABLE "AdCreative" ADD CONSTRAINT "AdCreative_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "AdCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Bütünlük: ağırlık 1-100, bitiş başlangıçtan sonra, sayaçlar eksi olamaz.
ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_weight_check" CHECK ("weight" BETWEEN 1 AND 100);
ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_period_check" CHECK ("endsAt" > "startsAt");
ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_cap_check" CHECK ("impressionCap" IS NULL OR "impressionCap" > 0);
ALTER TABLE "AdDailyStat" ADD CONSTRAINT "AdDailyStat_counts_check" CHECK ("impressions" >= 0 AND "clicks" >= 0);

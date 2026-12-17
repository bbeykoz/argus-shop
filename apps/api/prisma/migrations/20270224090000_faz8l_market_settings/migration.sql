-- Faz 8l: panelden düzenlenen market ayarları (ADR-0064).

-- CreateTable
CREATE TABLE "MarketSetting" (
    "section" VARCHAR(40) NOT NULL,
    "value" JSONB,
    "version" INTEGER NOT NULL,
    "updatedById" UUID NOT NULL,
    "updatedByMarket" "Market" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketSetting_pkey" PRIMARY KEY ("section")
);

-- CreateTable
CREATE TABLE "MarketSettingChange" (
    "id" UUID NOT NULL,
    "section" VARCHAR(40) NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "version" INTEGER NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "revertOfId" UUID,
    "actorId" UUID NOT NULL,
    "actorMarket" "Market" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketSettingChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MarketSettingChange_section_createdAt_idx" ON "MarketSettingChange"("section", "createdAt");

-- CreateIndex
CREATE INDEX "MarketSettingChange_createdAt_idx" ON "MarketSettingChange"("createdAt");


-- Sürüm pozitif; gerekçe boş olamaz; değer varsa nesne ya da sayıl (bölüm farkı).
ALTER TABLE "MarketSetting" ADD CONSTRAINT "MarketSetting_version_check" CHECK ("version" >= 1);
ALTER TABLE "MarketSettingChange" ADD CONSTRAINT "MarketSettingChange_version_check" CHECK ("version" >= 1);
ALTER TABLE "MarketSettingChange" ADD CONSTRAINT "MarketSettingChange_reason_check" CHECK (length(btrim("reason")) >= 3);

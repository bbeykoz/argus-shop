-- Faz 6f: yönetim panelinden komisyon ve hizmet bedeli istisnaları (ADR-0042).

-- CreateTable
CREATE TABLE "FeeOverride" (
    "id" UUID NOT NULL,
    "categoryKey" VARCHAR(120) NOT NULL,
    "mediated" BOOLEAN NOT NULL DEFAULT false,
    "rule" JSONB NOT NULL,
    "updatedById" UUID NOT NULL,
    "updatedByMarket" "Market" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeeOverride_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FeeOverride_categoryKey_mediated_key" ON "FeeOverride"("categoryKey", "mediated");

-- CreateEnum
CREATE TYPE "InvoiceLineKind" AS ENUM ('COMMISSION', 'PROMOTION');

-- CreateEnum
CREATE TYPE "PromotionKind" AS ENUM ('SHOWCASE', 'TOP', 'URGENT', 'BOLD', 'FRAME');

-- CreateEnum
CREATE TYPE "PromotionMethod" AS ENUM ('CARD', 'WALLET');

-- CreateEnum
CREATE TYPE "PromotionPurchaseStatus" AS ENUM ('PENDING', 'PAID', 'FAILED');

-- AlterEnum
ALTER TYPE "LedgerAccountType" ADD VALUE 'PROMOTION_REVENUE';

-- AlterTable
ALTER TABLE "InvoiceLine" ADD COLUMN     "kind" "InvoiceLineKind" NOT NULL DEFAULT 'COMMISSION',
ADD COLUMN     "purchaseId" UUID,
ALTER COLUMN "orderId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "PromotionPurchase" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "listingTitle" VARCHAR(100) NOT NULL,
    "method" "PromotionMethod" NOT NULL,
    "status" "PromotionPurchaseStatus" NOT NULL DEFAULT 'PENDING',
    "items" JSONB NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "provider" VARCHAR(30),
    "sessionRef" VARCHAR(120),
    "providerRef" VARCHAR(120),
    "failureCode" VARCHAR(60),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PromotionPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ListingPromotion" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "purchaseId" UUID NOT NULL,
    "kind" "PromotionKind" NOT NULL,
    "days" INTEGER NOT NULL,
    "priceMinor" BIGINT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingPromotion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PromotionPurchase_sessionRef_key" ON "PromotionPurchase"("sessionRef");

-- CreateIndex
CREATE INDEX "PromotionPurchase_userId_createdAt_idx" ON "PromotionPurchase"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "PromotionPurchase_status_paidAt_idx" ON "PromotionPurchase"("status", "paidAt");

-- CreateIndex
CREATE INDEX "PromotionPurchase_listingId_createdAt_idx" ON "PromotionPurchase"("listingId", "createdAt");

-- CreateIndex
CREATE INDEX "ListingPromotion_listingId_kind_endsAt_idx" ON "ListingPromotion"("listingId", "kind", "endsAt");

-- CreateIndex
CREATE INDEX "ListingPromotion_kind_endsAt_idx" ON "ListingPromotion"("kind", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "ListingPromotion_purchaseId_kind_key" ON "ListingPromotion"("purchaseId", "kind");

-- AddForeignKey
ALTER TABLE "ListingPromotion" ADD CONSTRAINT "ListingPromotion_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingPromotion" ADD CONSTRAINT "ListingPromotion_purchaseId_fkey" FOREIGN KEY ("purchaseId") REFERENCES "PromotionPurchase"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Doping: ilanın arama belgesindeki bitiş tarihleri; yalnızca yayındaki ilan için (ADR-0056).
-- Bitiş için kayıt gerekmez: sorgu ve kart "şimdi" ile karşılaştırır.
CREATE FUNCTION search_outbox_promotion() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Listing" WHERE "id" = NEW."listingId" AND "status" = 'ACTIVE') THEN
    INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('LISTING', NEW."listingId");
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "ListingPromotion_search_outbox"
AFTER INSERT ON "ListingPromotion"
FOR EACH ROW EXECUTE FUNCTION search_outbox_promotion();

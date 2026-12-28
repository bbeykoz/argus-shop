-- CreateTable
CREATE TABLE "FavoriteOffer" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "recipients" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "notifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FavoriteOffer_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Offer" ADD COLUMN "favoriteOfferId" UUID;

-- CreateIndex
CREATE INDEX "FavoriteOffer_listingId_createdAt_idx" ON "FavoriteOffer"("listingId", "createdAt");

-- CreateIndex
CREATE INDEX "Offer_favoriteOfferId_idx" ON "Offer"("favoriteOfferId");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_conversationId_favoriteOfferId_key" ON "Offer"("conversationId", "favoriteOfferId");

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_favoriteOfferId_fkey" FOREIGN KEY ("favoriteOfferId") REFERENCES "FavoriteOffer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FavoriteOffer" ADD CONSTRAINT "FavoriteOffer_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

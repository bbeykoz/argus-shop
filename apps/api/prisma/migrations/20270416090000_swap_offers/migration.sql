-- Takas teklifi (ADR-0148): alıcının karşılık verdiği ilan, başlığı ve farkı ödeyecek taraf.
ALTER TABLE "Offer" ADD COLUMN "swapListingId" UUID;
ALTER TABLE "Offer" ADD COLUMN "swapTitle" VARCHAR(120);
ALTER TABLE "Offer" ADD COLUMN "swapPayer" "ConversationSide";
CREATE INDEX "Offer_swapListingId_idx" ON "Offer"("swapListingId");
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_swapListingId_fkey"
  FOREIGN KEY ("swapListingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

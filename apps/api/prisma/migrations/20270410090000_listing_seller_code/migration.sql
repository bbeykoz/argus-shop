-- Mağazanın ürün kodu (ADR-0139): aynı dosya ikinci kez yüklenince ürün yinelenmez.
ALTER TABLE "Listing" ADD COLUMN "sellerCode" VARCHAR(60);
CREATE UNIQUE INDEX "Listing_sellerId_sellerCode_key" ON "Listing"("sellerId", "sellerCode");

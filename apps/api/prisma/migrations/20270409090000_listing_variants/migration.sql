-- Ürün seçenekleri (ADR-0138): beden ve rengin kendi stoğu. İlanın stoğu seçeneklerin toplamıdır.
ALTER TABLE "Listing" ADD COLUMN "hasVariants" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "ListingVariant" (
  "id" UUID NOT NULL,
  "listingId" UUID NOT NULL,
  "size" VARCHAR(100) NOT NULL DEFAULT '',
  "color" VARCHAR(100) NOT NULL DEFAULT '',
  "stock" INTEGER NOT NULL,
  "sortOrder" SMALLINT NOT NULL DEFAULT 0,

  CONSTRAINT "ListingVariant_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ListingVariant_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ListingVariant_stock_check" CHECK ("stock" >= 0)
);

CREATE UNIQUE INDEX "ListingVariant_listingId_size_color_key" ON "ListingVariant"("listingId", "size", "color");

-- Sipariş anındaki seçenek; etiketi başlığın sonuna yazılır, sütun bu yüzden uzar.
ALTER TABLE "Order" ALTER COLUMN "listingTitle" SET DATA TYPE VARCHAR(300);
ALTER TABLE "Order" ADD COLUMN "variantId" UUID;
ALTER TABLE "Order" ADD CONSTRAINT "Order_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ListingVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "Order_variantId_idx" ON "Order"("variantId");

-- Aynı ürünün iki bedeni sepette iki satırdır; seçeneksiz üründe boş metin.
ALTER TABLE "CartItem" ADD COLUMN "variantId" VARCHAR(36) NOT NULL DEFAULT '';
ALTER TABLE "CartItem" DROP CONSTRAINT "CartItem_pkey";
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_pkey" PRIMARY KEY ("userId", "listingId", "variantId");

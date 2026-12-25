-- Giydirme d3 (ADR-0101): mağaza aynı üründen birden çok adet satar.
ALTER TABLE "Order" ADD COLUMN "stockReserved" BOOLEAN NOT NULL DEFAULT false;

-- Stoklu üründe aynı anda birden çok açık sipariş olabilir. Tek üründe ilan başına tek açık
-- sipariş kuralı sürer (ADR-0032).
DROP INDEX "Order_open_listing_key";
CREATE UNIQUE INDEX "Order_open_listing_key" ON "Order"("listingId")
  WHERE "status" NOT IN ('COMPLETED', 'CANCELLED', 'REFUNDED')
    AND "fulfillment" <> 'DIGITAL'
    AND NOT "stockReserved";

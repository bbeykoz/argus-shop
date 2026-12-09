-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "stock" INTEGER;

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "buyerNoteEnc" TEXT,
ADD COLUMN     "deliveryNoteEnc" TEXT,
ADD COLUMN     "deliveryProofKeys" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- Stok eksiye düşemez: sipariş koşullu güncellemeyle düşürür, veritabanı da güvence verir.
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_stock_check" CHECK ("stock" IS NULL OR "stock" >= 0);

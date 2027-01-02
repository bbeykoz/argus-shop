-- Beden ve renge göre fiyat farkı, renge göre fotoğraf (ADR-0152).
ALTER TABLE "ListingVariant" ADD COLUMN "extraMinor" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "ListingVariant" ADD CONSTRAINT "ListingVariant_extraMinor_check" CHECK ("extraMinor" >= 0);

ALTER TABLE "ListingPhoto" ADD COLUMN "color" VARCHAR(100);

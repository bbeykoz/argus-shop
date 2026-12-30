-- Göze çarpanlar 2 (ADR-0125): satıcının özeti için ilan başına günlük görüntüleme.
CREATE TABLE "ListingViewDay" (
    "listingId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL,

    CONSTRAINT "ListingViewDay_pkey" PRIMARY KEY ("listingId","day")
);

-- Saklama süresi dolan günlerin silinmesi için.
CREATE INDEX "ListingViewDay_day_idx" ON "ListingViewDay"("day");

ALTER TABLE "ListingViewDay" ADD CONSTRAINT "ListingViewDay_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ListingViewDay" ADD CONSTRAINT "ListingViewDay_views_check" CHECK ("views" >= 0);

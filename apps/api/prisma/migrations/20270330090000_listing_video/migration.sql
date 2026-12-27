-- CreateEnum
CREATE TYPE "VideoStatus" AS ENUM ('PROCESSING', 'PENDING_REVIEW', 'READY', 'REJECTED', 'FAILED');

-- CreateTable
CREATE TABLE "ListingVideo" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "status" "VideoStatus" NOT NULL DEFAULT 'PROCESSING',
    "uploadKey" VARCHAR(200),
    "width" INTEGER,
    "height" INTEGER,
    "durationMs" INTEGER,
    "frames" INTEGER NOT NULL DEFAULT 0,
    "failReason" VARCHAR(50),
    "rejectCode" "ListingRejectCode",
    "rejectNote" VARCHAR(500),
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ListingVideo_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ListingVideo_listingId_key" ON "ListingVideo"("listingId");

-- CreateIndex
CREATE INDEX "ListingVideo_status_updatedAt_idx" ON "ListingVideo"("status", "updatedAt");

-- AddForeignKey
ALTER TABLE "ListingVideo" ADD CONSTRAINT "ListingVideo_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Karttaki "Video" rozeti: onay ve silme ilanı yeniden dizine alır (işlev fotoğrafla ortak).
CREATE TRIGGER "ListingVideo_search_outbox"
AFTER UPDATE OF "status" OR DELETE ON "ListingVideo"
FOR EACH ROW EXECUTE FUNCTION search_outbox_photo();

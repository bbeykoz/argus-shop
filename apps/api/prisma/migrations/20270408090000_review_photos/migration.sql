-- Yorum fotoğrafları (ADR-0137): alıcının ürün fotoğrafları, yorumla birlikte silinir.
CREATE TABLE "ReviewPhoto" (
  "id" UUID NOT NULL,
  "reviewId" UUID NOT NULL,
  "sortOrder" SMALLINT NOT NULL,
  "publicKey" VARCHAR(200) NOT NULL,
  "width" INTEGER NOT NULL,
  "height" INTEGER NOT NULL,
  "flags" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ReviewPhoto_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReviewPhoto_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "ReviewPhoto_reviewId_sortOrder_idx" ON "ReviewPhoto"("reviewId", "sortOrder");

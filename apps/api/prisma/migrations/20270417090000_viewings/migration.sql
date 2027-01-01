-- Ev gezme randevusu (ADR-0149): satıcının açtığı saatler, alan kişi ve buluşma notu.
CREATE TABLE "ViewingPlan" (
    "listingId" UUID NOT NULL,
    "noteEnc" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ViewingPlan_pkey" PRIMARY KEY ("listingId")
);

CREATE TABLE "ViewingSlot" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "buyerId" UUID,
    "bookedAt" TIMESTAMP(3),
    "remindedHours" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ViewingSlot_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ViewingSlot_listingId_startsAt_key" ON "ViewingSlot"("listingId", "startsAt");
CREATE INDEX "ViewingSlot_buyerId_startsAt_idx" ON "ViewingSlot"("buyerId", "startsAt");
CREATE INDEX "ViewingSlot_startsAt_idx" ON "ViewingSlot"("startsAt");

ALTER TABLE "ViewingPlan" ADD CONSTRAINT "ViewingPlan_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ViewingSlot" ADD CONSTRAINT "ViewingSlot_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ViewingSlot" ADD CONSTRAINT "ViewingSlot_buyerId_fkey" FOREIGN KEY ("buyerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Mağaza takibi (giydirme d1, ADR-0099).
CREATE TABLE "StoreFollow" (
    "userId" UUID NOT NULL,
    "storeUserId" UUID NOT NULL,
    "lastNotifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreFollow_pkey" PRIMARY KEY ("userId","storeUserId")
);

CREATE INDEX "StoreFollow_storeUserId_idx" ON "StoreFollow"("storeUserId");

ALTER TABLE "StoreFollow" ADD CONSTRAINT "StoreFollow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StoreFollow" ADD CONSTRAINT "StoreFollow_storeUserId_fkey" FOREIGN KEY ("storeUserId") REFERENCES "Store"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

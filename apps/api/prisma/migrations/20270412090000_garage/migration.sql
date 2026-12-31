-- Garajım ve Evim (ADR-0141)
CREATE TABLE "GarageItem" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "name" VARCHAR(40),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "placeId" UUID,
    "listingId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GarageItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GarageValue" (
    "itemId" UUID NOT NULL,
    "week" DATE NOT NULL,
    "medianMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,

    CONSTRAINT "GarageValue_pkey" PRIMARY KEY ("itemId","week")
);

CREATE TABLE "GarageDate" (
    "itemId" UUID NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "dueOn" DATE NOT NULL,
    "sentDays" INTEGER,

    CONSTRAINT "GarageDate_pkey" PRIMARY KEY ("itemId","kind")
);

CREATE INDEX "GarageItem_userId_createdAt_idx" ON "GarageItem"("userId", "createdAt");
CREATE INDEX "GarageDate_dueOn_idx" ON "GarageDate"("dueOn");

ALTER TABLE "GarageItem" ADD CONSTRAINT "GarageItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GarageValue" ADD CONSTRAINT "GarageValue_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "GarageItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GarageDate" ADD CONSTRAINT "GarageDate_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "GarageItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

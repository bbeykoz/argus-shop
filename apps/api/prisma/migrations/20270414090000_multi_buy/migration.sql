-- Çoklu alım indirimi (ADR-0144)
CREATE TYPE "MultiBuyKind" AS ENUM ('BUY_PAY', 'QUANTITY');

CREATE TABLE "MultiBuy" (
    "id" UUID NOT NULL,
    "storeUserId" UUID NOT NULL,
    "kind" "MultiBuyKind" NOT NULL,
    "minQuantity" INTEGER NOT NULL,
    "payQuantity" INTEGER,
    "percentBps" INTEGER,
    "categoryKey" VARCHAR(100),
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "disabledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MultiBuy_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "MultiBuy_storeUserId_endsAt_idx" ON "MultiBuy"("storeUserId", "endsAt");
CREATE INDEX "MultiBuy_endsAt_idx" ON "MultiBuy"("endsAt");

ALTER TABLE "MultiBuy" ADD CONSTRAINT "MultiBuy_storeUserId_fkey" FOREIGN KEY ("storeUserId") REFERENCES "Store"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Order" ADD COLUMN "multiBuyMinor" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "multiBuyId" UUID;
CREATE INDEX "Order_multiBuyId_idx" ON "Order"("multiBuyId");
ALTER TABLE "Order" ADD CONSTRAINT "Order_multiBuyId_fkey" FOREIGN KEY ("multiBuyId") REFERENCES "MultiBuy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

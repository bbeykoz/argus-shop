-- CreateEnum
CREATE TYPE "PropertyIndexKind" AS ENUM ('SALE', 'RENT');

-- CreateTable
CREATE TABLE "PropertyIndexPoint" (
    "scope" VARCHAR(36) NOT NULL,
    "kind" "PropertyIndexKind" NOT NULL,
    "week" DATE NOT NULL,
    "medianMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "count" INTEGER NOT NULL,

    CONSTRAINT "PropertyIndexPoint_pkey" PRIMARY KEY ("scope","kind","week")
);

-- CreateIndex
CREATE INDEX "PropertyIndexPoint_week_idx" ON "PropertyIndexPoint"("week");

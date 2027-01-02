-- Panelden yönetilen sık sorulan sorular (ADR-0153).
CREATE TABLE "FaqItem" (
  "id" UUID NOT NULL,
  "key" VARCHAR(40),
  "topic" VARCHAR(20) NOT NULL,
  "position" INTEGER NOT NULL,
  "hidden" BOOLEAN NOT NULL DEFAULT false,
  "texts" JSONB NOT NULL DEFAULT '{}',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "FaqItem_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "FaqItem_key_key" ON "FaqItem"("key");

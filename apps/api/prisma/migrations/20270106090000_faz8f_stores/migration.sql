-- AlterEnum
ALTER TYPE "LedgerAccountType" ADD VALUE 'SUBSCRIPTION_REVENUE';

-- AlterEnum
ALTER TYPE "InvoiceLineKind" ADD VALUE 'SUBSCRIPTION';

-- CreateTable
CREATE TABLE "Store" (
    "userId" UUID NOT NULL,
    "slug" VARCHAR(40) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "about" VARCHAR(1000),
    "city" VARCHAR(100),
    "logoKey" TEXT,
    "coverKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "StoreSubscription" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "plan" VARCHAR(40) NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "autoRenew" BOOLEAN NOT NULL DEFAULT false,
    "renewMonths" SMALLINT NOT NULL,
    "reminderSentAt" TIMESTAMP(3),
    "renewalFailedAt" TIMESTAMP(3),
    "expiredNotifiedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StorePurchase" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "plan" VARCHAR(40) NOT NULL,
    "months" SMALLINT NOT NULL,
    "method" "PromotionMethod" NOT NULL,
    "status" "PromotionPurchaseStatus" NOT NULL DEFAULT 'PENDING',
    "renewal" BOOLEAN NOT NULL DEFAULT false,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "provider" VARCHAR(30),
    "sessionRef" VARCHAR(120),
    "providerRef" VARCHAR(120),
    "failureCode" VARCHAR(60),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StorePurchase_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_slug_key" ON "Store"("slug");

-- CreateIndex
CREATE INDEX "StoreSubscription_endsAt_idx" ON "StoreSubscription"("endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoreSubscription_userId_plan_key" ON "StoreSubscription"("userId", "plan");

-- CreateIndex
CREATE UNIQUE INDEX "StorePurchase_sessionRef_key" ON "StorePurchase"("sessionRef");

-- CreateIndex
CREATE INDEX "StorePurchase_userId_createdAt_idx" ON "StorePurchase"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "StorePurchase_status_paidAt_idx" ON "StorePurchase"("status", "paidAt");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreSubscription" ADD CONSTRAINT "StoreSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Arama dizini (ADR-0057): mağaza adı/adresi ve abonelik süresi ilan kartında ve "sadece
-- mağazalar" süzgecinde kullanılır. Değişince satıcının yayındaki ilanları yeniden dizinlenir.
CREATE FUNCTION search_outbox_store() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  seller UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN
    seller := OLD."userId";
  ELSE
    seller := NEW."userId";
  END IF;
  IF EXISTS (SELECT 1 FROM "Listing" WHERE "sellerId" = seller AND "status" = 'ACTIVE') THEN
    INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('SELLER', seller);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "Store_search_outbox"
AFTER INSERT OR DELETE OR UPDATE OF "slug", "name" ON "Store"
FOR EACH ROW EXECUTE FUNCTION search_outbox_store();

CREATE TRIGGER "StoreSubscription_search_outbox"
AFTER INSERT OR DELETE OR UPDATE OF "endsAt", "cancelledAt" ON "StoreSubscription"
FOR EACH ROW EXECUTE FUNCTION search_outbox_store();

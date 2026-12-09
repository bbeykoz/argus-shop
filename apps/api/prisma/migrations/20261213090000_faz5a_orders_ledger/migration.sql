-- Faz 5a (ADR-0030): sipariş, çift kayıtlı defter, idempotency.

-- CreateEnum
CREATE TYPE "ShippingPayer" AS ENUM ('BUYER', 'SELLER');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_PAYMENT', 'PAID', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUND_REQUESTED', 'DISPUTED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "Fulfillment" AS ENUM ('SHIPPING', 'PICKUP', 'CASH_ON_DELIVERY', 'DIGITAL');

-- CreateEnum
CREATE TYPE "OrderActor" AS ENUM ('BUYER', 'SELLER', 'SYSTEM', 'STAFF', 'PROVIDER');

-- CreateEnum
CREATE TYPE "LedgerAccountType" AS ENUM ('BUYER_PAYMENTS', 'ESCROW', 'SELLER_AVAILABLE', 'SELLER_PAYOUTS', 'PLATFORM_COMMISSION', 'SHIPPING', 'REFUNDS');

-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "shippingPayer" "ShippingPayer" NOT NULL DEFAULT 'BUYER';

-- CreateTable
CREATE TABLE "Order" (
    "id" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "listingTitle" VARCHAR(100) NOT NULL,
    "sellerId" UUID NOT NULL,
    "buyerId" UUID NOT NULL,
    "offerId" UUID,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "fulfillment" "Fulfillment" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "itemMinor" BIGINT NOT NULL,
    "shippingMinor" BIGINT NOT NULL DEFAULT 0,
    "shippingPayer" "ShippingPayer" NOT NULL DEFAULT 'BUYER',
    "buyerServiceFeeMinor" BIGINT NOT NULL DEFAULT 0,
    "buyerTotalMinor" BIGINT NOT NULL,
    "sellerCommissionMinor" BIGINT NOT NULL,
    "sellerShippingMinor" BIGINT NOT NULL DEFAULT 0,
    "sellerNetMinor" BIGINT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "paymentDeadline" TIMESTAMP(3) NOT NULL,
    "shipDeadline" TIMESTAMP(3),
    "autoRefundAt" TIMESTAMP(3),
    "approveDeadline" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "shippedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderEvent" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "event" VARCHAR(40) NOT NULL,
    "from" "OrderStatus",
    "to" "OrderStatus" NOT NULL,
    "actor" "OrderActor" NOT NULL,
    "actorId" UUID,
    "ip" VARCHAR(64),
    "userAgent" VARCHAR(400),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerAccount" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "type" "LedgerAccountType" NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "userId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "JournalEntry" (
    "id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "idempotencyKey" VARCHAR(120) NOT NULL,
    "orderId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Posting" (
    "id" UUID NOT NULL,
    "entryId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,

    CONSTRAINT "Posting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyKey" (
    "scope" VARCHAR(60) NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "requestHash" VARCHAR(64) NOT NULL,
    "response" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyKey_pkey" PRIMARY KEY ("scope","key")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_offerId_key" ON "Order"("offerId");

-- CreateIndex
CREATE INDEX "Order_buyerId_createdAt_idx" ON "Order"("buyerId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_sellerId_createdAt_idx" ON "Order"("sellerId", "createdAt");

-- CreateIndex
CREATE INDEX "Order_listingId_status_idx" ON "Order"("listingId", "status");

-- CreateIndex
CREATE INDEX "Order_status_paymentDeadline_idx" ON "Order"("status", "paymentDeadline");

-- CreateIndex
CREATE INDEX "Order_status_shipDeadline_idx" ON "Order"("status", "shipDeadline");

-- CreateIndex
CREATE INDEX "Order_status_approveDeadline_idx" ON "Order"("status", "approveDeadline");

-- CreateIndex
CREATE INDEX "OrderEvent_orderId_createdAt_idx" ON "OrderEvent"("orderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAccount_code_key" ON "LedgerAccount"("code");

-- CreateIndex
CREATE INDEX "LedgerAccount_type_userId_idx" ON "LedgerAccount"("type", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "JournalEntry_idempotencyKey_key" ON "JournalEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "JournalEntry_orderId_idx" ON "JournalEntry"("orderId");

-- CreateIndex
CREATE INDEX "Posting_accountId_idx" ON "Posting"("accountId");

-- CreateIndex
CREATE INDEX "Posting_entryId_idx" ON "Posting"("entryId");

-- CreateIndex
CREATE INDEX "IdempotencyKey_createdAt_idx" ON "IdempotencyKey"("createdAt");

-- AddForeignKey
ALTER TABLE "OrderEvent" ADD CONSTRAINT "OrderEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Posting" ADD CONSTRAINT "Posting_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "JournalEntry"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Posting" ADD CONSTRAINT "Posting_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "LedgerAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Defter bütünlüğü: her kayıt (JournalEntry) için kayıt satırlarının toplamı sıfır olmalı.
-- Ertelenmiş kısıt tetikleyicisi işlem sonunda (COMMIT) denetler; satırlar tek tek eklenebilir.
CREATE FUNCTION ledger_entry_balanced() RETURNS trigger AS $$
DECLARE
  total NUMERIC;
  currencies INTEGER;
BEGIN
  SELECT COALESCE(SUM("amountMinor"), 0), COUNT(DISTINCT "currency")
    INTO total, currencies
    FROM "Posting" WHERE "entryId" = NEW."entryId";
  IF total <> 0 THEN
    RAISE EXCEPTION 'Defter kaydı dengesiz: % (toplam %)', NEW."entryId", total;
  END IF;
  IF currencies > 1 THEN
    RAISE EXCEPTION 'Defter kaydında birden çok para birimi: %', NEW."entryId";
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER posting_balanced
  AFTER INSERT ON "Posting"
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ledger_entry_balanced();

-- Değiştirilemez defter: kayıt ve kayıt satırları güncellenemez, silinemez.
CREATE FUNCTION ledger_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Defter kayıtları değiştirilemez (%)', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER journal_entry_immutable
  BEFORE UPDATE OR DELETE ON "JournalEntry"
  FOR EACH ROW EXECUTE FUNCTION ledger_immutable();

CREATE TRIGGER posting_immutable
  BEFORE UPDATE OR DELETE ON "Posting"
  FOR EACH ROW EXECUTE FUNCTION ledger_immutable();

-- Hesap para birimi ile kayıt satırının para birimi aynı olmalı.
CREATE FUNCTION posting_currency_matches() RETURNS trigger AS $$
BEGIN
  IF (SELECT "currency" FROM "LedgerAccount" WHERE "id" = NEW."accountId") <> NEW."currency" THEN
    RAISE EXCEPTION 'Hesap ve kayıt para birimi farklı: %', NEW."accountId";
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER posting_currency
  BEFORE INSERT ON "Posting"
  FOR EACH ROW EXECUTE FUNCTION posting_currency_matches();

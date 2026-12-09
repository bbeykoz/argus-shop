-- Faz 5b (ADR-0031): ödeme denemesi, alt üye işyeri, webhook kutusu, kuruluş komutları.
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "SubMerchantStatus" AS ENUM ('PENDING', 'ACTIVE', 'REJECTED');

-- CreateEnum
CREATE TYPE "PaymentCommandType" AS ENUM ('APPROVE', 'REFUND');

-- CreateEnum
CREATE TYPE "PaymentCommandStatus" AS ENUM ('PENDING', 'DONE', 'FAILED');

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "sessionRef" VARCHAR(120),
    "providerRef" VARCHAR(120),
    "itemRef" VARCHAR(120),
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "failureCode" VARCHAR(60),
    "late" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SubMerchant" (
    "userId" UUID NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "providerRef" VARCHAR(120),
    "status" "SubMerchantStatus" NOT NULL DEFAULT 'PENDING',
    "bankAccountId" UUID,
    "reason" VARCHAR(200),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubMerchant_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "PaymentWebhookEvent" (
    "provider" VARCHAR(30) NOT NULL,
    "eventId" VARCHAR(120) NOT NULL,
    "type" VARCHAR(60) NOT NULL,
    "payload" JSONB NOT NULL,
    "processedAt" TIMESTAMP(3),
    "error" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentWebhookEvent_pkey" PRIMARY KEY ("provider","eventId")
);

-- CreateTable
CREATE TABLE "PaymentCommand" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "type" "PaymentCommandType" NOT NULL,
    "status" "PaymentCommandStatus" NOT NULL DEFAULT 'PENDING',
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "providerRef" VARCHAR(120),
    "lastError" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentCommand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_sessionRef_key" ON "Payment"("sessionRef");

-- CreateIndex
CREATE INDEX "Payment_orderId_createdAt_idx" ON "Payment"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentWebhookEvent_processedAt_createdAt_idx" ON "PaymentWebhookEvent"("processedAt", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentCommand_status_createdAt_idx" ON "PaymentCommand"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentCommand_paymentId_type_key" ON "PaymentCommand"("paymentId", "type");

-- AddForeignKey
ALTER TABLE "SubMerchant" ADD CONSTRAINT "SubMerchant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "checkoutGroupId" UUID;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "groupPaymentId" UUID;

-- CreateTable
CREATE TABLE "CartItem" (
    "userId" UUID NOT NULL,
    "listingId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "addedPriceMinor" BIGINT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("userId","listingId")
);

-- CreateTable
CREATE TABLE "CheckoutGroup" (
    "id" UUID NOT NULL,
    "buyerId" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "totalMinor" BIGINT NOT NULL,
    "paymentDeadline" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CheckoutGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GroupPayment" (
    "id" UUID NOT NULL,
    "groupId" UUID NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "sessionRef" VARCHAR(120),
    "providerRef" VARCHAR(120),
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "amountMinor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "failureCode" VARCHAR(60),
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GroupPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CartItem_listingId_idx" ON "CartItem"("listingId");

-- CreateIndex
CREATE INDEX "CheckoutGroup_buyerId_createdAt_idx" ON "CheckoutGroup"("buyerId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GroupPayment_sessionRef_key" ON "GroupPayment"("sessionRef");

-- CreateIndex
CREATE INDEX "GroupPayment_groupId_createdAt_idx" ON "GroupPayment"("groupId", "createdAt");

-- CreateIndex
CREATE INDEX "GroupPayment_status_paidAt_idx" ON "GroupPayment"("status", "paidAt");

-- CreateIndex
CREATE INDEX "Order_checkoutGroupId_idx" ON "Order"("checkoutGroupId");

-- CreateIndex
CREATE INDEX "Payment_groupPaymentId_idx" ON "Payment"("groupPaymentId");

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_checkoutGroupId_fkey" FOREIGN KEY ("checkoutGroupId") REFERENCES "CheckoutGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_groupPaymentId_fkey" FOREIGN KEY ("groupPaymentId") REFERENCES "GroupPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GroupPayment" ADD CONSTRAINT "GroupPayment_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CheckoutGroup"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


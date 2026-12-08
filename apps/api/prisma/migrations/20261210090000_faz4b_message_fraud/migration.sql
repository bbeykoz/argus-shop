-- AlterTable
ALTER TABLE "User" ADD COLUMN     "restrictedUntil" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "MessagingStrike" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "conversationMarket" "Market" NOT NULL,
    "conversationId" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "kinds" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MessagingStrike_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MessagingStrike_userId_createdAt_idx" ON "MessagingStrike"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "MessagingStrike" ADD CONSTRAINT "MessagingStrike_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


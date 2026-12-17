-- Faz 8j: destek talepleri (ADR-0062).
-- CreateEnum
CREATE TYPE "SupportCategory" AS ENUM ('ACCOUNT', 'ORDER', 'PAYMENT', 'LISTING', 'TECHNICAL', 'OTHER');

-- CreateEnum
CREATE TYPE "SupportTicketStatus" AS ENUM ('OPEN', 'PENDING_USER', 'CLOSED');

-- CreateEnum
CREATE TYPE "SupportPriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "SupportClosedBy" AS ENUM ('USER', 'STAFF', 'AUTO');

-- CreateEnum
CREATE TYPE "SupportAuthor" AS ENUM ('USER', 'STAFF', 'SYSTEM');

-- CreateTable
CREATE TABLE "SupportTicket" (
    "id" UUID NOT NULL,
    "number" SERIAL NOT NULL,
    "userId" UUID NOT NULL,
    "category" "SupportCategory" NOT NULL,
    "subject" VARCHAR(120) NOT NULL,
    "locale" "Locale" NOT NULL,
    "status" "SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "priority" "SupportPriority" NOT NULL DEFAULT 'NORMAL',
    "orderId" UUID,
    "listingId" UUID,
    "assigneeId" UUID,
    "assigneeMarket" "Market",
    "assignedAt" TIMESTAMP(3),
    "respondBy" TIMESTAMP(3),
    "firstRespondedAt" TIMESTAMP(3),
    "lastUserAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastStaffAt" TIMESTAMP(3),
    "closedAt" TIMESTAMP(3),
    "closedBy" "SupportClosedBy",
    "rating" SMALLINT,
    "ratingComment" VARCHAR(500),
    "ratedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportMessage" (
    "id" UUID NOT NULL,
    "ticketId" UUID NOT NULL,
    "author" "SupportAuthor" NOT NULL,
    "authorId" UUID,
    "authorMarket" "Market",
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "body" VARCHAR(5000) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupportAttachment" (
    "id" UUID NOT NULL,
    "messageId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "contentType" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SupportTicket_number_key" ON "SupportTicket"("number");

-- CreateIndex
CREATE INDEX "SupportTicket_userId_createdAt_idx" ON "SupportTicket"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SupportTicket_status_respondBy_idx" ON "SupportTicket"("status", "respondBy");

-- CreateIndex
CREATE INDEX "SupportTicket_assigneeMarket_assigneeId_status_idx" ON "SupportTicket"("assigneeMarket", "assigneeId", "status");

-- CreateIndex
CREATE INDEX "SupportTicket_status_lastStaffAt_idx" ON "SupportTicket"("status", "lastStaffAt");

-- CreateIndex
CREATE INDEX "SupportMessage_ticketId_createdAt_idx" ON "SupportMessage"("ticketId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupportAttachment_key_key" ON "SupportAttachment"("key");

-- CreateIndex
CREATE INDEX "SupportAttachment_messageId_idx" ON "SupportAttachment"("messageId");

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "SupportTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "SupportMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Konu ve ileti boş olamaz; memnuniyet puanı 1–5 ve yalnızca kapanmış talepte.
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_subject_check" CHECK (length(btrim("subject")) > 0);
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_rating_check" CHECK ("rating" IS NULL OR ("rating" BETWEEN 1 AND 5 AND "status" = 'CLOSED'));
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_closed_check" CHECK (("status" = 'CLOSED') = ("closedAt" IS NOT NULL AND "closedBy" IS NOT NULL));
ALTER TABLE "SupportTicket" ADD CONSTRAINT "SupportTicket_assignee_check" CHECK (("assigneeId" IS NULL) = ("assigneeMarket" IS NULL));
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_body_check" CHECK (length(btrim("body")) > 0);
-- Görevli notu yalnızca görevliden; kullanıcı ve görevli iletisinde yazar dolu.
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_internal_check" CHECK (NOT "internal" OR "author" = 'STAFF');
ALTER TABLE "SupportMessage" ADD CONSTRAINT "SupportMessage_author_check" CHECK ("author" = 'SYSTEM' OR ("authorId" IS NOT NULL AND "authorMarket" IS NOT NULL));
ALTER TABLE "SupportAttachment" ADD CONSTRAINT "SupportAttachment_size_check" CHECK ("size" > 0);

-- Faz 8k: analitik panosu (ADR-0063).
-- CreateTable
CREATE TABLE "AnalyticsActiveDay" (
    "day" DATE NOT NULL,
    "users" INTEGER NOT NULL,
    "monthlyUsers" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsActiveDay_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "AnalyticsViewDay" (
    "day" DATE NOT NULL,
    "categoryId" UUID NOT NULL,
    "views" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsViewDay_pkey" PRIMARY KEY ("day","categoryId")
);

-- CreateIndex
CREATE INDEX "Listing_publishedAt_idx" ON "Listing"("publishedAt");

-- CreateIndex
CREATE INDEX "Conversation_createdAt_idx" ON "Conversation"("createdAt");

-- CreateIndex
CREATE INDEX "Order_paidAt_idx" ON "Order"("paidAt");

-- CreateIndex
CREATE INDEX "Order_fulfillment_completedAt_idx" ON "Order"("fulfillment", "completedAt");


-- Sayılar negatif olamaz; aylık tekil kullanıcı günlükten az olamaz (HyperLogLog yaklaşık sayar,
-- özet yazılırken düzeltilir).
ALTER TABLE "AnalyticsActiveDay" ADD CONSTRAINT "AnalyticsActiveDay_users_check" CHECK ("users" >= 0 AND "monthlyUsers" >= "users");
ALTER TABLE "AnalyticsViewDay" ADD CONSTRAINT "AnalyticsViewDay_views_check" CHECK ("views" >= 0);

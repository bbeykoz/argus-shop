-- CreateEnum
CREATE TYPE "NewsletterStatus" AS ENUM ('SENDING', 'SENT', 'SKIPPED');

-- CreateTable
CREATE TABLE "NewsletterIssue" (
    "id" UUID NOT NULL,
    "week" VARCHAR(8) NOT NULL,
    "status" "NewsletterStatus" NOT NULL DEFAULT 'SENDING',
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "sentCount" INTEGER NOT NULL DEFAULT 0,
    "cursor" UUID,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "NewsletterIssue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "NewsletterIssue_week_key" ON "NewsletterIssue"("week");

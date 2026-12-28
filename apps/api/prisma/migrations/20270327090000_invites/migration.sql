-- CreateEnum
CREATE TYPE "InviteStatus" AS ENUM ('PENDING', 'REWARDED', 'REJECTED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "inviteCode" VARCHAR(12);

-- CreateTable
CREATE TABLE "Invite" (
    "inviteeId" UUID NOT NULL,
    "inviterId" UUID NOT NULL,
    "status" "InviteStatus" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(20),
    "inviteePhoneHash" TEXT,
    "inviteeCouponId" UUID,
    "inviterCouponId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "Invite_pkey" PRIMARY KEY ("inviteeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_inviteCode_key" ON "User"("inviteCode");

-- CreateIndex
CREATE INDEX "Invite_status_createdAt_idx" ON "Invite"("status", "createdAt");

-- CreateIndex
CREATE INDEX "Invite_inviterId_status_decidedAt_idx" ON "Invite"("inviterId", "status", "decidedAt");

-- CreateIndex
CREATE INDEX "Invite_inviteePhoneHash_idx" ON "Invite"("inviteePhoneHash");

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_inviteeId_fkey" FOREIGN KEY ("inviteeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invite" ADD CONSTRAINT "Invite_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

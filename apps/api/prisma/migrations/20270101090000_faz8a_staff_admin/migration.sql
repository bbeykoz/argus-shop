-- AlterEnum
ALTER TYPE "StaffRole" ADD VALUE 'FINANCE';

-- CreateIndex
CREATE INDEX "AuditLog_targetId_createdAt_idx" ON "AuditLog"("targetId", "createdAt");

-- AlterTable
ALTER TABLE "BusinessProfile" ADD COLUMN "reviewedById" UUID;

-- CreateIndex
CREATE INDEX "BusinessProfile_status_submittedAt_idx" ON "BusinessProfile"("status", "submittedAt");

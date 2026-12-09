-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "approveReminderAt" TIMESTAMP(3),
ADD COLUMN     "shipReminderAt" TIMESTAMP(3);


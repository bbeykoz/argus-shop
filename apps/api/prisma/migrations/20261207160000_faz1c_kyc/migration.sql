-- CreateEnum
CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "BusinessStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "identityVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "legalNameEnc" TEXT,
ADD COLUMN     "nationalIdEnc" TEXT,
ADD COLUMN     "nationalIdHash" TEXT;

-- CreateTable
CREATE TABLE "IdentityVerification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "provider" VARCHAR(30) NOT NULL,
    "status" "VerificationStatus" NOT NULL,
    "providerRef" VARCHAR(100),
    "failureCode" VARCHAR(40),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "IdentityVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankAccount" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "country" VARCHAR(2) NOT NULL,
    "ibanHash" TEXT NOT NULL,
    "ibanEnc" TEXT NOT NULL,
    "last4" VARCHAR(4) NOT NULL,
    "holderNameEnc" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "verifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessProfile" (
    "userId" UUID NOT NULL,
    "taxIdType" VARCHAR(4) NOT NULL,
    "taxIdHash" TEXT NOT NULL,
    "taxIdEnc" TEXT NOT NULL,
    "legalName" VARCHAR(200) NOT NULL,
    "taxOffice" VARCHAR(100),
    "vatNumber" VARCHAR(20),
    "addressLine" VARCHAR(300) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "district" VARCHAR(100),
    "postalCode" VARCHAR(10),
    "invoiceEmail" VARCHAR(254),
    "documentKeys" TEXT[],
    "status" "BusinessStatus" NOT NULL DEFAULT 'DRAFT',
    "submittedAt" TIMESTAMP(3),
    "reviewedAt" TIMESTAMP(3),
    "reviewNote" VARCHAR(500),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "IdentityVerification_userId_createdAt_idx" ON "IdentityVerification"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "BankAccount_userId_deletedAt_idx" ON "BankAccount"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "BankAccount_ibanHash_idx" ON "BankAccount"("ibanHash");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessProfile_taxIdHash_key" ON "BusinessProfile"("taxIdHash");

-- CreateIndex
CREATE UNIQUE INDEX "User_nationalIdHash_key" ON "User"("nationalIdHash");

-- AddForeignKey
ALTER TABLE "IdentityVerification" ADD CONSTRAINT "IdentityVerification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankAccount" ADD CONSTRAINT "BankAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessProfile" ADD CONSTRAINT "BusinessProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


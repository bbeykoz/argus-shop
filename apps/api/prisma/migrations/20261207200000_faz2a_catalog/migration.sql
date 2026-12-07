-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('MODERATOR', 'CATALOG_ADMIN', 'ADMIN');

-- CreateEnum
CREATE TYPE "ListingType" AS ENUM ('PHYSICAL', 'REAL_ESTATE', 'VEHICLE', 'SERVICE', 'JOB', 'DIGITAL');

-- CreateEnum
CREATE TYPE "AttributeType" AS ENUM ('TEXT', 'NUMBER', 'SELECT', 'MULTISELECT', 'DATE', 'BOOLEAN');

-- CreateEnum
CREATE TYPE "TranslationEntity" AS ENUM ('CATEGORY', 'ATTRIBUTE', 'OPTION');

-- AlterTable
ALTER TABLE "Session" ADD COLUMN     "secondFactorAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "staffMarkets" "Market"[] DEFAULT ARRAY[]::"Market"[],
ADD COLUMN     "staffRoles" "StaffRole"[] DEFAULT ARRAY[]::"StaffRole"[];

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "key" VARCHAR(100) NOT NULL,
    "parentId" UUID,
    "path" TEXT NOT NULL,
    "depth" SMALLINT NOT NULL,
    "listingType" "ListingType" NOT NULL,
    "icon" VARCHAR(50),
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CategorySlug" (
    "categoryId" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "slug" VARCHAR(120) NOT NULL,

    CONSTRAINT "CategorySlug_pkey" PRIMARY KEY ("categoryId","locale")
);

-- CreateTable
CREATE TABLE "AttributeDefinition" (
    "id" UUID NOT NULL,
    "categoryId" UUID NOT NULL,
    "key" VARCHAR(50) NOT NULL,
    "type" "AttributeType" NOT NULL,
    "required" BOOLEAN NOT NULL DEFAULT false,
    "filterable" BOOLEAN NOT NULL DEFAULT false,
    "dependsOn" VARCHAR(50),
    "minValue" DOUBLE PRECISION,
    "maxValue" DOUBLE PRECISION,
    "maxLength" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AttributeDefinition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AttributeOption" (
    "id" UUID NOT NULL,
    "attributeId" UUID NOT NULL,
    "value" VARCHAR(100) NOT NULL,
    "parentOptionId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "archivedAt" TIMESTAMP(3),

    CONSTRAINT "AttributeOption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Translation" (
    "id" UUID NOT NULL,
    "entity" "TranslationEntity" NOT NULL,
    "entityId" UUID NOT NULL,
    "locale" "Locale" NOT NULL,
    "field" VARCHAR(30) NOT NULL,
    "value" VARCHAR(300) NOT NULL,

    CONSTRAINT "Translation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Category_key_key" ON "Category"("key");

-- CreateIndex
CREATE INDEX "Category_parentId_sortOrder_idx" ON "Category"("parentId", "sortOrder");

-- CreateIndex
CREATE INDEX "Category_path_idx" ON "Category"("path" text_pattern_ops);

-- CreateIndex
CREATE UNIQUE INDEX "CategorySlug_locale_slug_key" ON "CategorySlug"("locale", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeDefinition_categoryId_key_key" ON "AttributeDefinition"("categoryId", "key");

-- CreateIndex
CREATE INDEX "AttributeOption_attributeId_parentOptionId_idx" ON "AttributeOption"("attributeId", "parentOptionId");

-- CreateIndex
CREATE UNIQUE INDEX "AttributeOption_attributeId_value_key" ON "AttributeOption"("attributeId", "value");

-- CreateIndex
CREATE INDEX "Translation_entity_locale_field_idx" ON "Translation"("entity", "locale", "field");

-- CreateIndex
CREATE UNIQUE INDEX "Translation_entity_entityId_locale_field_key" ON "Translation"("entity", "entityId", "locale", "field");

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategorySlug" ADD CONSTRAINT "CategorySlug_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeDefinition" ADD CONSTRAINT "AttributeDefinition_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AttributeOption" ADD CONSTRAINT "AttributeOption_attributeId_fkey" FOREIGN KEY ("attributeId") REFERENCES "AttributeDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;


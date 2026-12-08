-- CreateEnum
CREATE TYPE "SearchOutboxKind" AS ENUM ('LISTING', 'SELLER', 'CATEGORY');

-- CreateTable
CREATE TABLE "SearchOutbox" (
    "id" BIGSERIAL NOT NULL,
    "kind" "SearchOutboxKind" NOT NULL,
    "entityId" UUID NOT NULL,
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "SearchOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SearchOutbox_processedAt_id_idx" ON "SearchOutbox"("processedAt", "id");

-- Tetikleyiciler (ADR-0019): arama dizinini etkileyen her değişiklik aynı işlemde outbox'a yazılır.

-- İlan: yayında olan veya yayından çıkan ilan. Yalnızca moderasyon sayacı ya da zaman damgası
-- değiştiyse yazılmaz.
CREATE FUNCTION search_outbox_listing() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'ACTIVE' THEN
      INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('LISTING', OLD."id");
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' AND NEW."status" <> 'ACTIVE' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF OLD."status" <> 'ACTIVE' AND NEW."status" <> 'ACTIVE' THEN
      RETURN NEW;
    END IF;
    IF to_jsonb(NEW) - 'openFlags' - 'updatedAt' = to_jsonb(OLD) - 'openFlags' - 'updatedAt' THEN
      RETURN NEW;
    END IF;
  END IF;
  INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('LISTING', NEW."id");
  RETURN NEW;
END;
$$;

CREATE TRIGGER "Listing_search_outbox"
AFTER INSERT OR UPDATE OR DELETE ON "Listing"
FOR EACH ROW EXECUTE FUNCTION search_outbox_listing();

-- Fotoğraf: vitrin ve fotoğraf sayısı; yalnızca yayındaki ilan için.
CREATE FUNCTION search_outbox_photo() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  listing_id UUID := COALESCE(NEW."listingId", OLD."listingId");
BEGIN
  IF EXISTS (SELECT 1 FROM "Listing" WHERE "id" = listing_id AND "status" = 'ACTIVE') THEN
    INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('LISTING', listing_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "ListingPhoto_search_outbox"
AFTER INSERT OR UPDATE OR DELETE ON "ListingPhoto"
FOR EACH ROW EXECUTE FUNCTION search_outbox_photo();

-- Satıcı: hesap durumu (askı, silme) ve kurumsal hesap.
CREATE FUNCTION search_outbox_seller() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Listing" WHERE "sellerId" = NEW."id" AND "status" = 'ACTIVE') THEN
    INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('SELLER', NEW."id");
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "User_search_outbox"
AFTER UPDATE OF "status", "type" ON "User"
FOR EACH ROW
WHEN (OLD."status" IS DISTINCT FROM NEW."status" OR OLD."type" IS DISTINCT FROM NEW."type")
EXECUTE FUNCTION search_outbox_seller();

-- Kategori: görünürlük, arşiv, taşıma, ilan tipi.
CREATE FUNCTION search_outbox_category() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('CATEGORY', NEW."id");
  RETURN NULL;
END;
$$;

CREATE TRIGGER "Category_search_outbox"
AFTER UPDATE ON "Category"
FOR EACH ROW
WHEN (
  OLD."enabled" IS DISTINCT FROM NEW."enabled"
  OR OLD."archivedAt" IS DISTINCT FROM NEW."archivedAt"
  OR OLD."path" IS DISTINCT FROM NEW."path"
  OR OLD."listingType" IS DISTINCT FROM NEW."listingType"
)
EXECUTE FUNCTION search_outbox_category();

-- Çeviri: kategori adı ve seçenek etiketi aranabilir metindir.
CREATE FUNCTION search_outbox_translation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_entity "TranslationEntity" := COALESCE(NEW."entity", OLD."entity");
  row_field TEXT := COALESCE(NEW."field", OLD."field");
  row_id UUID := COALESCE(NEW."entityId", OLD."entityId");
  category_id UUID;
BEGIN
  IF row_field <> 'name' THEN
    RETURN NULL;
  END IF;
  IF row_entity = 'CATEGORY' THEN
    category_id := row_id;
  ELSIF row_entity = 'OPTION' THEN
    SELECT d."categoryId" INTO category_id
    FROM "AttributeOption" o JOIN "AttributeDefinition" d ON d."id" = o."attributeId"
    WHERE o."id" = row_id;
  END IF;
  IF category_id IS NOT NULL THEN
    INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('CATEGORY', category_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE TRIGGER "Translation_search_outbox"
AFTER INSERT OR UPDATE OR DELETE ON "Translation"
FOR EACH ROW EXECUTE FUNCTION search_outbox_translation();

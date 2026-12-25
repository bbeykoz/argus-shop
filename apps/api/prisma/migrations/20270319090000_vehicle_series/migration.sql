-- Giydirme b3 (ADR-0104): araçta marka → seri → model zinciri ve ortak seçenek listeleri.

-- Yarıda kalırsa hiçbiri uygulanmaz: alan adı ile ilan değerleri birlikte değişmelidir.
BEGIN;

-- Seçenek listesi başka alandan gelen alan (SUV'nin markaları otomobilinkilerdir).
ALTER TABLE "AttributeDefinition" ADD COLUMN "optionsFromId" UUID;
CREATE INDEX "AttributeDefinition_optionsFromId_idx" ON "AttributeDefinition"("optionsFromId");
ALTER TABLE "AttributeDefinition" ADD CONSTRAINT "AttributeDefinition_optionsFromId_fkey"
  FOREIGN KEY ("optionsFromId") REFERENCES "AttributeDefinition"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Seçenek etiketi değişince ortak listeyi kullanan kategorilerin ilanları da yeniden dizinlenir.
CREATE OR REPLACE FUNCTION search_outbox_translation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  row_entity "TranslationEntity" := COALESCE(NEW."entity", OLD."entity");
  row_field TEXT := COALESCE(NEW."field", OLD."field");
  row_id UUID := COALESCE(NEW."entityId", OLD."entityId");
BEGIN
  IF row_field <> 'name' THEN
    RETURN NULL;
  END IF;
  IF row_entity = 'CATEGORY' THEN
    INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('CATEGORY', row_id);
  ELSIF row_entity = 'OPTION' THEN
    INSERT INTO "SearchOutbox" ("kind", "entityId")
    SELECT 'CATEGORY', d."categoryId"
    FROM "AttributeOption" o
    JOIN "AttributeDefinition" d ON o."attributeId" IN (d."id", d."optionsFromId")
    WHERE o."id" = row_id;
  END IF;
  RETURN NULL;
END;
$$;

-- VERİ: bugünkü `model` alanı gerçekte seridir (Clio, 3 Serisi). Kimlikler tohumdaki sabit
-- kimliklerdir (`stable-id.ts`); boş veritabanında hiçbir satır etkilenmez.
UPDATE "AttributeDefinition"
SET "id" = '5e504ff6-c72c-59c4-a919-f0d41ef59067', "key" = 'series', "updatedAt" = now()
WHERE "id" = '7de2e436-a8bd-589b-8b1f-f6e83e3181de' AND "key" = 'model' AND "dependsOn" = 'brand';

UPDATE "Translation" t
SET "entityId" = '5e504ff6-c72c-59c4-a919-f0d41ef59067',
    "value" = CASE
      WHEN t."field" = 'name' AND t."locale" = 'tr' AND t."value" = 'Model' THEN 'Seri'
      WHEN t."field" = 'name' AND t."locale" = 'bg' AND t."value" = 'Модел' THEN 'Серия'
      WHEN t."field" = 'name' AND t."locale" = 'en' AND t."value" = 'Model' THEN 'Series'
      ELSE t."value"
    END
WHERE t."entity" = 'ATTRIBUTE' AND t."entityId" = '7de2e436-a8bd-589b-8b1f-f6e83e3181de'
  AND EXISTS (SELECT 1 FROM "AttributeDefinition" d WHERE d."id" = '5e504ff6-c72c-59c4-a919-f0d41ef59067');

-- "3 Series" etiketleri artık dile göre; tohum eksik etiketi yazar. Panelde değiştirilene dokunulmaz.
DELETE FROM "Translation" t
USING "AttributeOption" o
WHERE t."entity" = 'OPTION' AND t."entityId" = o."id"
  AND o."attributeId" = '5e504ff6-c72c-59c4-a919-f0d41ef59067'
  AND o."value" IN ('bmw-3-series', 'bmw-5-series') AND t."value" ~ '^[35] Series$';

-- Yeni alanlara formda yer açılır: marka, seri, model, vites, kasa, güç, hacim, donanım, parçalar.
UPDATE "AttributeDefinition"
SET "sortOrder" = "sortOrder" + CASE WHEN "key" IN ('gear', 'body') THEN 1 ELSE 3 END
WHERE "categoryId" = '5b962ad8-9ecc-5aa1-87a4-fb90ec4b6b6d' AND "sortOrder" > 101
  AND EXISTS (SELECT 1 FROM "AttributeDefinition" d WHERE d."id" = '5e504ff6-c72c-59c4-a919-f0d41ef59067');

-- Eski seçenekler genişleyen listede alfabedeki yerini alır.
UPDATE "AttributeOption" o SET "sortOrder" = v."position"
FROM (VALUES
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'renault-clio', 2377),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'renault-megane', 2397),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'renault-captur', 2375),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'fiat-egea', 948),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'fiat-doblo', 945),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'fiat-punto', 960),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'volkswagen-golf', 2865),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'volkswagen-passat', 2887),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'volkswagen-polo', 2892),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'toyota-corolla', 2747),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'toyota-yaris', 2789),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'toyota-c-hr', 2741),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'ford-focus', 1016),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'ford-fiesta', 1013),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'ford-kuga', 1026),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'dacia-duster', 642),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'dacia-sandero', 650),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'dacia-logan', 646),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'bmw-3-series', 285),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'bmw-5-series', 287),
  ('5e504ff6-c72c-59c4-a919-f0d41ef59067', 'bmw-x3', 319),
  ('91083eab-1a54-5a0f-b78c-e3f7dbcd280a', 'renault', 128),
  ('91083eab-1a54-5a0f-b78c-e3f7dbcd280a', 'fiat', 52),
  ('91083eab-1a54-5a0f-b78c-e3f7dbcd280a', 'volkswagen', 157),
  ('91083eab-1a54-5a0f-b78c-e3f7dbcd280a', 'toyota', 151),
  ('91083eab-1a54-5a0f-b78c-e3f7dbcd280a', 'ford', 54),
  ('91083eab-1a54-5a0f-b78c-e3f7dbcd280a', 'dacia', 33),
  ('91083eab-1a54-5a0f-b78c-e3f7dbcd280a', 'bmw', 20),
  ('daf9c07d-43d2-5f2a-b7c7-00617bb44b17', 'honda', 20),
  ('daf9c07d-43d2-5f2a-b7c7-00617bb44b17', 'yamaha', 58),
  ('daf9c07d-43d2-5f2a-b7c7-00617bb44b17', 'kawasaki', 26),
  ('daf9c07d-43d2-5f2a-b7c7-00617bb44b17', 'bmw', 5),
  ('daf9c07d-43d2-5f2a-b7c7-00617bb44b17', 'ktm', 28),
  ('daf9c07d-43d2-5f2a-b7c7-00617bb44b17', 'suzuki', 48)
) AS v("attributeId", "value", "position")
WHERE o."attributeId" = v."attributeId"::uuid AND o."value" = v."value";

-- Yeni kategoriler referans sırasına girer (otomobil, arazi, elektrikli, motosiklet, minivan, ticari…).
UPDATE "Category" SET "sortOrder" = 3
WHERE "id" = '2c0a228f-e881-585c-af83-b1142c22aad5' AND "sortOrder" = 1;
UPDATE "Category" SET "sortOrder" = 5
WHERE "id" = '933f697d-ea8b-568d-8e92-3d03b293afcc' AND "sortOrder" = 2;

-- İlan değerleri; arama belgesi "Listing" tetikleyicisiyle yenilenir.
UPDATE "Listing" l
SET "attributes" = (l."attributes" - 'model') || jsonb_build_object('series', l."attributes"->'model')
FROM "Category" c
WHERE c."id" = l."categoryId" AND c."path" LIKE '%/5b962ad8-9ecc-5aa1-87a4-fb90ec4b6b6d/%'
  AND l."attributes" ? 'model' AND NOT l."attributes" ? 'series';

UPDATE "SavedSearch" s
SET "filters" = jsonb_set(
  s."filters",
  '{attributes}',
  ((s."filters"->'attributes') - 'model')
    || jsonb_build_object('series', s."filters"->'attributes'->'model')
)
FROM "Category" c
WHERE c."id" = s."categoryId" AND c."path" LIKE '%/5b962ad8-9ecc-5aa1-87a4-fb90ec4b6b6d/%'
  AND (s."filters"->'attributes') ? 'model' AND NOT (s."filters"->'attributes') ? 'series';

COMMIT;

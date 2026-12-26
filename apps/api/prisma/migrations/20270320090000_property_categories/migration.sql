-- Giydirme b4 (ADR-0105): arsa ve iş yeri satılık ve kiralığa ayrılır.
-- Bugünkü ilanlar "Satılık" altına taşınır; boş veritabanında hiçbir satır etkilenmez.
-- Adları ve adres parçalarını tohum yazar (CatalogSeeder).
BEGIN;

-- Kimlikler tohumdaki sabit kimliklerdir (stable-id.ts).
INSERT INTO "Category" ("id", "key", "parentId", "path", "depth", "listingType", "sortOrder", "updatedAt")
SELECT v."id"::uuid, v."key", p."id", p."path" || v."id" || '/', p."depth" + 1, p."listingType", 0, now()
FROM (VALUES
  ('7888c702-b19d-578c-b0c6-36e199abc9ec', 'realEstate.land.sale', 'realEstate.land'),
  ('89a01961-932c-55d7-a15e-a04e4af05123', 'realEstate.commercial.sale', 'realEstate.commercial')
) AS v("id", "key", "parent")
JOIN "Category" p ON p."key" = v."parent"
ON CONFLICT DO NOTHING;

-- Arama belgesi "Listing" tetikleyicisiyle yenilenir.
UPDATE "Listing" l
SET "categoryId" = c."id"
FROM "Category" p
JOIN "Category" c ON c."key" = p."key" || '.sale'
WHERE p."key" IN ('realEstate.land', 'realEstate.commercial') AND l."categoryId" = p."id";

-- İş yeri arsanın önüne geçer; panelde sırası değiştirilmiş olana dokunulmaz.
UPDATE "Category"
SET "sortOrder" = CASE "key" WHEN 'realEstate.commercial' THEN 1 ELSE 2 END
WHERE "key" IN ('realEstate.land', 'realEstate.commercial')
  AND EXISTS (SELECT 1 FROM "Category" WHERE "key" = 'realEstate.land' AND "sortOrder" = 1)
  AND EXISTS (SELECT 1 FROM "Category" WHERE "key" = 'realEstate.commercial' AND "sortOrder" = 2);

-- Konut formunda emlak tipi başa, kat sayısı kattan sonraya girer.
UPDATE "AttributeDefinition" a
SET "sortOrder" = a."sortOrder" + CASE WHEN a."key" IN ('rooms', 'buildingAge', 'floor') THEN 1 ELSE 2 END
FROM "Category" c
WHERE c."id" = a."categoryId" AND c."key" = 'realEstate.housing'
  AND NOT EXISTS (
    SELECT 1 FROM "AttributeDefinition" d WHERE d."categoryId" = c."id" AND d."key" = 'propertyType'
  );

COMMIT;

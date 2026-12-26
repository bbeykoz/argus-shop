-- Giydirme e1 (ADR-0106): oyunlar ve platformlar `digital` kökünde tek liste; afiş alanları.

-- Yarıda kalırsa hiçbiri uygulanmaz: alan adı ile ilan değerleri birlikte değişmelidir.
BEGIN;

ALTER TABLE "Category" ADD COLUMN "imageKey" VARCHAR(200);
ALTER TABLE "AttributeOption" ADD COLUMN "imageKey" VARCHAR(200),
  ADD COLUMN "addedAt" TIMESTAMP(3);

-- VERİ: her türün kendi `game` / `platform` alanı kökteki tek alana taşınır. Kimlikler tohumdaki
-- sabit kimliklerdir (`stable-id.ts`); boş veritabanında hiçbir satır etkilenmez.
INSERT INTO "AttributeDefinition"
  ("id", "categoryId", "key", "type", "required", "filterable", "sortOrder", "updatedAt")
SELECT '20e3594c-8be0-5e3e-9e7c-f3a1299cc21e', c."id", 'game', 'SELECT', true, true, 1, now()
FROM "Category" c
WHERE c."key" = 'digital' AND c."id" = '5320c190-52a6-56dd-9001-b628d83e4912'
ON CONFLICT DO NOTHING;

-- Her değerin tek seçeneği kalır: arşivlenmemiş olan, sonra e-pin listesindeki önce gelir.
UPDATE "AttributeOption" o
SET "attributeId" = '20e3594c-8be0-5e3e-9e7c-f3a1299cc21e'
FROM (
  SELECT DISTINCT ON (x."value") x."id"
  FROM "AttributeOption" x
  JOIN "AttributeDefinition" d ON d."id" = x."attributeId"
  JOIN "Category" c ON c."id" = d."categoryId"
  WHERE c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%/'
    AND d."key" IN ('game', 'platform') AND d."type" = 'SELECT'
  ORDER BY x."value", (x."archivedAt" IS NOT NULL), (c."key" <> 'digital.epin'), c."key", x."id"
) pick
WHERE o."id" = pick."id";

-- Panelden eklenen bağımlı alanlar silinecek seçeneğe ya da eski alan adına bakmasın.
UPDATE "AttributeOption" child
SET "parentOptionId" = kept."id"
FROM "AttributeOption" o
JOIN "AttributeDefinition" d ON d."id" = o."attributeId"
JOIN "Category" c ON c."id" = d."categoryId"
JOIN "AttributeOption" kept
  ON kept."attributeId" = '20e3594c-8be0-5e3e-9e7c-f3a1299cc21e' AND kept."value" = o."value"
WHERE child."parentOptionId" = o."id"
  AND c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%/'
  AND d."key" IN ('game', 'platform') AND d."type" = 'SELECT'
  AND d."id" <> '20e3594c-8be0-5e3e-9e7c-f3a1299cc21e';

UPDATE "AttributeDefinition" d
SET "dependsOn" = 'game'
FROM "Category" c
WHERE c."id" = d."categoryId" AND c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%'
  AND d."dependsOn" = 'platform';

-- Kalan yinelenen seçenekler ve eski alanlar, çevirileriyle birlikte.
DELETE FROM "Translation" t
USING "AttributeOption" o, "AttributeDefinition" d, "Category" c
WHERE t."entity" = 'OPTION' AND t."entityId" = o."id" AND o."attributeId" = d."id"
  AND c."id" = d."categoryId" AND c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%/'
  AND d."key" IN ('game', 'platform') AND d."type" = 'SELECT';

DELETE FROM "Translation" t
USING "AttributeDefinition" d, "Category" c
WHERE t."entity" = 'ATTRIBUTE' AND t."entityId" = d."id"
  AND c."id" = d."categoryId" AND c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%/'
  AND d."key" IN ('game', 'platform') AND d."type" = 'SELECT';

DELETE FROM "AttributeDefinition" d
USING "Category" c
WHERE c."id" = d."categoryId" AND c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%/'
  AND d."key" IN ('game', 'platform') AND d."type" = 'SELECT';

-- Türler yeni sıraya girer; panelde sırası değiştirilmiş olana dokunulmaz.
UPDATE "Category" c
SET "sortOrder" = v."next"
FROM (VALUES
  ('digital.gameCurrency', 1, 5),
  ('digital.gameAccount', 2, 2),
  ('digital.boosting', 3, 9),
  ('digital.items', 4, 4),
  ('digital.giftCards', 5, 7),
  ('digital.subscriptions', 6, 8)
) AS v("key", "previous", "next")
WHERE c."key" = v."key" AND c."sortOrder" = v."previous";

-- İlan değerleri; arama belgesi "Listing" tetikleyicisiyle yenilenir.
UPDATE "Listing" l
SET "attributes" = (l."attributes" - 'platform')
  || jsonb_build_object('game', l."attributes"->'platform')
FROM "Category" c
WHERE c."id" = l."categoryId" AND c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%'
  AND l."attributes" ? 'platform' AND NOT l."attributes" ? 'game';

UPDATE "SavedSearch" s
SET "filters" = jsonb_set(
  s."filters",
  '{attributes}',
  ((s."filters"->'attributes') - 'platform')
    || jsonb_build_object('game', s."filters"->'attributes'->'platform')
)
FROM "Category" c
WHERE c."id" = s."categoryId" AND c."path" LIKE '/5320c190-52a6-56dd-9001-b628d83e4912/%'
  AND (s."filters"->'attributes') ? 'platform' AND NOT (s."filters"->'attributes') ? 'game';

COMMIT;

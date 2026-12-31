-- İlan numarası (ADR-0140): önceki numara kimliğin ilk sekiz hanesiydi; aynı dakikada açılan
-- ilanlarda aynı çıkıyordu. Sekiz haneli başlar, var olan ilanlar açılış sırasıyla numaralanır.
CREATE SEQUENCE "Listing_number_seq" AS INTEGER START WITH 10000001;
ALTER TABLE "Listing" ADD COLUMN "number" INTEGER;
UPDATE "Listing" l SET "number" = n."number"
FROM (
  SELECT "id", (10000000 + row_number() OVER (ORDER BY "createdAt", "id"))::int AS "number"
  FROM "Listing"
) n
WHERE n."id" = l."id";
SELECT setval('"Listing_number_seq"', (SELECT COALESCE(max("number"), 10000000) + 1 FROM "Listing"), false);
ALTER TABLE "Listing" ALTER COLUMN "number" SET DEFAULT nextval('"Listing_number_seq"'),
  ALTER COLUMN "number" SET NOT NULL;
ALTER SEQUENCE "Listing_number_seq" OWNED BY "Listing"."number";
CREATE UNIQUE INDEX "Listing_number_key" ON "Listing"("number");

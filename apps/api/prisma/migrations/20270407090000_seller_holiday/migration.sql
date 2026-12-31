-- Satıcının tatil modu (ADR-0136): dönüş anı ve tatilin başlangıcı.
ALTER TABLE "User" ADD COLUMN "awayUntil" TIMESTAMP(3), ADD COLUMN "awaySince" TIMESTAMP(3);

-- Süresi dolan tatiller (bakım işi) ve satın almadaki denetim.
CREATE INDEX "User_awayUntil_idx" ON "User"("awayUntil") WHERE "awayUntil" IS NOT NULL;

-- Tatildeki satıcının ilanları arama dizininden çıkar, dönünce geri gelir.
DROP TRIGGER "User_search_outbox" ON "User";
CREATE TRIGGER "User_search_outbox"
AFTER UPDATE OF "status", "type", "awayUntil" ON "User"
FOR EACH ROW
WHEN (
  OLD."status" IS DISTINCT FROM NEW."status"
  OR OLD."type" IS DISTINCT FROM NEW."type"
  OR OLD."awayUntil" IS DISTINCT FROM NEW."awayUntil"
)
EXECUTE FUNCTION search_outbox_seller();

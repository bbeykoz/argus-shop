-- Giydirme a (ADR-0094): arama dokümanındaki favori sayısı (popüler sıralaması) favori eklenip
-- çıkarıldıkça güncellenir. İlan silinince favoriler de silinir; indeksleyici kaynak bulamazsa
-- dokümanı siler.
CREATE FUNCTION search_outbox_favorite() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "SearchOutbox" ("kind", "entityId")
  VALUES ('LISTING', COALESCE(NEW."listingId", OLD."listingId"));
  RETURN NULL;
END;
$$;

CREATE TRIGGER "Favorite_search_outbox"
AFTER INSERT OR DELETE ON "Favorite"
FOR EACH ROW EXECUTE FUNCTION search_outbox_favorite();

-- Giydirme d3 (ADR-0101): arama dokümanındaki satış adedi ("Çok Satanlar") sipariş durumu
-- değiştikçe güncellenir. İlan yayında değilse indeksleyici dokümanı zaten siler.
CREATE FUNCTION search_outbox_order() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO "SearchOutbox" ("kind", "entityId") VALUES ('LISTING', NEW."listingId");
  RETURN NULL;
END;
$$;

CREATE TRIGGER "Order_search_outbox_insert"
AFTER INSERT ON "Order"
FOR EACH ROW WHEN (NEW."status" <> 'PENDING_PAYMENT')
EXECUTE FUNCTION search_outbox_order();

CREATE TRIGGER "Order_search_outbox_update"
AFTER UPDATE OF "status" ON "Order"
FOR EACH ROW WHEN (OLD."status" IS DISTINCT FROM NEW."status")
EXECUTE FUNCTION search_outbox_order();

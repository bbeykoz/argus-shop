-- Satıcı ve kategori kayıtları açılırken "bekleyen kaydı olan ilan" denetimi (giydirme b2):
-- yalnızca işlenmemiş ilan kayıtlarını kapsayan kısmi dizin.
CREATE INDEX "SearchOutbox_pending_listing_idx" ON "SearchOutbox" ("entityId")
WHERE "processedAt" IS NULL AND "kind" = 'LISTING';

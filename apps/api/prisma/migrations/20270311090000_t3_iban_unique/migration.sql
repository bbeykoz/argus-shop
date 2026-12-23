-- Teknik borç T3-1 (ADR-0088): silinmemiş banka hesapları arasında aynı IBAN bir kez bulunur.
-- Uygulamadaki ön denetim kullanıcıya doğru mesajı verir; eşzamanlı iki ekleme yarışını
-- veritabanı keser. Prisma kısmi dizini modelleyemez, bu yüzden yalnızca migration'da.
CREATE UNIQUE INDEX "BankAccount_ibanHash_active_key" ON "BankAccount"("ibanHash") WHERE "deletedAt" IS NULL;

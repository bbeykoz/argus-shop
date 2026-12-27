-- Rakip 3c (ADR-0124): fotoğrafın görsel özeti (384 bayt). NULL: henüz hesaplanmadı;
-- boş değer: fotoğraf okunamadı, yeniden denenmez. Güncelleme ilanı arama sırasına ekler
-- (`ListingPhoto_search_outbox`).
ALTER TABLE "ListingPhoto" ADD COLUMN "embedding" BYTEA;

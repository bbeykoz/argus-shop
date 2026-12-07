# ADR-0005: Market başına ayrı veritabanı

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 1

## Bağlam

CLAUDE.md 6.5: "TR ve BG kullanıcı verileri ayrı tutulsun; Türkiye↔AB veri aktarımı için KVKK
yurt dışı aktarım kuralları ve GDPR aktarım şartları hukukçuyla netleştirilsin." Proje sahibi,
tek veritabanı + `market` sütunu yerine baştan iki ayrı veritabanını seçti (07.12.2026).

## Karar

- **Her marketin kendi PostgreSQL veritabanı var:** `DATABASE_URL_TR`, `DATABASE_URL_BG`. Şema
  aynı (tek Prisma şeması), migration'lar iki veritabanına da uygulanır
  (`pnpm --filter @argus/api db:deploy`). Yerelde tek Postgres sunucusunda iki veritabanı
  (`argus_tr`, `argus_bg`); üretimde ayrı sunucular. BG veritabanı AB bölgesinde olacak.
- **`DatabaseRouter`:** API her market için ayrı bir Prisma istemcisi tutar; `db(market)` doğru
  istemciyi verir. Bir sorgu asla iki veritabanını tek işlemde (transaction) birleştirmez.
- **Kimlikler marketi taşır:** veritabanında UUIDv7, dışarıda `tr_<uuid>` / `bg_<uuid>`
  (`@argus/types` → `encodeId` / `decodeId`). Bir kimlik hangi veritabanına gideceğini kendisi
  söyler. JWT `mkt` alanı ve yenileme tokenının öneki (`tr.` / `bg.`) de marketi taşır.
- **Kullanıcının marketi kayıtta belirlenir** (kayıt olunan alan adı veya formdaki ülke seçimi) ve
  verisi o veritabanında yaşar. Market değiştirmek veri taşımak demektir; Faz 1'de desteklenmez.
  Kullanıcı diğer marketin sitesinde de giriş yapabilir: giriş, e-postanın hangi veritabanında
  olduğunu bulur (önce isteğin marketi, sonra diğeri).
- **E-posta ve telefon tüm marketlerde benzersiz:** kayıtta iki veritabanında da HMAC özetiyle
  aranır. Özetler market başına ayrı anahtarla hesaplandığı için her veritabanı kendi anahtarıyla
  sorgulanır.
- **Şifreleme anahtarları market başına ayrı:** `PII_ENC_KEY_TR/BG`, `PII_HMAC_KEY_TR/BG`. BG
  anahtarları ileride AB'deki bir KMS'e taşınabilir.
- **Redis ortak** (yalnızca kısa ömürlü limit sayaçları, kişisel veri olarak en fazla IP ve
  özetler). Üretimde bölge başına ayrılması Faz 9'da değerlendirilecek.

## Sonuçlar

- Veri yerleşimi ve aktarım kuralları için hukuki esneklik baştan var.
- Marketler arası işlemler (Faz 4'te TR ↔ BG mesajlaşma, ileride sınır ötesi satış) iki
  veritabanına yayılır; tutarlılık için uygulama düzeyinde desen (outbox / olay) gerekir. Faz 4
  planında ayrıca ele alınacak.
- Admin raporları (Faz 8) iki veritabanını ayrı sorgulayıp birleştirir.
- Testler ve CI iki veritabanıyla çalışır.

## Değerlendirilen seçenekler

- **Tek veritabanı + `market` sütunu:** geliştirme daha hızlı, ancak veri yerleşimi gerekirse
  sonradan bölmek pahalı.
- **Tek sunucuda iki şema (schema):** yerelde ucuz ama üretimde aynı sunucu = aynı bölge; asıl
  amaca hizmet etmez.

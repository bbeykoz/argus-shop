# ADR-0012: İlan modeli, durum makinesi ve adres birimleri

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 2b

## Bağlam

İlan, platformun merkezindeki kayıttır. Taslak olarak başlar, incelemeden geçer, yayında kalır,
süresi dolar, yenilenir ya da satılır. Bu akış iki markette aynı çalışmalı, ama süre, fiyat
sınırı ve inceleme biçimi ayarla değişebilmelidir. İlanın konumu da her iki ülkenin idari
yapısına uymalıdır: Türkiye'de il / ilçe, Bulgaristan'da област / община / населено място.

Proje sahibinin kararları (07.12.2026):

- Kayıtlı her kullanıcı ilan verebilir. Yayın için doğrulanmış telefon (KYC 1) yeterlidir.
  Personel rolleri yalnızca katalog yönetimi içindir.
- Adres verisi şimdi il/ilçe ve BG yerleşim yeri düzeyinde yüklenir. Mahalle / квартал, lisanslı
  veri gelene kadar serbest metindir.
- İnceleme biçimi bir ayardır: yerelde otomatik, üretimde elle.

## Karar

### Veri modeli

- **`Listing`:**
  - satıcı, kategori ve durum
  - başlık (en fazla 100) ve açıklama (en fazla 5000)
  - yazıldığı dil (`originalLocale`)
  - alan değerleri (`attributes`, JSONB)
  - fiyat (`priceMinor` BigInt + `currency`, para birimi marketten gelir)
  - pazarlık ve takas işaretleri
  - teslim yolları (`PICKUP`, `SHIPPING`, `DIGITAL`) ve Güvenli Öde isteği
  - konum (`placeId` + serbest metin `neighborhood`)
  - yayın, bitiş ve satış tarihleri; yenileme sayısı; red gerekçesi
- **`ListingPriceChange`:** yayına çıkmış ilanın her fiyat değişikliği (eski ve yeni tutar).
- **`ListingEvent`:** her durum geçişi (önceki durum, yeni durum, yapan kişi, gerekçe). Ödeme ve
  uyuşmazlık fazlarında kanıt olarak kullanılır.

### Durum makinesi

| İşlem       | Başlangıç durumu                                          | Sonuç                                  | Kim       |
| ----------- | --------------------------------------------------------- | -------------------------------------- | --------- |
| yayınla     | DRAFT, REJECTED, EXPIRED                                  | elle: PENDING_REVIEW; otomatik: ACTIVE | satıcı    |
| onayla      | PENDING_REVIEW                                            | ACTIVE                                 | moderatör |
| reddet      | PENDING_REVIEW, ACTIVE                                    | REJECTED (gerekçe zorunlu)             | moderatör |
| pasife al   | ACTIVE                                                    | PASSIVE                                | satıcı    |
| yayına al   | PASSIVE (süresi geçmemişse)                               | ACTIVE                                 | satıcı    |
| satıldı     | ACTIVE, PASSIVE                                           | SOLD                                   | satıcı    |
| yenile      | ACTIVE (bitişe 7 gün kala), EXPIRED (en geç 30 gün sonra) | ACTIVE, süre baştan                    | satıcı    |
| süre dolumu | ACTIVE, PASSIVE                                           | EXPIRED                                | sistem    |
| sil         | DRAFT                                                     | kayıt silinir                          | satıcı    |

- Geçişler koşullu güncellemeyle yapılır (`WHERE id = … AND status = …`). Aynı anda gelen iki
  işlemden yalnızca biri uygulanır; diğeri `409 invalidTransition` alır. Düzenleme ayrıca
  `updatedAt` ile iyimser kilit kullanır.
- Yayınlama, yenileme ve yeniden yayına alma KYC 1 ister. Taslak oluşturmak için giriş yeter.
- Satılmış ve süresi dolmuş ilan düzenlenmez. Yalnızca taslak silinir. Diğer kayıtlar moderasyon
  ve uyuşmazlık kanıtı olarak kalır.

### Doğrulama

- Taslakta yalnızca gönderilen alanlar doğrulanır. Zorunlu alan eksik olabilir.
- İncelemede, yayında ve pasif durumda kayıt bütün olarak doğrulanır. Eksiklerin hepsi tek
  yanıtta döner. Kurallar:
  - kategori yaprak olmalı
  - başlık en az 10, açıklama en az 20 karakter
  - kategori şemasındaki zorunlu alanlar dolu (ADR-0011)
  - teslim yolu ilan tipine uygun:
    - dijital ürün yalnızca dijital teslim alır
    - fiziksel ürün en az bir teslim yolu ister
    - diğer tipler dijital teslim alamaz
  - Güvenli Öde yalnızca fiziksel ürün, araç ve dijital üründe açılabilir
  - fiyat zorunlu (iş ilanı hariç) ve market üst sınırının altında
  - konum en az ilçe / община düzeyinde (dijital ürün hariç)
- Metin normalleştirilir: Unicode NFC, kontrol karakterleri ve görünmez yön işaretleri silinir
  (sahte metin yönü saldırısı), boşluklar sadeleşir.
- Kategori değişip yeni değer gelmezse eski kategorinin değerleri taşınmaz.

### İnceleme biçimi

> 2d'de değişti: inceleme modu market ayarı oldu (`listing.reviewMode`, iki markette `auto`) ve
> otomatik moderasyon eklendi. Güncel kural ADR-0014'tedir. Aşağıdaki metin 2b kararıdır.

`LISTING_REVIEW_MODE`:

- `manual` (varsayılan, üretim): yayın ve yayındaki ilanın içerik değişikliği (kategori, başlık,
  açıklama, alanlar, konum, mahalle) incelemeye düşer. Fiyat, pazarlık, takas, teslim ve Güvenli
  Öde değişikliği ilanı yayında bırakır.
- `auto`: geliştirme ortamı için. Üretimde yalnızca `ALLOW_DEV_PROVIDERS=true` ile açılır.

### Süre ve fiyat geçmişi

- Süre, yenileme penceresi, süresi dolmuş ilanın yenilenebileceği gün sayısı, fiyat düşüşü rozet
  süresi, en fazla taslak sayısı ve fiyat üst sınırı market ayarındadır
  (`markets.config.ts → listing`). İki markette şimdilik 30 / 7 / 30 / 14 gün ve 20 taslak.
- Süre onaydan (otomatik modda yayından) başlar. Düzenleme sonrası onayda, süre geçmemişse
  mevcut bitiş korunur.
- Süre dolumu BullMQ zamanlanmış işiyle yapılır (`LISTING_SWEEP_INTERVAL_MINUTES`, varsayılan
  15 dk). İş yalnızca `JOBS_WORKER_ENABLED=true` olan süreçte çalışır.
- Son fiyat değişikliği bir düşüşse ve rozet süresi içindeyse ilan sayfası önceki fiyatı da
  gösterir.

### Adres birimleri (`Place`)

- Kimlik addan türetilir (`stableId('place:<MARKET>:<kod>')`). Tohum her ortamda aynı kimlikleri
  üretir.
- Kodlar:
  - TR il: plaka (`34`)
  - TR ilçe: plaka + ad (`34-kadikoy`)
  - BG област: NSI kodu (`SOF`)
  - BG община: NSI kodu (`SOF46`)
  - BG yerleşim yeri: EKATTE kodu (`68134`)
- Ad iki yazımla saklanır: yerel ad (`name`) ve Latin yazım (`nameLatin`). Bulgarca arayüzde
  Kiril, diğer dillerde Latin yazım gösterilir. Bulgarca Latin yazım resmî transliterasyonla
  üretilir (`@argus/i18n` `transliterateBg`).
- Veri paketle gelir: `apps/api/prisma/data/places-{tr,bg}.csv`. Komut `node dist/cli.js
seed-places` (ya da katalogla birlikte `seed`) yalnızca eksikleri ekler. Compose'da `api-seed`
  servisi bunu her açılışta çalıştırır.
- Veri betikle yeniden üretilir: `node scripts/places/build-places.mjs [--cache klasör]`.
- Kaynaklar ve lisanslar:

  | Veri                              | Kaynak                                        | Lisans          |
  | --------------------------------- | --------------------------------------------- | --------------- |
  | TR il adları, ilçeler, koordinat  | Wikidata                                      | CC0             |
  | TR plaka kodları ve ilçe sayıları | Resmî liste (betikte sabit, 81 il / 973 ilçe) | Kamu bilgisi    |
  | BG област ve община               | NSI (Национален статистически институт)       | Resmî açık veri |
  | BG yerleşim yerleri ve koordinat  | Wikidata (EKATTE kodlu kayıtlar)              | CC0             |

  GPL veya kaynağı belirsiz hazır veri setleri kullanılmadı.

- Wikidata'daki hatalara karşı betik kendini denetler:
  - il sayısı 81, farklı plaka sayısı 81
  - her ilin ilçe sayısı resmî sayıyla aynı, toplam 973
  - ad temizleme kuralları ve istisnalar betikte tek yerde

  Wikidata'da Konya ve Uşak'ın plaka değeri yanlış girilmişti. Bu yüzden plaka kodu Wikidata'dan
  değil, betikteki resmî listeden alınır.

### Konum gizliliği (KVKK / GDPR)

Tam adres tutulmaz. İlan sayfası birimin yaklaşık merkezini verir (`approximate`). Birimin
koordinatı yoksa üst birimin merkezi kullanılır. Mahalle satıcının yazdığı serbest metindir.

### Kişisel veri

- Hesap anonimleştirilirken satıcının bütün ilanları silinir. İlan metni kişisel veri içerebilir.
  Fiyat geçmişi ve durum kayıtları ilanla birlikte silinir.
- Veri indirme dosyası ilanları da içerir.
- Satıcısı silinmeyi bekleyen veya askıdaki ilanlar herkese açık görünümde 404 döner.

## Sonuçlar

- İlan akışı tek serviste ve tek durum tablosunda. Ödeme fazı (Faz 5) `ACTIVE` ilanı sipariş
  başlangıcı olarak kullanacak; `SOLD` geçişi o zaman siparişten de tetiklenecek.
- Market ayarı değişince kod değişmez.
- BG yerleşim sayısı (5293) NSI'nin yayımladığı sayıdan (5256) biraz fazla. Wikidata'da kaldırılmış
  bazı köyler hâlâ etkin görünüyor. NSI'nin tam EKATTE dosyası alınınca yeniden karşılaştırılacak.
- TR mahalle verisi için lisanslı kaynak gerekir (ör. UAVT, sözleşmeyle). O zamana kadar mahalle
  serbest metin.

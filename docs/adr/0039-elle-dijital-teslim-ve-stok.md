# ADR-0039: Elle dijital teslim ve stok

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 6c

## Bağlam

Oyun parası ve item/skin gibi ürünleri satıcı oyun içinde kendisi teslim eder. Teslim için
alıcının karakter adını ve sunucusunu bilmesi gerekir. Bu ürünlerde kod deposu yoktur, stoku
satıcı belirler. FAZLAR.md'ye göre satıcı belirli sürede teslim eder ve teslim kanıtı yükler.
Alıcı 24 saat içinde onaylar veya sorun bildirir. Teslim süresi aşılırsa otomatik iade olur.

Proje sahibinin kararları (09.12.2026):

- Alıcının teslim bilgisi siparişte zorunlu bir metindir.
- Satıcının teslim notu zorunludur. Ekran görüntüsü isteğe bağlıdır. Video Faz 7'de gelir.
- Satıcı ilanda stok adedi girer. Siparişte adet 1–10'dur ve stok sipariş açılınca düşer. İade
  veya iptal edilen siparişin adedi stoka geri döner. Stok bitince ilan satıldı olur. İlan aynı
  anda birden çok sipariş alabilir.
- Teslim süresi 1 saattir. Süre aşılırsa alıcı iptal edebilir. 24 saatte otomatik iade yapılır.
  Teslimden sonra onay süresi 24 saattir (ADR-0037 kararları).

## Karar

### Stok

- Yeni alan: `Listing.stock` (boş bırakılabilir). Veritabanında eksi olamaz.
- Satıcı stoku `PUT /v1/me/listings/:id/stock` ile girer.
  - Yalnızca ilan sahibi ve yalnızca elle teslimli dijital ilan için geçerlidir.
  - En çok değer market ayarı `digital.maxStock` (100.000).
- Stoku bitip satıldı olan ilan, yeni stok girilince yeniden yayına girer. Kodlu ilanla aynı
  yardımcı kullanılır (`reopenListing`).
- Stok girilmemiş ilan satın alınamaz; sipariş "stok yok" hatası alır.
- Stok, sipariş açılırken koşullu güncellemeyle düşer:
  `updateMany(stock >= adet, ilan yayında)`. Eşzamanlı siparişlerde sayaç eksiye düşmez.
- Stok kancası (`Rule.stock`) teslim türüne göre çalışır:
  - Anında teslimde kodlar (ADR-0038).
  - Elle teslimde sayaç kullanılır. `release` adedi geri ekler. `sell` sırasında sayaç sıfırsa
    ve ilanda ödeme veya teslim bekleyen başka sipariş yoksa ilan satıldı olur. Bekleyen bir
    sipariş iptal edilirse stok geri gelir; bu yüzden ilan o sırada yayında kalır.

### Sipariş ve teslim

- `buyerNote` alanı elle teslimde zorunludur (2–500 karakter).
  - `PiiCrypto` ile şifrelenip `Order.buyerNoteEnc` alanında saklanır.
  - Yalnızca alıcı ve ödemeden sonra satıcı görür.
- Yeni olay `manualDelivered`: `PAID` durumundan `DELIVERED` durumuna geçer.
  - Yalnızca satıcı uygular, yalnızca elle teslimli siparişte.
  - Süre geçse de teslim edilebilir; alıcı iptal edene veya otomatik iade olana kadar.
  - Alıcıya `orderDelivered` bildirimi gider.
- Satıcının işlem listesine `deliver` eklendi.
  - Teslim notu ve kanıt bir gövde istediği için bu olay genel işlem uçlarından uygulanmaz.
  - Kodları göster (`codes`) işlemi yalnızca anında teslimde görünür.
- `TransitionContext.data`: geçişle aynı işlemde yazılan sipariş alanları. Teslim notu ve kanıt
  anahtarları durumla birlikte yazılır, yarım kayıt kalmaz.

### Teslim kanıtı

- Uçlar:
  - `POST /v1/orders/:id/delivery/proofs`: süreli, imzalı yükleme adresi. Türler JPEG, PNG ve
    WebP; en çok 10 MB.
  - `POST /v1/orders/:id/delivery`: gövde `{ note, proofKeys }`. Not 2–1000 karakter,
    kanıtlar 0–5 (market ayarı `digital.proofs`).
- Anahtar önek kuralı: `orders/<market>/<sipariş>/proofs/<uuid>`. Kova herkese kapalıdır.
  Başka siparişin öneki reddedilir. Nesne depolamada yoksa veya türü ya da boyutu uymuyorsa 422
  `digital.errors.proofMissing` döner.
- Görseller işlenmez, ilan fotoğrafı gibi herkese açık kopya üretilmez.
- `GET /v1/orders/:id/delivery` iki tarafa şunları döner: alıcının teslim bilgisi, satıcının
  notu, kanıt görsellerinin 10 dakikalık imzalı indirme adresleri. Yanıt `no-store`.
- Teslim notu da `PiiCrypto` ile şifrelenir (`deliveryNoteEnc`).

## Sonuçlar

- Elle teslimde süre aşımı, mevcut zamanlayıcılarla otomatik iadeyi tetikler:
  `cancelledByBuyer` 1 saat sonra, `autoRefunded` 24 saatte. Bu, Faz 6 kabul kriterlerinden
  biridir.
- Uyuşmazlıkta (Faz 7) satıcının notu ve görselleri kanıt olarak hazırdır.
- Web ekranları 6g'de gelir: stok alanı, teslim bilgisi, teslim formu, kanıt yükleme.

## Açık konular

- Bağlanmayan kanıt yüklemeleri (yüklenip teslimde kullanılmayan) için depolama yaşam döngüsü
  kuralı gerekir.
- Görsellerin içerik türü yalnızca yüklemedeki başlıktan denetleniyor. Dosya içeriğinden tür
  doğrulaması ve EXIF temizliği Faz 7'de, kanıt altyapısıyla birlikte yapılacak.
- Sipariş içindeki şifreli kişisel verilerin (adres, teslim bilgisi) saklama ve imha süresi
  KVKK politikasıyla belirlenecek.

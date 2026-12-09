# ADR-0037: Dijital kod deposu ve şifreleme

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 6a

## Bağlam

Faz 6 dijital ürün ticaretini getirir: e-pin, hediye kartı ve abonelik kodları anında, otomatik
teslim edilir. FAZLAR.md'ye göre satıcı kodları toplu (CSV) yükler, kodlar AES-256 ile şifreli
saklanır, stok kod sayısından hesaplanır ve aynı kod ikinci kez satılamaz.

Proje sahibinin Faz 6 kararları (09.12.2026):

- Bir siparişte 1–10 adet; kodlar adet kadar ayrılır, ilan stok bitene kadar yayında kalır.
- Teslim edilen kod alıcıya her zaman gösterilir; her gösterim zaman, IP ve cihazla loglanır.
- Satıcının elle teslimi 1 saat içinde. Süre aşılırsa alıcı iptal edebilir; 24 saat sonra otomatik
  iade olur. Teslimden sonra alıcının onay süresi 24 saattir.
- Oyun hesabı satışı açık:
  - Aracılık seçilebilir. Aracısız devirde komisyon %6, aracılı devirde %10'dur.
  - Aracılı devirde bir destek görevlisi atanır. Devir, alıcı, satıcı ve görevlinin bulunduğu
    sipariş sohbetinde yürür.
  - Destek görevlisi için yeni personel rolü `SUPPORT` eklenir.
  - Hukuki risk proje sahibindedir. Market bazında oyun yasak listesi tutulur.
- Komisyon oranları yönetim panelinden de değiştirilebilir. Oranlar market, kategori ve aracılık
  modu bazında tutulur.

## Karar

### Veri modeli

- `DigitalCode`: ilan, satıcı, şifreli kod, kör dizin (`codeHash`, benzersiz), ipucu (son 4
  karakter), durum (`AVAILABLE` → `RESERVED` → `SOLD`), sipariş, yükleme kimliği.
- İlana yabancı anahtar yok. İlan silinse de satılmış kod alıcının siparişinde kalır. Satılmamış
  kodlar iki durumda silinir: taslak ilan silinince ve hesap anonimleştirilince (`AVAILABLE`).
- `DigitalCodeUpload`: her yükleme için satır, eklenen, tekrar ve geçersiz sayıları (denetim).

### Şifreleme

- Yeni anahtar `DIGITAL_ENC_KEY_TR/BG`, kişisel veri anahtarından ayrıdır. Bir anahtarın
  sızması diğer veriyi açmaz. Ortam doğrulaması bütün anahtarların birbirinden farklı olmasını
  ister.
- `DigitalCrypto`:
  - Algoritma AES-256-GCM, her şifrelemede rastgele 96 bit IV.
  - Ek doğrulanmış veri (AAD) `market:bağlam`. Bağlam kodda `code:<ilan>`, hesap bilgisinde
    `account:<sipariş>` (6d). Bu yüzden şifreli kod başka ilana veya markete taşınıp açılamaz.
  - Biçim: `d1.<anahtar kimliği>.<iv>.<şifreli>.<etiket>`. Anahtar kimliği, anahtarın SHA-256
    özetinin ilk 8 karakteridir.
- **Anahtar döndürme:**
  - Yeni anahtar `DIGITAL_ENC_KEY_*` olur, eski anahtar `DIGITAL_ENC_KEY_PREVIOUS_*` olur.
  - Okumada iki anahtar da denenir, yazma yeni anahtarla yapılır.
  - `isStale` ile bulunan eski kayıtları yeniden şifreleme işi, gerektiğinde yazılacak.
- **Anahtar kaybı satılmış ve satılmamış bütün kodların kaybı demektir.** Bu yüzden anahtar
  secret manager'da yedekli tutulur. Yerel geliştirme anahtarları herkese açıktır ve yalnızca
  `.env.example` ile `compose.yaml` içindedir.

### Tekillik

- Kör dizin: `PiiCrypto.hash(market, 'digitalCode', kod)` (HMAC-SHA256), veritabanında
  benzersiz.
- Aynı kod markette ikinci kez yüklenemez; başka satıcının ilanına da yüklenemez. Yükleme
  `createMany(skipDuplicates)` ile yapılır; çakışan kod "tekrar" sayılır.
- Kodun büyük/küçük harfi korunur, çünkü bazı kodlar harf duyarlıdır. Yalnızca kenar
  boşlukları kırpılır.

### Yükleme

- Uç: `POST /v1/me/listings/:id/codes` (KYC 1, yalnızca ilan sahibi), gövde `{ text }`.
- Biçim: satır başına bir kod veya CSV'nin ilk sütunu (`,` `;` sekme, tırnaklı alan).
  - Atlananlar: BOM, boş satırlar, `#` ile başlayan yorumlar ve bilinen sütun adlarından oluşan
    başlık satırı.
  - Kod 4–100 karakter olmalı ve kontrol karakteri içermemeli.
- Sınır: bir yüklemede en çok 1000 satır (market ayarı `digital.maxCodesPerUpload`) ve 90.000
  karakter. Bu sınırla JSON gövdesi 100 KB'ı aşmaz; büyük listeler birkaç yüklemeye bölünür.
- Hangi ilana yüklenir:
  - Yalnızca anında teslimli dijital ilana (kategori `DIGITAL` ve `deliveryType = instant`).
  - İlan şu durumlardan birinde olmalı: taslak, incelemede, yayında, pasif veya rezerve.
- Liste (`GET`) yalnızca ipucu, durum ve tarihleri döner; düz metin asla dönmez. Stok özeti
  `available / reserved / sold` sayılarıdır.
- Silme (`DELETE /:codeId`) yalnızca satılmamış kodda yapılır. Satılmış veya ayrılmış kod
  silinemez.

## Sonuçlar

- Kodlar veritabanı sızıntısında okunamaz. Bir kod iki kez satılamaz, çünkü markette tek kayıt
  vardır.
- Alıcıya teslim, gösterim logu ve siparişte adet 6b'de gelir. Elle teslim 6c'de, hesap satışı
  6d'de.
- Faz 6 için yeni çeviri ad alanı `digital` eklendi.

## Açık konular

- Eski anahtarla yazılmış kayıtları yeniden şifreleme işi (anahtar döndürme sonrası).
- Kurumsal bayi API'si ile stok entegrasyonu Faz 8'de.

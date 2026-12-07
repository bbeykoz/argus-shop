# ADR-0013: İlan fotoğrafları: doğrudan yükleme, işleme ve sunum

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 2c

## Bağlam

İlan fotoğrafları platformun en büyük veri akışıdır. Telefonla çekilen fotoğraflar genellikle
GPS konumu, cihaz bilgisi ve bazen kişi adı içerir (EXIF). Bu bilgi satıcının ev adresini açık
edebilir. Dosyalar büyük olabilir ve API sunucusundan geçmemelidir. İlan sayfası hızlı açılmalı
(LCP < 2,5 sn) ve fotoğraflar CDN'den sunulabilmelidir. Fotoğraf hırsızlığı ve kopya ilan
dolandırıcılığın yaygın yoludur.

Proje sahibinin kararları (07.12.2026):

- HEIC sunucuda kabul edilmez. Web ve mobil istemci yüklemeden önce JPEG'e çevirir.
- Filigran sağ alt köşede yarı saydam "ARGUS" yazısıdır. Vitrin küçük resmi filigransızdır.
- Elle inceleme modunda yayındaki ilana yeni fotoğraf eklenirse ilan yeniden incelemeye düşer.
  Silme ve sıralama düşürmez.
- Yayın için en az fotoğraf: fiziksel ürün, araç ve emlakta 1; diğer tiplerde 0.

## Karar

### Akış

1. `POST /v1/me/listings/:id/photos/upload-url` `{ contentType, size }`: API türü (JPEG, PNG,
   WebP), boyutu (market ayarı, 15 MB) ve adet sınırını (20) denetler. Süreli (10 dk), imzalı
   bir PUT adresi verir. İmza türü ve boyutu kapsar. Anahtar ilana özeldir:
   `uploads/listings/<market>/<ilan>/<uuid>`.
2. Tarayıcı dosyayı doğrudan depoya yükler. Dosya API'den geçmez.
3. `POST /v1/me/listings/:id/photos` `{ key }`: API anahtarın bu ilana ait olduğunu, nesnenin
   var olduğunu, türünü ve boyutunu denetler. Fotoğraf `PROCESSING` olarak kaydedilir ve BullMQ
   kuyruğuna alınır. Aynı yükleme ikinci kez bağlanamaz. Kayıt sırasında ilan satırı kilitlenir;
   aynı anda gelen kayıtlar adet sınırını aşamaz.
4. İşçi (`PhotoProcessor`, sharp/libvips):
   - Biçim dosyanın kendi baytlarından okunur. Uzantıya ve tarayıcının beyanına güvenilmez.
     Yalnızca JPEG, PNG ve WebP kabul edilir.
   - Piksel sınırı 50 MP'dir (dekompresyon bombası). Önce yalnızca başlık okunur.
   - Yön EXIF'e göre düzeltilir. Çıktıya hiçbir meta veri yazılmaz (EXIF, GPS, XMP, ICC).
   - 320, 800 ve 1600 px (uzun kenar) WebP üretilir (kalite 80). Küçük görsel büyütülmez.
   - 800 ve 1600'e filigran eklenir. Filigran SVG çizgilerdir; yazı tipi gerekmez, çünkü sunucu
     imajında yazı tipi yoktur.
   - Kopya ilan tespiti için algısal özet (dHash, 64 bit) saklanır. Karşılaştırma 2d'de.
   - Orijinal silinir. Konum bilgisi taşıyan dosya hiçbir yerde kalmaz.
   - Görsel okunamazsa fotoğraf `FAILED` olur ve nedeni kaydedilir. Bu hata yeniden denenmez.
     Depo hatası 3 kez yeniden denenir, sonra `FAILED` (`processing_error`) olur.
5. Kuyruğa alınamamış veya 10 dakikadır işlenmeyen fotoğraflar ilan bakım taramasında yeniden
   kuyruğa alınır.

### Sunum

- Kova özeldir. Yalnızca `public/` öneki herkese okunur (kova politikası; yerelde `s3-init`
  kurar). Yükleme öneki ve diğer dosyalar (KYC belgeleri, veri dışa aktarma) özel kalır.
- İşlenmiş dosyalar `public/listings/<market>/<ilan>/<fotoğraf>-<boyut>.webp` adındadır ve
  `Cache-Control: public, max-age=31536000, immutable` taşır. Her fotoğrafın kendi anahtarı var;
  dosya değişmez.
- Adresler `MEDIA_PUBLIC_URL` ile üretilir. Üretimde bu CDN adresidir. Boşsa depo adresi
  kullanılır.
- İlan görünümü `photos: [{ id, thumb, medium, large, width, height }]` döner. Satıcı kendi
  görünümünde işlenmekte olan ve işlenemeyen fotoğrafları da durum ve nedenle görür. Liste
  uçları vitrin küçük resmini (`cover`) verir.

### Kurallar

- Market ayarı (`markets.config.ts → listing.photos`): en fazla adet, en büyük dosya ve ilan
  tipine göre yayın için en az fotoğraf.
- Yalnızca hazır (`READY`) fotoğraflar yayın koşulunda sayılır.
- Yayındaki, incelemedeki veya pasif ilan, en az fotoğrafın altına inecek şekilde fotoğraf
  silemez.
- Sıralama, ilanın bütün fotoğraflarını bir kez içermelidir. İlk sıradaki vitrin fotoğrafıdır.
- Satılmış ve süresi dolmuş ilana fotoğraf eklenmez ve ilandan fotoğraf silinmez.

### Silme ve kişisel veri

- Fotoğraf silinince dosyaları da silinir. Taslak ilan silinince bütün fotoğraf dosyaları
  silinir. Dosya silme en iyi çabadır: hata işlemi bozmaz, loglanır.
- İşlenirken silinen fotoğrafın yazılan dosyaları işçi tarafından temizlenir.
- Hesap anonimleştirilirken bütün ilan fotoğrafları silinir. Veri indirme dosyası her ilanın
  fotoğraf sayısını içerir.

## Sonuçlar

- API sunucusu dosya taşımaz. Görsel işleme CPU yükü işçide ve `PHOTO_WORKER_CONCURRENCY` ile
  sınırlıdır. İleride işçi ayrı süreç veya makineye taşınabilir.
- İncelemedeki veya reddedilmiş ilanın fotoğrafları da adresi bilenlere açıktır. Adresler
  tahmin edilemez (UUIDv7), ama gizli değildir. Moderasyonda kaldırılan fotoğraf silinir (2d).
- Yarım kalan yüklemeler (adres alınmış, bildirilmemiş) `uploads/` önekinde kalır. Üretimde
  depoya 1 günlük yaşam döngüsü kuralı konulacak.
- HEIC dönüştürme istemcinin işidir (2e web sihirbazı, Faz 9 mobil).

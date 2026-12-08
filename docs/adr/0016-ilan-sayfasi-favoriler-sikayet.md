# ADR-0016: İlan sayfası, favoriler, kayıtlı aramalar ve şikâyet

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 2e-2

## Bağlam

2e-1'de ilan verme sihirbazı tamamlandı. Yayındaki ilanın herkese açık bir sayfası yoktu.
Alıcı tarafındaki temel araçlar da eksikti: favoriler, kayıtlı aramalar, şikâyet. FAZLAR.md
2e'den şunları ister:

- SSR ilan sayfası: schema.org Product/Offer, Open Graph ve hreflang.
- Favoriler.
- Kayıtlı aramalar.
- Şikâyet.

CLAUDE.md 6.1'e göre "Güvenli Öde" düğmesi yalnızca aynı markette görünür.

Proje sahibinin onayladığı öneriler (08.12.2026):

- **Fiyat düşüşü bildirimi:** yalnızca e-posta, günde en fazla bir özet, kapatılabilir. Push ve
  uygulama içi bildirim Faz 4'te.
- **Kayıtlı arama:** model, uçlar ve kategori sayfasından "Aramayı kaydet". "Yeni ilan" bildirimi
  Faz 3/4'te.
- **Şikâyet:** yalnızca giriş yapmış kullanıcı. Girişsiz DSA bildirimi Faz 7'de.
- **Şikâyet eşiği:** market ayarı (`listing.reportThreshold`, varsayılan 3). Eşikte ilan
  işaretlenir, yayında kalır; otomatik gizleme yok.
- **Güvenli Öde düğmesi:** üç koşulla görünür:
  - satıcı istemiş olmalı;
  - alıcı ilanla aynı markette olmalı;
  - `payments.enabled` açık olmalı. Faz 5'e kadar kapalıdır.

## Karar

### İlan sayfası

**Adres.** İlan adresi `/<dil>/<çevrilmiş yol>/<başlık-slug>-<uuid>` biçimindedir. Örnekler:
`/tr/ilan/…` ve `/bg/obyava/…`.

- Kimlik adresin sonundaki UUID'dir.
- Slug yalnızca okunabilirlik içindir. Başlık değişirse ya da slug eksik veya yanlışsa sayfa
  kanonik adrese kalıcı yönlenir (308).

**SEO.**

- `canonical` ve `hreflang` etiketleri her dil ve `x-default` için üretilir. `x-default`
  marketin varsayılan dilidir.
- Mutlak adresler market başına `APP_BASE_URL_TR/BG` değişkeninden okunur. API e-postaları da
  aynı değişkeni kullanır.
- Open Graph: başlık, açıklama ve ilk fotoğraf.
- schema.org Product/Offer:
  - Fiyat makine okunur ondalık metindir (`decimalAmount`, `@argus/types`).
  - Satılan ilanda `SoldOut` yazılır.
  - JSON-LD, `<` kaçışlanarak yazılır. Bu yüzden ilan metnindeki `</script>` betik bloğunu
    kapatamaz.

**Sayfa içeriği.**

- Sihirbazın önizleme bileşeni yeniden kullanılır. Galeri istemci bileşenidir.
- Yanda satıcı kartı ve yaklaşık konum haritası vardır.
- Altta benzer ilanlar gösterilir: aynı kategoride yayındaki en yeni 8 ilan.

**Görünürlük kuralları.**

- Satıcı kendi ilanında düzenleme bağlantısını görür. Kalp ve şikâyet düğmeleri ona gösterilmez.
- Kullanıcı başka marketteyse kalp ve şikâyet düğmeleri gösterilmez. İkisi de kullanıcının
  kendi marketinin veritabanına yazılır (ADR-0005).

### Herkese açık listeler

Uç noktalar:

- `GET /v1/listings?category=&place=&priceMin=&priceMax=&sort=&cursor=`
- `GET /v1/listings/:id/similar`
- `GET /v1/users/:id/listings`

Kurallar:

- Yalnızca `ACTIVE` ilanlar listelenir. Satıcının hesabı etkin veya kısıtlı olmalıdır.
- Kategori filtresi alt kategorileri kapsar. Yer filtresi alt birimleri kapsar: il seçilince
  ilçelerdeki ilanlar da gelir.
- Arama motoru Faz 3'te gelir. Kategori sayfası şimdilik Postgres'ten listelenir.
- Satıcı ilanlarında kimlik marketi taşır. Bu yüzden diğer marketin satıcısı da profil gibi
  görüntülenebilir.

### Favoriler ve listeler

**Veri modeli.**

- `Favorite` tablosu bir kullanıcı ile bir ilanı bağlar; bu çift tektir.
- Her favori en fazla bir listeye (`FavoriteList`) aittir. Liste silinince favori listesiz kalır.
- Market başına sınırlar: 20 liste ve 1000 favori.
- Kullanıcı kendi ilanını ve yayında olmayan ilanı ekleyemez.
- İlan sonradan yayından kalkarsa favori kalır, ancak ilan içeriği gösterilmez. Reddedilen
  ilanın fotoğrafı da görünmez.

**Fiyat düşüşü özeti.** Her market için günde bir kez çalışan bir BullMQ cron işidir. Saat
`PRICE_DROP_DIGEST_CRON` değişkeninden gelir ve marketin saat diliminde uygulanır.

- Karşılaştırma bir referans fiyatla yapılır. Referans, son bildirilen fiyattır
  (`notifiedPriceMinor`). Henüz bildirim yapılmadıysa eklenme anındaki fiyattır (`priceAtSave`).
- Kullanıcı başına tek e-posta gider. E-postada en fazla 20 ilan bağlantısı vardır.
- Bildirilen fiyat, e-posta kuyruğa alınmadan önce kaydedilir. Böylece aynı düşüş iki kez
  gönderilmez.
- Fiyat yükselip yeniden düşerse e-posta, fiyat son bildirilenin altına indiğinde gider. Amaç az
  ama anlamlı bildirimdir.
- Bildirim ilan bazında veya tüm favoriler için toplu kapatılabilir.
- `node dist/cli.js price-drops` özeti hemen gönderir (destek ve test için).

### Kayıtlı aramalar

Bir kayıtlı arama şunları tutar: ad, kategori ve filtreler (`browseFiltersSchema`).

- API, kategori listesiyle aynı şemayla doğrular. Bilinmeyen anahtarlar reddedilir.
- Sınır: market başına 50 arama.
- Kategori sonradan kapanırsa arama kalır, kategori bilgisi boş döner.
- Kategori sayfasının adresinde tutarlar kullanıcının yazdığı yerel biçimdedir (`min=1.500`).
  Kaydederken kuruşa çevrilir.

### Şikâyet

**Kullanıcı şikâyeti.**

- Uç nokta: `POST /v1/listings/:id/reports`.
- Hazır nedenler: yasaklı, dolandırıcılık, yanlış kategori, mükerrer, saldırgan, marka/telif,
  diğer. "Diğer" seçilirse açıklama zorunludur.
- Bir kullanıcının aynı ilana tek açık şikâyeti olabilir. Bunu kısmi benzersiz dizin sağlar
  (`WHERE status = 'OPEN'`). Şikâyet kapanınca kullanıcı yeniden şikâyet edebilir.
- Uç nokta sıkı hız sınırlıdır (`@AuthThrottle`).

**Eşik.** Açık şikâyet sayısı eşiğe ulaşınca ilan `REPORT` kaynaklı işaret alır (`ListingFlag`).
İlan yayında kalır.

**Moderatör.** Uç noktaların arayüzü 2f'de gelecek.

- Kuyruk (`GET /v1/admin/:market/reports`): en çok şikâyet alan ilan en üstte, nedenlerin
  dağılımıyla.
- İlan geçmişi: `/reports/listings/:id`.
- Karar (`/resolve`):
  - `DISMISSED`: ilan uygun bulundu. İşaret onaylanır.
  - `ACTIONED`: moderatör ilanı ayrıca reddetti. İşaret reddedilir.
- İlanı reddetmek açık şikâyetleri de `ACTIONED` yapar.
- Her karar denetim kaydına yazılır (`listing.reports_resolved`).

### Kişisel veri

Yeni tablolar KVKK/GDPR akışına bağlanmıştır:

- Veri dışa aktarma dosyasına eklenir.
- Hesap anonimleştirmede silinir. Şikâyet notu kişisel veri içerebileceği için şikâyetler de
  silinir.

## Sonuçlar

- İlan sayfası SSR'dir ve indekslenebilir. Faz 3'te dil bazlı site haritaları bu adresleri
  kullanacak.
- Ödeme altyapısı açılınca (Faz 5) yalnızca `payments.enabled` değişir. Düğme ve görünürlük
  kuralı hazırdır.
- Kategori sayfasının arama motoruna taşınması (Faz 3) web'i değiştirmez. API uç noktası ve
  filtre adları aynı kalır.
- Şikâyetten gelen işaret, ilan incelemeye düştüğünde moderatörün mevcut ekranında da görünür.
  İşaretin şikâyet kuyruğundan çözülmesi ayrı bir akıştır.

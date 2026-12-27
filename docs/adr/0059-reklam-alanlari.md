# ADR-0059: Reklam alanları

- **Durum:** Kabul edildi
- **Tarih:** 12.12.2026
- **Faz:** 8g
- **Güncelleme (27.12.2026, ADR-0110):** ana sayfaya sol ve sağ dikey banner eklendi; dijital bölümdeki kare yerler varsayılanda kapatıldı.

## Bağlam

Reklam, komisyon ve dopingden sonra platformun üçüncü gelir kalemidir. İki kaynaktan gelir:

- **Doğrudan satış:** reklamveren (ör. bir oyun şirketi) belirli bir yer ve dönem için sözleşme yapar. Görseli ve hedef adresi platform yayınlar.
- **Reklam ağı:** Google AdSense / Ad Manager gibi bir ağ, kendi açık artırmasıyla yeri doldurur.

İki kaynak birbirini bozmamalıdır. Ağın politikaları, yerin ağ dışı reklamla paylaşılmasını, pop-up içinde ağ reklamı gösterilmesini ve geçersiz trafiği (yapay gösterim/tıklama) yasaklar. AB'de DSA md. 26 her reklamda "reklam olduğu", "kimin adına gösterildiği", "kimin ödediği" ve "neden bu kullanıcıya gösterildiği" bilgisinin verilmesini ister. Profil tabanlı hedefleme için açık rıza gerekir (GDPR, KVKK, ePrivacy).

Proje sahibinin kararları (12.12.2026):

- **Kaynak:** ikisi birden (doğrudan satış ve reklam ağı).
- **Yerler:** ana sayfa bandı, kategori sayfası üstü, ilan sayfası yan alanı. E-pin/oyun bölümünde üst banner, sol/sağ dikey bannerlar, pop-up, vitrin üstünde ve altında kare alanlar. Genel sitede ilk açılışta pop-up.
- **Ödeme:** sözleşme ve fatura ile; sistemde para hareketi yok, yalnızca raporlama.
- **Hedefleme:** yalnızca bağlamsal (sayfa, kategori, dil); kullanıcı profili kullanılmaz.
- **Ayrı yerler:** doğrudan yönettiğimiz yerler Google reklamlarını etkilememeli. Her yer yapılandırmada ya ağa ya bize aittir. Ağın yeri boş kalırsa biz doldurmayız; doğrudan kampanya ağın yerine hiç hedeflenemez.

## Karar

### Yerler, biçimler ve kaynak ataması

`packages/config` yerleri tanımlar (`AD_SLOTS`) ve her yerin biçimini sabitler (`AD_SLOT_FORMATS`):

| Yer                                            | Masaüstü         | Mobil         | Varsayılan kaynak |
| ---------------------------------------------- | ---------------- | ------------- | ----------------- |
| `HOME_TOP`                                     | BILLBOARD        | MOBILE_BANNER | DIRECT            |
| `HOME_LEFT`, `HOME_RIGHT`                      | SKYSCRAPER       | –             | DIRECT            |
| `CATEGORY_TOP`                                 | LEADERBOARD      | MOBILE_BANNER | DIRECT            |
| `LISTING_SIDE`                                 | MEDIUM_RECTANGLE | –             | NETWORK           |
| `SITE_POPUP`                                   | POPUP            | MEDIUM_RECT.  | DIRECT            |
| `DIGITAL_TOP`                                  | LEADERBOARD      | MOBILE_BANNER | DIRECT            |
| `DIGITAL_LEFT`, `DIGITAL_RIGHT`                | SKYSCRAPER       | –             | NETWORK           |
| `DIGITAL_POPUP`                                | POPUP            | MEDIUM_RECT.  | DIRECT            |
| `DIGITAL_SQUARE_ABOVE`, `DIGITAL_SQUARE_BELOW` | MEDIUM_RECTANGLE | –             | kapalı            |

Biçimler IAB standart boyutlarıdır (970×250, 728×90, 320×100, 300×250, 160×600; pop-up 600×500). Görsel tam boyut veya iki katı (retina) olmalıdır.

Kaynak ataması market bazında `markets.config.ts` → `ads.slots` içindedir (CLAUDE.md Bölüm 7). Şema, pop-up yerinin `NETWORK` yapılmasını reddeder. Aynı bölümde pop-up sıklığı (`popupHours`, 24), mobil gecikme (`popupMobileDelaySeconds`, 3), kare sayısı (`squareCount`, 3), gösterim tekilleştirme süresi (`impressionDedupeMinutes`, 60) ve önbellek süresi (`cacheSeconds`, 60) vardır.

### Veri modeli

- `AdCampaign`: ad, reklamveren, ödeyen (isteğe bağlı), sözleşme numarası, durum (`DRAFT → ACTIVE ⇄ PAUSED → ARCHIVED`), dönem, ağırlık (1–100), gösterim sınırı (isteğe bağlı), yerler, kategori anahtarları, diller.
- `AdCreative`: biçim, dil (boşsa bütün diller), görsel anahtarı, boyut, alternatif metin, hedef adres. Kaldırma yumuşaktır (`removedAt`).
- `AdDailyStat`: gün × görsel × yer başına gösterim ve tıklama. Kişisel veri tutulmaz.

Dönem yönetim ekranında marketin yerel takvim günleriyle girilir; bitiş günü dahildir. Veritabanında `[startsAt, endsAt)` olarak saklanır. CHECK kısıtları ağırlığı, dönemi, sınırı ve sayaçları korur.

### Sunum

`GET /v1/ads?slots=…&category=…` herkese açıktır ve `no-store` döner:

- yalnızca `DIRECT` yerleri doldurur; `NETWORK` yerleri yanıtta yoktur,
- kampanyayı yer, dönem, sınır, dil ve kategoriyle süzer (kategori anahtarı kendisi veya alt kategorisi),
- adayları ağırlığa göre yerine koymadan seçer; aynı kampanya bir sayfada iki kez çıkmaz,
- her reklam için imzalı bir **jeton** verir: `base64url(market, kampanya, görsel, yer, son geçerlilik)` + HMAC-SHA256 (`AD_TOKEN_SECRET`), 24 saat geçerli,
- DSA kutusu için reklamveren, ödeyen ve gösterim nedenlerini (`PLACEMENT`, `CATEGORY`, `LANGUAGE`) döner.

Etkin kampanyalar market başına `cacheSeconds` süre bellekte tutulur. Yönetim değişikliği önbelleği boşaltır.

### Sayım

- `POST /v1/ads/impressions` (en çok 10 jeton): jeton doğrulanır. Gösterim, cihaz kimliği (`X-Argus-Device`) yoksa IP + tarayıcı özetiyle görsel ve yer başına `impressionDedupeMinutes` süre tekilleştirilir (Redis `SET NX EX`).
- `POST /v1/ads/clicks`: jeton doğrulanır, hedef adres veritabanından okunur (jetonda adres yok; açık yönlendirme olmaz). Tıklama 10 saniye tekilleştirilir.
- Redis erişilemezse sayılmaz (kapalı başarısızlık); şişirilmiş sayı sözleşmeli raporu bozar.
- Sayaçlar tek `INSERT … ON CONFLICT DO UPDATE` ile marketin yerel gününe yazılır.

### Yönetim (ADMIN)

`/v1/admin/:market/ads/*`: seçenekler, kampanya listesi/ayrıntısı/oluşturma/güncelleme, durum, görsel yükleme adresi, görsel ekleme/kaldırma ve günlük istatistik. Kurallar:

- Kampanya yalnızca `DIRECT` yerlere hedeflenebilir.
- Yayına almak için her seçili yerin masaüstü biçiminde en az bir görsel gerekir.
- Görsel JPEG/PNG/WebP olmalı ve en çok 2 MB olmalı. sharp ile boyutu denetlenir, WebP'ye çevrilir ve `public/ads/<market>/` altına değişmez önbellekle yazılır. Yükleme dosyası silinir.
- Hedef adres yalnızca `https` olabilir, kimlik bilgisi içeremez ve sahte site listesinde (ADR-0049) olmamalıdır.
- Arşivlenen kampanya değiştirilemez.
- Her değişiklik denetim kaydına yazılır.

Yönetim panelinde "Reklam alanları" ekranı vardır. Kampanya listesi ve ağın yerleri gösterilir. Kampanya ekranında görseller, eksik biçimler ve günlük tablo bulunur.

### Rapor (FINANCE)

Finans raporlarına `ADS` türü eklenir (ADR-0054 altyapısı). Özet sayfası kampanya, reklamveren, ödeyen, sözleşme, gösterim, tıklama ve tıklama oranını içerir. Günlük sayfası yer bazında satırlar içerir. Rapor tutar içermez; faturalama sözleşmeyle sistem dışında yapılır.

### Web

**Yerleşim.** Sayfa türü yerleri belirler (`pageSlots`):

| Sayfa     | Genel                                   | Dijital bölüm (`ads.digitalRoot` ve altı)                      |
| --------- | --------------------------------------- | -------------------------------------------------------------- |
| Ana sayfa | `HOME_TOP`, sol/sağ dikey, `SITE_POPUP` | –                                                              |
| Kategori  | `CATEGORY_TOP`, `SITE_POPUP`            | `DIGITAL_TOP`, sol/sağ dikey, `DIGITAL_POPUP` (kareler kapalı) |
| İlan      | `LISTING_SIDE`, `SITE_POPUP`            | `LISTING_SIDE`, sol/sağ dikey, `DIGITAL_POPUP`                 |

Dikey bannerlar dijital bölümde 1536 px, ana sayfada 1400 px ve üstünde görünür. Dijital kategori sayfasının ilk sayfasında bölüm vitrini vardır (`GET /v1/search/showcase?category=`); kareler açılırsa vitrinin üstünde ve altında durur. Ödeme, giriş, mesaj ve hesap sayfalarında reklam yoktur.

**Kaynak ayrımı.** `AdArea` yerin kaynağını yapılandırmadan okur. Doğrudan yerde yalnızca API'den gelen reklam, ağ yerinde yalnızca ağ bileşeni çizilir. Boş yer hiç çizilmez.

**Şeffaflık.** Her doğrudan reklamda "Reklam" etiketi ve "Neden bu reklamı görüyorum?" kutusu vardır: reklamveren, ödeyen, neden ve profil kullanılmadığı bilgisi.

**Sayım.** Reklamın en az yarısı bir saniye görünürse jeton kuyruğa girer. Kuyruk `sendBeacon` ile `POST /api/ad/impressions` adresine gider (yalnızca aynı siteden). Tıklama `GET /api/ad/<jeton>` üzerinden API'ye iletilir ve 302 ile hedefe yönlenir. Bağlantılar `rel="sponsored"` taşır.

**Pop-up.** Yerel `<dialog>` kullanılır: Esc ile kapanır, odak içinde kalır. Sıklık tarayıcıda (`localStorage`) yer başına tutulur. Masaüstünde hemen, mobilde mobil görsel varsa `popupMobileDelaySeconds` sonra açılır. Çerez tercihi verilmeden açılmaz.

**Reklam ağı.** `AD_NETWORK` = `off | stub | adsense`. Boşsa üretimde `off`, diğer ortamlarda `stub` olur. `adsense` için `ADSENSE_CLIENT` ve yer başına birim (`ADSENSE_UNITS`) gerekir; birimi olmayan yer gizlidir. Ağ bileşeni yalnızca reklam çerezlerine onay varsa çizilir; betik o zaman yüklenir.

**Çerez onayı.** Bant iki kategori sunar: zorunlu (her zaman açık) ve reklam (varsayılan kapalı). Kabul ve ret eşit düzeydedir; "Ayarlar" ayrıntılı seçimi açar. Tercih `argus_consent` çerezinde (`v1.ads-0|1`, httpOnly, 180 gün) tutulur. Metin değişince sürüm artırılır ve bant yeniden çıkar. Alt bilgideki "Çerez tercihleri" bağlantısı bandı yeniden açar. Analitik kategorisi 8k'da eklenecek.

## Sonuçlar

- Doğrudan satış ve ağ, yer düzeyinde ayrıdır. Bir yerin sahibini değiştirmek yapılandırma değişikliğidir, kod değişikliği değildir.
- Profil tabanlı hedefleme olmadığı için reklam sunumu kişisel veri işlemez. Tekilleştirme anahtarı özettir ve en çok bir saat yaşar.
- Sayaçlar sözleşmeli raporlama içindir. Faturalama sistem dışındadır, ledger'a girmez.
- AEA'da Google reklamı için sertifikalı bir CMP (IAB TCF) gerekir. Kendi onay bandımız yeterli değildir. Bu iş açık kalır.
- Tıklama sahtekârlığına karşı yalnızca tekilleştirme var. Bot süzme ve anomali tespiti sonraki iştir.

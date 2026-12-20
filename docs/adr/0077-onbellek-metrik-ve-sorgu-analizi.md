# ADR-0077: Önbellek başlıkları, metrikler ve sorgu analizi

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9g-1

## Bağlam

Faz 9'un performans hedefi: CDN, görsel tembel yükleme, veritabanı indeksleri, sorgu analizi ve k6 ile 1.000 eşzamanlı kullanıcı.

Mevcut durum:

- İlan fotoğrafları işlenmiş WebP varyantları olarak yıllık `immutable` önbellekle yazılıyor. Taban adres (`MEDIA_PUBLIC_URL`) CDN'e çevrilebiliyor.
- Web galerisinde `srcSet` ve `fetchPriority` vardı.
- API yanıtlarında `Cache-Control` başlığı yoktu. Paylaşılan önbelleğin davranışı belirsizdi.
- Prometheus metriği ve sorgu istatistiği yoktu.

Proje sahibinin kararları (20.12.2026):

- 9g iki adımda yapılır:
  - 9g-1: önbellek, görsel, sorgu analizi aracı, metrik;
  - 9g-2: sentetik veri ve k6 yük testi.
- Yük testi yerelde (Colima) çalıştırılır; kesin ölçüm hazırlık ortamında tekrarlanır.
- `/metrics` ucu ve compose'da isteğe bağlı `observability` profili (Prometheus ve Grafana) eklenir.

## Karar

### API önbellek başlıkları

- Her yanıtın varsayılanı `Cache-Control: no-store`. Başlık en başta bir Express ara katmanıyla yazılır. Bu yüzden kapsam şunları da içerir:
  - koruyucuların 401 ve 429 yanıtları;
  - hatalar;
  - bilinmeyen yollar.
- Kişiye özel alan içermeyen GET uçları `@CachePublic(profil)` ile işaretlenir. Başarılı yanıtta şu başlıklar yazılır:
  - `public, max-age=N, stale-while-revalidate=M`;
  - `Vary: x-argus-market, x-argus-locale, accept-language`.
- Profiller:

  | Profil     | Uçlar                          | max-age (sn) |
  | ---------- | ------------------------------ | ------------ |
  | `catalog`  | kategoriler                    | 60           |
  | `places`   | yerler                         | 3600         |
  | `listing`  | ilan, satıcı, mağaza, yorumlar | 60           |
  | `search`   | arama, vitrin, öneri           | 30           |
  | `legal`    | yasal metinler                 | 300          |
  | `settings` | market ayarları                | 60           |
  | `sitemap`  | site haritası                  | 3600         |

- Ucun kendi `@Header('Cache-Control')` başlığı varsa o geçerli kalır.
- Express'in zayıf ETag'i koşullu isteklerde (304) iş görür.

### Web

- Yer listeleri (il, ilçe, mahalle) web sunucusunda süreç içinde önbelleğe alınır:
  - anahtar market + dil + yol;
  - süre 1 saat (API `places` profiliyle aynı);
  - yalnızca başarılı yanıt tutulur;
  - en çok 1.000 kayıt.
- Katalog web'de önbelleğe alınmaz. API ağacı kendi belleğinde 60 sn tutar ve panel değişikliğinde hemen yeniler. Web'de ikinci bir katman yalnızca gecikme ekliyordu: CI'daki "personel yeni kategori tanımlar, ilan formunda hemen görür" uçtan uca testi bunu yakaladı.
- Next'in fetch önbelleği bu iş için kullanılmaz. Anahtara istek başlıklarını (istemci IP'si, tarayıcı) katar; her ziyaretçi ayrı kayıt olurdu.
- HTML önbelleğe alınmaz.
- Fotoğraf kökenine `preconnect` yapılır (`MEDIA_PUBLIC_URL`).
- Kalan görsellere boyut, `loading="lazy"` ve `decoding="async"` eklendi. Mağaza kapağı `fetchPriority="high"` aldı.

### Mobil

İlan galerisi `expo-image`'a üç boyutlu kaynak verir. Ekran genişliği ve yoğunluğuna en yakın sürüm iner; telefonda çoğunlukla 800 pikseldir.

### CDN

Kurallar `docs/runbook/cdn-ve-onbellek.md` belgesindedir:

- statik dosyalar ve medya uzun süre önbelleğe alınır;
- API önbellek anahtarı market ve dil başlıklarını içerir;
- HTML ve imzalı adresler önbelleğe alınmaz.

Sağlayıcı seçimi yayına alma adımındadır.

### Veritabanı

- `DATABASE_POOL_MAX`: market başına havuz üst sınırı, varsayılan 10.
- `DATABASE_SLOW_QUERY_MS`: varsayılan 500 ms. Bu süreyi aşan sorgu parametresiz metniyle uyarı olarak loglanır; değerler loga girmez.
- Compose'daki Postgres `pg_stat_statements` ile başlar.
- `cli db-stats-reset`: yük testinden önce sayaçları sıfırlar.
- `cli db-report`, Markdown olarak şunları verir:
  - en çok süre harcayan sorgular;
  - bu sorguların genel planları (`EXPLAIN (GENERIC_PLAN)`) ve büyük tablolardaki sıralı taramalar;
  - tablo başına sıralı ve indeks taraması sayıları;
  - kullanılmayan indeksler.

  Sorgu metni parametresizdir.

- Sıcak tabloların indeksleri statik olarak gözden geçirildi: ilan, sipariş, sohbet, mesaj, bildirim, favori. Ekleme kararı boş veritabanında verilmez; 9g-2'deki tohum verisi ve yük altında `db-report` çıktısıyla verilir.

### Metrikler

- `/metrics` ucu (prom-client) şunları yayınlar:
  - süreç metrikleri: CPU, bellek, olay döngüsü gecikmesi, GC;
  - `argus_http_request_duration_seconds`: etiketleri yöntem, yol şablonu ve durum sınıfı;
  - `argus_queue_jobs`: BullMQ kuyruklarının durum başına iş sayısı. Redis'ten okunur; kuyruk modüllerine bağımlılık yoktur.
- Etiketlerde kimlik, IP, sorgu metni gibi kullanıcı değeri yoktur. Eşleşmeyen yollar tek bir `unmatched` değerine toplanır.
- Erişim:
  - `METRICS_TOKEN` doluysa `Authorization: Bearer` gerekir;
  - boşsa uç üretimde kapalıdır (404), geliştirmede açıktır;
  - uç vekil tarafından dışarı açılmaz.
- `docker compose --profile observability up -d` Prometheus'u (9090) ve Grafana'yı (3002) başlatır. Grafana'da "Argus API" panosu hazır gelir:
  - istek/sn;
  - p50 ve p95 gecikme;
  - yol başına p95;
  - 5xx oranı;
  - olay döngüsü;
  - bellek;
  - kuyruklar.

  Profil varsayılan olarak kapalıdır; kendiliğinden başlamaz.

## Sonuçlar

- Bir uca `@CachePublic` eklemek, yanıtın kişiye özel alan içermediğinin incelenmesini gerektirir. Bu kural ADR'de ve CDN belgesinde yazılı.
- İlan, katalog ve market ayarı değişikliği tarayıcı, CDN ve uygulama önbelleğinde en çok 60 saniye gecikir. iOS'ta uygulamanın `fetch`'i (NSURLCache) bu başlıklara uyar; Android'de HTTP önbelleği yok. Silinen ilanın 404 yanıtı önbelleğe alınmaz.
- Web süreç içi önbelleği her sunucu örneğinde ayrıdır; çok örnekte süre dolunca tutarlı hale gelir.
- Veritabanı havuzu metriği yok. Prisma'nın sürücü bağdaştırıcısı havuzu dışarı açmıyor; bağlantı kullanımı `pg_stat_activity` ile izlenir.
- İndeks kararları ve yük testi sonuçları 9g-2'de.

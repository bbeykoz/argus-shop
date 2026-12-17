# ADR-0063: Analitik panosu

- **Durum:** Kabul edildi
- **Tarih:** 17.12.2026
- **Faz:** 8k

## Bağlam

FAZLAR.md Faz 8 şunu ister: günlük aktif kullanıcı, yeni ilan, dönüşüm (ilan görüntüleme → mesaj → ödeme) ve kategori bazlı GMV gösteren bir analitik panosu.

Yeni ilan, sohbet ve sipariş verisi market veritabanında vardı. Aktif kullanıcı ve ilan görüntüleme ise hiç ölçülmüyordu. 8g'de (ADR-0059) çerez bandına analitik kategorisinin 8k'da ekleneceği yazılmıştı.

Proje sahibinin kararları (17.12.2026):

- **Ölçüm çerezsiz ve onaysızdır.**
  - Aktif kullanıcı yalnızca giriş yapmış kullanıcılardan sayılır.
  - İlan görüntüleme toplam sayıdır; anonim ziyaretçi tekilleştirilmez.
  - Kişisel veri saklanmaz. Çerez bandına analitik kategorisi eklenmez.
- **Panoyu görenler:** `FINANCE` ve `ADMIN` rolleri. Yeni rol yoktur.

## Karar

### Yapılandırma

`markets.config.ts` içinde market başına `analytics`. Değerler TR ve BG için aynıdır.

| Alan               | Değer | Anlamı                                       |
| ------------------ | ----- | -------------------------------------------- |
| `enabled`          | true  | Kapalıyken sayım yapılmaz, pano kapalı döner |
| `maxRangeDays`     | 90    | Panoda seçilebilecek en uzun dönem           |
| `defaultRangeDays` | 30    | Varsayılan dönem (bugün dahil)               |
| `retentionDays`    | 730   | Günlük özet satırlarının saklama süresi      |

Gün sınırı marketin saat dilimindedir (`Europe/Istanbul`, `Europe/Sofia`).

### Sayım (Redis)

**Aktif kullanıcı:**

- Global `ActivityInterceptor`, kimliği doğrulanmış her istekte kullanıcı kimliğini günün HyperLogLog'una ekler (`analytics:<m>:active:<gün>`).
- HyperLogLog yalnızca yaklaşık tekil sayı tutar. Eklenen kimlik geri okunamaz, hiçbir yerde saklanmaz.
- Mağaza çalışanı kendi kimliğiyle sayılır.
- Süreç içi küme aynı kullanıcı için Redis'e günde bir kez gidilmesini sağlar.
- Anahtar 40 gün yaşar. Aylık tekil aktif kullanıcı, son 30 günün anahtarlarının birleşimidir (`PFCOUNT`).

**İlan görüntüleme:**

- Web ilan sayfası `POST /v1/analytics/listing-views {listingId}` bildirir. Uç giriş gerektirmez ve genel hız sınırına tabidir.
- Yalnızca yayındaki (herkese açık) ilan sayılır. Sayaç ilanın yaprak kategorisine göre tutulur (`analytics:<m>:views:<gün>`, 3 gün).
- Ziyaretçi bilgisi alınmaz. İlan sahibinin kendi görüntülemesini web göndermez.

Redis yoksa sayım atlanır; istek bozulmaz.

### Özet (veritabanı)

- `AnalyticsActiveDay(day, users, monthlyUsers)` ve `AnalyticsViewDay(day, categoryId, views)` tabloları.
- Saatlik `analytics` kuyruğu dünün ve bugünün Redis sayılarını yazar; iş tekrar çalıştırılabilir.
- Yazılan değer, kayıtlı değer ile Redis'teki değerin büyüğüdür. Redis gün ortasında boşalırsa sayı sıfırdan başlar, kayıtlı değer korunur.
- Saklama süresini aşan satırlar silinir.
- Göç `20270217090000_faz8k_analytics`. Panonun sorguları için `Listing.publishedAt`, `Conversation.createdAt`, `Order.paidAt` ve `Order(fulfillment, completedAt)` indeksleri eklenir.

### Ölçüler

| Ölçü            | Kaynak                                                                                            |
| --------------- | ------------------------------------------------------------------------------------------------- |
| Aktif kullanıcı | Bugün: Redis ile tablonun büyüğü. Geçmiş günler: tablo                                            |
| Yeni kullanıcı  | `User.createdAt`                                                                                  |
| Yeni ilan       | `Listing.publishedAt` (ilk yayın; yenilemede değişmez)                                            |
| Görüntüleme     | Bugün: Redis ile tablonun büyüğü. Geçmiş günler: tablo                                            |
| Sohbet          | `Conversation.createdAt` (ilan için açılan ilk yazışma; sohbet ilanın marketinde)                 |
| Sipariş, GMV    | Çevrim içi ödeme `paidAt` gününde. Kapıda ödeme tamamlandığı gün. Ürün bedeli (`itemMinor`), brüt |

GMV kuralları:

- Sonradan iade edilen sipariş GMV'de kalır. İadeler finans panosundadır (ADR-0053).
- Kargo ve hizmet bedeli dahil değildir.
- Kapora siparişleri (araç, emlak) dahil değildir: taşıtın veya mülkün bedeli platformda ödenmez.

Huni:

- Görüntüleme → sohbet → ödenen sipariş.
- Oranlar baz puandır; paydası sıfırsa tanımsızdır.

### Uç

`GET /v1/admin/:market/analytics?from&to&category` (`FINANCE`, `ADMIN`; yalnızca yetkili market) şunları döner:

- dönem ve hemen önceki eşit dönem;
- toplamlar ve önceki döneme göre değişim (baz puan);
- aylık tekil aktif kullanıcı;
- huni;
- günlük seri;
- kategori kırılımı.

Kategori kırılımı:

- Seçim yoksa kök kategorilerden, seçim varsa seçilen kategorinin çocuklarından oluşur. Her satır alt ağacının toplamıdır.
- Çocuğu olan satır bir alt düzeye inilebilir.
- Ad, isteğin dilindedir.

Kategori süzgeci aktif kullanıcıya ve yeni kullanıcıya uygulanmaz; bu ikisi tüm marketindir. Dönem ve önceki dönem tek sorgu turunda okunur.

### KVKK ve GDPR

- Kişisel veri saklanmaz. HyperLogLog'dan kimlik çıkarılamaz. Görüntülemede ziyaretçi bilgisi yoktur.
- Çerez veya cihaz deposu kullanılmaz; ePrivacy onayı gerekmez.
- Dışa aktarma ve anonimleştirme akışları değişmez.

### Yönetim paneli ve web (8k-2)

**Yönetim paneli, "Analitik" menüsü (`FINANCE`, `ADMIN`):**

- Üstte tek süzgeç satırı: son 7/30/90 gün kısayolları, özel dönem, kategori yolu. Süzgeç sayfadaki her şeyi kapsar.
- Ölçü kartları önceki eşit döneme göre değişimle (yön oku ve metin; renk tek başına anlam taşımaz).
- Günlük aktif kullanıcı çizgi grafiği ve günlük yeni ilan sütun grafiği.
  - Tek seri: lejant yok, seri başlıkta adlandırılır.
  - Çizgi 2px ve %10 alan dolgusu; sütun en çok 24px, üstü 4px yuvarlak, aralarında 2px.
  - Üzerine gelince ya da klavyeyle (← →) ipucu: önce değer, sonra gün.
- Dönüşüm hunisi: her adım için sayı, çubuk ve önceki adımdan oran.
- Kategori kırılımı tablosu: GMV'ye göre sıralı, GMV hücresinde çubuk; alt kategoriye inilir. Dönemde hareketi olmayan kategori listelenmez.
- Her değer ayrıca günlük tabloda (tablo görünümü).
- Grafik rengi yeni belirteç `--color-chart`: açık temada `#257de0`, koyu temada `#5b8cff`. İki değer de yüzeye karşı 3:1 kontrastı ve açıklık/doygunluk denetimini geçer. Ana renk (`#14284b`) veri işareti için fazla koyu ve gri okunduğundan kullanılmadı.

**Web:** ilan sayfası, sayfa görünür olunca bir kez `/api/analytics/view` bildirir (yalnızca aynı site). İlan sahibine bildirim bileşeni çizilmez. Çerez yoktur.

## Sonuçlar

- Pano mevcut veriden ve iki küçük özet tablosundan hesaplanır; ayrı bir analitik altyapısı yoktur.
- Anonim ziyaretçinin tekil sayısı yoktur. Görüntüleme sayfa açılışı başına sayılır: yenileme de sayılır, botların çoğu JavaScript çalıştırmadığı için sayılmaz.
- Görüntüleme ucu doğrudan çağrılarak şişirilebilir. Korumalar: genel hız sınırı ve yalnızca yayındaki ilanın sayılması.
- HyperLogLog yaklaşık sayar (Redis'te standart hata yaklaşık %0,8).
- Redis gün ortasında boşalırsa o günün sayıları eksik kalır. Kayıtlı değer korunur, kaybolan kısım geri gelmez.
- Huni adımları bağımsız sayılır: sohbetsiz doğrudan satın alma olduğundan sipariş sayısı sohbeti aşabilir.

## Hukuki notlar

- Giriş yapmış kullanıcı kimliğinin, kimlik saklamayan sayıma girmesi meşru menfaat kapsamında değerlendirildi. Aydınlatma metninde "hizmetin iyileştirilmesi için toplu kullanım istatistiği" amacı yer almalı (Faz 9 yasal metinler).
- İleride anonim ziyaretçi tekil sayımı (IP karması veya analitik çerezi) istenirse ePrivacy ve KVKK açısından hukukçuyla değerlendirilmeli; çerez kullanılırsa banda onaylı analitik kategorisi eklenir.

> Bu notlar teknik planlama içindir, hukuki danışmanlık değildir.

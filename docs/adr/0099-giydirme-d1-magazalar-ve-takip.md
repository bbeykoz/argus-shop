# ADR-0099: Arayüz giydirme d1 — mağaza dünyası, mağaza sinyalleri ve takip

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça d (birinci yarı)

## Bağlam

Mağaza dünyası trendyol düzenini izler: kartta mağaza adı ve mavi tik, puan, kampanya şeridi, hızlı filtre çipleri, ilan sayfasında mağaza kutusu, mağaza sayfası ve takip. Proje sahibinin kararları (25.12.2026): mağaza takibi kalır; sepette tek ödeme alınır, her ürüne ayrı sipariş ve ayrı escrow açılır. Sepet ödeme katmanına dokunduğu için ayrı PR'dadır (d2).

## Karar

- **Sinyaller saklanmaz, hesaplanır.** `StoreSignalsService` marketteki bütün etkin mağazaların puanını, yorum sayısını, tikini (KYC 2 ve üstü) ve hızlı teslimatını tek sorguyla hesaplar. Sonuç Redis'te `stores.signals.cacheMinutes` tutulur. Önbellekte olmayan mağaza istenirse yeniden hesaplanır.
  - Puan `reviews.minCount` yorumdan az ise yoktur.
  - "Hızlı teslimat": son `storeStats.windowDays` günde ölçülen her kanalın (kargo, dijital) ortalama süresi `fastShippingHours` ve altındadır; en az `minOrders` sipariş gerekir.
- **Arama süzgeçleri:** `freeShipping` belgedeki alandan. `topRated` ve `fast` için uygun satıcıların kimlikleri sorguya `terms` olarak eklenir; puan değişince ilanlar yeniden dizinlenmez. `seller` mağaza içi aramadır; başka marketin ya da bozuk kimlik boş sonuç verir.
- **Oyun ve e-pin mağazalar dünyasında yoktur** (proje sahibinin kararı, 25.12.2026). `store=true` ile gözatmada `digital` kökü (`excludedRootKeys`) süzülür; kategori seçilince ya da metinle arayınca süzülmez. Mağazalar dünyasında ürünü olmayan mağaza öne çıkmaz. E-pin mağazasının kendi sayfası ve oyun dünyası değişmez.
- **Takip:** `StoreFollow (userId, storeUserId)`. `PUT` ve `DELETE /v1/stores/:slug/follow` idempotent. Kendi mağazası takip edilemez. "Takip ediyor muyum" ayrı, kimlikli uçtadır: herkese açık mağaza yanıtı önbelleklenir ve kişiye özel veri içermez.
- **Bildirim:** ilan başına değil, günde en fazla bir özet (`storeNewListings`, kategori `storeFollows`). Varsayılan kanallar uygulama içi ve push; e-posta isteğe bağlı. İş `stores` kuyruğunda, kayıtlı arama özetiyle aynı saatte çalışır.
- **Web:**
  - `ProductCard` `store` kipinde mağaza düzenini çizer; ayrı bir kart kopyası yoktur. Puan ürünün değil mağazanındır, erişilebilir adı "Mağaza puanı"dır.
  - Çipler bağlantıdır, betiksiz çalışır.
  - Mağaza kutusu etkin mağazanın her ilanında (araç dahil) satıcı kartının yerini alır.
  - Sabit özet çubuğu b2'deki bileşendir; ürün sayfasında fotoğraf ve "Satın Al" ile kullanılır.
  - Mağaza sayfasının sekmeleri adrestedir (`?tab=`). Kapak yoksa en yeni dört ürünün fotoğraflarından kolaj çizilir.

## Sonuçlar

- Mağaza sayfasındaki ürünler artık veritabanından değil arama dizininden gelir; yeni ilan dizinlenince (saniyeler) görünür.
- Sinyaller en geç `cacheMinutes` sonra güncellenir.
- Uygun satıcı sayısı on binleri aşarsa `terms` listesi yerine belgeye sinyal alanı yazmak gerekir (Elasticsearch sınırı 65.536 terim).

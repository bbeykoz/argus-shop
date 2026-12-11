# ADR-0056: Doping ve vitrin paketleri

- **Durum:** Kabul edildi
- **Tarih:** 12.12.2026
- **Faz:** 8e

## Bağlam

Doping ve vitrin, ilan pazarlarının komisyon dışındaki ana gelir kalemidir. Satıcı, ilanının daha çok görünmesi için ücret öder. Bu ücretin:

- market bazında ayarlanabilmesi (CLAUDE.md 6.1: doping fiyatları market bazında),
- değiştirilemez defterde izlenmesi (ilke 3),
- KDV'li hizmet geliri olarak aylık faturaya girmesi (ADR-0055),
- ödemenin yalnızca lisanslı ödeme kuruluşu üzerinden alınması (ilke 2)

gerekir. Ücretli öne çıkarma, kullanıcıya reklam olarak açıkça gösterilmelidir (DSA md. 26 ve TR tüketici mevzuatındaki örtülü reklam yasağı).

Proje sahibinin kararları (12.12.2026):

- Paket yok; **tekil ürün + süre** satılır. Satıcı birden fazla ürünü tek ödemede alabilir.
- Arama sonuçlarında **ayrı bir "öne çıkanlar" bandı** gösterilir; organik sıralama bozulmaz.
- Doping geliri satıcının **aylık hizmet faturasına** satır olarak eklenir.
- Doping ücreti **iade edilmez**. İlan satılsa veya yayından kalksa da süre işler.

## Karar

### Ürünler ve yapılandırma

Beş ürün vardır (`PROMOTION_KINDS`):

| Ürün       | Etkisi                                          |
| ---------- | ----------------------------------------------- |
| `SHOWCASE` | Ana sayfa vitrini                               |
| `TOP`      | Arama sonuçlarının üstündeki öne çıkanlar bandı |
| `URGENT`   | Kartta "Acil" etiketi                           |
| `BOLD`     | Kartta kalın başlık                             |
| `FRAME`    | Kartta renkli çerçeve                           |

`markets.config.ts` içinde market başına `promotions`:

- `products`: ürün başına süre seçenekleri (`{ days, priceMinor }`, en fazla 6, gün tekil). Bir ürün listede yoksa o markette satılmaz.
- `maxDaysAhead`: bir ilanın aynı üründe ileriye dönük en uzun süresi (90 gün).
- `topBandSize` (4), `showcaseSize` (8), `rotationMinutes` (10).

Fiyatlar KDV dahildir ve şimdilik yer tutucudur.

### Veri modeli

Migration `20270105090000_faz8e_promotions`:

- `PromotionPurchase`: alım. Kalemler (`items`), tutar, yöntem (`CARD`/`WALLET`), durum (`PENDING`/`PAID`/`FAILED`), sağlayıcı oturumu (`sessionRef`, tekil). İlan başlığı alım anındaki hâliyle saklanır; ilana yabancı anahtar yoktur, çünkü mali kayıttır.
- `ListingPromotion`: ilan + ürün + başlangıç/bitiş. Ödeme tamamlanınca yazılır. `(purchaseId, kind)` tekildir.
- `InvoiceLine.kind` (`COMMISSION`/`PROMOTION`), `orderId` ve `purchaseId` (biri dolu).
- `LedgerAccountType.PROMOTION_REVENUE`.

### Süre hesabı

Aynı üründe süren bir doping varsa yeni süre onun bitişinden başlar (uzatma). Yoksa ödeme anında başlar. Bitiş `maxDaysAhead` sınırını aşarsa alım `promotionTooLong` ile reddedilir. Süre hesabı ödeme tamamlanırken, ilan satırı `FOR UPDATE` ile kilitlenerek yapılır; eşzamanlı iki alım üst üste binmez.

Süre dolunca iş çalışmaz: arama ve kart sorguları bitiş tarihini sorgu anında `now` ile karşılaştırır.

### Ödeme

İki yöntem vardır; ikisi de yalnızca `ACTIVE` ilan için kullanılabilir.

- **Kart:** `PaymentProvider.chargeDirect`, escrow olmayan doğrudan tahsilattır; para ödeme kuruluşunda platformun alt hesabına geçer. Alım `PENDING` yazılır, kullanıcı sağlayıcının sayfasına yönlenir. `payment.succeeded` webhook'u ödeme kaydı bulamazsa `sessionRef` ile doping alımına bakar, tutarı doğrular ve alımı tamamlar. `payment.failed` alımı `FAILED` yapar.
  - Defter: `buyer_payments −`, `promotion_revenue +` (`promotion.card`).
- **Cüzdan:** satıcının çekilebilir bakiyesinden düşülür. Alt üye işyeri satırı, para çekme talebiyle aynı kilitle kilitlenir; bakiye kontrolü ve tamamlama aynı veritabanı işlemindedir.
  - Defter: `seller_available(kullanıcı) −`, `promotion_revenue +` (`promotion.wallet`).

Tamamlama (`fulfillPurchase`) tekrar çalıştırılabilir: durum `PAID` değilse günceller, değilse hiçbir şey yapmaz. Defter kaydının idempotency anahtarı `promotion:<id>:paid`. Alım uç noktası `Idempotency-Key` başlığı ister.

Mutabakat (8b) ödenmiş kart alımlarını sağlayıcı tahsilatı sayar.

### Arama ve gösterim

- Dizin eşleme sürümü 2'ye çıktı: `showcaseUntil`, `topUntil`, `urgentUntil`, `boldUntil`, `frameUntil`. Sürüm değişince dizin arka planda yeniden kurulur (ADR-0019 akışı).
- `ListingPromotion` ekleme tetikleyicisi ilanı arama outbox'ına yazar.
- **Öne çıkanlar bandı:** yalnızca ilk sayfada, aramanın kendi süzgeçleriyle `topUntil > now` ilanlardan `topBandSize` kadarını getirir. Sıra `random_score` ile karışır; tohum `rotationMinutes` dilimine bağlıdır, böylece aynı dilimde sayfa yenilemek sırayı değiştirmez ama ilanlar zamanla döner. Bant organik sonuçları değiştirmez; aynı ilan iki yerde de görünebilir. Bant sorgusu düşerse arama yine döner (bant boş).
- **Vitrin:** `GET /v1/search/showcase`, ana sayfada aynı yöntemle `showcaseSize` ilan.
- **Kart vurguları:** `highlights { urgent, bold, frame }`, hem arama kartlarında hem veritabanından gelen kartlarda (benzer ilanlar, son bakılanlar) sorgu anında hesaplanır.
- Bant ve vitrin "Öne çıkan" başlığı ve "ücretli olarak öne çıkarılmıştır" açıklamasıyla gösterilir (DSA md. 26).

### Fatura

Aylık dönem işi (ADR-0055) dönemdeki ödenmiş doping alımlarını da satır olarak ekler: açıklama ürün ve süre listesi ile ilan başlığıdır, ör. "Vitrin (7 gün), Acil (7 gün) – Yeşil kazak". PDF'te referans sütunu satır türüne göre sipariş veya alım numarasını gösterir; doping satırı olan faturada iade edilmezlik notu yer alır. Bildirim ve e-posta metinleri "komisyon faturası" yerine genel "hizmet faturası" oldu.

### Ekranlar

- Web: İlanlarım'da "Öne çıkar" bağlantısı; öne çıkarma sayfası (ürün ve süre seçimi, canlı toplam, yöntem, iade yok notu, son alımlar); arama bandı; ana sayfa vitrini; kart vurguları.
- Yönetim paneli (`FINANCE`): Doping sayfası (ay ve durum süzgeci, toplam), finans panosunda doping geliri serisi.

## Sonuçlar

- Doping geliri defterde ayrı hesapta izlenir ve finans panosunda ayrı seri olarak görünür.
- Yeni bir ürün ekleme: enum, yapılandırma, dizin alanı ve kart davranışı. Fiyat değişikliği yalnızca yapılandırmadır.
- Organik sıralama ücretten etkilenmez; bu, kullanıcı güveni ve DSA şeffaflığı için bilinçli bir tercihtir.
- İade olmadığı için doping için geri alma defter kaydı yoktur.

## Açık konular

- Cüzdan ödemesinde sağlayıcı tarafında satıcı alt hesabından platform hesabına gerçek transfer komutu yok; şimdilik yalnızca defter kaydı (para çekme ücretiyle aynı yaklaşım). Gerçek sağlayıcı entegrasyonunda eklenmeli.
- Ödemesi tamamlanmayan `PENDING` kart alımları için zaman aşımı işi yok.
- Kategori vitrini (kategori sayfasında vitrin) yok; yalnızca ana sayfa vitrini var.
- Doping başlangıcı ve bitişi için bildirim yok.
- Fiyatlar yer tutucu; iade edilmezlik koşulu kullanıcı sözleşmesine ve mesafeli satış kurallarına göre hukukçuyla netleşmeli.

# ADR-0032: Sipariş akışı, ilan rezervasyonu, kargo adapter'ı ve zamanlayıcılar

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 5c

## Bağlam

ADR-0030 sipariş durum makinesini ve defteri, ADR-0031 ödeme kuruluşu adapter'ını kurdu. 5c bunları kullanıcı akışına bağlar: alıcı "Hemen Al" düğmesinden veya kabul edilen tekliften sipariş açar, öder, satıcı kargolar, kargo teslim eder, alıcı onaylar ya da süre dolunca sistem onaylar.

Proje sahibinin kararları (09.12.2026):

- Kargo ücreti boyut sınıfı tarifesinden gelir: satıcı ilanda paket boyutunu (küçük / orta / büyük) seçer, fiyat market ayarındaki anlaşmalı tarifedir.
- Satıcı varsayılan olarak platformun anlaşmalı gönderi kodunu kullanır; isterse başka yolla gönderip takip numarasını elle girer.
- İlan sipariş açılınca rezerve olur (ödeme süresi boyunca kilitli; ödeme gelmezse yeniden açılır).

## Karar

### Sipariş açma

- `POST /v1/orders/quote`: ödeme sayfası önizlemesi. Tutar `quoteOrder` ile hesaplanır; gösterilen tutar tahsil edilen tutarın aynısıdır.
- `POST /v1/orders` (KYC 1). `Idempotency-Key` başlığı zorunludur; aynı anahtar aynı siparişi döner, başka gövdeyle 422 alır.
- Koşullar:
  - Güvenli ödeme markette açık olmalı. Kaynak market ayarıdır (`payments.enabled`); `PAYMENTS_ENABLED_*` ortam değişkeni bunu geçersiz kılar. Web arayüzü 5f'de açılana kadar ayar kapalıdır.
  - İlan yayında ve fiyatlı olmalı, Güvenli Öde açık olmalı ve seçilen teslim şekli ilanda bulunmalı.
  - Alıcı ilanın sahibi olamaz; taraflar arasında engelleme olmamalı.
  - Satıcının ödeme kuruluşu kaydı etkin olmalı.
- Teklif varsa:
  - Alıcının kendi kabul edilmiş teklifi olmalı.
  - Tutar teklif tutarıdır.
  - Bir teklif yalnızca bir siparişte kullanılır (`Order.offerId` tekil).
- Teslim şekilleri: kargo ve elden teslim. Dijital teslim Faz 6'da gelir.

### Rezervasyon

- İlan durum makinesine `RESERVED` eklendi. Sipariş açılırken ilan koşullu güncellemeyle `ACTIVE → RESERVED` olur. Aynı anda gelen ikinci alıcı 409 alır.
- Veritabanı güvencesi: açık durumdaki siparişler için `listingId` üzerinde kısmi tekil indeks.
- Rezerve ilanın davranışı:
  - Herkese görünür.
  - Arama dizininden düşer, çünkü yalnızca `ACTIVE` dizinlenir.
  - Düzenlenemez ve satıcı işlemlerine kapalıdır.
- Durum makinesi kuralları `listing: 'sold' | 'release'` taşır. Rezerve ilanın sonu sipariş geçişiyle aynı işlemde yazılır:
  - Tamamlanma ilanı `SOLD` yapar.
  - Ödeme süresinin dolması, iptal ve iade ilanı yeniden `ACTIVE` yapar. İlanın süresi geçmişse `EXPIRED` olur.

### Teslim adresi

- TR ve BG adres modeli aynı şemayı kullanır:
  - `ADDRESS`: `Place` kaydı (TR il/ilçe, BG област/град), mahalle/квартал serbest metin, açık adres ve posta kodu.
  - `POINT`: kargo ofisi veya dolabı. Market ayarında açıksa kullanılabilir; BG'de Econt, Speedy ve BOX NOW.
- Posta kodu biçimi ve zorunluluğu market ayarındadır.
- Telefon E.164 biçimine çevrilir.
- Adres siparişte `PiiCrypto` ile şifreli saklanır (KVKK). Satıcı adresi ancak ödemeden sonra görür.

### Kargo

- `CarrierProvider` sözleşmesi: `createShipment` (anlaşmalı gönderi kodu, takip numarası, etiket), `track` (sorgu), `webhook` (imzalı bildirim). Uyarlama market başına `CARGO_PROVIDER_*` değişkeniyle seçilir.
- Markette açık firmalar market ayarındadır: TR Yurtiçi, Aras, MNG, PTT, Sürat; BG Econt, Speedy, BOX NOW.
- `POST /v1/orders/:id/shipment` (satıcı):
  - `PLATFORM` gönderi kodu üretir; sipariş, kargo firması gönderiyi teslim alınca `SHIPPED` olur.
  - `MANUAL` takip numarasını kaydeder; sipariş hemen `SHIPPED` olur ve teslim, firmaya sorgu atılarak izlenir.
  - Teslim noktası seçilmişse gönderi o firmayla gider.
- `POST /v1/shipping/webhooks/:market/:provider` ödeme bildirimleriyle aynı deseni kullanır:
  - İmza ham gövde üzerinden doğrulanır.
  - Bildirim `ShippingWebhookEvent` gelen kutusuna yazılır; tekrar gelen bildirim bir kez işlenir.
  - Aynı bildirim işlenirken gelen kopya 409 alır.
- Takip hareketleri `ShipmentEvent` tablosunda tutulur ve kanıt olarak kullanılır. Gönderi durumu yalnızca ileri gider.
- Hareketlerin siparişe etkisi:
  - Kargo teslim alınca (`ACCEPTED`) sipariş `shipped` olur.
  - Teslim (`DELIVERED`) siparişi `delivered` yapar ve otomatik onay süresi başlar.
  - İade dönüşü (`RETURNED`) yalnızca kaydedilir; akışı Faz 7'de.
- Geliştirme taklidi `DevCarrierProvider`:
  - Gönderi kodu ve takip numarası sipariş kimliğinden türetilir; tekrar güvenlidir.
  - `POST /v1/dev/shipments/:market/:trackingNumber/advance` imzalı bildirim üretir.
  - İmza yardımcısı ödeme taklidiyle ortaktır (`common/dev-signature.ts`).

### Zamanlayıcılar

- Siparişe ayrı gecikmeli iş yazılmaz. BullMQ `order-timers` kuyruğunda market başına tekrarlanan tek bir tarama işi çalışır (`ORDER_TIMER_SWEEP_SECONDS`, varsayılan 60).
- Tarama sırasıyla şunları yapar:
  - Ödeme süresi dolan siparişi düşürür (`paymentExpired`).
  - Kargolama süresi ve ek gün geçen siparişi otomatik iade eder (`autoRefunded`).
  - Onay süresi dolan siparişi otomatik onaylar (`autoApproved`).
  - Elle girilen takip numaralarını sorgular (`trackingPollMinutes`).
  - Süresi geçen `IdempotencyKey` kayıtlarını siler (`IDEMPOTENCY_KEY_TTL_HOURS`).
- Gerekçe: iş kaybolsa da sonraki tarama yakalar; gecikmeli işin iptali ve yeniden zamanlanması gerekmez. Dakika hassasiyeti bu süreler (30 dakika, 2 iş günü, 72 saat) için yeterlidir.
- Olay uygulanamazsa atlanır; sipariş bu arada değişmiş olabilir.

### Diğer uçlar

- `GET /v1/orders?role=buyer|seller`: liste. Satıcı ödenmemiş ve ödenmeden düşmüş siparişi görmez.
- `GET /v1/orders/:id`: ayrıntı, olay geçmişi, gönderi ve adres. Gönderi kodunu ve etiketi yalnızca satıcı görür.
- `POST /v1/orders/:id/pay`: ödeme sayfasını yeniden açar.
- `POST /v1/orders/:id/approve`, `/cancel` (alıcı veya satıcı), `/report`.
- Her görünüm `actions` alanını taşır: kullanıcının şu anda yapabileceği işlemler, durum makinesiyle aynı kurallardan hesaplanır.

## Sonuçlar

- Bir ilanı iki alıcı aynı anda ödeyemez.
- Kargo ücreti ödeme sayfasında baştan bellidir.
- Gerçek kargo firması eklemek için yeni bir `CarrierProvider` alt sınıfı yeterlidir; sipariş, takip ve zamanlayıcılar değişmez.
- Market farkları (firma listesi, tarife, teslim noktası, posta kodu) yalnızca market ayarındadır.

## Teknik borç

- Gerçek kargo firması uyarlamaları ve anlaşmalı tarife yok; parça fiyatları yer tutucudur.
- Sipariş bildirimleri ve ilan formunda paket boyutu ile kargo ödeyen seçimi 5e/5f'de.
- Kargolama süresi yaklaşırken satıcıya uyarı bildirimi 5f'de (bildirim altyapısıyla).
- Ödeme süresi dolan teklifli siparişte teklif yeniden kullanılamaz; alıcı yeni teklif verir.
- BG teslim noktası seçici (harita) web'de yok (5f / Faz 9).
- Kargo bildirimi gelen kutusu için saklama süresi ve temizlik işi yok.

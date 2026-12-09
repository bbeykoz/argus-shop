# ADR-0033: Elden teslim kodu (QR/PIN) ve Bulgaristan kapıda ödeme

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 5d

## Bağlam

Faz 5 kapsamında iki teslim şekli daha var:

- **Elden teslim:** alıcı parayı bloke eder. Buluşmada satıcının gösterdiği tek kullanımlık QR/PIN'i okutarak teslimi onaylar; para o anda satıcıya geçer (FAZLAR.md Faz 5).
- **Bulgaristan kapıda ödeme + kontrol** (наложен платеж с преглед, CLAUDE.md 6.3): alıcı ürünü kurye ofisinde açıp kontrol eder ve beğenirse öder. Kurye tutarı satıcıya aktarır. Komisyon satıcının platform cüzdanından alınır. Defterde `COD_COURIER` tipiyle izlenir.

Proje sahibinin kararları (09.12.2026):

- Elden teslimde ödemeden 7 gün sonra hâlâ teslim yoksa para otomatik iade edilir.
- Kapıda ödeme komisyonu satıcı cüzdanından mahsup edilir; cüzdan eksiye düşebilir.
- Alıcı ürünü almazsa geri dönüş kargosunu satıcı öder (Econt ve Speedy'nin varsayılanı).
- Kötüye kullanım sınırı: alıcı başına en fazla 3 açık kapıda ödemeli sipariş; 90 günde 2 kez teslim almayan alıcıya kapıda ödeme kapanır.

## Karar

### Elden teslim kodu

- PIN saklanmaz. 6 hane, sipariş kimliği ve kod sürümünden (`Order.handoverVersion`) market HMAC anahtarıyla türetilir (`PiiCrypto.hash`, amaç `handover`). Veritabanı sızsa da kod okunamaz. Satıcı kodu tekrar tekrar görebilir.
- QR içeriği `ARGUS-HO:<sipariş kimliği>:<PIN>` biçimindedir. Başka siparişin QR'ı geçmez.
- Uç noktalar:
  - `GET /v1/orders/:id/handover-code` (satıcı)
  - `POST /v1/orders/:id/handover-code/rotate` (satıcı; sürümü artırır, denemeleri sıfırlar)
  - `POST /v1/orders/:id/handover { code }` (alıcı)
- Karşılaştırma sabit zamanlıdır. Yanlış deneme `handoverAttempts` alanında sayılır. Sınır market ayarındadır (`payments.handover.maxAttempts`, 5). Sınır aşılınca kod kilitlenir, satıcı yeni kod üretir.
- Doğru kod `handedOver` geçişini uygular: defterde serbest bırakma, ödeme kuruluşuna APPROVE komutu, ilan satıldı. Hepsi tek işlemde.
- `paid` geçişi elden teslimde `autoRefundAt` = ödeme + `payments.timers.pickupRefundDays` (7) yazar. Zamanlayıcının mevcut `autoRefunded` taraması bunu işler. Alıcı istediği zaman iptal edebilir.

### Kapıda ödeme

- Yeni teslim şekli `CASH_ON_DELIVERY`. Kurallar market ayarındadır (`cashOnDelivery`): açık/kapalı, firmalar (BG Econt ve Speedy), alıcı sınırları, satıcı borç sınırı. TR'de kapalı.
- Kapıda ödeme kargolu teslimin bir türüdür: ilanda kargo seçili olmalı. Satıcının ödeme kuruluşu kaydı gerekmez.
- Sipariş yeni `AWAITING_SHIPMENT` durumuyla açılır. Online ödeme yoktur. Kargolama süresi ve otomatik iptal süresi hemen başlar.
- Satıcı yalnızca platform gönderi kodu oluşturabilir, çünkü kurye tahsil edeceği tutarı bilmelidir. `CarrierProvider.createShipment` girdisi `cashOnDelivery` tutarını taşır.
- Kargo olayları:
  - `ACCEPTED` siparişi `shipped` yapar.
  - `DELIVERED` alıcının kontrol edip ödediği anlamına gelir; `codCollected` uygulanır: sipariş `COMPLETED`, ilan satıldı.
  - `RETURNED` alıcının teslim almadığı anlamına gelir; `codRefused` uygulanır: sipariş `CANCELLED`, ilan yeniden yayına, `codRefusedAt` dolar.
- İptal olayları:
  - Satıcı her zaman iptal edebilir: `codCancelledBySeller`.
  - Alıcı kargolama süresi aşılınca iptal edebilir: `codCancelledByBuyer`.
  - Süre ve ek gün dolunca sistem iptal eder: `codExpired`.
- `delivered` kuralı artık yalnızca kargolu ve dijital teslimde geçerlidir.
- Defter (`order.codCollected`, toplam sıfır):
  - `buyer_payments` −alıcı toplamı
  - `shipping` +alıcıdan alınan kargo
  - `cod_courier` +kuryenin satıcıya aktardığı tutar
  - `platform_commission` +komisyon
  - `seller_available:<satıcı>` −komisyon (cüzdan eksiye düşebilir; borç sonraki satışlardan mahsup edilir)
- Ödeme kuruluşu komutu üretilmez.
- Kötüye kullanım ve risk denetimleri sipariş açılırken yapılır:
  - Alıcının açık kapıda ödemeli sipariş sayısı: `payment.errors.codLimit`.
  - Son dönemdeki ret sayısı: `payment.errors.codBlocked`.
  - Satıcının cüzdan borcu sınırı aşmışsa: `payment.errors.codUnavailable`.
- İptal edilen kapıda ödemeli sipariş satıcıya görünür, çünkü satıcı gönderiyi hazırlamış olabilir.

### Veritabanı

- Migration `20261216090000_faz5d_pickup_cod` ekler:
  - `OrderStatus.AWAITING_SHIPMENT`
  - `LedgerAccountType.COD_COURIER`
  - `Order.handoverVersion`, `handoverAttempts`, `codRefusedAt`
- Açık sipariş tekilliği indeksi yeniden yazıldı: koşul kapalı durumlar üzerinden (`NOT IN ('COMPLETED', 'CANCELLED', 'REFUNDED')`). Bu hem yeni durumu kapsar hem de aynı işlemde yeni enum değeri kullanma kısıtını aşar.

## Sonuçlar

- Elden teslimde para, satıcı ile alıcı yüz yüzeyken ve yalnızca alıcının eylemiyle serbest kalır.
- Bulgaristan'da banka hesabı olmayan alıcı da güvenli alışveriş yapabilir. Nakit platformdan geçmez; platformun hesabında para tutulmaz.
- Kapıda ödemeli siparişler aynı durum makinesi, kargo ve zamanlayıcı altyapısını kullanır.

## Teknik borç

- Gerçek Econt ve Speedy kapıda ödeme ve "kontrol ederek ödeme" seçeneği uyarlaması sözleşmeyle gelecek. Kuryenin satıcıya aktarım raporu ile mutabakat 5e'de.
- Satıcı cüzdanında borç gösterimi ve mahsup kuralları (çekim sırasında borcun düşülmesi) 5e'de.
- Satıcı uygulamasında QR gösterimi ve alıcı uygulamasında QR okuyucu 5f'de (web) ve mobilde.
- Ret sayısı yalnızca alıcı tarafında tutuluyor; satıcı kaynaklı ret (yanlış ürün) Faz 7 uyuşmazlığında ayrışacak.

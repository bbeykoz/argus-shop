# ADR-0045: Uyuşmazlıkta iade kargosu ve satıcının kontrolü

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 7b

## Bağlam

ADR-0044'te satıcı uyuşmazlığı iade adresiyle kabul edebiliyordu. Uyuşmazlık `RETURN_PENDING`
durumunda kalıyordu, para emanetteydi. Ürünün geri gönderilmesi, satıcının ürünü kontrol etmesi
ve iade kargosu ücreti yoktu.

Proje sahibinin kararları (10.12.2026):

- Alıcı iadeyi 5 gün içinde kargoya vermezse uyuşmazlık satıcı lehine kapanır. Sipariş
  onaylanır, para satıcıya geçer. Süre dolmadan alıcıya hatırlatma gider.
- İade satıcıya teslim edildikten sonra satıcı 48 saat içinde kontrol etmezse tam iade yapılır.
- Süreler market ayarıdır.
- İade yalnızca platform kargo koduyla gönderilir. Alıcı satıcının iade adresini açık adres
  olarak görmez, yalnızca gönderi kodunu görür.
- İade kargosu ücretini haksız çıkan taraf öder (ADR-0044).

## Karar

### Veri

- `Shipment.kind`: `OUTBOUND` (satıcıdan alıcıya) veya `RETURN` (alıcıdan satıcıya).
  - Siparişte her türden en çok bir gönderi vardır: `@@unique([orderId, kind])`.
  - Önceki tekil `orderId` kaldırıldı. Mevcut gönderiler `OUTBOUND` sayılır.
  - Sipariş ilişkisi `Order.shipments` oldu.
- `Dispute` alanları:
  - `returnDeadline`: iadeyi kargoya verme süresi.
  - `returnReminderAt`: hatırlatma gönderildi (bir kez).
  - `returnDeliveredAt`: iade satıcıya teslim edildi.
  - `inspectDeadline`: satıcının kontrol süresi.
  - `returnShippingMinor`: satıcıdan alınan iade kargosu ücreti.
- Yeni uyuşmazlık durumları: `RETURN_IN_TRANSIT`, `AWAITING_INSPECTION`.
- Market ayarı `disputes`: `returnShipDays` (5), `returnReminderHours` (24), `inspectHours` (48).
- Göç: `20261227090000_faz7b_return_shipping`.

### Durumlar

| Uyuşmazlık            | Sipariş            | Ne zaman                                                         |
| --------------------- | ------------------ | ---------------------------------------------------------------- |
| `RETURN_PENDING`      | `REFUND_REQUESTED` | Satıcı iade adresiyle kabul etti; alıcı kargoya verecek          |
| `RETURN_IN_TRANSIT`   | `REFUND_REQUESTED` | Kargo firması iadeyi teslim aldı                                 |
| `AWAITING_INSPECTION` | `REFUND_REQUESTED` | İade satıcıya teslim edildi; satıcı kontrol ediyor               |
| `IN_ARBITRATION`      | `DISPUTED`         | Satıcı iadeye itiraz etti veya iade alıcıya geri döndü           |
| `RESOLVED`            | `REFUNDED`         | Satıcı onayladı veya kontrol süresi doldu: tam iade              |
| `RESOLVED`            | `COMPLETED`        | Alıcı süresinde kargoya vermedi: satıcı lehine (`returnExpired`) |

İade süresince siparişin durumu değişmez. İade gönderisinin takip hareketi siparişi değil
uyuşmazlığı ilerletir.

Yeni sipariş olayı `returnExpired`:

- Yalnızca sistem uygular; yalnızca kargolu siparişte.
- Onayla aynı defter kaydı ve kuruluş komutu. İlan "satıldı" olur.
- Satıcı kaynaklı başarısızlık sayılmaz (mağaza istatistikleri).

### Akış

1. Satıcı iade adresiyle kabul eder. `returnDeadline` = kabul anı + `returnShipDays` gün.
2. Alıcı `POST /v1/orders/:id/dispute/return` ile kargo firması seçer.
   - Gönderi satıcının şifreli iade adresine açılır. Satıcı teslim noktası seçtiyse gönderi o
     firmayla gider.
   - Alıcıya gönderi kodu ve takip numarası döner; adres dönmez.
   - Kuruluşa giden anahtar `return:<sipariş>`. Aynı istek mevcut gönderiyi döner.
3. Takip hareketleri (bildirim veya geliştirme ucu) `ShippingService.applyUpdate` üzerinden
   `DisputesService.returnTracked` çağırır:
   - Teslim alındı veya yolda: `RETURN_IN_TRANSIT`.
   - Teslim edildi: `AWAITING_INSPECTION`. Kontrol süresi bildirimin işlendiği andan başlar;
     geç gelen hareket süreyi kısaltmaz. Satıcıya bildirim gider.
   - Alıcıya geri döndü (teslim edilemedi): hakem (`disputeEscalated`, sistem).
   - Tekrar gelen veya sırası bozuk hareket durumu geri almaz.
4. Satıcı kontrol eder:
   - `POST return/received`: tam iade (`disputeRefunded`) ve iade kargosu ücreti.
   - `POST return/rejected`: açıklama ve en az bir kanıt; hakeme geçer. Satıcı bu aşamada kanıt
     yükleyebilir.

### Zamanlayıcılar

Mevcut sipariş taramasında:

- Kargolama süresine `returnReminderHours` kala alıcıya bir kez hatırlatma. İşaret koşullu
  güncellemeyle konur; iki tarama iki kez hatırlatmaz.
- Kargolama süresi doldu:
  - Gönderi kaydı kargoda görünüyorsa veya kargo firması sorgusu bir hareket döndürüyorsa iade
    yolda sayılır. Bu, süre dolmadan kargoya verilip bildirimi gecikmiş iadeyi korur.
  - Değilse `returnExpired`: satıcı lehine kapanır (`SELLER_FAVOR`).
- Kontrol süresi doldu: tam iade ve iade kargosu ücreti.

### İade kargosu ücreti

İadeyle biten uyuşmazlıkta satıcı haksız çıkmıştır ve ücreti öder:

- Tutar: anlaşmalı tarife, siparişin paket boyutu (`shipping.parcelPrices`; boyut yoksa `M`).
- Defter: satıcı bakiyesi −ücret, kargo hesabı +ücret. Anahtar `dispute:<id>:returnShipping`;
  iade geçişiyle aynı işlemde.
- Satıcı bakiyesi eksiye düşebilir; sonraki satışlardan mahsup edilir (kapıda ödeme
  komisyonundaki gibi, ADR-0033).
- Tutar yalnızca satıcıya gösterilir.

Hakemin alıcıyı haksız bulduğu durumda ücretin alıcının iadesinden düşülmesi 7c'de.

### Bildirimler

Üç dilde, uygulama içi ve e-posta:

- `disputeAccepted` metni: alıcı sipariş sayfasından iade kodunu alır.
- `disputeReturnSoon` (alıcıya, kalan saat).
- `disputeReturnDelivered` (satıcıya, kontrol süresi).
- `disputeReturnExpired` (alıcıya); satıcıya `orderCompleted`.

## Sonuçlar

- Alıcı satıcının adresini hiç görmez. Satıcının adresi yalnızca kargo firmasına gider.
- İade kargosu yolda kaldığı sürece (teslim veya geri dönüş bildirimi gelmezse) uyuşmazlık
  `RETURN_IN_TRANSIT` durumunda bekler. Kayıp gönderi için süre yok; hakem 7c'de bu kuyruğu da
  görmeli.
- Kod alınıp kullanılmayan iade gönderisi kargo firmasında iptal edilmiyor (dev sağlayıcıda
  iptal yok). Gerçek sağlayıcı entegrasyonunda iptal çağrısı eklenmeli.
- Gidiş kargosu tam iadede kimseden alınmıyor: alıcı ödediği tutarın tamamını geri alır ve
  kargo hesabına kayıt düşmez. Bu davranış ADR-0044'ten beri böyle; karar 7c'de netleşmeli.

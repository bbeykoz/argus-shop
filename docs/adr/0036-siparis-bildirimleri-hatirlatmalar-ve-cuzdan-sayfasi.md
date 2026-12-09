# ADR-0036: Sipariş bildirimleri, süre hatırlatmaları ve cüzdan sayfası

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 5g

## Bağlam

FAZLAR.md Faz 5'e göre her durum geçişi kullanıcıya bildirim üretmeli. Kargolama süresi
aşılmadan önce satıcı uyarılmalı. Satıcı cüzdanının API'si 5e'de hazırdı (ADR-0034), ama web'de
cüzdan sayfası yoktu. Bildirim merkezi Faz 4e'den beri var (ADR-0028): kategori, kanal tercihi,
e-posta ve SMS kuyruğu, sessiz saatler.

Proje sahibinin kararları (09.12.2026):

- Sipariş bildirimlerinde uygulama içi ve e-posta kilitli, push ve SMS isteğe bağlı (5f'de
  alındı).
- Hatırlatma kargolama süresinin ve onay süresinin dolmasından 24 saat önce gider.
- SMS yalnızca kritik olaylarda: "ürününüz satıldı, gönderin" (ödeme ve kapıda ödemeli sipariş),
  kargolama süresi hatırlatması ve "siparişiniz teslim edildi".

## Karar

### Bildirim kategorisi ve türleri

- Yeni kategori `orders`. Market ayarında
  `available: [inApp, email, sms, push]`, `defaults: [inApp, email, push]`,
  `locked: [inApp, email]`. SMS kullanıcı açarsa gider; günlük üst sınır ve sessiz saatler
  Faz 4e'deki gibi geçerlidir.
- Türler: `orderPaid`, `orderCodPlaced`, `orderShipped`, `orderDelivered`, `orderCompleted`,
  `orderCancelled`, `orderIssueReported`, `shipDeadlineSoon`, `approveDeadlineSoon`,
  `withdrawalPaid`, `withdrawalRejected`.
- Veri: herkese açık sipariş kimliği, ilan başlığı (sipariş anındaki), tutar ve hatırlatmada
  kalan saat. Tutar alıcıya ödediği toplam, satıcıya kazancıdır. Metin istemcide ve şablonda
  kullanıcının dilinde üretilir; tutar `formatMoney` ile biçimlenir.
- Hedef sayfa: sipariş bildirimleri `order` (sipariş ayrıntısı), çekim bildirimleri
  `accountWallet`.
- Her türün e-postası var (`email.<tür>`), alt notu "kapatılamaz" der ve platform dışı ödeme
  uyarısını tekrarlar.

### Kime ne gider

`ORDER_NOTICES` tablosu olaydan bildirim türüne ve alıcıya eşler:

| Olay                                                     | Tür                  | Alıcı                           |
| -------------------------------------------------------- | -------------------- | ------------------------------- |
| `paid`                                                   | `orderPaid`          | satıcı                          |
| kapıda ödemeli sipariş açıldı                            | `orderCodPlaced`     | satıcı                          |
| `shipped`                                                | `orderShipped`       | alıcı                           |
| `delivered`                                              | `orderDelivered`     | alıcı                           |
| `approved`, `autoApproved`, `handedOver`, `codCollected` | `orderCompleted`     | satıcı                          |
| `issueReported`                                          | `orderIssueReported` | satıcı                          |
| iptal, iade, kapıda ödeme iptali ve süre dolması         | `orderCancelled`     | karşı taraf; sistemse iki taraf |
| `codRefused`                                             | `orderCancelled`     | satıcı                          |

Ödeme süresinin dolması (`paymentExpired`) bildirim üretmez. Satıcı siparişi hiç görmedi, alıcı
ödeme sayfasından kendisi ayrıldı.

### Nerede üretilir

- `OrderNotifier`, `OrderTransitions.apply` işlemi kaydedildikten sonra, işlem dışında çağrılır.
  Tekrar gelen olay (`replayed`) yeniden bildirim üretmez.
- `notifySafely` kullanılır: bildirim hatası durum geçişini bozmaz, yalnızca loglanır.
- Çekim bildirimleri `PaymentCommandsService.executePayout` (ödendi), `failPayout` ve
  `WithdrawalsService.reject` (iade edildi) içinde, yine işlemden sonra. Yalnızca durum gerçekten
  değiştiyse gider.

### Süre hatırlatmaları

- `Order.shipReminderAt` ve `Order.approveReminderAt` eklendi (migration
  `20261218090000_faz5g_order_reminders`). Hatırlatma bir kez gider.
- Sipariş zamanlayıcısının taraması (`OrderTimersService.sweep`) kalan süresi market ayarındaki
  `payments.timers.reminderHours` (24) kadar veya daha az olan siparişleri bulur:
  - kargolama: `PAID` veya `AWAITING_SHIPMENT`, `shipDeadline` gelecekte;
  - onay: `DELIVERED`, `approveDeadline` gelecekte.
- İşaret koşullu güncellemeyle konur (`where: { marker: null }`). Eş zamanlı iki tarama aynı
  siparişi iki kez hatırlatmaz. Bildirim işaretten sonra gider; işaretten sonra çökme olursa
  hatırlatma kaybolur, ama tekrarlanmaz. Hatırlatma kritik değildir, bu tercih edildi.
- Toplam süresi hatırlatma penceresinden kısa olan sipariş (ör. 24 saatlik dijital onay)
  işaretlenir ama bildirim almaz. Teslim bildirimi zaten aynı anda gitmişti.
- Metin süreyi saat olarak verir ("24 saat içinde"). Tarih biçimlendirme ve saat dilimi sorunu
  yok.

### Cüzdan sayfası

- `/hesabim/cuzdan` (bg `/profil/portfeyl`, en `/account/wallet`); hesap menüsünde "Cüzdanım".
- Özet: çekilebilir, onay bekleyen (emanetteki siparişlerin satıcı payı), gönderiliyor (işlenen
  çekim) ve varsa kapıda ödeme komisyon borcu.
- Para çekme formu: tutar kullanıcının dilinde yazılır (`1.187,97`), sunucuda
  `parseAmountInput` ile alt birime çevrilir. Varsayılan değer çekilebilecek en yüksek tutardır
  (bakiye eksi ücret). `Idempotency-Key` sayfa çizilirken üretilir. Form sayfanın her
  çiziminde yeni anahtarla yeniden kurulur.
- Satıcı hesabı hazır değilse form yerine doğrulama sayfasına bağlantı; açık çekim varsa bilgi
  notu; bakiye alt sınırın altındaysa açıklama.
- Çekim geçmişi (durum rozeti) ve hareketler. Defter kaydı türleri etikete çevrilir: satış
  kazancı, kapıda ödeme komisyonu, para çekme, çekim iadesi, diğer. Hareketler sayfalıdır
  (`cursor`).

## Sonuçlar

- Satıcı satışı zilde, e-postada ve isterse SMS'te hemen öğrenir. Kargolama süresi dolmadan bir
  gün önce uyarılır. Alıcı otomatik onaydan önce son kez uyarılır.
- Bildirim kategorisi kilitli olduğu için kullanıcı sipariş e-postalarını kapatamaz. Tercih
  ekranında kilit simgesiyle görünür.
- Faz 5 kapanır. Kabul kriterlerinin kanıtı `docs/ILERLEME.md`'de.

## Açık konular

- Gerçek ödeme kuruluşunun sandbox'ı sözleşmeden sonra; akış şimdilik geliştirme taklidiyle
  doğrulandı.
- Dekont ve fatura PDF'i (FAZLAR "fatura ve dekontlar") Faz 8'de e-fatura/e-arşivle.
- Hatırlatma yeniden gönderimi (çökme sonrası) yok.

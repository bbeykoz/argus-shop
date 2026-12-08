# ADR-0028: Bildirim merkezi (uygulama içi, e-posta, SMS, push; outbox ve tercihler)

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 4e

## Bağlam

Faz 4 bir bildirim merkezi ister: uygulama içi, push (FCM/APNs), e-posta ve SMS. Kullanıcı tercihleri kanal bazında ayarlanabilmelidir.

Bu fazdan önce bildirimler dağınıktı:

- Fiyat düşüşü ve kayıtlı arama özetleri e-postayı doğrudan gönderiyordu.
- İşlem e-postaları (doğrulama, şifre sıfırlama) süreç belleğinde bekliyordu; süreç çökerse kayboluyordu (Faz 1 teknik borcu).

Proje sahibinin kararları (09.12.2026):

- Yeni mesaj e-postası: ileti 15 dakika okunmazsa gider, sohbet okunana kadar sohbet başına bir kez.
- SMS yalnızca teklif bildirimlerinde seçilebilir ve varsayılan kapalıdır. Kullanıcı başına günlük üst sınır vardır.
- SMS ve push 22:00–08:00 arasında gönderilmez, sabaha ertelenir. E-posta ve uygulama içi bildirim etkilenmez.

## Karar

### Model

Bildirim, alıcının kendi marketinin veritabanında tutulur. Pazarlar arası sohbette de bu kural geçerlidir: TR ilanına yazan BG alıcıya giden bildirim BG veritabanındadır.

- `Notification`: `type`, `data` (JSON) ve `inApp` alanları. Metin saklanmaz; okunurken kullanıcının dilinde üretilir. 90 gün sonra silinir (market ayarı).
- `NotificationDelivery`: kanal başına bir gönderim kaydı (outbox). Alanlar `status` (`PENDING`, `SENT`, `SKIPPED`, `FAILED`), `dueAt`, `attempts`, `reason` ve `groupKey`.
- `NotificationPreference`: yalnızca kullanıcının varsayılandan farklı seçimi (kategori × kanal).
- `PushDevice`: platform ve token. Token şifreli saklanır, tekillik HMAC özetiyle sağlanır. Aynı token başka hesapla kaydedilirse o hesaba taşınır.

### Türler ve kategoriler

Tür tek bir olaydır. Kategori, kullanıcının tercih ettiği gruptur.

| Kategori        | Türler                                                              | Seçilebilir kanallar             | Varsayılan                  |
| --------------- | ------------------------------------------------------------------- | -------------------------------- | --------------------------- |
| `messages`      | `messageNew`                                                        | e-posta, push                    | e-posta, push               |
| `offers`        | `offerReceived`, `offerCountered`, `offerAccepted`, `offerRejected` | uygulama içi, e-posta, SMS, push | uygulama içi, e-posta, push |
| `priceDrops`    | `priceDrop`                                                         | uygulama içi, e-posta, push      | uygulama içi, e-posta       |
| `savedSearches` | `savedSearch`                                                       | uygulama içi, e-posta, push      | uygulama içi, e-posta       |
| `security`      | `newSignIn`, `passwordChanged`                                      | uygulama içi, e-posta (kilitli)  | ikisi de                    |

- Kategoriler, kanallar, varsayılanlar, kilitli kanallar, mesaj e-postası gecikmesi, SMS sınırı, sessiz saatler ve saklama süresi `markets.config.ts` içindeki `notifications` alanındadır.
- Yeni mesaj zil listesine girmez. Gelen kutusu rozeti bu işi görür; her ileti için ayrı zil kaydı gürültü olurdu.
- Teklif geri çekme bildirilmez.
- Güvenlik e-postası kimlik akışından hemen gider (ADR-0006). Bildirim merkezi bu kategoride yalnızca uygulama içi kayıt üretir.

### Akış

1. Olay `NotificationsService.notify(alıcı, { type, data, group })` çağırır.
   - Mesajlaşma `publishMessage` içinden çağırır (`MessagingNotifier`).
   - Özetler (`PriceDropService`, `SavedSearchDigestService`) ve kimlik akışı da aynı servisi kullanır.
2. Servis açık kanalları seçer. Sırasıyla bakılanlar:
   - hesap durumu (etkin veya kısıtlı);
   - tercih ve kilitli kanallar;
   - doğrulanmış e-posta ve telefon;
   - kayıtlı push cihazı;
   - grup kuralı.
3. Bildirim ve gönderim kayıtları tek işlemde yazılır.
   - Mesaj e-postasının `dueAt` değeri 15 dakika sonradır.
   - SMS ve push, sessiz saatteyse saatin bitişine ertelenir (market saat dilimiyle).
4. Her gönderim BullMQ `notifications` kuyruğuna gecikmeli iş olarak eklenir. İş kimliği `deliver-<kayıt>` olduğu için aynı kayıt kuyrukta iki kez yer almaz.
5. Uygulama içi bildirim gerçek zamanlı kanala yayınlanır (`notification:new`, okunmamış sayısıyla).
6. Worker yalnızca `PENDING` kaydı işler:
   - Sohbet bildiriminde alıcı sohbeti bildirimden sonra okuduysa kayıt `SKIPPED` (`read`) olur. "15 dakika okunmazsa e-posta" kuralı bu denetimle sağlanır.
   - SMS günlük sınırı Redis sayacıyla, market gününe göre sayılır.
   - Push geçersiz token dönerse cihaz kaydı silinir.
   - Hata deneme sayısını artırır ve üstel beklemeyle yeniden denenir (6 deneme). Denemeler bitince kayıt `FAILED` olur.
7. Tarama işi 5 dakikada bir, vakti 2 dakikadan fazla geçmiş `PENDING` kayıtları yeniden kuyruğa koyar. Kuyruğa yazılamamış veya kaybolmuş işler böyle tamamlanır. Günlük temizlik işi saklama süresi dolan bildirimleri siler.

Grup kuralı: yeni mesajda `groupKey = c:<sohbet>` olur. Alıcının son okumasından bu yana aynı grupta bekleyen veya gönderilmiş e-posta ya da push varsa yenisi oluşturulmaz.

İçerik kuralları:

- Mesaj metni e-postaya ve push'a konmaz; yalnızca gönderen adı ve ilan adı yer alır. Oltalama metni (IBAN, dış bağlantı) sohbet dışına taşınmaz.
- Bildirim e-postalarının sonunda "Argus e-postadaki bir bağlantıyla ödeme istemez" uyarısı vardır.

### İşlem e-postaları

`MailService.sendInBackground` artık BullMQ `mail` kuyruğuna yazar ve worker yeniden deneyerek gönderir (6 deneme).

- Kuyruğa 5 saniyede yazılamazsa e-posta doğrudan gönderilir.
- İş verisi gönderilince silinir; başarısız işler 1 gün sonra silinir.
- `MAIL_QUEUE_ENABLED=false` doğrudan gönderir (birim testleri).

### Push

`PushProvider` adaptörü ve `dev` taklidi (yalnızca loglar) eklendi. Gerçek FCM ve APNs Faz 9'da mobil uygulamayla gelecek; `PUSH_PROVIDER=dev` üretimde yalnızca `ALLOW_DEV_PROVIDERS=true` ile açılır.

Cihaz kaydı uçları hazırdır: `POST /v1/devices` ve `DELETE /v1/devices/:id`.

### API ve web

- `GET /v1/notifications?before=` (sayfalı) ve `GET /v1/notifications/unread`.
- `POST /v1/notifications/:id/read` ve `POST /v1/notifications/read-all`. Okununca diğer sekmelere `notification:read` gider.
- `GET /v1/notifications/preferences` ve `PUT /v1/notifications/preferences`.
- Web:
  - üst menüde zil ve canlı okunmamış sayısı;
  - bildirim listesi: `/bildirimler`, `/izvestiya`, `/notifications`;
  - tercih tablosu: `/hesabim/bildirimler`, `/profil/izvestiya`, `/account/notifications`.
- Zil ve sohbet ekranı sekme başına tek soketi paylaşır (`shared-socket.ts`).

## Sonuçlar

- Bildirim kaybolmaz: kayıt veritabanında, kuyruk yalnızca tetikleyicidir.
- Aynı bildirim iki kez gitmez: yalnızca `PENDING` kayıt gönderilir ve iş kimliği tekildir.
- Açık riskler:
  - Bir worker gönderdikten sonra, durumu yazmadan çökerse aynı kayıt bir kez daha gidebilir ("en az bir kez").
  - Kuyruktaki e-posta iş verisi gönderilene kadar Redis'te alıcı adresini ve içeriği taşır. Redis yalnızca iç ağdadır; veri gönderimden sonra silinir.
- CLI ve HTTP sunucusu olmayan süreçlerde canlı yayın atlanır; kullanıcı sayfayı açınca bildirimi görür. İleride `@socket.io/redis-emitter` ile giderilebilir.
- SMS ve push metinleri ilan başlığını içerir. Başlık moderasyondan geçmiş kullanıcı içeriğidir.

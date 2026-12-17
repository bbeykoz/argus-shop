# ADR-0062: Destek talepleri ve canlı destek

- **Durum:** Kabul edildi
- **Tarih:** 17.12.2026
- **Faz:** 8j

## Bağlam

Kullanıcının platforma ulaşabildiği yapılandırılmış bir kanal yoktu. Var olanlar ilan şikâyeti, uyuşmazlık, DSA bildirimi ve aracılı hesap devrindeki üçlü sohbetti (ADR-0041). Hesap, ödeme, para çekme ve teknik sorunlar için bir yol gerekiyordu. Faz 8 kararı (11.12.2026): platformun kendi talep (ticket) sistemi ve dış canlı destek aracı için bir adapter (Crisp, Intercom vb.), geliştirmede stub.

Proje sahibinin kararları (17.12.2026):

- **Talep sahibi:** yalnızca giriş yapmış kullanıcı. Giriş yapamayan kişi için DSA bildirimi ve yasal iletişim adresi vardır.
- **Canlı destek penceresi:** tıklayınca yüklenir. Önceden dış betik yoktur, bu yüzden çerez onayı gerekmez ve sayfa hızı korunur. Pencere yalnızca giriş yapmış kullanıcıya ve çalışma saatinde açılır.
- **Kapanış:** görevli yanıtından sonra kullanıcı 7 gün yazmazsa talep kapanır. Kapanan talep bir kez 1–5 puanlanır.

## Karar

### Yapılandırma

`markets.config.ts` içinde market başına `support`. Değerler TR ve BG için aynı.

| Alan                 | Değer               | Anlamı                                                          |
| -------------------- | ------------------- | --------------------------------------------------------------- |
| `enabled`            | true                | Kapalıyken uçlar 503 döner                                      |
| `categories`         | 6 konu              | ACCOUNT, ORDER, PAYMENT, LISTING, TECHNICAL, OTHER              |
| `maxOpenPerUser`     | 5                   | Aynı anda kapanmamış en çok talep                               |
| `firstResponseHours` | 24                  | Görevli yanıt hedefi (SLA)                                      |
| `autoCloseDays`      | 7                   | Görevli yanıtından sonra sessizlikte kapanma                    |
| `subjectMax`         | 120                 | Konu uzunluğu                                                   |
| `messageMax`         | 5000                | İleti uzunluğu                                                  |
| `attachments`        | 5 dosya, 10 MB      | Bir iletide en çok dosya; görsel ve PDF üst sınırı              |
| `liveChat`           | Pzt–Cum 09:00–18:00 | Canlı destek çalışma saatleri (market saat dilimi, bitiş hariç) |

Yeni bildirim kategorisi `support`: uygulama içi, e-posta ve push. Uygulama içi bildirim kapatılamaz.

### Veri modeli

Talep kullanıcının marketinde tutulur.

- **`SupportTicket`:**
  - konu, dil, durum, öncelik;
  - isteğe bağlı sipariş ve ilan bağı;
  - üstlenen görevli (`assigneeId` + `assigneeMarket`; başka marketin personeli olabilir);
  - `respondBy` (SLA), ilk yanıt zamanı, son kullanıcı ve görevli iletisi;
  - kapanış (zaman, kim), memnuniyet puanı.
  - Market içinde artan `number`; gösterim `D-000123`.
- **`SupportMessage`:** yazar `USER`, `STAFF` veya `SYSTEM`. `internal` görevli notudur, kullanıcıya hiç dönmez. Sistem iletisinde metin yerine çeviri anahtarı tutulur (`closedByUser`, `closedByStaff`, `closedAuto`).
- **`SupportAttachment`:** işlenmiş dosyanın gizli anahtarı, türü ve boyutu.

CHECK kısıtları:

- Konu ve ileti boş olamaz.
- Puan 1–5 olur ve yalnızca kapanmış talepte bulunur.
- Kapanış alanları durumla tutarlıdır.
- İç not yalnızca görevliden gelir.

### Durumlar

| Durum          | Anlamı                                  | Geçiş                                                      |
| -------------- | --------------------------------------- | ---------------------------------------------------------- |
| `OPEN`         | Görevli yanıtı bekleniyor               | Açılış, kullanıcı iletisi                                  |
| `PENDING_USER` | Görevli yanıtladı, kullanıcı bekleniyor | Görevli yanıtı (iç not durumu değiştirmez)                 |
| `CLOSED`       | Son durum                               | Kullanıcı veya görevli kapatır; 7 gün sessizlikte otomatik |

Kapanan talebe yazılmaz; sorun sürerse kullanıcı yeni talep açar. Tek talepte en çok 200 ileti olur.

SLA: `respondBy`, kullanıcının ilk yanıtsız iletisinden itibaren `firstResponseHours` sonrasıdır. Görevli yanıtlayınca boşalır. Kuyruk bu alana göre sıralanır; süresi geçenler işaretlenir ve sayılır.

### Uçlar

Kullanıcı (`/v1/support`). Askıdaki ve kısıtlı hesap da kullanır: hesap sorunları bu kanaldan çözülür.

| Uç                              | İş                                                    |
| ------------------------------- | ----------------------------------------------------- |
| `POST uploads`                  | İmzalı yükleme adresi (görsel veya PDF)               |
| `GET tickets?view=open\|closed` | Talepler                                              |
| `POST tickets`                  | Talep açar (ilk ileti, ekler, sipariş/ilan bağı)      |
| `GET tickets/:id`               | Talep ve iletiler (iç notlar hariç), yapılabilecekler |
| `POST tickets/:id/messages`     | Kullanıcı iletisi; talep yeniden `OPEN`               |
| `POST tickets/:id/close`        | Kullanıcı kapatır                                     |
| `POST tickets/:id/rating`       | Kapanan talebe bir kez puan ve isteğe bağlı not       |
| `GET live-chat`                 | Canlı destek durumu, pencere ayarı ve kimlik imzası   |

Bağlanan sipariş kullanıcının olmalıdır (alıcı veya satıcı). Bağlanan ilan kullanıcının kendi ilanı olmalıdır; başkasının ilanı için şikâyet akışı vardır.

Görevli masası (`/v1/admin/:market/support`, `SUPPORT` rolü, yalnızca yetkili olunan market):

- `GET /` kuyruk:
  - `unassigned`: sahipsiz ve yanıt bekleyen;
  - `mine`: görevlinin süren talepleri;
  - `open`: kapanmamış tümü;
  - `closed`: kapananlar.
  - Konu süzgeci; sahipsiz, süresi geçen ve "bende" sayaçları.
- `GET /:id`: kullanıcı (ad, durum, dil), bağlı sipariş ve ilan, iç notlar dahil iletiler, yapılabilecekler.
- `POST /:id/claim` ve `/:id/release`.
- `POST /:id/messages` (`internal: true` iç not).
- `PATCH /:id` (öncelik, konu).
- `POST /:id/close` (isteğe bağlı son yanıt).

Sahiplik kuralları:

- Kullanıcıya yanıt talebi üstlenen görevlinindir. Sahipsiz talebi yanıtlayan görevli talebi üstlenir.
- Başkasının talebine yalnızca `ADMIN` yanıt verir ve talebi bırakabilir.
- İç not her görevliye açıktır.
- Üstlenme, bırakma, güncelleme ve kapatma denetim kaydına yazılır (`support.ticket_*`). Başka marketten çalışan görevli için `actorMarket` eklenir.

Kullanıcı görevlinin adını görmez; yanıtlar "Argus Destek" olarak gösterilir.

### Ekler

Kalıp uyuşmazlık kanıtıyla aynıdır (ADR-0044):

1. Tarayıcı imzalı adresle kullanıcıya özel geçici öneke yükler: `uploads/support/{market}/{userId}/`.
2. İleti gönderilince dosya doğrulanır ve gizli kalıcı yere taşınır: `support/{market}/{userId}/`.
   - Görsel çözülüp yeniden kodlanır: yön ve konum dahil meta veri temizlenir, WebP olur.
   - PDF baş baytlarından (`%PDF-`) doğrulanır.
3. Geçersiz dosya silinir ve istek 422 ile reddedilir; o ana kadar taşınanlar da silinir.
4. Kayıt yazılamazsa taşınan dosyalar silinir.

İndirme adresleri 10 dakikalık imzalıdır. PDF `Content-Disposition: attachment` ile verilir; tarayıcıda açılmaz.

### Otomatik kapanma

`support` kuyruğunda saatlik iş vardır (`JOBS_WORKER_ENABLED`). Görevli yanıtından `autoCloseDays` sonra kullanıcı yazmadıysa iş talebi kapatır:

- sistem iletisi yazılır;
- kullanıcıya `supportClosed` bildirimi gider.

Her talep koşullu güncellenir (`PENDING_USER` ve aynı `lastStaffAt`). Bu yüzden iş tekrar çalıştırılabilir ve arada yazan kullanıcı kazanır.

### Bildirimler

Bildirimler üç dildedir ve hepsi talep sayfasına gider:

- `supportReplied`: görevli yanıtı.
- `supportClosed`: görevli kapatması veya otomatik kapanma (gün sayısıyla).

E-postalarda "Argus destek ekibi şifre, kart bilgisi veya doğrulama kodu istemez" notu vardır (oltalama, CLAUDE.md 1.3).

### Canlı destek

`LiveChatProvider` adapter'ı `LIVE_CHAT_PROVIDER` ile seçilir:

| Değer  | Davranış                                                                                     |
| ------ | -------------------------------------------------------------------------------------------- |
| `dev`  | Taklit: dış betik yok, web kendi panelini gösterir (üretimde yalnızca `ALLOW_DEV_PROVIDERS`) |
| `none` | Kapalı                                                                                       |

Gerçek araç (Crisp, Intercom vb.) sözleşmeyle eklenir: sınıfı genişletir, site kimliğini ve betik adresini verir.

`GET /v1/support/live-chat` iki biçimde yanıt verir:

- **Açık:** `available: true` ve pencere ayarı: araç, site kimliği, betik ve kullanıcı.
  - Kullanıcı alanında herkese açık kimlik, görünen ad ve dil gider; e-posta gönderilmez.
  - `hash` = HMAC-SHA256(`LIVE_CHAT_IDENTITY_SECRET`, kullanıcı kimliği). Araç kimliği bununla doğrular; başkası adına sohbet açılamaz.
- **Kapalı:** `available: false` ve neden (`disabled`, `outsideHours`). Saat dışında web kullanıcıyı talep açmaya yönlendirir.

Çalışma saati market saat diliminde, ISO hafta günüyle hesaplanır.

### KVKK

- **Dışa aktarma:** talepler, iletiler (iç notlar hariç), ek sayısı ve puan.
- **Anonimleştirme:** talepler, iletiler ve ek dosyaları silinir.
- Görevli iletilerinde yalnızca görevli kimliği kalır.

### Web ve yönetim paneli (8j-2)

**Web (Hesabım > Destek):**

- Liste: açık ve kapalı talepler, durum rozeti, son güncelleme.
- Yeni talep: konu, başlık, açıklama, en çok 5 görsel veya PDF.
  - Dosyalar seçilince tek tek imzalı adrese yüklenir; form yalnızca yükleme anahtarlarını gönderir.
  - Sipariş sayfasındaki "Destek talebi aç" bağlantısı siparişi bağlı getirir (`?order=`); konu `ORDER` seçilir. Bağın sahipliğini API denetler.
- Yazışma: kullanıcı, görevli ve sistem iletileri; ekler; otomatik kapanma tarihi; yanıt, kapatma ve 1–5 puan.
- Görevli adı kullanıcıya gösterilmez; görevli iletisi "Argus Destek" olarak görünür.

**Canlı destek düğmesi:** proje sahibinin kararıyla her sayfada sağ altta yüzen düğme.

- Yalnızca giriş yapmış kullanıcıya ve market ayarında destek ile canlı destek açıksa çizilir.
- Sayfa yükünde istek ve dış betik yoktur. Düğmeye basılınca `GET /v1/support/live-chat` sorulur.
- Açıksa aracın betiği o anda eklenir (`dev` taklidinde web kendi panelini gösterir). Saat dışıysa çalışma saatleri ve talep açma bağlantısı gösterilir.

**Yönetim paneli (SUPPORT rolü, "Destek" menüsü):**

- Kuyruk: atanmamış, benim, açık, kapalı; konu süzgeci; süresi geçen ve atanmamış sayaçları; süresi geçen talepte rozet.
- Talep ekranı: yazışma (iç notlar ayrı renkte), kullanıcı ve bağlı sipariş/ilan, üstlen/bırak, yanıt veya iç not, öncelik ve konu, kapatma (isteğe bağlı son yanıt).
- Düğmeler API'nin döndürdüğü `actions` listesine göre çizilir; kural tek yerde (API) kalır.
- Talep başka görevlideyse form yalnızca iç not yazar.

## Sonuçlar

- Destek yazışması platform içinde kalır ve denetlenebilir. Görevli kimliği kullanıcıya gösterilmez.
- Canlı destek aracı değişse de uçlar ve web aynı kalır; yalnızca adapter eklenir.
- Mesaj metni taranmaz. Destek kanalı kullanıcı ile platform arasındadır; kullanıcı kendi IBAN'ını veya telefonunu bir sorunu çözmek için paylaşabilir. Kimlik avına karşı e-posta notu ve web'deki uyarı kullanılır.
- Görevli ek yükleyemez; yalnızca metin yazar.
- SLA saat bazlıdır; çalışma saatlerine göre işlemez.
- Mobil destek ekranları ve canlı destek düğmesi Faz 9'dadır.

## Hukuki notlar

- 6563 ve AB tüketici hukuku, aracı hizmet sağlayıcının erişilebilir bir iletişim kanalı sunmasını ister; talep sistemi bunu karşılar. DSA md. 12 (tek iletişim noktası) için yasal sayfalara (Faz 9) destek bağlantısı eklenecek.
- KVKK ve GDPR erişim hakkı kapsamında görevli iç notlarının dışa aktarmaya girip girmeyeceği hukukçuyla netleştirilmeli. Şimdilik iç notlar verilmez.
- Dış canlı destek aracı veri işleyendir: sözleşmede veri işleme ekleri (DPA) ve TR↔AB aktarım şartları netleştirilmeli.

> Bu notlar teknik planlama içindir, hukuki danışmanlık değildir.

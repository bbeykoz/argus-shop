# ADR-0061: Puan ve yorumlar

- **Durum:** Kabul edildi
- **Tarih:** 17.12.2026
- **Faz:** 8i

## Bağlam

Satıcı profilinde ve mağaza sayfasında puan ve yorum Faz 1'den beri yer tutucuydu (`rating: null`, `reviewCount: null`). Güven puanının yapılandırması da puan ağırlığının sonradan ekleneceğini söylüyordu. Referans sitelerin hepsinde satıcı puanı alım kararının ana girdisidir. Ancak iki sorun öne çıkar:

- Misilleme puanı.
- Satın alınmadan yazılan sahte yorum.

Yorum metni de bir iletişim kanalıdır: IBAN, telefon ve harici bağlantı burada da platform dışına yönlendirir (CLAUDE.md 1.3).

Proje sahibinin kararları (17.12.2026):

- **Yön:** yalnızca alıcı satıcıyı puanlar. Yorum hemen görünür. Satıcı bir kez yanıt verir.
- **Hak:** tamamlanan sipariş ve ödemeden sonra iadeyle kapanan sipariş.
- **Biçim:** tek 1–5 yıldız ve isteğe bağlı yorum.

## Karar

### Yapılandırma

`markets.config.ts` içinde market başına `reviews`:

| Alan           | TR ve BG | Anlamı                                                  |
| -------------- | -------- | ------------------------------------------------------- |
| `enabled`      | true     | Kapalıyken yazma 403, kart `enabled: false`             |
| `windowDays`   | 30       | Sipariş kapandıktan sonra yorum süresi                  |
| `editHours`    | 48       | Yazarın düzenleme süresi (satıcı yanıtlamadıysa)        |
| `minCount`     | 3        | Ortalama bu kadar yorumla gösterilir                    |
| `commentMax`   | 1000     | Yorum uzunluğu                                          |
| `replyMax`     | 500      | Yanıt uzunluğu                                          |
| `cacheMinutes` | 15       | Satıcı istatistiği önbelleği (her değişiklikte silinir) |

Güven puanı ağırlıklarına `ratingPenaltyMax` (20) eklendi; açıklaması aşağıda.

### Veri modeli

- `Review`: sipariş başına bir yorum (`orderId` tekil). Yorum siparişin marketindeki veritabanında tutulur.
  - `rating` 1–5 (CHECK), `comment` en fazla 1000 karakter, `locale` (yazıldığı dil; makine çevirisi yok).
  - `status`: `PUBLISHED`, `PENDING` (tarayıcı şüpheli buldu) veya `HIDDEN` (moderatör gizledi).
  - Ayrıca `flags`, tek `reply`, `editedAt` ve moderasyon alanları.
- `ReviewReport`: şikâyet. Şikâyet eden başka marketten olabilir (`reporterMarket`). Kişi başına yorumda bir şikâyet.
- Ortalama saklanmaz. Yayındaki yorumlardan tek gruplu sorguyla hesaplanır (`ReviewStatsService`). Redis'te tutulur ve yorum değişince silinir.

### Hak

`reviewDeadline` saf fonksiyondur ve birim testlidir.

- **Tamamlanan sipariş:** hak var. Alıcının kaporadan vazgeçmesi (`depositForfeited`) hariç; satış alıcı yüzünden olmadı.
- **Ödemeden sonra iadeyle kapanan sipariş:** yalnızca iade satıcı kaynaklıysa hak var. Ölçüt, mağaza başarı oranındaki listedir (`SELLER_FAULT_EVENTS`, ADR-0043). Alıcının süresi içinde vazgeçmesi (elden teslimde alıcı iptali) hak doğurmaz. Aksi halde alıcı ödeyip hemen iptal ederek bedelsiz olumsuz yorum bırakabilirdi.
- **Kapıda ödemede iptal:** online ödeme olmadığı için hak yok.
- **Süre:** kapanıştan (`completedAt` veya `cancelledAt`) `windowDays` gün.

### Akış

- `GET /v1/orders/:id/review`: sipariş sayfasının kartı.
  - Rol, son tarih ve düzenleme süresi.
  - `canWrite` ve `canReply`.
  - Yorum: alıcı her durumda görür, satıcı yalnızca yayındakini görür.
- `POST` ve `PATCH /v1/orders/:id/review`: yalnızca alıcı yazar ve düzenler.
  - Düzenleme `editHours` içinde ve satıcı yanıtlamadan önce yapılır. Gizlenen yorum düzenlenemez, yani moderatörün kararı geri alınamaz.
  - Askıdaki ve kısıtlı hesap yazamaz (`@Restrictable`, ADR-0048).
- `POST /v1/reviews/:id/reply`: satıcı yayındaki yoruma bir kez yanıt verir. Alıcıya `reviewReply` bildirimi gider.
- `POST /v1/reviews/:id/report`: oturum açmış herkes şikâyet edebilir, yazar hariç.
  - Nedenler: hakaret, gerçeğe aykırı, kişisel veri, platform dışı, diğer. "Diğer" açıklama ister.
- `GET /v1/users/:id/reviews`: herkese açık liste, `rating` süzgeci ve imleç.
  - İstatistik: ortalama, sayı ve yıldız dağılımı.
  - Yazarın adı maskelenir ("A\*\*\* Y\*\*\*"), çünkü listede satın alınan ürünün başlığı görünür.
- `GET /v1/users/:id`: `stats.rating` ve `stats.reviewCount` artık dolu.

### Tarama ve moderasyon

- Yorum metni ilanla aynı tarayıcıdan geçer (`scanFields`, ADR-0014).
  - İletişim bilgisi veya BLOCK kuralı 400 verir. Eşleşen ifade söylenmez.
  - REVIEW kuralı yorumu `PENDING` bırakır: yorum yalnızca yazara görünür, satıcıya bildirim gitmez.
- Satıcı yanıtının onay kuyruğu yoktur, bu yüzden şüpheli ifade de reddedilir. Satıcı yanıtıyla alıcının yorumunu onaya düşüremez.
- Moderatör kuyruğu `GET /v1/admin/:market/reviews` (MODERATOR): onay bekleyen ve açık şikâyeti olan yorumlar, en eskisi önce.
- Karar uç noktası: `POST .../:id/decide`. Kararlar:
  - `PUBLISH`: yorum yayına girer, şikâyetler reddedilir. Bekleyen yorum ilk kez yayına girince satıcı bildirim alır.
  - `HIDE`: yorum gizlenir ve ortalamadan çıkar. Şikâyetler işleme alınır.
  - `REMOVE_REPLY`: yalnızca satıcının yanıtı silinir.
- Her karar denetim kaydına `review.moderated` olarak yazılır.

### Güven puanı

Doğrulama ağırlıklarının toplamı zaten 100 olduğundan puan ek puan vermez, yalnızca düşürür. Yeterli yorumla ortalama 4'ün altındaysa güven puanından `ratingPenaltyMax × (4 − ortalama) / 3` düşülür:

- 1 yıldızda cezanın tamamı (20) düşülür.
- 2,5 yıldızda 10 düşülür.

Böylece iyi satıcının puanı değişmez. Mevcut kullanıcıların puanı da yorum gelene kadar aynı kalır.

### Bildirimler

Üç tür, `orders` kategorisinde ve üç dilde:

| Tür              | Alıcı  | Ne zaman                                                                                         |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------ |
| `reviewRequest`  | alıcı  | Sipariş alıcının onayı dışında yeni tamamlandı (otomatik onay, kapıda tahsilat, uyuşmazlık sonu) |
| `reviewReceived` | satıcı | Yorum yayına girdi (yıldız sayısıyla)                                                            |
| `reviewReply`    | alıcı  | Satıcı yanıtladı                                                                                 |

Alıcı siparişi kendisi onayladıysa yorum kartı zaten açık olan sipariş sayfasındadır; çağrı gönderilmez. Tamamlanmış siparişteki sonraki kararlar da çağrı göndermez (`reviewRequested`). E-posta ve SMS şablonu yoktur: uygulama içi ve push.

### KVKK / GDPR

- **Veri dışa aktarımı:** yazılan ve alınan yorumlar ile her marketteki yorum şikâyetleri eklenir.
- **Anonimleştirme:**
  - Yazarın yorum metni ve satıcının yanıtları silinir.
  - Yıldız satıcının ortalamasında kalır. Ad listede görünmez, çünkü profil silindi.
  - Kullanıcının şikâyetleri her markette silinir.

### Web ve yönetim paneli (8i-2)

- **Sipariş sayfası** (yalnızca kapanmış siparişte "Değerlendirme" kartı):
  - Alıcı 1–5 yıldızı radyo düğmeleriyle seçer ve isteğe bağlı yorum yazar. Son tarih ve "adınız kısaltılarak görünür" notu gösterilir.
  - Yazdıktan sonra kendi yorumunu görür. Düzenleme süresi içinde açılır bir düzenleme formu vardır.
  - Bekleyen yorumda "onay bekliyor", gizlenen yorumda "kaldırıldı" uyarısı çıkar.
  - Satıcı yayındaki yorumu görür ve tek yanıtını buradan yazar (proje sahibinin kararı, 17.12.2026: yanıt yeri yalnızca sipariş sayfası).
- **Profil ve mağaza sayfası** (`SellerReviews`, SSR):
  - Başlıkta yıldız, ortalama ve sayı.
  - "Değerlendirmeler" bölümü:
    - ortalama veya "en az 3 yorumla gösterilir" notu;
    - yıldız dağılımı çubukları (süzgeç bağlantısı);
    - yıldız süzgeci (`?rating=`);
    - yorumlar: maskeli ad, satın alınan ürün, yazıldığı dil `lang`, satıcı yanıtı;
    - imleçle sonraki sayfa (`?reviews=`).
  - Oturum açmış ziyaretçi açılır formla şikâyet eder; kendi profilinde şikâyet yoktur.
- **İlan sayfasındaki satıcı kartı:** yıldız, ortalama ve sayı; profildeki yorumlara bağlantı.
- **Erişilebilirlik:** yıldızlar `role="img"` ve okunur etiketle gösterilir. Seçici gerçek radyo düğmeleridir, klavyeyle seçilir.
- **Yönetim paneli:** MODERATOR menüsünde "Yorumlar".
  - Kuyrukta yıldız, metin, yanıt, tarayıcı işaret nedenleri, şikâyetler (neden, not, tarih) ve taraflar görünür.
  - Satır içinde Yayınla / Gizle / Yanıtı kaldır. Karar verilen yorum kuyruktan çıkar.

## Sonuçlar

- Puan ve yorum yalnızca gerçek ve ödenmiş siparişe bağlıdır. Satın almadan yorum yazılamaz.
- Satıcı alıcıyı puanlamaz. Alıcının güvenilirliği güven puanı ve doğrulama rozetleriyle görülür.
- Mağaza çalışanı (ADR-0058) satıcı adına yanıt veremez: yanıt ucu temsile açık değil. Gerekirse sonra açılır.
- Mağaza abonelik sayfası satıcının yorumlarını da gösterir; mağazaya ayrı puan yoktur, puan satıcıya aittir.
- Mobil ekranlar Faz 9'da.

## Hukuki notlar

- Yorumlar aracı hizmet sağlayıcının yayınladığı kullanıcı içeriğidir (6563, 5651, DSA). Şikâyet ve kaldırma süreci, gizleme kararı ve denetim kaydı bu yükümlülüğü karşılar. Gizlenen yorumun yazarına gerekçe bildirimi (DSA md. 17) 8m'de DSA bildirimiyle birlikte ele alınacak.
- AB tüketici hukuku (Omnibus Direktifi) yorumların gerçek alıcılardan geldiğinin nasıl doğrulandığının açıklanmasını ister. Yalnızca sipariş sahibi yorum yazabildiği için bu açıklama yasal sayfalara (Faz 9) eklenecek.

> Bu notlar teknik planlama içindir, hukuki danışmanlık değildir.

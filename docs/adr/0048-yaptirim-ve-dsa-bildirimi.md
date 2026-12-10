# ADR-0048: Yaptırım sistemi, itiraz ve DSA bildirimi

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 7e

## Bağlam

Faz 7 planı kademeli bir ceza sistemi (uyarı → kısıtlama → askıya alma → kalıcı kapatma), cezaya
itiraz ve AB Dijital Hizmetler Yasası (DSA) gereklerini istiyor:

- Madde 16: hesabı olmayan kişiler de yasa dışı içeriği bildirebilmeli; bildirime alındı ve
  karar bildirimi gitmeli.
- Madde 17: kullanıcıya uygulanan her kısıtlamanın gerekçesi (statement of reasons) bildirilmeli.
- Madde 20: kullanıcı karara karşı en az 6 ay içinde platform içinden itiraz edebilmeli.

Faz 4'te (ADR-0029) mesajlaşmaya özel bir kısıtlama vardı (`User.status = RESTRICTED`,
`restrictedUntil`). Bu kısıtlama kayıt tutmuyordu ve itiraz edilemiyordu.

Proje sahibinin kararları (10.12.2026):

- Cezanın seviyesini ve sebebini görevli seçer. Sistem kullanıcının geçmişine bakarak sonraki
  seviyeyi önerir. Ağır ihlalde (dolandırıcılık, yasa dışı içerik, sahte hesap) basamak atlanabilir.
- Kısıtlama: yeni ilan yayını ve yeni sohbet açılamaz. Mevcut ilanlar, sohbetler ve siparişler
  sürer. Mevcut mesajlaşma kısıtlaması bu modele taşınır.
- Askıya alma ve kalıcı kapatma: ilanlar yayından kalkar, ödenmemiş siparişler iptal olur, ödenmiş
  siparişler escrow ile tamamlanır. Kullanıcı yalnızca siparişleri, itirazı ve bakiye çekimi için
  giriş yapabilir.
- DSA bildirimi e-postadaki bağlantıyla doğrulanınca kuyruğa girer. IP başına hız sınırı vardır.
  Alındı ve karar bildirimi aynı adrese gider.

## Karar

### Veri

- `Penalty` (değiştirilmeyen yaptırım kaydı): kullanıcı, seviye (`WARNING`, `RESTRICTION`,
  `SUSPENSION`, `BAN`), sebep, gerekçe metni, kaynak (`MODERATOR`, `AUTOMATED`), ilgili ilan ve
  DSA bildirimi, başlangıç ve bitiş, veren görevli, geri alma bilgisi.
- `PenaltyAppeal`: cezaya bir kez itiraz; durum `PENDING`, `UPHELD`, `REVOKED`.
- `DsaNotice`: ilan, sebep, açıklama, bildirenin adı (çocuk güvenliğinde isteğe bağlı), e-posta
  (HMAC özeti ve şifreli değer), dil, iyi niyet beyanı, IP özeti, doğrulama belirteci özeti,
  durum (`UNVERIFIED`, `OPEN`, `RESOLVED`), karar.
- `UserStatus.BANNED` eklendi.
- Göç `20261230090000_faz7e_penalties`: mevcut her `RESTRICTED` kullanıcı için `AUTOMATED`,
  `OFF_PLATFORM` sebepli bir `RESTRICTION` kaydı oluşturur. Böylece eski kısıtlamalar yeni modelde
  görünür ve itiraz edilebilir.

### Hesap durumu

Durum saklanan bir karar değil, etkin cezalardan hesaplanan bir sonuçtur. Öncelik
`BAN > SUSPENSION > RESTRICTION`. Uyarı durumu değiştirmez.

- `User.status` ve `User.restrictedUntil` hesaplanan sonucun önbelleğidir. `restrictedUntil`
  artık `RESTRICTED` veya `SUSPENDED` durumunun bitişidir; süresiz cezada boştur.
- `StandingService.recompute` önce kullanıcı satırını kilitler, sonra cezaları okur. Eşzamanlı
  iki ceza birbirini görür.
- Süresi dolan ceza iki yolla kalkar: istek anında (koruyucu) ve sipariş zamanlayıcısının
  taramasında (200'lük partiler).
- Silme talebini iptal eden kullanıcının durumu yeniden hesaplanır; kapatılmış hesap böylece
  `ACTIVE` olamaz.
- Durum değişikliği denetim kaydına yazılır (`account.standing_changed`).

### Erişim

Yeni genel koruyucu `AccountStandingGuard`, `JwtAuthGuard`'dan sonra çalışır:

- `RESTRICTED`: `@Restrictable()` işaretli uçlar (ilan yayını, yenileme, etkinleştirme) 403 döner.
  Yeni sohbet açma servis içinde engellenir; mevcut sohbette yazma sürer.
- `SUSPENDED` ve `BANNED`: yalnızca `@AllowSuspended()` işaretli denetleyiciler açıktır (giriş,
  profil okuma, siparişler, uyuşmazlıklar, cüzdan, banka hesabı, KYC, 2FA, gizlilik, bildirimler,
  gerçek zamanlı bağlantı, cezalar ve itiraz). Sipariş açma, teklif ve ödeme kapalıdır.
- Personel uçları koruyucunun dışındadır.
- Hata anahtarları `penalties.errors.*` kalan saati taşır.

### Ceza verme

- Görevli `GET /v1/admin/:market/users/:userId/penalties` ile kullanıcının son 365 gündeki
  geçmişini ve önerilen seviyeyi görür. Öneri: son 365 günde geri alınmamış en ağır cezanın bir
  üstü (sebep fark etmez); geçmiş yoksa uyarı. Ağır sebeplerde (market ayarı
  `penalties.severeReasons`) en az askıya alma.
- Varsayılan süreler market ayarındadır (kısıtlama 7, askıya alma 30 gün, en çok 365 gün).
- Görevli kendine ceza veremez.
- Askıya alma ve kapatmada ilanlar yayından kalkar. Kullanıcının alıcı ya da satıcı olduğu
  `PENDING_PAYMENT` ve `AWAITING_SHIPMENT` siparişleri yeni sistem olayı `penaltyCancelled` ile
  iptal olur (ilan ve stok serbest kalır, iki tarafa bildirim). Kargoya verilmiş siparişler
  escrow akışıyla sürer.
- Mesajlaşmadaki otomatik ihlal kısıtlaması ve moderatör kısıtlaması (ADR-0029) artık `Penalty`
  kaydı oluşturur.

### Gerekçe bildirimi ve itiraz

- Her cezada kullanıcıya `penaltyApplied` bildirimi gider: seviye, sebep, kaynak, süre, gerekçe
  ve itiraz süresi. Yeni `account` bildirim kategorisi uygulama içi ve e-postada kapatılamaz.
- Kullanıcı `GET /v1/me/penalties` ile cezalarını görür, `POST /v1/me/penalties/:id/appeal` ile
  ceza tarihinden itibaren 180 gün içinde bir kez itiraz eder (en az 20 karakter).
- İtirazı cezayı veren görevli karara bağlayamaz. Karar `UPHELD` veya `REVOKED`; ikisi de
  gerekçelidir ve `appealDecided` bildirimiyle gider. Geri alınan ceza durumu yeniden hesaplar.
- Görevli bir cezayı itiraz olmadan da geri alabilir; bekleyen itiraz o zaman `REVOKED` kapanır.

### Girişsiz DSA bildirimi

- `POST /v1/dsa/notices` (girişsiz, kimlik doğrulama hız sınırı): yayındaki ilan, sebep,
  açıklama (30–5000 karakter), ad, e-posta, iyi niyet beyanı. 202 döner ve doğrulama e-postası
  gider; bağlantı 24 saat geçerlidir.
- Aynı e-postadan günde en çok 5 bildirim (market ayarı).
- `POST /v1/dsa/notices/confirm` belirteci doğrular, bildirim kuyruğa girer, aynı adrese kısa
  referanslı alındı e-postası gider.
- Belirteç URL'nin parça kısmında (`#token=`) taşınır; sunucu kayıtlarına düşmez.
- Moderatör kuyrukta bildirimi, ilanı ve aynı ilana gelen diğer bildirimleri görür; bildirenin
  e-postasını görmez. Karar:
  - `CONTENT_REMOVED`: ilan ret koduyla kaldırılır (zaten kaldırılmışsa yalnızca karar yazılır).
  - `NO_ACTION`.
    Karar gerekçesiyle bildirene e-postayla gider. Satıcıya ceza ayrıca, ceza ekranından verilir.

### Yönetim paneli

- Kullanıcı ceza sayfası (geçmiş, öneri, ceza ve geri alma formları); moderasyon ekranından
  satıcıya bağlantı.
- "Ceza itirazları" ve "DSA bildirimleri" menüleri, kuyruk ve ayrıntı sayfaları (`MODERATOR`).

## Sonuçlar

- Yaptırımların tamamı tek tabloda izlenir; DSA şeffaflık raporu (Faz 8) bu tablodan üretilebilir.
- Hesap durumu her zaman cezalardan yeniden kurulabilir. Elle `User.status` değiştirmek yerine
  ceza verilmeli ya da geri alınmalıdır.
- Askıya alınan kullanıcı ödenmiş siparişlerini tamamlayabilir ve bakiyesini çekebilir; para
  platformda kilitli kalmaz.
- DSA bildirimi ile ceza otomatik bağlanmaz (`Penalty.dsaNoticeId` şimdilik arayüzden dolmaz).
- Web'de DSA formu, doğrulama sayfası, ceza ve itiraz sayfası ile askıya alınmış kullanıcı
  deneyimi 7g'de gelecek. Yollar (`dsaNotice`, `dsaConfirm`, `accountPenalties`) şimdiden
  tanımlıdır.
- E-posta alt bilgisi "hesabınızla ilgili" diyor; hesabı olmayan DSA bildirenler için uygun
  değil, 7g'de düzeltilmeli.
- DSA bildirimleri için IP başına ayrı sınır yok; kimlik doğrulama hız sınırı kullanılıyor.
- Bu kararlar hukuki danışmanlık değildir. DSA gerekçe bildiriminin içeriği ve AB şeffaflık
  veritabanına gönderim yükümlülüğü hukukçuyla netleştirilmelidir.

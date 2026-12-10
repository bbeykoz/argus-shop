# ADR-0047: Dolandırıcılık skoru ve risk incelemesi

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 7d

## Bağlam

Faz 7 planı dolandırıcılık skorlaması istiyor: yeni hesap ve yüksek tutar, aynı cihaz veya IP'den
çok hesap, VPN, ani fiyat düşürme, kopya ilan fotoğrafı, hızlı ardışık işlemler. Yüksek skorda
işlem ek onaya düşmeli.

Proje sahibinin kararları:

- 10.12.2026 (Faz 7 başı): yüksek skorda ödeme alınır, satıcıya aktarım personel onayına kadar
  bekler. Yüksek skorlu ilan moderasyon kuyruğuna düşer.
- 10.12.2026 (7d):
  - Cihaz, rastgele birinci taraf kimlikle tanınır. Tarayıcı parmak izi kullanılmaz.
  - İncelemeyi yeni `RISK` rolü yapar.
  - Ret alıcıya tam iadedir; ilan kaldırılır ve satıcı kaynaklı başarısızlık sayılır.
  - İncelenmeyen bekletme süresiz bekler (otomatik bırakma yok). Süreyi aşan kayıt yalnızca
    kuyrukta işaretlenir.

## Karar

### Sinyaller ve skor

Skor 0–100 arasıdır ve sinyal ağırlıklarının toplamıdır. Ağırlıklar, eşikler ve pencereler market
ayarı `fraud` içindedir (`packages/config`). TR ve BG'de başlangıç değerleri aynıdır. Yüksek tutar
eşiği markete göre değişir: TR 10.000 TL, BG 500 €.

| Sinyal                   | Koşul                                                       | Ağırlık |
| ------------------------ | ----------------------------------------------------------- | ------- |
| `NEW_BUYER_HIGH_AMOUNT`  | Alıcı hesabı 7 günden yeni ve tutar ≥ eşik                  | 25      |
| `NEW_SELLER_HIGH_AMOUNT` | Satıcı hesabı 7 günden yeni ve tutar (ilanda fiyat) ≥ eşik  | 30      |
| `SHARED_IP`              | Aynı IP'den 30 günde ≥ 3 başka hesap                        | 15      |
| `SHARED_DEVICE`          | Aynı cihazdan 30 günde ≥ 2 başka hesap                      | 25      |
| `SAME_PARTY`             | Alıcının IP'si veya cihazı satıcının oturumlarında görüldü  | 40      |
| `ANONYMOUS_IP`           | VPN, vekil sunucu veya Tor (`IpReputationProvider`)         | 20      |
| `PRICE_DROP`             | Son 48 saatte en yüksek fiyattan ≥ %30 düşüş                | 20      |
| `DUPLICATE_PHOTO`        | İlanda kopya fotoğraf işareti (moderatörün onaylamadığı)    | 30      |
| `ORDER_VELOCITY`         | Alıcının son 60 dakikada ≥ 5 siparişi                       | 20      |
| `LISTING_VELOCITY`       | Satıcının son 60 dakikada ≥ 10 yayını                       | 20      |
| `OFF_PLATFORM`           | Taraflarda 30 günde mesajlaşmada platform dışı ödeme ihlali | 15      |

İnceleme eşiği 60'tır. Örnekler:

- Yeni satıcı ve kopya fotoğraf: 30 + 30 = 60.
- Alıcı ile satıcı aynı cihazda ve alıcı VPN'de: 40 + 20 = 60.

### Veri

- IP ve cihaz kimliği yalnızca HMAC özeti olarak saklanır (`Session.ipHash`, yeni
  `Session.deviceHash`). Ham değer tutulmaz.
- Cihaz kimliği:
  - Web, ilk ziyarette rastgele bir UUID'yi `__Host-argus_device` çerezine yazar (httpOnly,
    2 yıl). Değer BFF üzerinden `X-Argus-Device` başlığıyla API'ye gider.
  - Mobil uygulama kurulum kimliğini aynı başlıkla gönderecek (Faz 9).
  - Biçimi tutmayan değer yok sayılır.
- Geri döngü, özel ağ (RFC 1918, CGNAT, ULA) ve bağlantı yerel adresleri IP sinyallerine girmez.
  Aynı ağdaki herkes eşleşirdi; geliştirme ve testte de bütün istekler aynı adresten gelir.
- Her skor `RiskAssessment` tablosunda saklanır ve değiştirilmez: konu, kullanıcı, skor,
  sinyaller ve inceleme gerekip gerekmediği.
- Sipariş tablosundaki yeni alanlar:
  - `riskScore`, `riskHoldAt`: skor ve bekletmenin başladığı an.
  - `riskReviewedAt`, `riskReviewedBy*`: kimin, ne zaman incelediği.
  - `riskOutcome`, `riskNote`: karar ve iç gerekçe.
- Skor ve sinyaller taraflara hiç gösterilmez.

### Sipariş

- Skor sipariş açılırken (alıcının isteğiyle) hesaplanır ve siparişle aynı işlemde kaydedilir.
- Kapıda ödemede emanet olmadığı için skor hesaplanmaz.
- Ödeme her durumda alınır ve sipariş normal ilerler.
- Kazancı satıcıya bırakan her geçiş (`APPROVE` komutlu: onay, otomatik onay, satıcı lehine
  karar, iade süresi dolumu) şöyle davranır:
  - Defter kaydı ve kuruluşa onay komutu yazılmaz.
  - `payoutReleaseAt` ayarlanır (ADR-0040 bekletme mekanizması).
  - Satıcıya `riskHeld` bildirimi gider ("kazancınız rutin güvenlik incelemesinde").
- Bırakma taraması ve `releasePayout`, inceleme bitmeden çalışmaz.
- Satıcının sipariş görünümünde `payoutReview: true` görünür.

### İnceleme (`RISK` rolü)

Uçlar `/v1/admin/:market/risk` altındadır. `RISK` rolü gerekir (`ADMIN` her rolü kapsar) ve
yönetim uçları 2FA ister.

- Kuyruk:
  - `open`: incelenmemiş ve ödenmiş siparişler, en eskisi önce. Süreyi (`reviewSlaHours` 72)
    aşanlar işaretlenir.
  - `reviewed`: son kararlar.
- Ayrıntı ekranı:
  - Sinyaller.
  - Tarafların hesap yaşı, doğrulama seviyesi, tamamlanan ve iade edilen sipariş sayısı. Kişisel
    veri gösterilmez.
  - Tutarlar ve kazanç durumu.
  - İnceleme denetim kaydına yazılır.
- Onay:
  - Siparişin sürümünü artırır; aynı anda gelen ret eski sürümle geçemez.
  - Sipariş tamamlanmışsa bekleyen kazanç hemen bırakılır ve satıcıya `riskCleared` gider.
  - Hesap satışında geri alma süresi sürüyorsa kazanç süre sonunda bırakılır.
  - Tamamlanmadan verilen onayda bildirim gitmez; satıcı bekletmeyi hiç görmez.
- Ret (`riskRejected` sipariş olayı):
  - Siparişin PAID, SHIPPED, DELIVERED veya COMPLETED (kazancı dağıtılmamış) durumunda olması
    gerekir. Gerekçe en az 20 karakterdir.
  - Alıcıya tam iade yapılır (`refundLines`, iade komutu).
  - İlan `REJECTED` olur; ret kodu yeni `FRAUD` değeridir ve moderatörler de bu kodu seçebilir.
  - Ret, satıcı kaynaklı başarısızlık sayılır (mağaza istatistiği).
  - İki tarafa da sinyal içermeyen `riskRejected` bildirimi gider.
- Uyuşmazlık açıkken ret yapılamaz (`risk.errors.disputeOpen`); karar hakemindir. Onay
  verilebilir.

### İlan

Skor, yayına gönderilen ilanda satıcının isteğiyle hesaplanır.

- Eşiği aşan ilana `FRAUD` kaynaklı işaret açılır (`FRAUD_SCORE`; özet satırında skor ve sinyal
  kodları). İlan mevcut moderasyon kuyruğuna düşer.
- Moderatör ilanı onaylarsa işaret onaylanmış olur. Aynı ilan yeniden yayınlandığında işaret
  tekrar açılmaz.
- Moderasyon ekranı sinyalleri çevrilmiş olarak gösterir.

### IP itibarı

`IpReputationProvider` adaptörü kullanılır (`IP_REPUTATION_PROVIDER`). Geliştirme taklidi
yalnızca 203.0.113.0/24 aralığını anonim sayar; üretimde taklit kullanılamaz. Sorgu hatası işlemi
durdurmaz, sinyal yok sayılır.

## Sonuçlar

- Yanlış pozitifte satıcının kazancı gecikir ama kaybolmaz. Otomatik bırakma olmadığı için risk
  kuyruğu izlenmelidir: süreyi aşan kayıtlar işaretli görünür.
- Kısmi iade (`SETTLE`, ADR-0046) bekletmeyi atlar. Hakemin kararı zaten personel kararıdır.
- Bekletme yalnızca skor eşikteyken açılır. Sipariş açıldıktan sonra gelen sinyaller (ör. sonradan
  açılan kopya fotoğraf işareti) skoru değiştirmez.
- Cihaz çerezi güvenlik amaçlı zorunlu çerezdir. Aydınlatma metni ve çerez politikasına
  eklenmelidir (hukukçu onayı, Faz 9 çerez bannerı).
- Gerçek IP itibarı sağlayıcısı sözleşmeyle seçilecek.

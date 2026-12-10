# ADR-0043: Mağaza istatistikleri ve çevrimiçi durumu gizliliği

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 6h

## Bağlam

Satıcının açık profili (mağaza sayfası) Faz 1'den beri yalnızca rozet ve güven puanı
gösteriyordu. İstatistik alanları ayrılmış ama boştu (`completedSales: null`). Dijital ürün
alıcısı için en önemli iki soru şunlar: satıcı teslim ediyor mu ve ne kadar hızlı?

Proje sahibinin kararları (10.12.2026):

- Mağaza sayfasında çevrimiçi durumu görünür; satıcı gizleyebilir. Gizleme her yerde geçerli:
  mağaza sayfası ve mesajlaşma.
- İstatistikler son 90 günden, en az 5 siparişle gösterilir.
- Teslim süresi:
  - dijitalde ödeme → teslim;
  - fizikselde ödeme → kargolama.
  - İkisi ayrı gösterilir.
- Başarı oranı = tamamlanan / (tamamlanan + satıcı kaynaklı başarısızlık). Alıcının vazgeçmesi ve
  ödenmeyen siparişler satıcıyı cezalandırmaz.

## Karar

### İstatistikler

- `StoreStatsService.forSeller(market, sellerId)` tek ham SQL sorgusuyla hesaplar.
  - Sorgu, satıcının `windowDays` gün içinde açılan siparişlerini `FILTER` ile sayar.
  - Mevcut `Order(sellerId, createdAt)` dizinini kullanır.
- Satıcı kaynaklı başarısızlık: sipariş `CANCELLED` veya `REFUNDED` ve olay kaydında şunlardan biri
  var:
  - `cancelledBySeller`, `codCancelledBySeller`;
  - `autoRefunded` (teslim veya kargolama süresi aşımı);
  - `codExpired`, `mediationRejected`;
  - `cancelledByBuyer`, elden teslim dışında. Kural alıcı iptalini yalnızca süre geçtikten sonra
    izin verir; yani bu iptal satıcının gecikmesinin sonucudur.
- Uyuşmazlıkta iade ile kapananlar Faz 7'de listeye eklenecek.
- Gösterim kuralları (saf fonksiyon `storeStats`):
  - Tamamlanan satış sayısı her zaman gösterilir.
  - Oran ve süreler, ilgili sipariş sayısı `minOrders` altındaysa `null` döner. Sayfada "yeterli
    veri yok" yazar.
  - Süreler dakika olarak gelir, en az 1. Web saat/gün biçimine çevirir.
- Ayarlar market yapılandırmasında: `storeStats: { windowDays: 90, minOrders: 5,
cacheMinutes: 15 }`.
- Sonuç Redis'te `store-stats:{market}:{sellerId}` anahtarında `cacheMinutes` tutulur.
  - Bu sürede yeni sipariş görünmez; mağaza sayfası için kabul edilebilir.
  - Redis yoksa her istekte hesaplanır.
- Puan ve yorum (`rating`, `reviewCount`) Faz 7'ye kadar `null`.

### Çevrimiçi durumu gizliliği

- `Profile.showOnlineStatus` (varsayılan `true`); `PATCH /v1/me/profile` ile değişir.
- `PresenceService.status()` gizleyen kullanıcıyı `{ online: false, lastSeenAt: null }`
  döndürür. Böylece mesajlaşmada çevrimdışı ve son görülmesiz görünür.
- Gizleyen kullanıcının bağlanma ve ayrılma duyuruları yapılmaz.
- Ayar değişince izleyen sohbetlere yeni görünen durum hemen duyurulur.
- Açık profilde `presence` gizleyen kullanıcıda `null`. Böylece "çevrimdışı" ile
  karıştırılmaz; sayfa satırı hiç göstermez.
- Gizleme kontrolü profil satırını okur. Okunamazsa kullanıcı görünür sayılır: durum bilgisi
  kişisel veri değil, kullanılabilirlik özelliğidir.

### Kararsız çevrimiçi durumu: iki kök neden

`messaging` E2E testindeki çevrimiçi durumu kontrolü Faz 4'ten beri kararsızdı. İki neden
bulundu.

1. **Bilet sınırı.**
   - `POST /v1/realtime/tickets` giriş denemeleri için olan sıkı, IP başına sınırdaydı
     (`@AuthThrottle`, üretimde dakikada 10).
   - Her tam sayfa yüklemesi yeni bilet ister. Sınır dolunca soket bağlanmaz ve karşı taraf
     çevrimdışı görünür.
   - E2E'de bütün tarayıcılar aynı IP'den gelir; paralel koşuda 429 alındı. Üretimde aynı IP
     arkasındaki (şirket ağı, operatör NAT'ı) kullanıcılar etkilenirdi.
   - Düzeltme: bilet ucu yalnızca genel hız sınırına tabi. Uç zaten oturum ister; bilet 60 sn
     geçerli ve tek kullanımlık (ADR-0026).
2. **Kapanış yarışı.**
   - Sayfa geçişinde paylaşılan soket kapanıp hemen yeniden açılır.
   - Kapanış işleyicisi başka bağlantıları sayarken yeni bağlantı gelirse, çevrimiçi anahtarı yeni
     bağlantıdan sonra siliniyordu.
   - Düzeltme: kapanış, beklemeden sonra bu örnekte yeni bağlantı varsa çıkar. Yazma sırasında
     yeniden bağlanmışsa anahtarı geri koyar.

## Sonuçlar

- Alıcı satıcıyı teslim hızı ve başarısıyla değerlendirebilir. Yeni satıcı "yeterli veri yok"
  görür, sıfır oranla cezalandırılmaz.
- Önbellek nedeniyle istatistik en fazla 15 dakika gecikir.
- Birden çok API örneğinde aynı yarış, farklı örneklerdeki bağlantılar için dar bir pencerede
  kalır. Bağlı kullanıcıların anahtarı 30 sn'de bir yenilendiği için durum kendiliğinden düzelir.

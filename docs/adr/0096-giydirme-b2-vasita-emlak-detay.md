# ADR-0096: Arayüz giydirme — vasıta ve emlak ilan sayfası (üç sütun, şema, donanım, fiyat geçmişi)

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça b2

## Bağlam

- Parça b'nin ikinci yarısı: b1 listeyi yaptı (ADR-0095), b2 ilan sayfasını yapar. Referans sahibinden'dir: üç sütunlu ilan sayfası, "İlan Bilgileri" tablosu, sekmeler, donanım listesi ve boyalı/değişen şeması.
- Tasarım belgesi: `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.5, şaşırtma 1 ve 2). Plan: `docs/superpowers/plans/2026-12-25-giydirme-b2-vasita-emlak-detay.md`.
- Bu parçadaki şaşırtıcı ayrıntılar: ilan verirken tıklanarak boyanan araç şeması ve fiyat geçmişi grafiği.

## Karar

### Katalog

- Otomobil kategorisine (`vehicles.cars`) 13 parça alanı eklendi (`bodyHood`, `bodyRoof`, `bodyFrontLeftDoor` …). Hepsi `SELECT` türündedir. Seçenekleri `original`, `localPaint`, `painted`, `replaced`'dır. Zorunlu değildir; boş parça "belirtilmemiş" sayılır.
- Hangi alanların parça olduğu ve şemadaki yerleri `packages/config/src/body-parts.config.ts` dosyasındadır (`BODY_PARTS`, `hasBodyParts`). Veritabanında grup sütunu yoktur. Anahtarlar camelCase yazılır, çünkü noktalı anahtar Elasticsearch'te nesne yolu olurdu.
- Donanım: `equipment` alanı `MULTISELECT` türündedir ve 16 seçeneği vardır. Parçalar ve donanım süzülebilir değildir: 14 yeni süzgeç paneli boğardı. Parçalar için çipler vardır.
- Tohum eklemelidir. Mevcut ilanların bu alanları boştur.

### API

- `displayAttributes`: `MULTISELECT` alanı bütün seçenekleri etiketleriyle döndürür (`options`). Donanım ızgarası seçilmeyenleri de gösterir.
- İlan görünümünde `priceHistory` vardır. `ListingPriceChange` kayıtlarından üretilir: ilk nokta yayın anındaki eski fiyattır, sonra her yeni fiyat gelir. Değişiklik yoksa liste boştur.
- Arama belgesinde türetilmiş `bodyKnown`, `bodyReplaced`, `bodyPainted` alanları vardır. Dizin eşleme sürümü 6'ya çıktı; uygulama açılışta dizini yeniden kurar.
- Arama parametreleri:
  - `noReplaced`: en az bir parça belirtilmiş ve hiçbiri değişen değil.
  - `noPaint`: en az bir parça belirtilmiş ve hiçbiri boyalı, lokal boyalı ya da değişen değil.

### Web

- Sihirbaz: otomobilde parça alanları form listesinde görünmez. Yerine tıklanabilir şema gelir. Her tıklama durumu sırayla değiştirir: belirtilmemiş → orijinal → lokal boyalı → boyalı → değişen → belirtilmemiş. Parçalar klavyeyle de seçilir (Enter, Boşluk). Renkler palet belirteçlerinden gelir; belirtilmemiş parça kesik çizgilidir. Durum adı ekran okuyucuya söylenir ve açıklamada yazılıdır, yani bilgi yalnızca renkle verilmez.
- Liste: otomobil ve alt kategorilerinde "Değişensiz" ve "Boyasız" çipleri vardır (`norep=1`, `nopaint=1`). Çipler kayıtlı aramaya yazılmaz.
- İlan sayfası: tablo sütunu olan kökte (`columnsForCategoryKey`; vasıta, emlak, yedek parça, iş makineleri) yeni düzen kullanılır. Diğer ilanlar eski düzende kalır.
  - Geniş ekranda sırasıyla galeri, orta sütun ve eylemler. Orta sütunda fiyat, fiyat geçmişi düğmesi, yer yolu, rozetler ve "İlan Bilgileri" bulunur. Eylemler sütununda Güvenli Öde, mesaj, favori ve satıcı kartı bulunur.
  - `lg` genişliğinde iki sütun vardır (galeri ve bilgiler solda, eylemler sağda). Dar ekranda sıra galeri, fiyat, eylemler, sekmelerdir.
  - İlan Bilgileri: kısa ilan numarası (kimliğin ilk 8 hanesi), ilan tarihi, parça ve donanım dışındaki alanlar.
  - Sekmeler Açıklama, Konum (harita) ve Teknik Özellikler'dir (donanım ızgarası ve şema). Bütün paneller sunucuda çizilir; istemci yalnızca görünen paneli seçer. Sekmeler ok tuşları, Home ve End ile gezilir. İçeriği olmayan sekme çizilmez.
  - Sabit özet çubuğu: fiyat bloğu ekranın üstünden çıkınca üstte başlık, fiyat, öne çıkan alanlar (tablo sütunları sırasıyla) ve satıcı adı görünür. Kayma "hareketi azalt"ta kapalıdır.
  - Fiyat geçmişi: en az iki nokta varsa fiyatın yanında düğme bulunur. Düğme `<dialog>` içinde 2 px çizgili grafik ve tarih/fiyat/değişim tablosu açar. Düşüş yeşil ▼, artış kırmızı ▲ ile gösterilir; okun kendisi de anlam taşır.
  - Yazdır düğmesi tarayıcının yazdırma penceresini açar. Yazdırmada bütün sekme panelleri kendi başlıklarıyla basılır; sekme çubuğu, sabit çubuk, eylem kartı ve reklam basılmaz.

### Arama kuyruğu (outbox) yayılması

- Tohum bir kategoriye seçenek ekleyince her seçenek çevirisi bir `CATEGORY` kaydı açıyordu (ADR-0019 tetikleyicisi). Her kayıt da kategorideki bütün yayındaki ilanları yeniden kuyruğa ekliyordu. Yerel bench verisinde b2 tohumu, 38.682 otomobil için 7,17 milyon satır üretti ve yeni ilanların dizine yazılması durdu.
- Düzeltme: bir turdaki aynı kategori ya da satıcı bir kez açılır. Zaten bekleyen kaydı olan ilan yeniden eklenmez, çünkü o kayıt işlenirken ilanın güncel hâli okunur. Bu denetim için işlenmemiş ilan kayıtlarına kısmi dizin eklendi (`SearchOutbox_pending_listing_idx`).
- Yalnızca açılan kayıttan daha yeni bir bekleyen kayıt atlatır. Daha eski kayıt yeniden dizinleme işaretinin altında kalmış ya da başka bir süreçte zaten yüklenmiş olabilir; o zaman değişiklik kaybolurdu.
- Kalan pencere: birden çok işçi süreçte, daha yeni ilan kaydı kategori işleminden önce kaydedilip yüklenirse ilan eski hâliyle kalabilir. Tek işçide bu olmaz.

## Sonuçlar

- Eski otomobil ilanlarında şema tamamen "belirtilmemiş" görünür ve çiplerde çıkmaz. Satıcı ilanını düzenleyince işaretleyebilir.
- Harita, klasik düzende sağ sütundaydı; yeni düzende Konum sekmesindedir.
- Uçtan uca test: `apps/web/e2e/classified-detail.spec.ts`.

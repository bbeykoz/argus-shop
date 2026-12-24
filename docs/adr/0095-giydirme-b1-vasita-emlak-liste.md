# ADR-0095: Arayüz giydirme — vasıta ve emlak listesi (tablo, önizleme, karşılaştırma)

- **Durum:** Kabul edildi
- **Tarih:** 24.12.2026
- **Faz:** Arayüz giydirme, parça b1

## Bağlam

- Vasıta ve emlak dünyasının referansı sahibinden'dir. Bu sitede liste sayfası tablo düzenindedir: her satırda fotoğraf, başlık, kategoriye özel sütunlar (marka, model, yıl, km, renk; m², oda sayısı, bina yaşı), fiyat, tarih ve yer bulunur.
- Parça b iki PR'a bölündü: b1 liste, b2 detay sayfası. Tasarım belgesi: `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.5). Uygulama planı: `docs/superpowers/plans/2026-12-24-giydirme-b1-vasita-emlak-liste.md`.
- Proje sahibi her adımda "şaşırtıcı" bir ayrıntı bekliyor. Bu parçada bu, satırda canlı fotoğraf önizlemesi ve yan yana karşılaştırmadır.

## Karar

### Sütunlar yapılandırmadan

- `packages/config/src/listing-columns.config.ts`: kök kategori anahtarı → sütun anahtarları ve "daha iyi" yönü (`lower` / `higher`). Vasıta, emlak, yedek parça ve iş makineleri tanımlı.
- Sütun adı ve birimi katalogdan gelir (çevrilmiş). Yapılandırmada metin veya birim yoktur.
- Sütun yalnızca istenen kategorinin süzülebilir alanlarındaysa gösterilir. Bu yüzden kök "Vasıta" sayfasında marka ve model sütunu yoktur; bu alanlar alt kategoride tanımlıdır.

### Arama yanıtı

- İstekte kategori varsa ve kök kategorinin sütunu varsa, yanıtta `columns` bulunur: `{ key, name, unit, better }`.
- Bu durumda her kartta `summary` vardır: sütun değerleri. Seçim değerleri etikete çevrilir (`FacetSchema.labels`, sayfa başına tek sorgu). Sayılar ham kalır; biçimi istemci uygular.
- Her kartta `photos` vardır: en fazla 5 küçük görsel (320 px). Arama belgesinde `photoKeys` alanı tutulur. Eşleme sürümü 5'e çıktı; uygulama açılışta dizini yeniden kurar. Eski belgede yalnızca kapak kullanılır.

### Web

- Görünüm `table` eklendi. Sütunu olan kategoride varsayılan görünüm tablodur, diğerlerinde galeridir. Seçilen her görünüm adrese yazılır (`view=gallery` dahil), çünkü varsayılan kategoriye göre değişir. Sütunu olmayan sayfada `view=table` galeriye düşer.
- Tablo: bütün satır ilana gider. Satır tıklaması istemcide başlık bağlantısına iletilir; tablo satırında `position: relative` tarayıcıdan tarayıcıya değiştiği için gerdirilmiş bağlantı kullanılmaz. Eksik değer "–" olarak görünür. Dar ekranda satır sıkı bir karta döner: fotoğraf solda, özet tek satırda.
- Satır önizlemesi: fareyle satırın üzerine gelince satırın altında (yer yoksa üstünde) 360 px'lik bir kutu açılır. Fare satırda sağa sola gittikçe fotoğraf değişir; altta bölme göstergesi vardır. Kutu imlecin yanında durur, çünkü sonuç sütununun sağında boş yer yoktur. Dokunmatik ekranda (`hover: hover` ve `pointer: fine` yoksa) hiç bağlanmaz.
- "Tablo dünyası" burada sütunu olan kategori demektir (`columns` dolu). Dünya şablonu (`worlds.config.ts`) menü ve sayfa için, sütunlar ise liste için belirleyicidir; sütunsuz hizmet ve ders kategorileri kart ızgarasında kalır.
- Sık vitrin ızgarası: sütunu olan kategoride galeri görünümü kare fotoğraf ve tek satır başlıktır. Fiyat ve yer şeridi üzerine gelince alttan kayar. Dokunmatik ekranda ve "hareketi azalt" tercihinde şerit sürekli görünür.
- Karşılaştırma: tablo satırında ve sık ızgara kartında "Karşılaştır" onay kutusu bulunur. En fazla üç ilan seçilebilir. Liste doluyken diğer kutular kapalıdır ve nedenini söyler. Alttaki tepside küçük resimler ve "Karşılaştır (n)" düğmesi vardır. Düğme `<dialog>` içinde yan yana tabloyu açar. Yönü olan satırda tek kazanan yeşil "En iyi" rozeti alır; eşitlikte rozet yoktur. Fiyat her zaman düşük olan kazanır, ama yalnızca para birimleri aynıysa.
- Karşılaştırma tamamen tarayıcıdadır (`localStorage`, `argus_compare_<market>`). Sunucuya gitmez. Anahtar sürümlüdür (`argus_compare_v1_<market>`). Her kayıt alan alan doğrulanır; bozuk kayıt atlanır, ayrıştırılamayan veri boş liste sayılır. Görsel adresi yalnızca `http(s)` olabilir. Liste doluyken nedeni tepsinin üstünde görünür (dokunmatikte de).

## Sonuçlar

- Arama yanıtı biraz büyüdü (`attrs` ve `photoKeys` belge kaynağında). Kategorisiz aramada `summary` ve `columns` yoktur.
- Tepsi yalnızca tablo dünyasının sonuç sayfalarında görünür. Detay sayfasına b2'de eklenebilir.
- Uçtan uca test: `apps/web/e2e/classifieds-list.spec.ts`.

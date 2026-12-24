# ADR-0092: Mobil İlanlarım ve taslağa devam

- **Durum:** Kabul edildi
- **Tarih:** 24.12.2026
- **Faz:** Teknik borç T5-2

## Bağlam

- Mobilde "İlanlarım" ekranı yoktu. Kullanıcı ilanını duraklatmak, yenilemek veya satıldı işaretlemek için siteye gitmek zorundaydı (9d-2 borcu).
- Hızlı ilan formu yalnızca bellekteydi. Uygulama kapanınca seçilen fotoğraflar ve yazılanlar kayboluyordu.
- Sunucuda açılmış bir taslağa (veya reddedilen ilana) mobilde dönülemiyordu.
- Proje sahibinin kararı (24.12.2026): yayındaki ilanın düzenlenmesi mobile alınmaz; "Düzenle" sitenin düzenleme sayfasını açar.

## Karar

### İlanlarım

- Yeni ekran `my-listings`. Hesabım'daki düğmeden ve sitenin İlanlarım adresinden (`accountListings`, uygulama bağlantısı) açılır.
- Sekmeler: "Tümü" ve ilanı olan durumlar, sayılarla (`GET /v1/me/listings/counts`). Liste imleçlidir.
- Satırdaki işlemler web ve API ile aynı ortak kuraldan gelir: `listingActions` ve hesap kısıtı için `allowedListingActions` (`@argus/types`). Yenileme süreleri market yapılandırmasındadır.
- İşlemin nerede yapılacağı:
  - Taslak ve reddedilen ilanda "Düzenle" ve "Yayınla" hızlı ilan formunu açar (`/sell?draft=<id>`).
  - Diğer durumlarda "Düzenle" sitenin düzenleme sayfasını uygulama içi tarayıcıda açar.
  - Yenile, yayından kaldır, yeniden yayına al, satıldı ve süresi uzun önce dolmuş ilanın yeniden yayını tek istektir.
  - Taslak silme onay ister.
- Formdan veya siteden dönünce liste yenilenir.

### Sunucudaki taslağa devam

- Form `GET /v1/me/listings/:id` ile doldurulur (`draftFromOwn`).
  - Tutarlar ve sayılar dilin biçiminde metne çevrilir, kullanıcı yazmış gibi.
  - Alan değerleri `attributeFormValues` ile forma döner. Bu kural web'den `@argus/types`'a taşındı; sayı biçimleyici dışarıdan verilir.
  - İşlenmiş ve işlenmekte olan fotoğraflar yüklenmiş sayılır. İşlenemeyen fotoğraflar silinir; sıralama bütün fotoğrafları istediği için yayına engel olurlar.
- Form ilk eksik adımda açılır, eksik yoksa ön izlemede. Dijital ürün ve iş ilanında ayrıntılar adımı açılır ve "Sitede devam et" gösterilir.

### Cihazdaki yarım taslak

- Form her değişiklikte uygulama belgeler klasörüne yazılır (`argus-sell-<market>.json`).
  - İçerik: sürüm, form, bulunulan adım ve sunucuya yüklenmiş fotoğrafların kimlikleri.
  - Market başına tek taslak vardır. Sunucuya gitmez.
- Parametresiz açılışta saklanan taslak varsa "Devam et" veya "Yeni ilan başlat" sorulur.
  - Karar verilene kadar yazılmaz; yoksa saklanan taslak sorulmadan ezilirdi.
  - Dosyası silinen (önbelleği temizlenmiş) ve yüklenmemiş fotoğraf bırakılır.
- Taslak yayınlanınca, boşalınca veya sunucudaki taslak açılınca cihazdaki kopya silinir.
- Kapatırken üç seçenek vardır: devam et, çık (taslak cihazda kalır), taslağı sil (yalnızca cihazdaki kopya; sunucudaki taslak İlanlarım'da kalır).

## Sonuçlar

- Cihazdaki taslak cihazlar arasında eşitlenmez. Sunucudaki taslak ise her yerden açılır.
- Seçilen fotoğraflar işletim sisteminin önbelleğindedir. İşletim sistemi silerse fotoğraf taslaktan düşer; kullanıcı yeniden seçer.
- Yayındaki ilanın düzenlenmesi sitede kalır. Mobilde tam düzenleme formu ileride istenirse ayrı karar gerekir.

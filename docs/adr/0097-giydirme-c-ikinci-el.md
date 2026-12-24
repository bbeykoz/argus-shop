# ADR-0097: Arayüz giydirme — ikinci el dünyası (ürün kartı, Hızlı bak, mega menü, ürün sayfası)

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça c

## Bağlam

- Parça c, ikinci el ve moda kategorilerini (dünya şablonu `grid`) dolap düzenine taşır. Referans dolap'tır: fotoğraf ağırlıklı ürün kartı, marka ve beden öne çıkar, ilan sayfasında "Satın Al" ve "Teklif Ver" yan yanadır, alıcı koruması açıkça yazılır.
- Tasarım belgesi: `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md`. Plan: `docs/superpowers/plans/2026-12-25-giydirme-c-ikinci-el.md`.
- Bu parçadaki şaşırtıcı ayrıntılar: kartın üzerine gelince ikinci fotoğrafa geçmesi ve sayfadan çıkmadan ilanı gösteren "Hızlı bak" penceresi.

## Karar

### Yapılandırma

- `packages/config/src/listing-card-fields.config.ts`: `CARD_FIELDS` hangi kök kategoride kartta hangi alanların görüneceğini söyler. İkinci elde `brand` ve `condition`, modada bunlara ek olarak `size`. Kodda kategori adına göre dallanma yoktur.
- Ürün kartını kullanma kararı dünya yapılandırmasından gelir: kategori anahtarının dünyasının şablonu `grid` ise (`usesProductCard`).

### API

- Arama belgesinde iki yeni alan var:
  - `brand`: `brand` alanının metni (seçimse ilk etiket). Yalnızca kartta gösterilir, aranmaz (`index: false`).
  - `freeShipping`: kargo satıcıdan ve teslimatta kargo var.
- Dizin eşleme sürümü 7'ye çıktı. Uygulama açılışta dizini yeniden kurar.
- Arama kartında `favoriteCount`, `freeShipping` ve kökü `CARD_FIELDS`'te olan ilanda `facts` (marka, durum, beden) bulunur. Seçim etiketleri tek sorguda, isteğin dilinde çözülür (`CatalogService.optionLabels`).
- İlan görünümünde `favoriteCount` vardır.

### Web

- **Ürün kartı** (`components/secondhand/product-card.tsx`):
  - 3:4 görsel, büyük harf marka, iki satır başlık, fiyat (`text-price`).
  - Çipler: beden, durum, "Kargo bedava", "Güvenli Öde". Değeri olmayan çip çizilmez.
  - Sağ üstte kalp ve favori sayısı.
  - Fare üstünde kart 4 px kalkar ve ikinci fotoğrafa geçer. Tek fotoğrafta görsel hafifçe yakınlaşır. Tailwind 4'te `hover:` yalnızca `(hover: hover)` ortamında çalışır; dokunmatikte efekt yoktur.
  - Kalkış ve yakınlaşma `motion-safe:` ile yazılır. Tailwind 4'te `translate` ve `scale` ayrı CSS özellikleridir; `motion-reduce:transform-none` onları durdurmaz.
- **Hızlı bak** (`quick-look.tsx`):
  - Düğme görselin altında belirir. Klavyeyle odaklanınca da görünür, dokunmatikte hiç görünmez.
  - Pencere yerel `<dialog>` öğesidir. İlk açılışta gövdeye taşınır, böylece kartın saydamlık ve fare durumu pencereye geçmez.
  - Kart verisiyle hemen çizilir: kaydırmalı fotoğraflar, sayaç, fiyat ve çipler. Açıklama özeti sunucu eyleminden gelir (`quickLookAction`).
  - İlan kalkmışsa pencere "artık yayında değil" yazar. Esc kapatır ve odak düğmeye döner.
- **Mega menü** (`components/world/mega-menu.tsx`):
  - Dünya şeridinde her kök (İkinci El ve Sıfır, Moda) açılır bir düğmedir (`aria-expanded`). Yanında ilk seviye bağlantılar durur; dar ekranda şerit yatay kayar.
  - Panel, alt kategorileri ve onların altlarını iki sütunda gösterir. Yanında "Tüm … ilanları" kutusu vardır.
  - Fareyle üzerine gelince, tıklayınca ya da dokununca açılır. Fareyle açılmış paneli fare tıklaması kapatmaz.
  - Klavyeyle açılınca odak panelin ilk bağlantısına geçer. Esc, dışarı tıklama ve odağın menüden çıkması kapatır; Esc odağı düğmeye döndürür.
- **Ürün sayfası** (`product-detail.tsx`):
  - Galeride "3 / 12" sayacı var.
  - Marka ve favori sayısı, başlık, fiyat kartı ve çipler (durum, beden, "Teklif verilebilir", "Kargo bedava", "Güvenli Öde").
  - Mevcut eylem kartı korunur. Güvenli Öde düğmesi "Satın Al" olur. Yanına "Teklif ver" eklenir: düğme sayfada bir tutar alanı açar. Tutar gönderilince sohbet kısa bir ilk iletiyle başlar ve teklif iletilir (`startOfferAction`). Yalnızca bakıp vazgeçen alıcı satıcıya ileti göndermiş olmaz. Teklif reddedilirse sohbet teklif formu açık gelir (`?offer=1`).
  - "Alıcı Koruması" kutusu, açılır "Açıklama" ve "Ürün detayları" bölümleri.
  - Teslimat şekilleri, takas, yer ve yaklaşık konum haritası; satıcı kartı ve yan reklam alanı.
  - Altta benzer ürünler ve "Satıcının diğer ürünleri". İkincisi en fazla 8 karttır, bulunulan ilan hariçtir, satıcının başka ilanı yoksa bölüm çizilmez.

## Sonuçlar

- Ana sayfa vitrini karışık dünyalardan geldiği için klasik kartta kalır. Kelimeyle yapılan (kategorisiz) arama da klasik kartı kullanır.
- Benzer ürünler ve satıcının diğer ürünleri ilan hizmetinin kartlarıdır. Bu kartlarda marka, durum ve beden yoktur; kart başlık ve fiyatla çizilir.
- Hızlı bak 320 px küçük görselleri kullanır; yüksek yoğunluklu ekranda biraz yumuşak görünebilir.

## Alternatifler

- Kart türünü her kartın kendi kategorisine göre seçmek: karışık aramada ızgara satırları farklı yükseklikte olurdu.
- Hızlı bak için ayrı bir API ucu: kart verisi pencereyi çizmeye yetiyor, açıklama mevcut ilan okumasıyla geliyor.

# ADR-0068: Mobil keşif: ana sayfa, arama, ilan ayrıntısı ve favoriler

- **Durum:** Kabul edildi
- **Tarih:** 18.12.2026
- **Faz:** 9c

## Bağlam

9b mobil uygulamanın temelini kurdu (ADR-0067): gezinme, oturum, market ve dil. Keşfet sekmesi boştu. Faz 9 "konuma göre keşif" istiyor. Web'de arama, kategori, ilan ve favori sayfaları Faz 2–3'ten beri var; API'leri herkese açık ve imleç (cursor) sayfalamalı (ADR-0020).

Proje sahibinin kararları (18.12.2026):

- 9c planı onaylandı:
  - ana sayfa;
  - kategori;
  - sonsuz kaydırmalı arama;
  - ilan ayrıntısı;
  - favoriler;
  - yakındakiler (konum izni yalnızca dokununca);
  - görseller için expo-image.
- Süzgeç kapsamı: temel süzgeçler ve kategori seçiliyken özellik süzgeçleri.
- 9e ve 9f'ye kadar ilan ayrıntısında mesaj ve satın alma için geçici "Sitede aç" düğmesi; ilan uygulama içi tarayıcıda açılır.
- Bölümleme:
  - 9c-1: ana sayfa, kategori, arama ve temel süzgeçler, ilan ayrıntısı, favoriler;
  - 9c-2: özellik süzgeçleri, yakındakiler, Maestro akışları.

## Karar

### Ekranlar

- **Keşfet:**
  - arama girişi;
  - kök kategoriler (yatay şerit);
  - vitrin (`/v1/search/showcase`);
  - "Yeni ilanlar": `sort=newest` ile sonsuz kaydırma.

  Aşağı çekince hepsi yenilenir.

- **Kategori** (`/category/[id]`): alt kategoriler. Alt kategorisi olmayan kategoriye dokununca arama açılır. "Tüm ilanlar" düğmesi kategoride arar. Ağaç market ve dil başına bir kez çekilir; hata önbellekte tutulmaz.
- **Arama** (`/search`):
  - kelime kutusu ve 250 ms gecikmeli öneriler: kategori önerisi üst kategorileriyle, başlık önerisi;
  - toplam sonuç sayısı;
  - sıralama sayfası;
  - süzgeç sayfası: alt kategori (sonuç sayılarıyla), fiyat aralığı, Güvenli Öde, fotoğraflı, kurumsal satıcı;
  - öne çıkarılmış (doping) ilanlar ilk sayfada üstte.

  Süzgeçler ekranlar arasında rota parametresiyle taşınır (`filtersToParams` / `filtersFromParams`); geçersiz değerler yok sayılır.

- **İlan ayrıntısı** (`/listing/[id]`):
  - kaydırılabilir galeri ve sayaç;
  - fiyat; düşmüşse eski fiyat üstü çizili ve "Fiyatı düştü" rozeti;
  - Güvenli Öde, pazarlık ve takas rozetleri;
  - konum adı;
  - özellikler (seçenek etiketi, birimli sayı, evet/hayır);
  - açıklama;
  - satıcı kartı (tür, üyelik tarihi, puan);
  - benzer ilanlar;
  - alt çubukta kalp, paylaş ve "Sitede aç".

  Yayında olmayan ilan uyarıyla gösterilir.

- **Favorilerim** (yalnızca oturum açıkken): favori ilanlar, imleçle sayfalanır. Yayından kalkan ilanlar listelenmez. Kalbe dokunulunca ilan listeden düşer.

### Arama durumu

- Sonsuz kaydırma saf bir reducer'dır (`searchReducer`):
  - ilk yükleme listeyi sıfırlar;
  - yenileme listeyi korur;
  - sonraki sayfada yinelenen ilan atlanır;
  - hata listeyi silmez.
- `useSearch` süzgeç, market veya dil değişince baştan yükler. Eski isteğin geç gelen yanıtı yok sayılır (nesil sayacı).
- Fiyatlar küçük birimde taşınır. Kullanıcının yazdığı tutar `parseAmountInput` ile marketin para birimine ve dilin ayırıcılarına göre çevrilir. Para birimi `@argus/config`'ten gelir.

### Favoriler

- `FavoritesProvider` bilinen favori kimliklerini bellekte tutar:
  - görünen kartların durumu `/v1/me/favorites/ids` ile 50'lik gruplarla, kimlik başına bir kez sorulur;
  - Favorilerim listesinden gelenler doğrudan bilinir.
- Kalp iyimserdir: hemen değişir, API reddederse geri alınır. Oturum yoksa giriş ekranı açılır.
- Bilinenler giriş ve çıkışta sıfırlanır. Açılıştaki oturum yüklemesi ve kullanıcı bilgisinin sonradan gelmesi sıfırlamaz. Yoksa o arada öğrenilen durumlar kaybolur; bu yarış testte yakalandı.

### Görseller ve biçim

- expo-image kullanılır:
  - kartta kapak;
  - ayrıntıda büyük boy ve küçük boy yer tutucu;
  - `recyclingKey` ile liste geri dönüşümü.
- Fiyat `formatMoney`, sayı `formatNumber`, tarih `formatDate` (market saat dilimi) ile biçimlenir. Puan `Intl.NumberFormat` ile tek ondalık yazılır. Sabit biçim yoktur.
- Katalogdaki simge adları (lucide) Ionicons'a eşlenir; bilinmeyen ad genel simgeye düşer.
- Kartlar iki sütunludur. Tek kalan son kart sütun genişliğinde kalır.

### Testler

- **Saf modüller:**
  - süzgeç parametreleri ve sorgu;
  - reducer;
  - katalog önbelleği ve arama;
  - biçimlendirme.
- **Sağlayıcı:** favoriler (gruplama, iyimser güncelleme ve geri alma, oturum sıfırlaması).
- **Ekranlar:**
  - Keşfet (sayfalama, hata ve tekrar dene);
  - kategori;
  - arama (sıralama, alt kategori ve fiyat süzgeci, geçersiz tutar, temizle, öneriler);
  - ilan ayrıntısı;
  - Favorilerim.
- **Router:** Keşfet'ten ilan ayrıntısına gidiş; oturum kapalıyken Favorilerim'e erişim engeli.

## Sonuçlar

- Mobil keşif web ile aynı API'leri kullanır; API'de değişiklik yok. Yanıt biçimleri çalışan API'ye karşı elle doğrulandı.
- "Sitede aç" geçicidir; 9e (mesaj) ve 9f (Güvenli Öde) yerel düğmelerle değiştirir.
- Özellik süzgeçleri, yakındakiler ve Maestro akışları 9c-2'de.
- Son gezilen ilanlar ve kayıtlı aramalar mobilde yok; web'de var.

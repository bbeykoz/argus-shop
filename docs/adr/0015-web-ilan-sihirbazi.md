# ADR-0015: Web ilan sihirbazı: adım adım taslak, istemcide fotoğraf hazırlığı, harita

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 2e-1

## Bağlam

Faz 2a–2d'de ilan API'si tamamlandı: kategori şeması, taslak ve durum makinesi, fotoğraf
işleme ve moderasyon. Web'de ilan verme ekranı yoktu. FAZLAR.md sihirbazı şöyle tanımlar:
kategori (arama destekli) → özellikler → fotoğraflar → fiyat, pazarlık, takas → konum (haritada
yaklaşık) → teslimat → güvenli ödeme → önizleme → yayınla. Kabul kriteri: yönetimde tanımlanan
yeni kategorinin formu kod değişmeden oluşmalı.

Kısıtlar:

- Web bir BFF'dir (ADR-0009). Tarayıcı API'ye ve depoya doğrudan gitmez.
- iPhone fotoğrafları HEIC'tir. Sunucudaki sharp derlemesi HEVC çözmez (patent).
- Haritada kesin adres gösterilmez (KVKK/GDPR, ADR-0012).

Proje sahibinin onayladığı öneriler (08.12.2026):

- Harita: MapLibre GL + OpenFreeMap (ücretsiz, anahtarsız, OSM verisi).
- Sürükle-bırak sıralama: `@dnd-kit`.
- HEIC dönüşümü istemcide; çözücü yalnızca gerektiğinde yüklenir.
- 2e iki PR'a bölünür: 2e-1 sihirbaz ve İlanlarım; 2e-2 detay sayfası, favoriler, kayıtlı
  aramalar, şikâyet.

## Karar

### Adım adım taslak

Taslak, bilgiler adımında açılır. API, kategori ve başlık olmadan taslak açmaz. Kategori seçimi
o ana kadar adreste durur (`/ilan-ver?category=`). Sonraki her adım taslağa `PATCH` gönderir ve
sonraki adımın adresine geçer (`/ilan-ver/<id>?step=photos`).

- Yarıda bırakılan ilan kaybolmaz. İlanlarım'da taslak olarak görünür.
- Sunucu sayfası her adımda güncel ilanla yeniden çizilir. İstemci durumu yalnızca açık adımın
  formudur.
- Adımlar ilan tipine göre değişir. Dijital üründe konum adımı yoktur.
- Yayındaki ilan aynı sihirbazla düzenlenir. Her kayıt hemen ilana yansır. İçerik değişikliği
  ilanı incelemeye gönderebilir (ADR-0014). Sihirbaz bunu baştan söyler.
- Satılmış ve süresi dolmuş ilan düzenlenmez. Sihirbaz bu ilanlarda İlanlarım'a yönlendirir.

Alanlar `GET /v1/categories/:id/attributes` şemasından çizilir. Tip başına denetim vardır:
metin, sayı (birimle), seçim, çoklu seçim, tarih, evet/hayır. Bağımlı seçimin seçenekleri üst
seçimden sonra yüklenir; üst değer değişince bağımlı değer silinir. Zorunlu alanlar istemcide
denetlenir, API ayrıca doğrular. Yayın hatasında eksikler, düzeltileceği adımın bağlantısıyla
listelenir.

### Paylaşılan kurallar

Teslimat, Güvenli Öde, fiyat ve konum zorunluluğu ile metin uzunlukları `@argus/types`
paketine taşındı (`listing.ts`). API doğrular, web aynı kurallarla formu çizer. Market'e göre
değişen ayarlar (fotoğraf sayısı, süre, fiyat üst sınırı) `@argus/config` market ayarlarında
kalır.

### Fotoğraflar

- **İstemcide hazırlık:** fotoğraf `createImageBitmap` ile çözülür (EXIF yönü uygulanır), en uzun
  kenar 2560 piksele indirilir ve JPEG olarak yeniden kodlanır. Yeniden kodlama EXIF'i (GPS
  dahil) siler. Sunucu da ayrıca siler (ADR-0013).
- **HEIC:** Safari HEIC'i kendisi çözer. Diğer tarayıcılarda `heic-to` WASM çözücüsü (~3 MB)
  yalnızca HEIC dosyasında, ayrı parça olarak yüklenir.
- **Yükleme:** dosya Server Action'a gider. Web sunucusu API'den imzalı adres alır ve dosyayı
  depoya kendisi yükler (ADR-0009). Aynı anda en fazla iki fotoğraf hazırlanır ve yüklenir.
- **İşleme durumu:** işlenen fotoğraf varken 1,5 sn arayla yoklanır.
- **Sıralama:** `@dnd-kit` ile fare, dokunma ve klavye. Ekran okuyucu duyuruları üç dilde.
  Sıralama hatasında eski sıra geri yüklenir.

### Konum ve harita

İdari birimler kademeli seçilir: TR il / ilçe, BG област / община / населено място. Yayın için
en az ikinci düzey gerekir (API ile aynı kural). `GET /v1/places` artık birimin merkez
koordinatını da döner.

Harita MapLibre GL ile çizilir; stil `MAP_STYLE_URL` ortam değişkeninden okunur (varsayılan
OpenFreeMap). İşaretçi yoktur. Birimin merkezi çevresinde 1,5 km'lik daire gösterilir. Harita
kütüphanesi (~1,1 MB) yalnızca konum adımında ve tarayıcıda yüklenir. Harita yüklenemezse
(WebGL yok, karo sunucusuna erişilemiyor) sessizce gizlenir; konum adı zaten yazılıdır.

MapLibre 6 işçi dosyasını ana dosyanın yanında arar. Paketleyicide bu yol tutmaz. Bu yüzden işçi
`new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url)` ile ayrı statik dosya
olarak çıkarılır ve `setWorkerUrl` ile verilir.

### Fiyat girişi

Fiyat kullanıcının dilinin ayırıcılarıyla yazılır ve `parseAmountInput` ile en küçük birime
çevrilir (`1.250,50` → 125050). Binlik ayırıcılar üçlü gruplarla denetlenir. Diğer ayırıcı tek
başına ve 1–2 basamakla gelirse ondalık sayılır: Türkçe arayüzde `12.50` yazan kullanıcı 12,50
girer, 1250 değil. Anlaşılmayan girişte tutar tahmin edilmez; alan hatası verilir.

### İstemci paketleri

`@argus/i18n` paketinin ana girişi bütün dillerin mesajlarını içerir. İstemci bileşenleri için
yalnızca biçimlendirici ve metin yardımcılarını veren `@argus/i18n/client` girişi eklendi.

## Sonuçlar

- Yeni kategori ve alanlar kod değişmeden sihirbazda görünür.
- `heic-to` LGPL-3.0 lisanslıdır. Değiştirilmeden, ayrı ve dinamik yüklenen parça olarak
  kullanılır. Yayından önce lisans bildirimi (üçüncü taraf lisansları sayfası) eklenmeli.
- OpenFreeMap ücretsizdir ama hizmet garantisi yoktur. Trafik büyürse kendi karo sunucumuz
  veya ücretli sağlayıcı değerlendirilmeli; değişiklik yalnızca `MAP_STYLE_URL`'dir.
- Turbopack, işçi dosyasıyla birlikte MapLibre'nin diğer `dist` dosyalarını da statik dosya
  olarak çıkarır (~5 MB, hiç indirilmez). Zararsız; sürüm yükseltmede yeniden bakılmalı.
- Fotoğraflar web sunucusundan geçer: web sunucusunun bant genişliği ve bellek kullanımı artar.
  Doğrudan tarayıcıdan depoya yükleme için depoda CORS gerekir (ADR-0009'daki karar).

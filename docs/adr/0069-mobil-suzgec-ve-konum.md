# ADR-0069: Mobil özellik süzgeçleri ve yakındakiler

- **Durum:** Kabul edildi
- **Tarih:** 19.12.2026
- **Faz:** 9c-2

## Bağlam

9c-1 (ADR-0068) mobilde aramayı temel süzgeçlerle açtı. Faz 9 "konuma göre keşif" istiyor. 9c kararı: kategori seçiliyken özellik süzgeçleri de olsun.

Arama API'si (ADR-0020) bunları zaten destekliyor:

- kategori alanları: `a.<anahtar>`, `a.<anahtar>.min|max`;
- cihaz konumu: `near=lat,lng` ve `radiusKm`;
- il/ilçe: `place`;
- `nearest` sıralaması: konum ister.

Proje sahibinin kararları (19.12.2026):

- Plan onaylandı. İzin yalnızca dokununca istenir. İzin verilmezse il/ilçe seçici önerilir.
- Cihaz konumu ~1 km'ye yuvarlanır (iki ondalık).

## Karar

### Özellik süzgeçleri

- Süzgeç sayfası kategori seçiliyken arama yanıtındaki `facets.attributes` alanlarını gösterir:
  - seçimli alan: çoklu seçim, değer başına sonuç sayısı; 8'den fazla seçenek "Tümünü göster" ile açılır;
  - sayı alanı: en az / en çok; dilin ayırıcılarıyla `parseNumberInput` ile okunur; anlaşılmayan metin veya ters aralıkta "Sonuçları göster" kapalıdır;
  - evet/hayır alanı: "Fark etmez / Evet / Hayır".
- Tarih ve serbest metin alanlarında süzgeç yok.
- Bağımlı alanlar:
  - bağımlı alan (ör. model) üst alanında seçim varken görünür;
  - üst alan boşalınca bağımlı alanlar zincirle temizlenir.
- Kategori değişince alan süzgeçleri temizlenir. Alt kategoriye inince korunur, çünkü alt kategori üstün alanlarını taşır. API bilinmeyen alanı yok sayar.
- Seçili olup son sonuçlarda kalmayan değer yine gösterilir; kullanıcı onu kaldırabilsin.

### Önizleme

- Süzgeç sayfası açıkken taslak her değiştiğinde, 300 ms beklemeyle, tek kartlık bir arama gider (`size=1`).
- Bu arama iki şey verir:
  - uygula düğmesindeki sayı ("N ilanı göster");
  - güncel seçenek sayımları.
- Bağımlı alanın seçenekleri (markaya göre modeller) buradan gelir. Uygulamadan önce doğru listeyi görmenin tek yolu budur.
- Sayfa kapanınca önizleme durur. Geç gelen yanıt yok sayılır.

### Konum

- `expo-location` kullanılır.
  - İzin yalnızca "Konumumu kullan" veya Keşfet'teki "Yakınımdakiler"e dokununca istenir.
  - Yalnızca uygulama açıkken.
  - Önce 10 dakikadan yeni son bilinen konum, yoksa düşük doğrulukla anlık konum.
- Platform ayarları:
  - Android'de yalnızca `ACCESS_COARSE_LOCATION` var; `ACCESS_FINE_LOCATION` ve `ACCESS_BACKGROUND_LOCATION` manifestten çıkarılır;
  - iOS'ta yalnızca "kullanımdayken" izin metni var (üç dilde, `locales/*.json`).
- Koordinat iki ondalığa yuvarlanır (~1 km). Hiçbir yerde saklanmaz; yalnızca arama sorgusunda ve rota parametresinde gider.
  - İlan konumu zaten ilçe merkezi olduğu için yuvarlama sonucu değiştirmez.
  - KVKK/GDPR veri en azlığına uygundur.
- Yarıçap 5, 10, 25, 50 veya 100 km; varsayılan 25.
- "En yakın" sıralaması yalnızca konum varken sunulur. Konum bırakılınca sıralama önerilene döner.
- İzin verilmezse ya da konum alınamazsa nedeni yazılır ve il → ilçe seçici önerilir (`/v1/places`, market ve dil başına önbellekte).
  - İzin kalıcı reddedildiyse "Ayarları aç" gösterilir.
  - İlin "Tümü" seçeneği ilçelerdeki ilanları da kapsar.
- Cihaz konumu ve il/ilçe birlikte kullanılmaz; biri seçilince öteki bırakılır.
- "Yakınımdakiler" arama ekranını `nearby=1` ile açar.
  - Konum gelene kadar arama isteği gitmez.
  - Konum gelirse arama en yakın sıralamasıyla yapılır.
  - Gelmezse süzgeç sayfası sorunun açıklaması ve il/ilçe seçiciyle açılır.

### Maestro

Emülatör olmadığı için yazıldı, koşulmadı:

- `discovery.yaml`: giriş → arama → süzgeç → ilan → favori → Favorilerim;
- `nearby.yaml`: izin verilmiş sahte konumla yakındakiler, en yakın sıralaması, yarıçap.

## Sonuçlar

- API değişmedi. Yanıt biçimleri çalışan API'ye karşı denendi:
  - Otomobil alanları; markaya bağlı model;
  - sayı aralığı;
  - 81 il ve İstanbul ilçeleri;
  - `near` + `radiusKm` + `nearest`;
  - konumsuz `nearest` reddi.
- Önizleme her taslak değişiminde bir arama isteği daha demek. Bekleme ve tek kart, yükü sınırlı tutar. Yük 9g'de ölçülecek.
- Haritada konum seçimi ve kartta uzaklık gösterimi yok. API kartta uzaklık döndürmüyor; gerekirse sonraki adımda eklenir.

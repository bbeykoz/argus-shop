# ADR-0105: Arayüz giydirme b4 — emlak türleri, arama paneli ve harita

- **Durum:** Kabul edildi
- **Tarih:** 26.12.2026
- **Faz:** Arayüz giydirme, parça b (dördüncü bölüm)

## Bağlam

Emlakta yalnızca konut, işyeri, arsa ve proje vardı; arama yan paneldeki süzgeçlerden yapılıyordu. Proje sahibi sahibinden'in emlak girişini örnek gösterdi: tür sekmeleri, il/ilçe seçimi ve türe göre değişen alanlar. İlçelere göre harita da istendi.

## Karar

### Kategoriler

- Yeni türler: bina, devremülk, turistik tesis; arsaya satılık, kiralık ve kat karşılığı. Eski arsa ve işyeri ilanları veri geçişiyle `.sale` altına taşındı.
- Konut, işyeri ve turistik tesiste emlak tipi zorunludur. Eski ilanlar yayında kalır; tip bir sonraki düzenlemede istenir.

### Arama paneli

- Sekmeler ve alanları `property-panel.config.ts` dosyasındadır; adlar ve seçenekler katalogdan gelir.
- Panel düz GET formudur ve JavaScript olmadan da çalışır. Arama sayfası isteği kategorinin adresine yönlendirir.
- Sekme değişince il, ilçe, fiyat ve ortak alanlar kalır; yeni türde olmayan alanlar düşer.
- Mahalle katalogda yoktur; metin olarak aranır.
- Arkadaki altı sahne kendi SVG çizimimizdir. Renkleri temadan gelir: gece temasında gökyüzü kararır, pencereler yanar.

### Harita

- `GET /v1/search/map` uyan ilanları ilçeye göre sayar ve en düşük fiyatı verir. Seçili yeri hesaba katmaz, böylece komşu ilçeler de görünür.
- Yalnızca kendi merkezi bilinen ilçeler çizilir. İlçesi ya da merkezi olmayan ilanların sayısı haritanın altında yazılır; uydurma konum gösterilmez.
- İlanın tam konumu paylaşılmaz.
- Veri sunucuda yüklenir. İlçe listesi bağlantılardan oluşur; harita açılmasa da aynı arama yapılır.
- Harita görünümü tablo görünümü olan kategorilerde sunulur (vasıta ve emlak).

### Metrekare fiyatı

- Satılık konut, işyeri, arsa, bina, turistik tesis ve projede gösterilir. Kiralıkta, devremülkte ve kat karşılığında fiyatın anlamı farklı olduğu için gösterilmez.
- 100 lira/avrodan başlayarak tam sayıya yuvarlanır.

## Sonuçlar

- Mobilde yeni kategoriler, türler ve süzgeçler katalogdan gelir. Mobil harita görünümü yoktur.
- Yeni tür eklemek için katalog kaydı ve panel yapılandırması yeterlidir; sahne çizimi isteğe bağlı değildir, her sekmenin bir sahnesi olmalıdır.

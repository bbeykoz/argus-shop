# ADR-0111: Görsel düzeltmeler — renkli kategoriler, telefonda süzgeç, bulunamayan sayfa

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Arayüz giydirme sonrası görsel düzeltmeler, birinci bölüm

## Bağlam

Deneme sitesinin bütün ekranları gözden geçirildi. Proje sahibi en çok kategorileri işaret etti: üstteki şerit düz yazı, alttaki kutular gri ve simgesizdi; göz kategoriyi bulamıyordu. Ayrıca araç tablosunda fotoğraf eziliyor, fiyat dışarıda kalıyordu; olmayan adres beyaz bir İngilizce sayfa açıyordu; telefonda süzgeçler sonuçların önünde duruyordu.

## Karar

- **Her kategorinin sabit rengi ve simgesi vardır** (`packages/config/src/category-look.config.ts`). Aynı kategori şeritte, karoda ve sayfa başında aynı renktedir. Görünüşü tanımlanmayan alt kategori en yakın üstünkini alır.
- **Renkler beyaz yazıyla en az 4,5:1 kontrast verir;** testle denetlenir. Geçiş yalnızca koyulaşır.
- **Karolar her zaman satırı doldurur** (`tileSpans`): ilk iki kategori büyük, kalanlar altı sütuna bölünür. Markette kategori kapatılınca da tek başına karo kalmaz.
- **Tabloda marka, seri ve model başlığın altındadır;** en çok beş alan ayrı sütun olur. Karşılaştırma ekranı bütün alanları göstermeye devam eder.
- **Süzgeç paneli dar ekranda `:target` ile açılır.** Betik gerekmez; form gönderilince adres parçası düşer ve sonuçlar açık gelir.
- **Seçenek adı önce kategorinin şemasından, yoksa katalogdan gelir.** Alt kategorinin kendi seçeneği (oyun hesabında "Hesap devri") üst kategoride de çevrilmiş görünür.

## Sonuçlar

- Yeni kök kategori eklenince `category-look.config.ts` içine de eklenir; test eksik kökü yakalar.
- Panelden eklenen ve burada tanımı olmayan kategori, panelde yazılan simgeyi ve en yakın üst kategorinin rengini kullanır. Tanımlı kategoride paneldeki simge etkisizdir; form bunu söyler.
- Simgeler elde çizilmiştir; dış simge kitaplığı yoktur.

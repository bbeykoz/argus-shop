# ADR-0132: Emlak endeksi

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Rakip farkı 4

## Bağlam

Rakip emlak siteleri mahalle ve ilçe fiyatlarını gösterir; ziyaretçi ev almasa da bu sayfaya gelir. Argus'ta konum ve metrekare zaten ilanda vardı, ama yalnızca tek ilanın fiyat karşılaştırmasında (ADR-0118) kullanılıyordu.

## Karar

- **Ne ölçülür:** yayındaki satılık ve kiralık konut ilanlarının ortanca metrekare fiyatı. Ortalama değil ortanca: birkaç abartılı ilan sayıyı değiştirmez. Aralık, ilanların ortadaki yarısıdır.
- **İstenen fiyattır, satış fiyatı değildir.** Sayfada açıkça yazar. Dışarıdan veri alınmaz, eksik yer için tahmin üretilmez.
- **Eşik:** bir yer en az 5 ilan ve 3 farklı satıcı olunca fiyat alır (market ayarı, `priceInsight.propertyIndex`). Tek satıcı bir ilçenin fiyatını belirleyemez.
- **Sayfalar:** ülke, il ve ilçe (`/emlak-endeksi/istanbul/kadikoy`). Fiyatı olmayan yerin sayfası açılır ama `noindex` olur ve site haritasına girmez.
- **Harita:** harita servisi kullanılmaz. Zemin, bizdeki ilçe ve yerleşim merkezlerinin noktalarıdır; daireler yüzde konumla durur. Dış istek, çerez ve anahtar yoktur. Renk fiyatı, büyüklük ilan sayısını gösterir. Harita ekran okuyucuya kapalıdır; aynı bilgi sıralamadadır.
- **Geçmiş:** her pazartesi `PropertyIndexPoint` tablosuna ülke, il ve ilçe kaydı yazılır. İşin tekrarı kaydı çoğaltmaz. Satılık ve kiralık ayrı grafiktedir: tutarları iki eksene sığdırmak yanıltır.
- **Bugünkü fiyat** arama dizininden gelir (yeni alan `areaPriceMinor`, dizin eşlemesi 12).
- **Ev değeri:** metrekare ile aralığın çarpımı, üç basamağa yuvarlanır. Ekspertiz yerine geçmediği yazar.

## Sonuçlar

- Yayına alınırken arama dizini yeniden kurulur.
- Geçmiş geriye dönük üretilemez: grafik ilk dört haftadan sonra, üç aylık değişim üç aydan sonra görünür. Deneme sunucusunda geçmiş uydurma örnek veridir.
- Bina yaşı, oda sayısı ve semt ayrımı yoktur; ilan sayısı artınca eklenebilir.

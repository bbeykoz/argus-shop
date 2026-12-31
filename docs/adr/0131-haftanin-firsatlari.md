# ADR-0131: Haftanın fırsatları

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Rakip farkı 3

## Bağlam

Rakip sitelerde haftalık indirim sayfaları ziyaretçiyi geri getirir. Argus'ta gerçek fiyat düşüşü (ADR-0101) yalnızca mağaza ürünlerinde ve mağazalar dünyasında görünüyordu. Araç, ev ya da ikinci el eşyanın fiyatı düşünce bunu yalnızca o ilanı favorileyen öğreniyordu.

## Karar

- **Tek sayfa, bütün dünyalar:** `/haftanin-firsatlari`. Son 7 günde fiyatı en az %10 düşen fotoğraflı ilanlar, en büyük düşüş başta. Sekmeler dünyalardır. Ana sayfada aynı listeden bir şerit vardır; orada satıcı başına tek ilan durur.
- **Kural ADR-0101 ile aynı:** eski fiyat, indirimden önceki 30 günün en düşüğüdür ve en az 7 gün sürmüş olmalıdır. Şişirilip indirilen fiyat fırsat sayılmaz. Kural artık mağazasız ilanda da işler.
- **Geri sayım yok:** satıcının fiyatı ne zaman değiştireceği bilinmez. "Bitmesine 2 saat" yazmak uydurma aciliyet olur.
- **Ücretli yer yok:** sıra yalnızca indirim oranıdır ve bu sayfada yazar.
- **Girmeyenler:** iş ilanları (tutar maaştır) ve hayvanlar.
- **Veri:** arama belgesine `dropPercent` eklendi (dizin eşlemesi 11). Yeni tablo ve zamanlanmış iş yoktur; süresi dolan düşüş sorguda elenir. Gün ve en az oran market ayarıdır (`listing.weeklyDeals`).

## Sonuçlar

- Yayına alınırken arama dizini yeniden kurulur. Eski dizinde sayfa hata vermez, boş görünür.
- Yeni açılan markette ilk hafta fırsat çıkmaz: eski fiyatın 7 gün sürmesi gerekir. Şerit dört ilandan az fırsatta gizlenir.

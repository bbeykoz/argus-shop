# ADR-0151: Excel ile toplu fiyat ve stok güncelleme

- **Durum:** Kabul edildi
- **Tarih:** 02.01.2027
- **Faz:** Mağaza gücü 3

## Bağlam

Toplu yükleme (ADR-0139) yalnızca yeni ürün ekler. Yüzlerce ürünü olan mağaza zam yaparken ya da sayımdan sonra her ilanı tek tek açıyordu. İlanlarım'daki toplu işlem bir sayfadaki 20 ilanla sınırlıdır.

## Karar

- **Dosya satıcının kendi ürünlerinden üretilir.** Güncel fiyat ve adet dolu, "Yeni fiyat" ve "Yeni stok" sütunları boş iner. Boş hücre "olduğu gibi kalsın" demektir; satıcı dokunmadığı ürünü yanlışlıkla değiştiremez. Beden ve renkler ayrı satırdadır; fiyatları da kendi satırındadır (ADR-0152).
- **İlan numarası anahtardır**, yoksa satıcının ürün kodu. Yalnızca satıcının kendi ilanları aranır; başkasının numarası "bulunamadı" der.
- **"Şu anki stok" sütunu kilittir.** Dosya indikten sonra ürün satıldıysa adet yazılmaz ve güncel sayı gösterilir. Böylece olmayan ürün satılmaz. Sütun yoksa stok güncellenmez, fiyat güncellenebilir.
- **Yazılan değer zaten geçerliyse değişiklik yoktur.** Aynı dosya iki kez yüklenebilir.
- **Büyük fiyat değişikliği ayrıca onaylanır** (`stores.bulkUpload.priceWarnPercent`, %50): eksik veya fazla sıfır en pahalı hatadır.
- **Her değişiklik ilanın kendi servisinden geçer** (`ListingsService.update`, `setStock`, `VariantsService.save`): fiyat geçmişi, yayın kuralları ve stok kilidi atlanmaz. Önce stok, sonra fiyat; bir ürün olmazsa ötekiler sürer.
- **Geri alma bir dosyadır.** Uygulanan değişikliklerin tersi hazır Excel olarak iner; aynı yoldan yüklenir, arada satış olduysa aynı koruma çalışır.
- **Dosya saklanmaz**, yalnızca etkin mağazanın sahibi kullanır. Satır sınırı toplu yüklemeninkidir; sığmayan ürünler sonraki dosyadadır.

## Sonuçlar

- Fiyatı olmayan, süresi dolan ve reddedilen ilanlar dosyada yoktur.
- Dosyayla yeni beden veya renk eklenmez; ilanın stok sayfasında eklenir.
- Mağaza çalışanı toplu güncelleme yapamaz.

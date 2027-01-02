# ADR-0152: Bedene göre fiyat, renge göre fotoğraf

- **Durum:** Kabul edildi
- **Tarih:** 02.01.2027
- **Faz:** Mağaza gücü 3

## Bağlam

Beden ve renk seçenekleri (ADR-0138) tek fiyat ve ortak fotoğraf kullanıyordu. Büyük bedeni pahalı satan ya da beş renkli ürünü olan mağaza her seçenek için ayrı ilan açmak zorundaydı; yorumlar ve satış sayısı bölünüyordu.

## Karar

- **İlanın fiyatı en ucuz seçeneğin fiyatıdır, ötekiler fark ekler** (`ListingVariant.extraMinor`, 0 veya üstü). Seçenek başına tam fiyat saklanmaz: fiyat geçmişi, gerçek indirim denetimi, toplu zam, kart ve arama ilanın tek fiyatıyla çalışmayı sürdürür; ilanın fiyatı değişince bütün bedenler birlikte değişir.
- **En az bir seçenek farksızdır.** Yoksa ilanda kimsenin alamayacağı bir fiyat yazardı.
- **Tek yerde hesaplanır** (`variantPrice`): sipariş, kupon, çoklu alım, sepet ve kapıda ödeme seçilen bedenin fiyatını kullanır. Kabul edilen teklif ilanın fiyatı içindir, farkı üstüne eklenir; alıcı toplamı ödemeden önce görür.
- **İlan sayfası** seçim tamamlanana kadar stoktakilerin en ucuzunu "… ve üzeri" diye gösterir, pahalı seçeneğin düğmesinde farkı yazar. İndirimden önceki fiyat yalnızca farksız seçenekte görünür. Arama motoruna fiyat aralığı verilir (`AggregateOffer`).
- **Fotoğraf bir renge bağlanabilir** (`ListingPhoto.color`). Renk seçilince galeri o rengin ilk fotoğrafına döner; renk düğmesinde ve sepette de o fotoğraf durur. Bağlanmayan fotoğraf bütün renklerindir; renk kaldırılınca bağ silinir.
- **Excel'de** her bedenin fiyatı kendi satırındadır. Uygulama en düşük fiyatı ilana, kalanını farka yazar; ikisi aynı işlemde değişir. Bedeni ve rengi boş satır bütün bedenler içindir.

## Sonuçlar

- Kartlarda ve aramada en düşük fiyat görünür; fiyat filtresi ona göre çalışır.
- En ucuz beden tükenirse kart yine onun fiyatını gösterir, ilan sayfası stoktakini gösterir.
- Farkın değişmesi fiyat geçmişine yazılmaz; geçmiş ilanın fiyatınındır.
- Yeni ürün yüklenen dosyada (ADR-0139) bedenlere ayrı fiyat yazılamaz; ürün eklendikten sonra stok sayfasından ya da fiyat dosyasından girilir.

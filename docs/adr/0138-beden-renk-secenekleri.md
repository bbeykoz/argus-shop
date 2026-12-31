# ADR-0138: Beden ve renk seçenekleri

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Mağaza gücü 2

## Bağlam

Mağaza stoğu (ADR-0101) ilanın tek sayacıydı. Aynı tişörtün beş bedenini satan mağaza beş ilan açıyordu; alıcı bedenleri ayrı sayfalarda arıyordu ve yorumlar bölünüyordu.

## Karar

- **Seçenek ilanın altındadır** (`ListingVariant`: beden, renk, stok). Fiyat, fotoğraf, yorum ve adres ilanındır. Eksenler kategorinin `size` ve `color` alanlarıdır, değerler kategorinin seçenekleridir: yeni sözlük yoktur, arama ve çeviri aynı kaynaktan gelir.
- **`Listing.stock` seçeneklerin toplamıdır** ve seçenekle aynı işlemde değişir. Kartlar, sıralama, "tükendi" ve satıldı kuralları bu sayaçla çalışmayı sürdürür.
- **Satıcı tabloyu bütün olarak yazar.** Formda gördüğü sayılar da gider; bu arada satış olduysa kayıt reddedilir ve güncel sayı gösterilir. Boş bırakılan birleşim satılmaz. En çok 60 seçenek (`stores.stock.maxVariants`, panelden).
- **Sipariş seçeneği taşır** (`Order.variantId`) ve etiketi sipariş başlığına yazılır: "Tişört (M, Siyah)". Bildirim, fatura, uyuşmazlık ve satıcı ekranları ayrı alan okumadan neyin satıldığını gösterir.
- **Sepette iki beden iki satırdır.** Satırın kimliği `<ilan>_<seçenek>`; girişsiz sepet de aynı kimliği kullanır.
- **Aramada stoktaki bütün bedenler bulunur**, tükenen beden bulunmaz.
- **Kaldırılan seçenek:** açık siparişteki bağ boşalır, sipariş başlığı kalır. İptalde adedi geri eklenmez, çünkü artık bir seçeneğe ait değildir.

## Sonuçlar

- Bedene göre ayrı fiyat ve renge göre ayrı fotoğraf yoktur; gerekirse `ListingVariant` alanlarıyla eklenir.
- Mobil uygulamada seçici henüz yoktur: seçenekli ürün sepette ve siparişte doğru görünür, seçim web'dedir.
- Teklif ilan içindir; kabul edilen teklifte beden ödeme sayfasında seçilir.

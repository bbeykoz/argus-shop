# ADR-0144: Çoklu alım indirimi

- **Durum:** Kabul edildi
- **Tarih:** 01.01.2027
- **Faz:** Yeni paket (çoklu alım ve kombin)

## Bağlam

Rakip pazaryerlerinde "3 al 2 öde" türü kampanyalar sepeti büyüten temel araç. Argus'ta her ürün ayrı sipariş ve ayrı escrow'dur; indirim komisyonu, satıcının payını ve iadeyi etkiler. "Bedava ürün" sıfır liralık sipariş demek olamaz: sıfır tutarlı sipariş ödeme kuruluşundan geçmez ve iadesi belirsiz kalır.

## Karar

- **İki kampanya türü.** Al-öde ("3 al 2 öde") ve adetle yüzde ("3 ve üstü %15"). Kapsam mağazanın bütün ürünleri ya da bir kategorisidir. Kampanyayı mağaza açar ve indirimi mağaza karşılar; komisyon indirimli fiyattan alınır.
- **Kendiliğinden uygulanır.** Kod yoktur. Sepette ve tek ürünün birden çok adet alımında düşer. Bir ürün tek kampanyadan indirim alır; önce kategoriye özel kampanya, sonra indirimi yüksek olan uygulanır.
- **İndirim paylaştırılır.** Al-öde'de bedava gelen en ucuz ürünün tutarı gruptaki ürünlere fiyatları oranında bölünür. Böylece her siparişin ödenen fiyatı sıfırdan büyüktür, defter ve iade değişmez: iade, o ürün için ödenen tutardır.
- **Kısmi iade.** Bir ürün iade edilince diğerlerinin indirimi geri alınmaz. Farkı satıcı üstlenir; formda yazar.
- **Kupon.** Mağaza kuponu kampanya indirimi alan ürüne ayrıca uygulanmaz. Argus kuponu komisyondan karşılandığı için birlikte geçer.
- **Sınırlar market ayarındadır** (`multiBuy`): açık kampanya sayısı, en çok adet, en yüksek indirim payı (%50) ve süre.
- **Tek hesap.** Paket kurucu, satıcının örnek hesabı ve sepet aynı işlevi kullanır (`splitMultiBuy`); ekranda görülen tutar ödenen tutardır.
- **Kampanya silinmez, kapatılır.** Siparişte kampanya ve indirim tutarı saklanır; satıcı satış, ciro ve verilen indirimi görür.

## Sonuçlar

- Tek ürün siparişinde, sayfa açıkken kampanya kapanırsa sipariş indirimsiz açılır; alıcı ödeme sayfasında tutarı ödemeden önce görür.
- Paket kurucu en çok beğenilen 24 ürünü gösterir; kalan ürünler mağaza sayfasından sepete eklenir ve kampanyaya yine girer.
- Mobil uygulamada indirim sepette görünür; paket kurucu yalnızca web'dedir.

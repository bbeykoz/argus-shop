# ADR-0150: Bedenim, ana sayfada gizleme, hikâye kartı ve skin aşınması

- **Durum:** Kabul edildi
- **Tarih:** 01.01.2027
- **Faz:** Göze çarpanlar 10

## Bağlam

Rakip incelemesinde dört küçük ama sık kullanılan özellik eksik çıktı: bedene göre tek dokunuşla süzme (dolap), ilgisiz ürünü akıştan kaldırma (letgo), ilanı Instagram hikâyesine hazır paylaşma (dolap, letgo) ve CS2 skinlerinde aşınma değeri (itemsatis, itemci).

## Karar

- **Bedenler ve gizlenenler cihazda, çerezde durur** (`argus_sizes`, `argus_hidden`). Giriş gerekmez, hesapta kişisel tercih birikmez, sunucu sayfayı ilk çizimde doğru süzer. Çerezler kullanıcının seçtiği görünüm tercihidir; izleme için kullanılmaz ve yalnızca kendi sitemizde okunur.
- **Gizleme yalnızca ana sayfayı etkiler.** Arama ve kategori sonuçları eksiksiz kalır: kullanıcı aradığı ürünü bulamadığında nedenini anlamalıdır. Sayfada kaç ürünün gizli olduğu yazılır ve tek düğmeyle geri gelir.
- **Hikâye kartını web sunucusu çizer** (`/share/<dil>/story/<ilan>.png`, 1080×1920). Kart her istekte ilanın güncel haliyle karşılaştırılır; fiyat düşünce yeniden çizilir. Yalnızca yayındaki ilanın kartı vardır.
- **Kartın fotoğrafını API hazırlar** (`/v1/listings/:id/story-photo`): kartı çizen kütüphane WebP okumaz. Fotoğraf %20'den çok kırpılacaksa kırpılmaz, kalan yeri bulanık hali doldurur.
- **Karta yazılan metinden yazı tipinde olmayan karakterler atılır.** Kütüphane eksik karakteri dış bir siteden indirmeye çalışır; ilan başlığı dışarı gitmemelidir.
- **Skinin dış görünümü ve aşınma değeri iki ilan alanıdır** (`skinExterior`, `skinFloat`) ve yalnızca CS2 seçilince sorulur. Değer seçilen dış görünümün aralığında olmalıdır. Kart ve ilan sayfası değeri renkli çubukta gösterir; liste aralıkla süzülür.

## Sonuçlar

- Bedenler başka cihaza taşınmaz. İstenirse hesaba eşitleme ayrı bir iştir.
- Haftanın Fırsatları şeridinde gizleme menüsü yoktur, ama gizlenen ürün orada da görünmez.
- Karttaki karekod ilanın adresini açar; afiş okutma sayacını (ADR-0143) artırmaz.
- Sayısal ilan alanı da artık başka bir alana bağlanabilir (`dependsOn`); yönetim paneli buna izin verir.

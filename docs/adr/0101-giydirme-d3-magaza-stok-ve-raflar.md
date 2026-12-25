# ADR-0101: Arayüz giydirme d3 — mağaza stoğu, Çok Satanlar ve Fiyatı Düşenler

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça d (üçüncü bölüm)

## Bağlam

Fiziksel ilan tek üründü ve bir kez satılırdı (ADR-0032). Proje sahibinin kararı (25.12.2026): mağazanın aynı üründen birden çok adedi olabilir; bu kural mağazada geçerli değildir. "Çok Satanlar" gerçek satıştan, "Fiyatı Düşenler" gerçek fiyat geçmişinden gelir; ikisi de yalnızca mağazalar içindir.

## Karar

- **Stok:** `Listing.stock` fiziksel ilanda da kullanılır. Boşsa ilan tek üründür. Yalnızca etkin mağazası olan satıcı, kargolu ve güvenli ödemeli ürüne stok girer; elden teslim ve kapora ürünlerine girilmez. Üst sınırlar `stores.stock` yapılandırmasındadır.
- **Ayırma:** sipariş açılırken adet koşullu güncellemeyle düşer (`stock >= adet`); aynı son ürünü iki alıcı alamaz. `Order.stockReserved` bu siparişin stoktan ayrıldığını söyler. İptal ve iade adedi bir kez geri verir. İlan yayında kalır; stok ve açık sipariş kalmayınca kapanır.
- **Tek ürün koruması sürer:** "ilan başına tek açık sipariş" kısıtı stoklu siparişleri dışarıda bırakır, tek üründe aynen geçerlidir.
- **Stok kaydı görülen sayıya bağlıdır:** form açıkken satış olduysa kayıt reddedilir (`stockChanged`) ve güncel sayı gösterilir; satılan adet üzerine yazılıp yeniden satılmaz.
- **Kapsamdan çıkan ürün:** kargosu ya da Güvenli Öde'si kapatılan ürünün stoğu kalkar, ilan yeniden tek ürün olur.
- **Mağazası biten satıcı** eldeki stoğu satmayı sürdürür, yalnızca azaltabilir.
- **Kargo:** adet ne olursa olsun tek kolidir ve tek kargo ücreti alınır.
- **Alıcı** azalan stoğu ("Son N ürün") görür; bol stoğun sayısı gösterilmez.
- **Çok Satanlar:** arama belgesindeki `soldCount`, son `bestSellers.windowDays` gündeki satış adedidir. Ödenmiş siparişler sayılır; kapıda ödemede yalnızca teslim edilenler. İptal, iade ve açık iade ya da uyuşmazlık sayılmaz. Sipariş durumu değişince tetikleyici belgeyi yeniden kuyruğa koyar.
- **Fiyatı Düşenler:** üstü çizili fiyat, indirimden önceki `referenceDays` (30) günün en düşük fiyatıdır; AB'nin indirim kuralıyla (98/6/EC, madde 6a) aynı yöndedir. İndirilen fiyat en az `minHeldDays` gün sürmüş olmalıdır. Fiyatı önce şişirip sonra "indirmek" rozet getirmez. Süreler yalnızca ilan yayındayken işler: gizliyken yükseltilen fiyat referans olmaz. Yayınlanmış ilanın fiyatı değişir ama silinemez (geçmiş kopmaz). İndirim `windowDays` gün görünür; art arda indirimde ilk fiyat korunur.
- **İlan sayfası aynı kuralı izler:** mağaza ürününde üstü çizili fiyat kartla aynı hesaptan gelir. Mağaza olmayan ilanda eski "fiyatı düştü" işareti değişmedi.
- **Zamanla eskiyen belgeler:** penceresi dolan satış ve indirimleri gece işi (`stores-shelves`) yeniden dizinler. İndirimin bitişi ayrıca sorguda karşılaştırılır.
- `sort=bestselling` ve `priceDrop=true` yalnızca `store=true` ile kabul edilir. Kayıtlı aramaya yazılmazlar; özet yalnızca yeni ilanları bildirir.

## Sonuçlar

- Beden ve renk ayrı ayrı izlenmez: bir ilanın tek stoğu vardır. Farklı beden ayrı ilandır.
- Arama eşlemesi 8 oldu; uygulama açılışta dizini yeniden kurar.
- Mobil uygulama mağaza ürününü tek adet alır.

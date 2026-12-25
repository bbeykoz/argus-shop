# ADR-0100: Arayüz giydirme d2 — sepet ve tek ödemeyle çok sipariş

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça d (ikinci yarı)

## Bağlam

Proje sahibinin kararı (25.12.2026): sepet yalnızca mağaza ürünlerindedir; alıcı bir kez öder, her ürün ayrı sipariş ve ayrı escrow kaydıdır. Sipariş durum makinesi, onay süreleri ve uyuşmazlık akışı değişmez.

## Karar

- **Sepet satırı:** `CartItem (userId, listingId)`, adet ve eklendiği andaki fiyat. En fazla `payments.cart.maxItems` ürün. Hesap silinince satırlar silinir; veri dökümünde yer alır.
- **Uygunluk kuralı tektir.** Sepet her satırı "Hemen Al" ile aynı `OrdersService.prepare` denetiminden geçirir. Ek koşul: satıcının etkin mağazası vardır ve ürün kargoyla ya da dijital teslim edilir. Kapıda ödeme ve elden teslim sepete girmez. Web uygunluğu yeniden hesaplamaz; ilan ayrıntısındaki `cartable` alanını okur.
- **Onay tek işlemdir.** `POST /v1/cart/checkout` alıcının gördüğü toplamı (`expectedTotalMinor`) taşır. Fiyat, kargo ya da stok değiştiyse sipariş açılmaz ve alıcı sepeti yeniden görür. Bütün siparişler ve `CheckoutGroup` tek veritabanı işleminde yazılır; ilan satırları kimlik sırasıyla güncellenir (kilitlenme olmaz). `Idempotency-Key` zorunludur.
- **Tek ödeme oturumu:** `GroupPayment` ödeme kuruluşundaki tek tahsilattır; her sipariş kendi `Payment` kaydını taşır ve ona bağlanır. Sağlayıcı arayüzü `chargeBasket` ile sepet kalemlerini alır (iyzico ve PayTR pazaryeri sepetleri, Stripe'ta tek tahsilat ve çok aktarım). Bildirim her kalemin kendi referansını taşır; iade ve satıcıya aktarım bu referansla sipariş başına yapılır.
- **Defter:** her siparişin tahsilatı ayrı yazılır. Grup için ayrı bir defter kaydı yoktur. Mutabakatta kuruluşun gördüğü gibi tek tahsilat satırı grup ödemesidir; siparişlerin payları ayrı tahsilat sayılmaz.
- **Red ve yeniden deneme:** kart reddedilirse siparişler ödeme bekler ve ürünler sepette "ödeme bekliyor" altında görünür. Yeniden ödeme yalnızca hâlâ ödenmemiş siparişleri kapsar. Süresi dolan siparişi var olan temizlik işi iptal eder ve stoğu geri verir.
- **Vazgeçme:** `POST /v1/checkouts/:id/cancel` ödenmemiş siparişleri `paymentAbandoned` olayıyla kapatır; ilanlar ve kodlar hemen serbest kalır. Satıcıya bildirim gitmez. Tahsil edilmiş ama işlenmemiş grupta reddedilir.
- **Çift ödeme:** ikinci oturumun parası, iki bildirim aynı anda gelse de pay pay iade edilir. Tahsil edilmiş ama siparişe henüz işlenmemiş grup yeniden ödenemez (`paymentProcessing`).
- **Sonuç sayfası parayı anlatır:** durum siparişlerden ve ödeme denemelerinden hesaplanır. Gösterilen tutar gerçekten çekilen tutardır; geç ya da ikinci kez alınan para ayrıca "iade ediliyor" diye yazılır.
- **Dolandırıcılık skoru** sepetin bütününe bakar: toplam tutar ve ürün sayısı her siparişin skoruna girer.
- **Sepet satırı ödeme başarılı olunca silinir**, sipariş açılınca değil: ödeme yarıda kalırsa sepet kaybolmaz.
- **Gruptaki tek sipariş ayrı ödenmez.** Sipariş sayfası grup sayfasına yönlendirir; `POST /v1/orders/:id/pay` da grup oturumunu açar.

## Sonuçlar

- Sağlayıcı bağlanırken (proje sonu listesi) `chargeBasket` her gerçek sağlayıcı için yazılır. Sepet kalemi desteği sözleşmede doğrulanır.
- Mobil uygulamada sepet yoktur; ürünler orada "Hemen Al" ile alınır.
- Ziyaretçinin sepeti yoktur; "Sepete Ekle" girişe yönlendirir.

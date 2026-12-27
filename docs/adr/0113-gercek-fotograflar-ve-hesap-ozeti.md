# ADR-0113: Örnek ilanlarda gerçek fotoğraf, hesap özeti ve kapak görselleri

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Arayüz giydirme sonrası görsel düzeltmeler, üçüncü bölüm

## Bağlam

Örnek ilanların görselleri kendi çizimlerimizdi. Proje sahibi sitenin gerçek görünmesi için bunların lisanslı fotoğraflarla değişmesini istedi. Hesap sayfaları uzun bir menü ve boş alanlardan oluşuyordu; siparişlerde ürünün görseli yoktu.

## Karar

- **Fotoğraflar CC0 lisanslıdır ve depoda durmaz.** Dosyalar deneme sunucusunda `<klasör>/<konu>/*.jpg` düzenindedir. `demo-seed --photos <klasör>` çizimleri bu fotoğraflarla değiştirir (`demo-photos.ts`). Seçimde lisans dosya dosya doğrulanır, kaynak sayfaların listesi fotoğrafların yanında saklanır. Tanınabilir kişi içeren fotoğraf alınmaz.
- **Kategori konuya, konu dosyalara eşlenir.** Dosyalar sırayla dağıtılır; yan yana duran ilanlar aynı fotoğrafı almaz. Konutun öbür fotoğrafları iç mekân ve mutfaktır, öbür ilanlarda aynı fotoğrafın yakın planıdır.
- **Konusunun dosyası olmayan ilan çizimle kalır.** Dijital ürünler afiş ve çizimle görünür: oyun görselleri telifli olduğu için kullanılmaz.
- **Kullanıcının yüklediği fotoğraf silinmez.** Örnek fotoğrafın algısal özeti yoktur, kullanıcınınkinin vardır; ayrım buna göre yapılır.
- **Hesabım bir özetle açılır**, menü gruplara ayrılır, telefonda kapalı gelir. Sepet, sipariş ve ilan listeleri kapak görselini tek yerden okur (`listingCovers`).

## Sonuçlar

- Fotoğraftaki ürün ilanın markası ya da rengiyle birebir tutmayabilir; örnek veri için kabul edildi.
- CC0 telif hakkını kapsar, fotoğrafta görünen markaları kapsamaz. Örnek ilanlar bu yüzden yalnızca deneme sunucusunda kalır.

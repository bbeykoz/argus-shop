# ADR-0103: Arayüz giydirme d5 — ziyaretçi sepeti, mobil sepet, satıcının ayrılması ve perakende paketi

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça d (beşinci bölüm)

## Bağlam

d2 (ADR-0100) sepeti getirdi ve on maddeyi sonraya bıraktı. Proje sahibi bu maddelerin düzeltilmesini, perakende mağazalar için paket açılmasını ve fiyatların panelden ayarlanmasını istedi.

## Karar

### Perakende paketi ve panelden fiyat

- `retail` paketi TR ve BG'de vardır; moda, ikinci el, kozmetik ve süpermarket köklerini kapsar. Başlangıç fiyatları e-pin paketiyle aynıdır.
- **Anahtarlı birleştirme:** ayar dizileri şimdiye kadar bütünüyle değişiyordu. Paketler artık `code`, dönemler `months` ile eşleşir; panel yalnızca değişen alanı saklar. Dosyaya sonradan eklenen paket kaybolmaz.
- Panel dosyada olmayan paket ekleyemez: paketin adı çeviri dosyasındadır. Paket ve dönem silinmez; paket "Satışta" kapatılarak satıştan çekilir. Süren abonelik etkilenmez ve yenilenir.
- Alıcının gördüğü fiyat satın alma isteğiyle gönderilir. Bu arada değiştiyse satın alma açılmaz (409), sayfa yeni fiyatla gelir.

### Ödeme güvenliği

- **Satıcı ayrılır, sepet durmaz:** ödeme başlarken kuruluş hesabı kapalı satıcının siparişleri gruptan ayrılır (`sellerUnavailable`), stok geri verilir, ürün alıcının sepetine döner. Toplam değiştiği için ödeme aynı istekte açılmaz; alıcı yeni tutarı görüp yeniden onaylar.
- Kalan siparişleri ödenen grup "ödendi" sayılır ve ayrılan ürün sayısı ayrıca söylenir. "Bir kısmı işlendi" yalnızca iade varken kullanılır.
- Tahsil edilmiş ama henüz işlenmemiş ödeme varken tekli siparişte de yeni ödeme açılmaz.
- Ödenmemiş tekli siparişten vazgeçilebilir. Sepetle açılan sipariş tek başına bırakılamaz; sepetin tamamından vazgeçilir.

### Ziyaretçinin sepeti

- **Yalnızca ilan kimliği ve adet** saklanır: web'de `argus_cart` çerezinde (httpOnly, `SameSite=Lax`, 30 gün), uygulamada cihazın güvenli deposunda, market başına. Sunucuda kayıt, ziyaretçi kimliği ve fiyat yoktur. Kullanıcının kendi istediği hizmet için zorunlu çerez sayılır; çerez metinlerine eklendi.
- Görünüm `POST /v1/cart/preview` ile gelir: hesaplı sepetle aynı denetim ve aynı toplam, veritabanına yazmaz. Ekleme sırasında ürün aynı uçtan geçer; alınamayan ürün çereze hiç girmez.
- **Girişte birleşme** (`POST /v1/cart/merge`): aynı üründe büyük adet kalır, alınamayan ürün atlanır ve sayısı söylenir. Birleştirme girişi asla durdurmaz; başarısız olursa çerez kalır ve sonraki girişte yeniden denenir. Başka pazarın hesabında birleştirme yapılmaz.
- **Hesabın sepeti doluysa** giremeyen ürün hâlâ satıştadır: ayrı söylenir, çerezde (uygulamada cihazda) kalır ve sonraki girişte denenir. Yer açılınca kendiliğinden doldurulmaz; "Geri al" ile çakışırdı.
- **Satıştan kalkan ürün** önizlemede yalnızca kimliğiyle döner; istemci onu kendi kaydından siler. Adı ve fiyatı söylenmez.
- Oturum bilgisi geçici olarak alınamazsa sepet işlemi yapılmaz, "tekrar deneyin" denir. Üyenin işlemi sessizce ziyaretçi çerezine yazılmaz.
- Satır kuralları (okuma, yazma, en çok ürün ve adet) `@argus/types` içindedir; web ve mobil aynı kodu kullanır.

### Sepetin hızı ve doğruluğu

- Sepet ürünleri sabit sayıda sorguyla yüklenir; ürün sayısı sorgu sayısını artırmaz.
- "Sepete Ekle" ayrı uçtur (`POST /v1/cart/items/:id`) ve sepettekinin üstüne ekler. Bayat sekme adedi düşüremez.
- Sepete yazarken kullanıcı satırı kilitlenir: aynı anda gelen eklemeler birbirini ezmez, ürün sınırı aşılmaz.

### Erişilebilirlik

- "Sepete Ekle" sonrası odak "Sepete git" bağlantısındadır. "Çıkar" sonrası odak sıradaki "Çıkar" düğmesine, ürün kalmadıysa sepet başlığına gider.
- Çıkarılan ürün altı saniye geri alınabilir; süre, imleç veya odak bildirimin üzerindeyken durur.

### Mobil

- Sepet simgesi ana sayfa, ilan ve mağaza başlığındadır; alt sekme sayısı değişmez. Adres formu tek ürünlü ödemeyle ortaktır.
- Sepetle açılan siparişte "Öde" yerine "Sepetin tamamını öde (n ürün, toplam)" yazar.
- Android'de ödeme sayfası açılır açılmaz denetim uygulamaya döner, kapandığı bildirilmez. Sepet siparişi ekranı bu yüzden uygulama öne gelince yenilenir ve sonuç belli olana kadar 40 saniye yeniden sorar.
- Hesap veya sepet bilgisi alınamazsa ekran "Tekrar dene" gösterir; sepeti bilinmeyen üyeye "Sepete Ekle" gösterilmez.

## Sonuçlar

- Paketin tek bir dönemi satıştan çekilemez, yalnızca paketin tamamı.
- Panelden yepyeni bir paket açmak kod değişikliği ister (ad ve kapsam).
- Ziyaretçinin sepeti cihazlar arasında taşınmaz; giriş yapınca taşınır.
- Çerezi silen ziyaretçinin sepeti gider; bilinçli tercihtir.
- Yayımlanmış çerez metinleri kendiliğinden değişmez (ADR-0066): var olan kurulumda yönetici yeni sürümü panelden yayımlar.

# ADR-0126: Adres defteri

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Göze çarpanlar 3

## Bağlam

Alıcı her siparişte adresini baştan yazıyordu. Rakiplerin hepsinde kayıtlı adres var. Adres kişisel veridir; siparişteki kopyası zaten şifreli tutuluyor (ADR-0032).

## Karar

- **Tablo:** `SavedAddress`. Adresin tamamı (ad, telefon, açık adres) market anahtarıyla şifrelenmiş tek alandadır, biçimi siparişteki `deliveryAddressEnc` ile aynıdır. Açıkta yalnızca kullanıcının verdiği ad ("Ev") ve varsayılan işareti durur.
- **Uçlar:** `GET/POST /v1/me/addresses`, `PUT/DELETE /v1/me/addresses/:id`, `POST /v1/me/addresses/:id/default`. Doğrulama siparişle aynı koddur (`OrdersService.resolveAddress`): kayıtlı adres siparişte de geçerlidir.
- **Sınır:** kişi başına 10 adres. Aynı adres ikinci kez açılmaz. İlk adres varsayılandır; varsayılan silinirse kalanların en yenisi geçer.
- **Sipariş kopya taşır:** ödeme formu seçilen adresi yeni yazılmış gibi gönderir. Defterdeki adresin değişmesi ya da silinmesi eski siparişi etkilemez.
- **Kaydetme isteğe bağlıdır:** ödeme sayfasındaki "Bu adresi kaydet" kutusu işaretsiz gelir (veri minimizasyonu). Kayıt sipariş açıldıktan sonra yapılır; başarısız olursa sipariş etkilenmez.
- **KVKK / GDPR:** adresler veri indirme dosyasında yer alır ve hesap silinince silinir. Mağaza çalışanı sahibin adreslerini göremez (uçlar `@Delegable()` değildir).

## Sonuçlar

- Şifreli alan aranamaz; aynılık denetimi en çok 10 satırın çözülmesiyle yapılır.
- Uyuşmazlıktaki iade adresi henüz defterden seçilemez.

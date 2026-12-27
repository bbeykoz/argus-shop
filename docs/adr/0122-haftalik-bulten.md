# ADR-0122: Haftalık bülten

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Rakip 3a

## Bağlam

Kampanya izni üyelikte alınıyor ama kullanılmıyordu. Ticari ileti Türkiye'de 6563 sayılı Kanun ve İYS, Bulgaristan'da GDPR ve ePrivacy kapsamındadır: izin, kolay çıkış ve ölçü gerekir.

## Karar

- **Alıcı:** son kampanya izni kararı "evet", e-postası doğrulanmış, etkin üye. Karar gönderim anında rıza kaydından okunur, ayrı bir liste tutulmaz.
- **Sıklık:** haftada en çok bir sayı. Gün, saat ve ürün sayısı market ayarındadır (`newsletter`); saat 8 ile 20 arasında olabilir. Bülten kapalı gelir, panelden önizlenip açılır.
- **İçerik herkese aynıdır:** fiyatı düşen ve çok ilgi gören mağaza ürünleri ile Argus kuponları. Kişinin geçmişi kullanılmaz, açılma ve tıklama izlenmez. İçerik azsa o hafta gönderilmez.
- **En fazla bir kez.** İlerleme her toplu gönderimden önce koşullu yazılır. Süreç kapanırsa kalan üyelerden sürer; arada kaybolan birkaç e-posta yinelenmez.
- **Çıkış** tek dokunuştur ve giriş istemez. E-postadaki bağlantı tek düğmeli sayfayı açar, e-posta uygulamasının kendi düğmesi de çalışır (RFC 8058). Bağlantıyı açmak kimseyi çıkarmaz, çünkü e-posta tarayıcıları bağlantıları önceden açar.
- **Çıkış anahtarı** üye kimliği ve HMAC imzasıdır, süresi dolmaz. Yalnızca bülteni kapatabilir; bu yüzden sunucu günlüğüne düşmesi kabul edildi. Çıkış yeni bir rıza satırı olarak yazılır.
- Panelde yalnızca yönetici görür: alıcı sayısı, dilden dile önizleme, kendine deneme, geçmiş sayılar.

## Sonuçlar

- Türkiye'de gerçek gönderimden önce İYS kaydı ve izinlerin İYS ile eşitlenmesi gerekir (bağlama listesinde). O zamana kadar bülten TR'de açılmamalıdır.
- Bültenin gönderen adresi ve ticari ileti metni hukukçuyla netleşmeli.

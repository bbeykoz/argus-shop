# ADR-0134: Alım ilanı

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Rakip farkı 6

## Bağlam

Aradığı ürünü bulamayan ziyaretçi kayıtlı arama kurup bekleyebiliyordu; satıcı ise ne arandığını göremiyordu. İtemsatis ve itemci'de "alış ilanı", OLX.bg'de "Търся" ilanları vardır. Boş arama sonucu bugün çıkmaz sokaktır.

## Karar

- **Ayrı kayıt:** `BuyRequest`, ilan tablosuna eklenmez. İlanın fotoğrafı, stoğu, arama dizini, dopingi ve siparişi vardır; alım ilanında hiçbiri yoktur. Alıcı alt kategori, başlık, açıklama, isteğe bağlı bütçe ve isteğe bağlı il yazar.
- **Öneri serbest metin değildir:** satıcı aynı kategorideki yayında olan kendi ilanını önerir. Böylece alışveriş ilan sayfasında, Güvenli Öde ile sürer; telefon ve IBAN paylaşılacak bir alan açılmaz.
- **Metin hemen yayınlanır, bu yüzden katı taranır:** iletişim bilgisi ve moderasyon listesindeki her ifade reddedilir. Kullanıcılar şikâyet edebilir; moderatör gerekçeyle gizler, gerekçe sahibine gider.
- **Bildirim:** alım ilanı başına her satıcı için bir bildirim. Aynı satıcının ikinci önerisi yeniden bildirmez.
- **Sınırlar market ayarındadır** (`buyRequests`): 30 gün yayın, aynı anda 10, günde 5 alım ilanı; bir alım ilanına satıcı başına 3, günde 50 öneri. Güven eşiği mesajlaşmayla aynıdır (doğrulanmış telefon).
- **Süre:** bitiş `expiresAt` ile hesaplanır, ayrı bir iş ya da durum yoktur. Süresi dolan ve kapatılan sayfa okunur ama öneri almaz ve arama motoruna verilmez.
- **Gizlilik:** alıcının adı kısaltılır. Alım ilanı yalnızca kendi marketinde görünür. Hesap silinince alım ilanları da silinir; veri dışa aktarımında yer alır.
- **Görünüm:** panoya asılmış, altından şerit koparılan kâğıt. Rengi kategoriden gelir, koparılmış her şerit gelen bir öneridir. Öneri sayısı kâğıtta yazıyla da durur.

## Sonuçlar

- Boş arama sonucu alım ilanına yönlendirir; ana sayfada "Alıcılar bunları arıyor" panosu vardır.
- Alıcıyla satıcı arasında bu sayfada sohbet yoktur; soru önerilen ilanın sayfasından sorulur.

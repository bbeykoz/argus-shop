# ADR-0149: Ev gezme randevusu

- **Durum:** Kabul edildi
- **Tarih:** 01.01.2027
- **Faz:** Göze çarpanlar 9

## Bağlam

Emlakta alışverişin ilk adımı evi görmektir. Gün ve saat uzun yazışmayla kararlaştırılıyor, adres sohbete yazılıyor, gelmeyen taraf öbürünü bekletiyordu.

## Karar

- **Satıcı saat açar, alıcı seçer, randevu anında kesinleşir.** Onay adımı yoktur: saati zaten satıcı açmıştır. Aynı saate iki kişi basarsa veritabanında tek satır koşullu güncellenir, biri alır.
- **Saatler marketin saat dilimindeki ızgaradan seçilir** (`viewings` ayarı: ilk ve son saat, süre, kaç gün ilerisi, en geç kaç saat önce). Ekran ve sunucu aynı ızgara kodunu kullanır.
- **Buluşma notu (açık adres) şifreli saklanır** ve yalnızca randevusu olan alıcıya gösterilir. Herkese açık yanıtta yer almaz. Telefon, IBAN ve bağlantı yazılamaz.
- **Alıcının telefonu doğrulanmış olmalıdır** (mesajla aynı eşik). İlan başına bir, toplamda en çok beş randevu; aynı saatte ikinci randevu alınmaz; engellenen kişi alamaz.
- **İptal iki tarafa da açıktır.** Alıcı vazgeçince saat yeniden açılır, satıcı iptal edince kalkar. Karşı taraf bildirim alır.
- **Hatırlatma 24 ve 2 saat kala** iki tarafa gider. On dakikada bir çalışan iş önce işaretler, sonra gönderir; tekrar çalışması ikinci bildirim üretmez. Satılan ya da yayından kalkan ilanın randevusu iptal edilir ve alıcı öğrenir.
- **Geçen randevu 30 gün sonra silinir**; hesap silinince alınan saat yeniden açılır.

## Sonuçlar

- Randevu yalnızca aynı markette alınır.
- Gelmeyen taraf için yaptırım yoktur; şikâyet sohbetten yapılır.
- Hesabını silen alıcının randevusu satıcıya ayrıca bildirilmez; saat yeniden boş görünür.
- Garaj hatırlatmasının e-postası bu işte eklendi: tercih ekranında vardı, şablonu eksikti.

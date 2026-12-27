# ADR-0120: Arkadaş daveti

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Rakip 2

## Bağlam

Davet ödülü yeni üye getirir ama en çok kötüye kullanılan özelliklerden biridir: bir kişi iki hesap açıp kendini davet edebilir. Ödül para olursa hem risk hem mevzuat yükü büyür. Kurallar proje sahibinin onayıyla belirlendi.

## Karar

- **Ödül kupondur, para değildir.** İki tarafa kişiye özel Argus kuponu verilir (Türkiye'de 50 ₺, Bulgaristan'da 2 €). Kupon siparişin komisyonuyla sınırlıdır (ADR-0119): hile olsa da Argus komisyonundan fazlasını kaybetmez.
- **Zamanı.** Davet edilenin güvenli ödemeli ilk siparişi tamamlanır, iade süresi (14 gün) geçer, sonra ödül verilir. Davet edenden alınan ürün ve kapora sayılmaz. Bakım işi saat başı tarar; koşullu güncelleme sayesinde ödül bir kez verilir.
- **Hile denetimi ödül anındadır.** Ortak cihaz, ortak IBAN ya da daha önce ödül almış telefon varsa davet reddedilir ve nedeni kaydedilir. Ortak IP tek başına ret nedeni değildir: aynı evdeki iki kişi davetleşebilir.
- **Sınır.** Davet eden 30 günde en çok 10 ödül alır; sınır dolduysa davet edilen yine alır.
- **Davet pazara bağlıdır.** Kod yalnızca üretildiği ülkede geçer; tanınmayan kod kaydı engellemez ve kayıt yanıtını değiştirmez.
- **Gizlilik.** Davet eden yalnızca sayıları görür, arkadaşlarının adını görmez. Bağlantıyı açan, davet edenin herkese açık görünen adını görür. Hesap silinince kod kalkar ve bekleyen davet silinir; verilmiş ödülde yalnızca telefonun özeti kalır.
- Tutar, alt sınır, süreler ve sınır market ayarındadır (`invites`).

## Sonuçlar

- Saklanan telefon özetinin süresi hukukçuyla netleşmeli (KVKK / GDPR meşru menfaat).
- Mobil uygulamada davet ekranı yoktur; bağlantı web'de açılır.

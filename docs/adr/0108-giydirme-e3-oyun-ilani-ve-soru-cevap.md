# ADR-0108: Arayüz giydirme e3 — oyun ilanı sayfası ve herkese açık Soru-Cevap

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Arayüz giydirme, parça e (üçüncü bölüm)

## Bağlam

Dijital ilan, genel ilan sayfasıyla gösteriliyordu: oyunun sunucusu, rütbesi ya da ilk e-postanın verilip verilmediği uzun bir tabloda kayboluyordu. Alıcı aynı soruyu her satıcıya özel mesajla soruyor, cevabı başka kimse görmüyordu.

## Karar

### Oyun ilanı sayfası

- Dijital ilanın kendi düzeni vardır: solda fotoğraf ya da oyunun afişi, ortada simgeli bilgi kutucukları ve teslimat tablosu, sağda fiyat, stok, satın alma ve satıcı.
- Stok, satılabilir kod sayısıdır ve ilan görünümünde gelir. Hesap satışında adet gösterilmez.
- Açıklama, değerlendirme, Güvenli Ticaret ve Soru-Cevap sekmelerdedir. Adresteki `#tab-questions` sekmeyi açar.

### Soru-Cevap

- Bütün ilanlarda vardır; dijital ilanda sekme, diğerlerinde bölümdür.
- Soruyu yalnızca ilanın marketindeki, telefonu doğrulanmış hesap sorar. Diğer marketin kullanıcısı mesaj gönderebilir. İlan sayfası, bildirim ve yaptırımlar markete bağlı olduğu için hesap da aynı markettedir.
- Soru ve cevap hemen yayınlanır; onay kuyruğu yoktur. Bu yüzden tarama mesajdan katıdır: telefon, IBAN, e-posta, bağlantı ve şüpheli ifade reddedilir.
- Satıcı bir kez cevaplar. Moderatör cevabı kaldırırsa yeniden cevaplayabilir.
- Soranın adı değerlendirmedeki gibi maskelenir ("B\*\*\* K\*\*\*").
- Dakikalık, günlük ve ilan başına cevapsız soru sınırı vardır. Sınırlar ve uzunluklar market ayarıdır (`questions`).
- Şikâyet edilen soru moderatör kuyruğuna düşer. Moderatör yayında bırakır, soruyu gizler ya da yalnızca cevabı kaldırır. Gizleme ve kaldırmada gerekçe zorunludur; sorana ve cevabı kaldırılan satıcıya bildirilir (DSA md. 17). Gizlenen soru panelden geri açılamaz. Sayılar şeffaflık raporundadır.
- Hesap silinince cevapsız sorular silinir; cevaplanmış soru adsız kalır, çünkü satıcının cevabı onsuz anlamsızdır.

### Modül

Kod `apps/api/src/questions` altında ayrı modüldür. Değerlendirme modülünün şikâyet nedenlerini ve ad maskesini kullanır.

## Sonuçlar

- Her ilan sayfası bir istek daha yapar. İstek önbelleksizdir: yeni soru hemen görünmeli, gizlenen soru hemen kaybolmalıdır.
- Katı tarama bazı masum soruları da reddeder; kullanıcı metni düzeltip yeniden gönderir.
- Mağaza ekibi üyeleri şimdilik cevap yazamaz.

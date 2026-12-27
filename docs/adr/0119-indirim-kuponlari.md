# ADR-0119: İndirim kuponları

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Rakip 2

## Bağlam

Rakip sitelerde mağaza ve site kuponları alıcıyı geri getiren temel araç. Escrow'da indirim defter kaydını, satıcının payını ve iadeyi etkiler; indirimi kimin karşıladığı her siparişte açık olmalı. Kurallar proje sahibinin onayıyla belirlendi.

## Karar

- **İki kaynak.** Mağaza kuponunu satıcı karşılar: ürünün fiyatı düşer, komisyon indirimli fiyattan alınır. Argus kuponunu komisyon karşılar: satıcının eline geçen değişmez, indirim o siparişin komisyonunu aşamaz. Bu yüzden Argus kuponunda yazan tutar üst sınırdır ve bilet bunu söyler.
- **Alıcının ödediği tek tutar.** İndirim ödemeden önce düşülür. Siparişte `item` ödenen fiyattır; indirim, kaynağı ve kupon kullanımı siparişte ayrı saklanır. Defterde yeni hesap türü yoktur: kayıtlar dengeli kalır, iade ödenen tutarın tamamıdır.
- **Sınırlar.** Bir ödemede tek kupon. Mağaza kuponu fiyatın en çok %70'i olabilir. Her alıcı bir kuponu bir kez kullanır. Kapıda ödeme ve kaporada kupon geçmez; mağaza kuponu teklifle anlaşılan fiyatta geçmez. Süre, pay ve açık kupon sayısı market ayarındadır (`coupons`).
- **Sepette dağıtım.** İndirim uygun ürünlere fiyatları oranında bölünür; her siparişin payı bellidir.
- **Hak yarışı.** Sipariş açılırken kupon satırı kilitlenir ve kullanım sayılır; son hakkı iki kişi alamaz. Kilit sırası hep kupon, sonra ilandır.
- **Geri dönüş.** Kullanımın bütün siparişleri iptal ya da iade olunca hak geri döner. Kişiye özel kuponun süresi az kaldıysa uzar.
- **Önizleme kırılmaz.** Sepet ve ödeme sayfasında geçmeyen kupon nedenini söyler, tutarlar kuponsuz hesaplanır. Sipariş açılırken geçmeyen kupon hatadır: alıcı görmediği bir tutarı ödemez.
- **`ARGUS` ile başlayan kodlar** yalnızca panelden açılır; mağaza, site kuponu gibi görünen kod açamaz.
- **Kupon kodu adrestedir** (`?coupon=`): sayfa yenilense de, giriş araya girse de kaybolmaz.

## Sonuçlar

- Komisyonun tamamını kullanan bir Argus kuponunda o siparişin ödeme kuruluşu ücretini Argus kendi gelirinden karşılar. Panelde verilen toplam indirim görünür.
- Mobil uygulamada kupon alanı yoktur; web'de kuponla açılan sipariş mobilde ödenen fiyatıyla görünür.
- Kişiye özel kupon altyapısı davet ödülünde (ADR-0120) kullanılacak.

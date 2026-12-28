# ADR-0127: Kurumsal sayfalar ve şirket bilgileri

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Göze çarpanlar 4

## Bağlam

Sitede Hakkımızda, İletişim ve Sık sorulan sorular sayfaları yoktu. Rakiplerin hepsinde var ve alıcı güveni için ilk bakılan yerlerden. E-ticaret mevzuatı da satıcı platformun unvan ve iletişim bilgisini kolay bulunur yerde ister. Şirket henüz kurulmadı: bilgi uydurulamaz.

## Karar

- **Sayfalar:** `/about`, `/contact`, `/faq`; yolları dile göre çevrilir, site haritasında ve `hreflang` ile.
- **Şirket bilgisi ayardır:** yeni market bölümü `company` (unvan, adres, sicil no, vergi no, e-posta, telefon, sosyal hesaplar). Varsayılanı boştur ve boş alan gösterilmez. Sosyal hesap adresi yalnızca platformun kendi alan adında ve https olabilir: panel hesabı ele geçirilse bile alt bilgiden sahte siteye bağlantı verilemez.
- **Kabul edilen kartlar** `payments.cards` listesidir. Yalnızca adları yazılır; marka görselleri kullanım sözleşmesi ister.
- **Sayılar canlıdır:** Hakkımızda'daki ilan sayıları arama dizininden gelir; sıfır olan ya da okunamayan sayı yazılmaz.
- **Soru metinleri `info` çeviri dosyasındadır** ve istemci paketine girmez; sayfa hazır metni bileşene verir. Süre, oran ve tutar metne ayardan yerleşir.

## Sonuçlar

- Panelde değişen komisyon veya onay süresi yanıtlara kendiliğinden yansır.
- Yeni soru eklemek üç dilde metin ve `lib/faq.ts` içinde bir anahtar ister; test eksik dili yakalar.
- Şirket kurulunca bilgiler panelden girilir, kod değişmez.

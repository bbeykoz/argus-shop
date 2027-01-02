# ADR-0153: Sık sorulan sorular panelden yönetilir

- **Durum:** Kabul edildi
- **Tarih:** 02.01.2027
- **Faz:** Küçük tamamlamalar 1

## Bağlam

Sık sorulan sorular sayfasının (ADR-0127) metinleri çeviri dosyalarındaydı; bir yanıtı düzeltmek yeni sürüm kurmayı gerektiriyordu. Metinlerdeki komisyon, süre ve tutarlar ise market ayarından geliyor ve ayarla birlikte değişiyordu; bu özellik korunmalıydı.

## Karar

- **Hazır sorular çeviri dosyasında kalır, panel yalnızca farkı saklar** (`FaqItem`). Satırı olmayan soru sitenin metnini gösterir; yeni sürümle gelen soru ve çeviri düzeltmeleri kendiliğinden görünür. "İlk hâline döndür" satırı siler.
- **Metin dil başına değişir.** Hazır soruda yazılmayan dil sitenin metnini, eklenen soruda varsayılan dildeki metni gösterir. Eklenen soruda varsayılan dil zorunludur.
- **Değerler `{commission}` gibi adla yazılır.** Panel bunları düğmeyle yerleştirir ve yanında güncel değeri gösterir. Tanınmayan ad kayıtta reddedilir, sitede ham ayraç görünmez.
- **Metinleri API birleştirir** (`GET /v1/faq`): site ve ileride mobil uygulama aynı hazır listeyi alır.
- **Sıra başlık başına tam liste olarak gönderilir.** Liste bu arada değiştiyse istek reddedilir; iki görevlinin değişikliği birbirini ezmez.
- Yalnızca ADMIN değiştirir; her değişiklik metniyle denetim kaydına yazılır.

## Sonuçlar

- Değişiklik API'nin ayar önbelleği süresi kadar (en çok birkaç dakika) gecikebilir.
- Yanıtlar düz metindir; bağlantı ve kalın yazı yoktur. Gerekirse yasal metinlerdeki Markdown kullanılabilir.
- Hakkımızda ve İletişim sayfalarının metinleri hâlâ çeviri dosyasındadır.

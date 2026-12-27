# ADR-0118: Fiyat göstergesi, kredi hesaplama ve beden tablosu

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Rakip 1

## Bağlam

Rakip sitelerde alıcıya karar verdiren üç yardımcı var, bizde yoktu: fiyatın piyasaya göre yeri, kredi taksiti ve beden karşılığı. Üçü de yanlış güven verebilir: tek satıcı ortalamayı kaydırabilir, çok ucuz ilan dolandırıcılık olabilir, kredi örneği teklif sanılabilir.

## Karar

- **Fiyat göstergesi** (`GET /v1/search/price-insight/:id`) ilanı yayındaki benzer ilanların ortancasıyla karşılaştırır. Benzerlik dar kapsamdan genişe denenir (`price-insight.config.ts`): araçta model, seri ve yıl; konutta ilçe ya da il ve yakın büyüklük. Satılık konutta metrekare fiyatı kullanılır.
- **Sınırlar:** beşten az benzer ilan varsa gösterge çıkmaz. Bir satıcının en çok üç ilanı sayılır. Ortancanın %45 altındaki ilan övülmez, kapora uyarısı gösterilir. Eşikler market ayarındadır (`priceInsight`).
- **Arama motoru yanıt vermezse** gösterge çıkmaz; ilan sayfası etkilenmez.
- **Kredi hesaplama** tarayıcıda çalışır. Örnek oran, vergi, kredi/değer kademesi ve vade sınırı market ayarındadır (`loan`): Türkiye'de oran aylık, Bulgaristan'da yıllıktır. Argus kredi vermez, başvuru almaz ve bankaya veri göndermez; pencere bunu yazar.
- **Beden tablosu** kadın ve erkek giyim ile ayakkabıdadır. Yazılan ölçüye uyan en küçük beden söylenir. Ölçüler tarayıcıdan çıkmaz ve saklanmaz (KVKK, veri minimizasyonu).

## Sonuçlar

- Kredi sınırları düzenlemeyle değişir; panelden güncellenir. Taşıt kredisinin ara kademeleri (4,5 / 6 / 7,5 milyon ₺) ve örnek oranlar yayından önce resmî kaynaktan doğrulanmalıdır.
- Gösterge az ilanlı kategoride görünmez; ilan sayısı arttıkça kendiliğinden çıkar.
- Beden ölçüleri yaklaşıktır; marka tablosu eklenirse aynı yapı kullanılır.

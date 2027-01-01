# ADR-0146: İlan notu, trend aramalar ve hesap listelerinde arama

- **Durum:** Kabul edildi
- **Tarih:** 01.01.2027
- **Faz:** Göze çarpanlar 8

## Bağlam

Alıcı birçok ilanı karşılaştırırken aklında tutması gerekeni ("sahibi pazar müsait", "lastikler eski") başka yere yazıyordu. Favoriler, ilanlarım ve siparişlerim sayfalarında arama yoktu. Arama kutusu da pazarda o gün neyin arandığını göstermiyordu.

## Karar

- **Not favorinin alanıdır.** Ayrı tablo açılmadı: not yazılan ilan favoriye eklenir, favoriden çıkarılınca not silinir. Not yalnızca sahibine görünür ve veri dışa aktarımına girer.
- **Trend kelime, kişi sayısıyla belirlenir.** Redis'te günlük sayaç tutulur; aynı ziyaretçi aynı kelimeyi bir günde bir kez sayar (HyperLogLog, kimlik saklanmaz). Yeni günün ağırlığı eskisinden yüksektir.
- **Yazılan kelime olduğu gibi yayımlanmaz.** En az `trendingSearches.minCount` kişi aramış olmalı, sonuç bulunmalı, yasaklı kelime ve iletişim bilgisi içermemelidir. Gün sayısı, eşik ve uzunluk market ayarıdır.
- **Sayım tarayıcıdan yapılır** (görüntüleme sayacı gibi): arama motoru robotları ve önbellek sayıyı şişirmez.
- **Hesap listelerinde arama bellektedir.** Kullanıcının en yeni 5.000 kaydının başlığı okunur ve kelime kelime eşlenir; Latin ve Kiril yazım birbirini bulur. Kişi başına kayıt az olduğundan arama motoruna ikinci bir dizin açılmadı.
- **Yayında olmayan favorinin başlığı aranmaz:** liste o başlığı zaten göstermez. Kullanıcının kendi notu aranır.

## Sonuçlar

- Redis boşalırsa trend listesi sıfırdan birikir; liste boşken bölüm görünmez.
- 5.000'den fazla kaydı olan satıcıda eski kayıtlar aramaya girmez.
- Not için favori sınırı geçerlidir.

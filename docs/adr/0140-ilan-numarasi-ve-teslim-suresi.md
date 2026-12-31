# ADR-0140: İlan numarası ve teslim süresine göre sıralama

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Göze çarpanlar 7

## Bağlam

İlan sayfasında "İlan no" olarak kimliğin ilk sekiz hanesi yazıyordu. Kimlik uuidv7'dir ve ilk haneleri zamandır: yaklaşık 65 saniye içinde açılan ilanlar aynı numarayı gösteriyordu. Numarayla arama da yoktu. Oyun sayfalarında "anında teslim" süzgeci vardı, elle teslim edenler hızına göre sıralanamıyordu.

## Karar

- **Numara veritabanı dizisinden gelir** (`Listing.number`, benzersiz, 10000001'den başlar). Eski ilanlar açılış sırasıyla numaralanır. Sıralı numara ilan sayısını belli eder; ilan sitelerinde olağandır ve kimlik yerine geçmez: adresler ve API uçları uuid ile kalır.
- **Arama kutusuna numara yazılınca o ilan en üstte çıkar.** 8–10 haneli sorgu, başında `#` olabilir, metin aramasına ek olarak numarayla da eşleşir. Yalnızca numarayla aransaydı aynı uzunluktaki parça numaraları bulunamazdı.
- **Teslim süresi arama belgesindedir** (`deliverySeconds`): otomatik teslim 0, elle teslim satıcının ortancası. Ölçümü olmayan ilan sıralamada sondadır. Değer ilan yeniden dizinlendikçe güncellenir; ilan sayfasındaki süre her zaman güncel olandır.

## Sonuçlar

- Dizin eşlemesi 13. sürümdür; yayından sonra yeniden dizinleme gerekir.
- Numara pazara özgüdür (veritabanları ayrı): aynı numara TR ve BG'de farklı ilanlar olabilir.

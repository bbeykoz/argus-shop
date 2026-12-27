# ADR-0116: Gerçek açık tema, uzay grisi varsayılan kalır

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Vitrin 2

## Bağlam

ADR-0094 ile "açık" adlı tema uzay grisi paletine dönüştü; sitede açık zeminli bir tema kalmadı. Gündüz ve parlak ekranda okumak isteyen ziyaretçi için gerçek bir açık tema gerekiyor. Proje sahibi uzay grisini ana görünüm olarak istiyor.

## Karar

- **Dört seçenek vardır:** `space` (uzay grisi, varsayılan), `light` (yeni açık tema), `dark` (gece), `system`. Sistem teması gündüz açık, gece koyu olur.
- **Açık tema yalnızca belirteç bloğudur.** Bileşenlerde temaya göre dallanma yoktur. Kart ve şerit beyaz, zemin açık gri; turuncu, yeşil ve kırmızı beyaz üstünde okunacak kadar koyulaşır.
- **Üstünde beyaz yazı duran renkli panolar** `--argus-deep` belirtecini kullanır; bu belirteç her temada koyudur.
- **Oyun dünyası her temada gece tonundadır** (ADR-0106).
- **Eşitlik testledir:** her tema aynı belirteçleri tanımlar, sistem blokları asıl temayla aynıdır, bütün yazı çiftleri 4,5:1 ve arayüz öğeleri 3:1 kontrast verir.

## Sonuçlar

- Eskiden `light` seçmiş ziyaretçi artık gerçekten açık temayı görür. Site yayında olmadığı için çerez taşınmadı.
- Yeni belirteç dört temaya ve iki sistem bloğuna birlikte eklenir; eksik kalırsa test düşer.

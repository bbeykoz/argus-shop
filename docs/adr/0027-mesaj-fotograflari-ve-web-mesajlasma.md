# ADR-0027: Mesaj fotoğrafları ve web mesajlaşma arayüzü

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 4d

## Bağlam

Faz 4d web tarafında mesajlaşmayı kullanıcıya açar: gelen kutusu, sohbet ekranı, teklif kartı, hazır cevaplar, fotoğraf gönderme, dolandırıcılık uyarı bandı ve teklif kabulünden sonra ödeme sayfası iskeleti.

Mesaj fotoğrafları ilan fotoğraflarından farklıdır. İlan fotoğrafı herkese açıktır, CDN'den sunulur ve filigran taşır. Mesaj fotoğrafını yalnızca sohbetin iki tarafı görmelidir. Fotoğraf, metin taramasını atlatmak için de kullanılabilir (IBAN'ın ekran görüntüsü).

## Karar

### Fotoğraf yükleme

- Akış ilan fotoğraflarıyla aynıdır: önce imzalı yükleme adresi, sonra kayıt.
  - `POST /v1/conversations/:id/photos/uploads` → `uploads/messages/<market>/<sohbet>/<uuid>` için imzalı PUT adresi.
  - `POST /v1/conversations/:id/photos` `{ key }` → fotoğraf işlenir ve `PHOTO` iletisi eklenir.
  - Anahtar o sohbetin yükleme önekinde olmalı. Tür ve boyut sınırı ilan fotoğraflarının market ayarından gelir (`listing.photos`).
- İşleme `processMessageImage` ile eşzamanlıdır: 320 ve 1600 piksel WebP, EXIF ve konum bilgisi silinir, filigran yok.
- Sonuç özel anahtarlarda tutulur: `messages/<market>/<sohbet>/<uuid>-{320,1600}.webp`, `Cache-Control: private`. Yükleme dosyası silinir.
- Görüntüleme 15 dakikalık imzalı indirme adresiyle olur. Adresler ileti görünümüne (`photo: { thumb, full }`) yalnızca sohbetin tarafına üretilir; gerçek zamanlı yayında da her tarafa ayrı üretilir.
- Fotoğraftaki metin OCR ile okunur ve metin iletileriyle aynı dolandırıcılık taramasından geçer (ADR-0025). Bulgu varsa uyarı bandı gösterilir ve ihlal sayılır.

### Web arayüzü

- Sayfalar yerelleştirilmiş yollardadır: `/mesajlar`, `/mesajlar/[id]`, `/odeme/[offerId]` (bg `/saobshteniya`, `/plashtane`; en `/messages`, `/checkout`).
- Veri BFF üzerinden gelir (`server/messaging.ts`, Server Action'lar). Tarayıcı API tokenı görmez; gerçek zamanlı bağlantı ADR-0026'daki biletle kurulur.
- Sohbet ekranı:
  - yeni iletiler kanaldan gelir, kopmada REST'ten yeniden yüklenir; eski iletiler imleçle sayfalanır;
  - çevrimiçi / son görülme, yazıyor, "görüldü" gösterilir;
  - hazır cevaplar role göre (alıcı / satıcı) çeviri dosyasından gelir;
  - metindeki bağlantılar: platform bağlantısı doğrudan, diğerleri dış bağlantı ara sayfasıyla açılır;
  - teklif kartı kabul, ret, karşı teklif ve geri çekme sunar; alıcı kabulde ödeme sayfasına gider;
  - engelleme ve şikâyet sohbet başlığındadır.
- Ödeme sayfası iskeleti kilitli tutarı ve ilanı gösterir. Güvenli Öde düğmesi Faz 5'e kadar kapalıdır. Proje sahibinin kararıyla komisyon önizlemesi yoktur.
- Üst menüde okunmamış ileti sayısı gösterilir. İlan sayfasında sahibi olmayan kullanıcıya "Satıcıya yaz" kutusu çıkar.

## Sonuçlar

- Mesaj fotoğrafı CDN önbelleğine girmez ve sohbet dışına sızan adres 15 dakikada geçersiz olur.
- İşleme ve OCR istek içinde çalışır; büyük fotoğrafta gönderme birkaç saniye sürebilir. Yük artarsa BullMQ işine taşınmalı (teknik borç).
- Sohbet silinince fotoğraf dosyaları depoda kalır. KVKK silme akışıyla birlikte temizlik işi gerekir (Faz 4f).
- Engel durumu izleme başlangıcında okunur; izleme sırasında konan engel yeniden bağlanmaya kadar çevrimiçi durumunu göstermeye devam edebilir.

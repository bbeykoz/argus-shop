# ADR-0125: Satış özeti ve ilan başına görüntüleme

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Göze çarpanlar 2

## Bağlam

Satıcı ilanının görülüp görülmediğini bilmiyordu. Görüntüleme yalnızca kategori bazında sayılıyordu (ADR-0063) ve yalnızca yönetim panelinde görünüyordu.

## Karar

- **Sayım:** ilan sayfasının bildirimi kategorinin yanında ilanın kendi günlük sayacını da artırır (Redis, `listing-views`). Saatlik özet işi sayaçları `ListingViewDay(listingId, day, views)` tablosuna yazar. Ziyaretçi bilgisi yine alınmaz; ilan sahibinin kendi bakışı sayılmaz.
- **Saklama:** özetin en uzun dönemi 90 gündür ve önceki 90 günle karşılaştırılır. Satırlar 180 gün sonra, ilan silinince de hemen silinir.
- **Özet:** `GET /v1/me/seller-summary?days=7|30|90` oturum sahibinin ilanları için görüntülenme, favoriye ekleme, yeni sohbet, satış ve net kazancı döner: toplam, önceki döneme göre değişim, gün gün ve en çok 20 ilan için ayrı ayrı. Kimin baktığı ya da favoriye eklediği dönmez, yalnızca sayı.
- **Satış tanımı:** ödenen sipariş ödendiği gün, kapıda ödeme tamamlandığı gün sayılır. İptal, iade ve kapora sayılmaz. Tutar, komisyon düşüldükten sonra satıcıya kalan tutardır.
- **Yetki:** mağaza çalışanı sahibin özetini göremez (uç `@Delegable()` değildir); kazanç bilgisi sahibindir.
- **Öneri:** yayındaki ilana en çok bir öneri gösterilir: üçten az fotoğraf, çok görülüp mesaj almama ya da az görülme.

## Sonuçlar

- Bugünün görüntülenmesi en çok bir saat geriden gelir; sayfa bunu yazar.
- Görüntüleme sayfa açılışı başınadır, tekil kişi sayısı değildir (ADR-0063 ile aynı sınır).
- Tablo, görülen ilan başına günde bir satır büyür; saklama süresi üst sınırı belirler.
- Özet öncesi günlerin ilan bazında verisi yoktur, geriye dönük doldurulmaz.

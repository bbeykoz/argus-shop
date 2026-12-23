# ADR-0086: Arka plan bakım işleri

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** Teknik borç T2-1

## Bağlam

Fazlarda üç temizlik işi teknik borç olarak kalmıştı:

- Kartla doping ve mağaza alımında kullanıcı ödeme sayfasını kapatırsa alım sonsuza dek `PENDING` kalıyordu. Ekranda "bekliyor" görünüyordu.
- Ödeme ve kargo sağlayıcılarından gelen ham bildirimler (`PaymentWebhookEvent`, `ShippingWebhookEvent`) hiç silinmiyordu.
- İmzalı adresle yüklenip kayda bağlanmayan dosyalar depoda kalıyordu. ADR-0013, ADR-0029, ADR-0039 ve ADR-0070 bunu depolamanın yaşam döngüsü kuralına bırakmıştı, ama kural kurulmamıştı.

## Karar

- Yeni `maintenance` kuyruğu, market başına iki tekrarlanan iş:
  - `sweep` (`MAINTENANCE_SWEEP_MINUTES`, varsayılan 60): ödenmemiş alımlar ve eski bildirimler;
  - `uploads` (`UPLOAD_SWEEP_HOURS`, varsayılan 24): kayda bağlanmayan dosyalar. Depo listelemesi pahalı olduğu için seyrek çalışır.
- **Ödenmemiş alım:** kartlı (`CARD`) ve `PENDING` alım, ödeme sayfası süresi (`payments.timers.paymentMinutes`) dolunca `FAILED` olur. Ödeme işleme yalnızca `PAID` alımı atlar. Bu yüzden geç gelen ödeme bildirimi alımı yine `PAID` yapar ve doping veya abonelik başlar. Cüzdan ve kredi alımları eşzamanlıdır, dokunulmaz.
- **Ham bildirim:** yalnızca işlenmiş (`processedAt` dolu) bildirim, saklama süresi dolunca silinir. Süre market ayarında: `payments.webhookRetentionDays`, `shipping.webhookRetentionDays`. Varsayılan 90 gün (proje sahibinin kararı), en az 30 gün. Hatalı veya işlenmemiş bildirim kalır, çünkü inceleme bekler. Para hareketi defterde, gönderi hareketleri `ShipmentEvent` olarak siparişte kalır.
- **Yetim dosya:** 24 saatten eski ve hiçbir kayda bağlı olmayan dosya silinir.
  - Geçici yüklemeler (`uploads/{listings,disputes,suggestions,support,messages,ads}/{market}/`) kayıtta eşzamanlı işlenip silinir. Tek istisna kuyrukta işlenmeyi bekleyen ilan fotoğrafı (`ListingPhoto.uploadKey`); o korunur.
  - Doğrudan kalıcı yere yüklenen dosyalar da taranır: avatar (`Profile.avatarKey`), mağaza logosu ve kapağı (`Store`), kurumsal KYC belgesi (`BusinessProfile.documentKeys`), dijital teslim kanıtı (`Order.deliveryProofKeys`). Veritabanında karşılığı yoksa silinir.
  - Veritabanı okunamazsa iş hata verir ve hiçbir dosya silinmez.
- Depolamanın yaşam döngüsü kuralı kullanılmaz (ADR-0008 ile aynı gerekçe). Kural sağlayıcıya göre değişir (RustFS, R2) ve dosyanın bir kayda bağlı olup olmadığını bilemez.

## Sonuçlar

- Satın alma geçmişinde terk edilen ödemeler "Ödenmedi" görünür.
- Bildirim tabloları ve medya kovası sınırsız büyümez; kişisel veri içeren ham bildirimler süre sonunda silinir.
- Silinen bildirim aynı kimlikle yeniden gelirse yinelenen olarak tanınmaz. Saklama süresi sağlayıcıların yeniden deneme süresinden (birkaç gün) çok uzun olduğu ve ödeme işleme idempotent olduğu için sorun yaratmaz.
- `ShippingWebhookEvent` tablosuna `processedAt` indeksi eklendi (göç `20270310090000_t2_maintenance`).
- Yeni bir yükleme türü eklenirse önekini `STAGING_KINDS`'e veya kalıcı kökler listesine eklemek gerekir. Test, mevcut geçici öneklerin taranan kökler altında olduğunu denetler.

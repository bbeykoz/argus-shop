# ADR-0085: Web ve mobilin ortak iş kuralları

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** Teknik borç T1-1, T1-2

## Bağlam

Mobil uygulama (Faz 9) web'deki gösterim kurallarının kopyasıyla yazıldı. Aynı mantık iki yerde duruyordu:

- sipariş durum rozeti, ilerleme adımları, bulunulan aşamanın süresi, kullanıcının sırası;
- elden teslim kodu biçimi, ödeme yönlendirme adresi denetimi, kargo takip numarası kuralı;
- Güvenli Öde düğmesi (`canSafePay`) ve ödeme sayfasındaki teslim seçenekleri;
- yaptırım altındaki hesabın kapalı işlemleri;
- sohbette iletilerin birleştirilmesi, teklifin son durumu, okundu bilgisi, hazır cevaplar.

Kopyalar ayrışmaya başlamıştı. Mobil `activeDeadline` aracılı hesap devrindeki doğrulama süresini göstermiyordu, web gösteriyordu. API'deki sınırlar (ileti uzunluğu, şikâyet sebepleri, takip numarası, QR öneki) da üçüncü kez yazılmıştı.

## Karar

- Saf kurallar `@argus/types` içine alındı:
  - `order.ts`: durum ve teslim şekli birlikleri, adımlar, süre, dikkat, teslim kodu, `TRACKING_NUMBER`, `HANDOVER_QR_PREFIX`, `canSafePay`;
  - `messaging.ts`: `MESSAGE_MAX`, `MESSAGE_REPORT_NOTE_MAX`, `MESSAGE_REPORT_REASONS`, hazır cevaplar, birleştirme;
  - `standing.ts`: yaptırım ve kapalı işlemler.

  Paket zaten ilan kurallarını taşıyordu (`allowedDelivery`, `safePaymentAllowed`). Ayrı bir paket açılmadı.

- Market ayarına bağlı kurallar `@argus/config` içinde:
  - `checkoutFulfillments`, `isDepositCategory`'nin yanında;
  - `safeRedirectUrl`, `paths.config.ts` içinde. `@argus/types` ortama bağlı global (`URL`) kullanmaz.
- Fonksiyonlar yapısal girdi alır. Örnekler: `DeadlineInput`, `mergeMessages<M extends { id, createdAt }>`. Web ve mobilin görünüm arayüzleri (`OrderSummary`, `MessageView`) uygulamalarda kalır: alanları farklı ve `@argus/config` tiplerini (`Carrier`, `MessageWarning`) kullanıyorlar. Bu tipleri `@argus/types` alamaz, çünkü `@argus/config` ona bağımlı.
- Web `lib/orders.ts`, `lib/messaging.ts` ve `lib/standing.ts` ortak kuralları yeniden dışa aktarır. Böylece onları içe aktaran ekranlar değişmedi. Mobilde `lib/standing.ts` silindi, ekranlar doğrudan pakete bağlanır.
- API aynı sabitleri okur: ileti uzunluğu, şikâyet sebepleri ve not sınırı, takip numarası, elden teslim QR öneki.
- Testler kuralın yanına taşındı (`packages/types`, `packages/config`). Uygulamalarda yalnızca uygulamaya özgü yardımcıların testleri kaldı.

## Sonuçlar

- Bir gösterim kuralı tek yerde değişir; web, mobil ve API sınırları birlikte kalır.
- Mobil, aracılı hesap devrinde doğrulama süresini artık web gibi gösterir.

## T1-2 ekleri

Kalan kopyalar aynı yaklaşımla taşındı:

- `dispute.ts`: açılabilir sebepler (`OPENABLE_DISPUTE_REASONS`, API'nin `z.enum` girdisi), sebep listesi (`disputeReasons`, `reasonsFor`), kanıt türleri ve zorunluluğu, iade gerekip gerekmediği. API `dispute-evidence.ts` imza baytı denetimini (`SNIFF_BYTES`, `videoMatches`) kendinde tutar; tür listeleri ortak paketten gelir.
- `listing.ts`: yenileme kuralı (`renewCheck`, `canRenew`) ve İlanlarım işlemleri (`listingActions`). API `listing-rules.ts` aynı `renewCheck`'i yeniden dışa aktarır.
- `attribute-form.ts`: özellik tipleri, form değerinden API gövdesi (`attributePayload`), eksik zorunlu alanlar (`missingAttributes`), bağımlı alanların temizlenmesi (`clearDependents`), görünür alanlar (`visibleDefs`). Sayı ayrıştırma dile bağlı olduğu için dışarıdan verilir (`NumberParser`); web ve mobil kendi `parseNumberInput`'unu geçirir. `@argus/types` `@argus/i18n`'e bağımlı olmaz.
- `missingAttributes` artık yalnızca boşluk içeren metni de eksik sayar; web sihirbazı ve mobil hızlı ilan aynı davranır.

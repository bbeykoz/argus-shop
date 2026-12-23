# ADR-0090: Canlı sohbette ilk bağlanışta eşitleme ve hidrasyon öncesi gönderim

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** Teknik borç T4

## Bağlam

Faz 6'dan beri iki E2E testi paralel yükte ara sıra düşüyordu. İkisi de testin değil ürünün hatasıydı.

- **`digital.spec`, aracılı hesap devri.**
  - Sipariş sohbeti iletileri ilk sayfayı sunucu çiziminde alır, sonrasını sokette dinler.
  - Kaçan iletiler yalnızca yeniden bağlanınca REST'ten alınıyordu.
  - Sunucu çizimi ile soketin ilk bağlanışı arasında gelen ileti hiç görünmüyordu. Görmek için sayfayı yenilemek gerekiyordu.
  - Web mesajlaşma ve mobil sohbette aynı boşluk vardı.
- **`listing-page`, BG.**
  - Arama süzgeci formu `method="get"` ile tam sayfa yükler.
  - Test "Aramayı kaydet" düğmesine sayfa hidrasyonu bitmeden tıklıyordu.
  - Bu durumda form, Server Action'ın istemci akışı yerine tarayıcının yerel POST'uyla gidiyor.
  - Kayıt oluşuyor ama bu sayfada yanıt hiç dönmüyor. Yavaş telefonda hızlı tıklayan kullanıcı da asılı kalan bir sayfa görür.

## Karar

### İlk bağlanışta eşitleme

- Canlı sohbetler her `connect` olayında son sayfayı REST'ten alır. İlk bağlanış da buna dahildir.
- Paylaşılan soket dinleme başlarken zaten bağlıysa da son sayfa alınır.
- Sunucu odalara `connection` işleyicisinde, istemcinin `connect` olayından önce katar. Bu yüzden eşitlemeden sonra gelen her ileti soketten gelir; arada boşluk kalmaz.
- Yinelenen iletiler kimliğe göre birleştirilir (`mergeChat`, `mergeMessages`).
- Değişen yerler:
  - web sipariş sohbeti;
  - web mesajlaşma: `useRealtime` işleyicisi `onReconnect` yerine `onSync`;
  - mobil: `onConnect` işleyicisi artık bağımsız değişken almaz.

### Hidrasyona kadar kilitli gönder düğmesi

- Web ve paneldeki `SubmitButton` hidrasyon bitene kadar `disabled`.
- `useHydrated` hook'u `useSyncExternalStore` kullanır: sunucu görüntüsünde `false`, tarayıcıda `true`.
- Hook, `@argus/ui` yerine istemci dosyası `form-parts.tsx` içinde durur. `@argus/ui` sunucu bileşenlerinden de içe aktarılıyor ve `useSyncExternalStore` orada derlenmiyor.
- Proje JavaScript olmadan çalışmayı hedeflemiyor; bunu söyleyen bir ADR yok. Kilit, JS'siz girişi kapatır ama erken tıklamanın asılı kalmasını önler.
- Playwright etkin olmayan düğmeyi bekler. Testlerde ayrıca hidrasyon beklemeye gerek kalmaz.

### CI

- `curl … | grep -q` kalıbı `grep … >/dev/null` oldu.
  - `grep -q` ilk eşleşmede çıkar, `curl` SIGPIPE alır.
  - `pipefail` açık olduğu için adım ara sıra kırılıyordu.
- Kullanılmayan döngü değişkenleri `_`. `actionlint` temiz.

## Sonuçlar

- Sohbet ekranı her açılışta bir REST isteği fazla yapar.
- Kalıcı gönder düğmeleri hidrasyondan önceki çok kısa sürede etkin değil.
- Açık kalan: JS kapalıyken kategori sayfasında Server Action yanıtının dönmemesi Next.js tarafında araştırılmalı. Giriş formunda JS'siz gönderim çalışıyor.

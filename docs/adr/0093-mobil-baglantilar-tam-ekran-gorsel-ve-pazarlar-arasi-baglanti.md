# ADR-0093: Mobil bağlantılar, tam ekran görsel ve pazarlar arası bağlantı

- **Durum:** Kabul edildi
- **Tarih:** 24.12.2026
- **Faz:** Teknik borç T5-3

## Bağlam

- Mobilde iletideki bağlantılar dokunulabilir değildi; kullanıcı metni kopyalamak zorundaydı. Web'de bağlantılar dokunulabilir; platform dışı olanlar uyarı sayfasından geçer (ADR-0025).
- İlan ve ileti fotoğrafları tam ekran açılamıyordu. İleti fotoğrafı uygulama içi tarayıcıda açılıyordu.
- Siteden gelen bağlantı (universal link, App Link) marketi gözetmeden ekrana çevriliyordu. TR uygulamasında açılan `argus.bg` ilanı TR veritabanında aranıyor ve bulunamıyordu.
- Proje sahibinin kararları (24.12.2026):
  - Diğer marketin bağlantısında market sorulmadan değişir.
  - Yakınlaştırma için Expo'nun standart gesture kütüphanesi eklenir.

## Karar

### Bağlantı kuralı tek yerde

- Bağlantı ayrıştırma ve doğrulama web'den `@argus/config` `links.ts`'e taşındı: `parseOutbound`, `isPlatformUrl`, `externalLinkPath`, `messageParts`. Web ve mobil aynı kodu kullanır.
- Yalnızca http/https kabul edilir, kullanıcı bilgisi içeren adres reddedilir. Benzer alan adı (`argus.bg.evil.io`) platform sayılmaz.

### Bağlantıya dokununca

- Kural mobil `linkAction`'dadır. `useOpenLink` hem iletideki bağlantılar hem siteden gelen bağlantı için kullanılır.
  - **Platform bağlantısı, ekranı var:** uygulama ekranı açılır.
  - **Platform bağlantısı, ekranı yok:** sayfa uygulama içi tarayıcıda açılır.
  - **Platform dışı bağlantı:** uyarı gösterilir (alan adı ve Güvenli Öde hatırlatması). "Yine de aç" seçilirse uygulama içi tarayıcıda açılır.
- Sistemden gelen site adresi `+native-intent`'te `open` ara durağına yönlendirilir. Orada market ve oturum bilindiği için karar orada verilir.

### Diğer marketin bağlantısı

- İlan kimliği ve mağaza adresi marketi taşımaz; veri isteğin market başlığından okunur. Bu yüzden yalnızca ilan ve mağaza sayfası market değişimi ister.
- Profil, sohbet ve sipariş kimliği marketi taşır (`tr_…`, `bg_…`). Bu sayfalar market değişmeden açılır.
- Misafir kullanıcıda market sorulmadan değişir (proje sahibinin kararı) ve ekran açılır.
- Oturum açık kullanıcının marketi hesaba bağlıdır ve ayarlarda kilitlidir (oturum o marketin veritabanındadır). Bu durumda diğer marketin ilanı sitede, uygulama içi tarayıcıda açılır.

### Tam ekran görsel

- `ImageViewer` bileşeni: tam ekran, siyah arka plan. Yana kaydırarak fotoğraflar arasında geçilir ve sayaç gösterilir.
- Yakınlaştırma: iki parmakla en çok 4 kat, çift dokunuşla 2,5 kat. Yakınken sürükleyerek gezilir, kaydırma o sırada kapanır.
- `react-native-gesture-handler`, `react-native-reanimated` ve `react-native-worklets` eklendi (`expo install` sürümleri).
- İlan galerisi ve ileti fotoğrafı görüntüleyicide açılır. İleti fotoğrafı artık tarayıcıda açılmaz.

### Test

- Jest, reanimated ve worklets'i JS uygulamalarıyla çalıştırır (`resolver`). Gesture kütüphanesinin UI çalışma zamanı bağı jest'te kurulamadığı için worklets'te tek işlev sahtelenir.

## Sonuçlar

- Yeni yerel paketler var; mağaza sürümü için yeni build gerekir (Expo Go'da da çalışır).
- Oturum açık kullanıcı diğer marketin ilanını uygulamada değil sitede görür. Uygulamada görmek için çok marketli oturum gerekir; bu, sınır ötesi satış fazına bırakıldı (CLAUDE.md 6.1).

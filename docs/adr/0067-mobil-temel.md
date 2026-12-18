# ADR-0067: Mobil temel: gezinme, oturum, market ve biyometrik kilit

- **Durum:** Kabul edildi
- **Tarih:** 18.12.2026
- **Faz:** 9b

## Bağlam

Faz 0'dan beri `apps/mobile` yalnızca bir iskeletti: tek ekran, i18next ve sabit TR marketi. Faz 9 mobil uygulamayı istiyor: hızlı ilan, konuma göre keşif, push, derin bağlantılar ve biyometrik giriş. Proje sahibi kapsamı çekirdek akışlarla sınırladı (ILERLEME, Faz 9 kararları). Keşif, ilan, mesaj ve sipariş ekranları 9c–9f adımlarında gelir. Bu adım hepsinin üzerine kurulacağı temeli kurar.

Web, API'ye BFF üzerinden gider: tokenlar `httpOnly` çerezde durur, tarayıcı API'yi görmez. Mobilde böyle bir ara katman yok. Uygulama API'yi doğrudan çağırır ve tokenları cihazda saklar.

Proje sahibinin kararları (18.12.2026):

- 9b planı onaylandı: expo-router, SecureStore'da tokenlar, tek uçuşlu yenileme, kimlik ekranları, market ve dil seçimi, isteğe bağlı biyometrik kilit, web ile aynı renk belirteçleri, jest-expo testleri.
- Maestro: akışlar yazılır ama bu makinede emülatör olmadığı için koşturulmaz. CI'da yalnızca jest çalışır. Akışlar emülatör veya cihaz kurulunca koşturulur.

## Karar

### Gezinme

- **expo-router** (dosya tabanlı). Ekranlar `src/app` altındadır.
- Beş sekme vardır: Keşfet, İlan ver, Mesajlar, Siparişler ve Hesabım. Bu adımda yalnızca Hesabım doludur.
- Erişimi kök düzendeki `Stack.Protected` korumaları yönetir:
  - market seçilmemişse yalnızca karşılama ekranı açılır;
  - oturum kapalıyken giriş, 2FA, kayıt, e-posta doğrulama ve şifremi unuttum ekranları açılır;
  - oturum açıkken telefon doğrulama ekranı açılır.
- Koşul değişince router erişilemeyen ekrandan kendisi çıkar. Örneğin girişten sonra giriş ekranı kapanır ve hesap sekmesine dönülür. Ekranlar yönlendirme mantığı taşımaz.
- Sekmeler oturum olmadan da açılır: kullanıcı giriş yapmadan gezinebilir (letgo modeli).

### API istemcisi ve oturum

- İstemci `fetch` sarmalayıcısıdır ve her isteğe şu başlıkları ekler:
  - `X-Argus-Market`;
  - `X-Argus-Locale`;
  - `X-Argus-Device`: kuruluma özgü rastgele kimlik, SecureStore'da.
- Hata biçimi web ile aynıdır (`code`, `message`, `fields`). Alan hataları `@argus/bff` `errorState` ile çevrilir.
- Tokenlar SecureStore'da `WHEN_UNLOCKED_THIS_DEVICE_ONLY` ile saklanır: yedeğe ve başka cihaza taşınmaz. Android'de SecureStore'un yedekleme kuralı açıktır (`configureAndroidBackup`). Süresi dolmuş yenileme tokenı okunurken silinir.
- **Tek uçuşlu yenileme:**
  - 401 alan istek yenileme tokenını bir kez çevirir;
  - aynı anda 401 alan istekler aynı yenilemeyi bekler;
  - istek yoldayken başka bir istek tokenı yenilediyse, yenilemeden yeni tokenla tekrar denenir.

  Gerekçe: API kullanılmış bir yenileme tokenını tekrar görünce oturumu kapatır (ADR-0009, token hırsızlığı tespiti). Aynı token iki kez gönderilmemelidir.

- Yenileme `400`/`401` dönerse oturum silinir ve uygulama oturum kapalı duruma geçer. API'ye ulaşılamazsa oturum korunur ve "hizmet yok" mesajı gösterilir.
- Giriş:
  - 2FA isteyen girişte `mfaToken` yalnızca bellekte tutulur; rotada taşınmaz.
  - Başarılı girişte hesabın dili marketin dilleri arasındaysa arayüz o dile geçer.
- Kayıt seçili dili gönderir. E-posta doğrulama ve şifre sıfırlama bağlantıları sitede açılır (derin bağlantılar 9e'de).

### Market ve dil

- İlk açılışta market seçilir. Cihazın bölge kodu bir marketin ülke koduysa o market seçili gelir; değilse yapılandırmadaki ilk market. Kullanıcı her zaman değiştirebilir (CLAUDE.md 6.1).
- Oturum açıkken market hesabın marketidir ve değiştirilemez.
- Dil önceliği:
  1. kullanıcının açıkça seçtiği dil (marketçe destekleniyorsa);
  2. cihaz dillerinden marketin desteklediği ilki;
  3. marketin varsayılan dili.
- Oturum açıkken dil değişikliği hesaba da yazılır (`PATCH /v1/me/profile`), çünkü e-posta ve bildirimler o dilde gider.
- Market listesi, diller ve telefon ülke kodu `@argus/config`'ten okunur. Kodda market dallanması yoktur.
- Yasal metinler sitede, uygulama içi tarayıcıda açılır; adres `localizedUrl` ile kurulur. Metnin tek kaynağı site ve veritabanıdır (ADR-0066).
- Hesabım'da yeniden onay kartı vardır (`pendingConsents`). API'deki ilan ve sipariş engeli mobilde de geçerlidir.

### Biyometrik kilit

- `expo-local-authentication` ile yapılır. Varsayılan kapalıdır; Hesabım'dan açılır.
- Açarken cihazda kayıtlı biyometri olup olmadığı kontrol edilir ve bir kez doğrulama istenir.
- Kilit iki durumda devreye girer:
  - saklanan oturumla açılışta;
  - uygulama `background` durumundan dönünce. `inactive` sayılmaz: iOS'ta Face ID penceresi uygulamayı `inactive` yapar ve kilidi yeniden tetiklerdi.
- Doğrulanamayan kullanıcı "Şifreyle giriş yap" der: oturum kapatılır ve giriş ekranına dönülür.
- Kilitliyken alttaki ekranlar ekran okuyucudan gizlenir.
- Kilit bir arayüz kapısıdır, tokenları şifrelemez. Tokenları SecureStore korur.

### Tema ve metinler

- Renk belirteçleri `@argus/ui/src/styles.css` ile birebir aynıdır. Bir test iki dosyanın ayrışmasını engeller.
- Açık ve koyu tema cihaz tercihine göre seçilir.
- Yazı tipi sistem fontudur (San Francisco / Roboto); ikisi de Kiril destekler.
- Ekran metinleri yeni `mobile` ad alanındadır (tr/bg/en). `i18n:check` ve ESLint `no-literal-string` mobilde de geçerlidir.
- iOS Face ID izin metni `locales/{tr,bg,en}.json` ile yerelleştirilir.

### Testler

- **jest-expo ve React Native Testing Library 14:**
  - API istemcisi: başlıklar, hata biçimi, yenileme, eşzamanlı yenileme, geçersiz ve ulaşılamaz yenileme;
  - depolama, tercihler, oturum sağlayıcısı;
  - ekranlar: giriş, 2FA, kayıt, e-posta doğrulama, şifremi unuttum, telefon, hesap, karşılama, kilit;
  - `expo-router/testing-library` ile kök gezinme korumaları.
- `src/lib` için %80 kapsam eşiği vardır.
- Maestro akışları `.maestro/` altındadır:
  - market ve dil;
  - kayıt;
  - giriş/çıkış.

  CI'da koşmaz.

## Sonuçlar

- Mobil, API'yi web ile aynı sözleşmeyle kullanır. Yeni bir uç eklenmedi; kimlik akışının sözleşmesi çalışan API'ye karşı elle doğrulandı.
- Sonraki mobil adımlar (9c–9f) aynı istemciyi, oturumu ve sekmeleri kullanır.
- Biyometrik kilit kapalıyken uygulama değiştiricide ekran görüntüsü gizlenmez. Gizleme 9f'de hesap ekranlarıyla birlikte değerlendirilecek.
- Mobil paket tüm çeviri ad alanlarını içerir (e-posta ve panel metinleri dahil, ~4,4 MB Android paketi). Ad alanı bazlı paketleme performans adımında (9g) değerlendirilecek.
- Şifre en az uzunluğu mobilde de sabit (`LIMITS`, API ile aynı). Değişirse iki yer güncellenir; sunucu yine doğrular.

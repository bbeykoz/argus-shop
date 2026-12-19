# ADR-0072: Expo push ve uygulama bağlantıları

- **Durum:** Kabul edildi
- **Tarih:** 19.12.2026
- **Faz:** 9e-1

## Bağlam

Bildirim merkezi (Faz 4e, ADR-0028) push kanalını, cihaz kaydını (`/v1/devices`) ve `PushProvider` adapter'ını hazırladı; gerçek sağlayıcı mobil uygulamaya bırakılmıştı. Push'un tıklanınca uygulamada doğru ekranı açması, web bağlantılarının da (e-posta, paylaşım) uygulamada açılması gerekiyor.

Proje sahibinin kararları (19.12.2026):

- Push Expo Push Service ile gönderilir.
- Derin bağlantılar hem `argus://` hem alan adı bağlantısı (iOS universal link, Android App Link) olur.

## Karar

- **Expo push (`PUSH_PROVIDER=expo`):**
  - Uygulama `expo-notifications` ile Expo push tokenı alır ve `POST /v1/devices` ile kaydeder (token şifreli, özetle tekil).
  - API `https://exp.host/--/api/v2/push/send` ucuna tek ileti gönderir; Expo FCM ve APNs'e iletir. FCM ve APNs anahtarları Expo hesabına yüklenir.
  - `EXPO_ACCESS_TOKEN` (gizli) Expo'da gelişmiş push güvenliği açıksa gönderilir.
  - Sonuçlar:
    - `DeviceNotRegistered` veya Expo biçiminde olmayan token: kayıt silinir.
    - Web platformu: gönderilmez, kayıt kalır (`unsupported`).
    - HTTP hatası, hız sınırı ve diğer Expo hataları: hata fırlatılır, bildirim kuyruğu yeniden dener.
  - Hiçbir cihaza gitmeyen push teslimi "atlandı" (`noDevice`) sayılır.
  - Üretimde `dev` sağlayıcı yalnızca `ALLOW_DEV_PROVIDERS` ile açılır (değişmedi).
- **Push hedefi:** push iletisi web adresinin yanında uygulama içi hedefi taşır: `data: {url, page, params}`. `page` yerelleştirilmiş sayfa adıdır (`LOCALIZED_PATHS`); uygulama sayfayı kendi ekranına çevirir, tanımadığını uygulama içi tarayıcıda açar.
- **Yol tablosu (`@argus/config`):**
  - `APP_LINK_PAGES`: uygulamanın kendisi açtığı sayfalar: ilan, mesajlar, sohbet, bildirimler. Sipariş sayfaları 9f'de eklenecek.
  - `appLinkPatterns()`: bu sayfaların her dildeki yol kalıbı (`/tr/ilan/*`).
  - `matchLocalizedPath()`: `localizedUrl`'in tersi; yol → dil, sayfa, parametreler. Sabit parça parametreden önceliklidir.
- **Alan adı doğrulama dosyaları (web):**
  - `/.well-known/apple-app-site-association`: `APPLE_TEAM_ID` + `MOBILE_APP_ID`, yalnızca `APP_LINK_PAGES` yolları.
  - `/.well-known/assetlinks.json`: `MOBILE_APP_ID` + `ANDROID_CERT_FINGERPRINTS` (SHA-256, virgülle).
  - Değer yoksa 404. Önbellek 1 saat. İki market alan adı aynı dosyayı sunar.
- **Gizlilik:** push metninde ileti içeriği yoktur (tür, gönderen adı, ilan başlığı). Expo ve Apple/Google push altyapısı veri işleyen olarak KVKK/GDPR aydınlatma metnine eklenmeli; yurt dışı aktarım hukukçuyla netleştirilecek.

## Sonuçlar

- Mobil uygulama (9e-3) push izni, cihaz kaydı ve derin bağlantı yönlendirmesini bu sözleşmeyle yapar.
- Expo hesabı, FCM/APNs anahtarları, Apple ekip kimliği ve Android imza parmak izi mağaza hesapları açılınca girilir (9j). O zamana kadar üretimde push `dev`, `.well-known` dosyaları 404.
- Expo teslim makbuzları (`getReceipts`) sorgulanmıyor: makbuzda geç gelen `DeviceNotRegistered` kaydı silmez, cihaz bir sonraki gönderimde temizlenir. Yüksek hacimde makbuz işi ve toplu gönderim (100'lük paket) eklenmeli.
- Rozet sayısı (`badge`) gönderilmiyor; uygulama okunmamış sayısını açılışta API'den alır.

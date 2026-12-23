# Argus mobil

Expo SDK 58 + expo-router uygulaması (iOS ve Android). Kapsam ve kararlar:
[ADR-0067](../../docs/adr/0067-mobil-temel.md).

## Çalıştırma

```bash
cp apps/mobile/.env.example apps/mobile/.env   # API ve site adresleri
pnpm --filter @argus/mobile dev                 # Expo geliştirme sunucusu
```

- Expo Go ile açılır; iOS'ta Face ID için geliştirme derlemesi gerekir (Expo Go kendi
  izin metnini kullanır). Simülatör: `pnpm --filter @argus/mobile ios`.
- Android emülatöründe bilgisayardaki API'ye `http://10.0.2.2:4000` ile ulaşılır:
  `.env` içinde `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`.
- Fiziksel cihazda bilgisayarın yerel ağ adresini yazın (ör. `http://192.168.1.20:4000`).

## Push ve derin bağlantılar

[ADR-0074](../../docs/adr/0074-mobil-push-bildirim-ve-derin-baglanti.md). `app.config.ts`, `app.json` üzerine
ortama bağlı ayarları ekler:

- `EAS_PROJECT_ID`: Expo push tokenı için EAS proje kimliği. Boşsa (Expo Go, yerel derleme)
  push kaydı yapılmaz; bildirimler uygulama içinde ve e-postayla gelir.
- `EXPO_PUBLIC_SITE_URL_TR` / `_BG` https ise alan adı bağlantıları (iOS `associatedDomains`,
  Android doğrulanmış `intentFilters`) bu alan adlarıyla üretilir. Sunucu tarafı dosyalar web'de
  (`/.well-known/…`, ADR-0072).
- Uygulama şeması: `argus://listing/<kimlik>`, `argus://conversation/<kimlik>`,
  `argus://notifications`.

## Mağaza

[ADR-0084](../../docs/adr/0084-magaza-hazirligi.md), adımlar
[magaza-yayini.md](../../docs/runbook/magaza-yayini.md).

- `eas.json`: `development`, `preview`, `production` profilleri; ortam değerleri EAS ortamlarında.
- `store/store.config.json`: App Store metinleri (`eas metadata:push`).
- `store/play/<dil>/`: Google Play metinleri (fastlane `supply` yapısı).
- Metin uzunluk sınırlarını `src/test/store-metadata.test.ts` denetler.

## Yapı

```
src/app/            ekranlar (expo-router, dosya tabanlı)
  _layout.tsx       sağlayıcılar + erişim koruması (Stack.Protected)
  welcome.tsx       ilk açılış: market seçimi
  (tabs)/           Keşfet, İlan ver, Mesajlar, Siparişler, Hesabım
  login, mfa, register, verify-email, forgot-password, phone
src/lib/            API istemcisi, oturum, tercihler, depolama, biyometrik kilit
src/components/     ortak arayüz parçaları, uygulama kilidi
src/theme/          tasarım belirteçleri (web ile aynı renkler)
```

## Testler

| Komut                                  | Ne yapar                                     |
| -------------------------------------- | -------------------------------------------- |
| `pnpm --filter @argus/mobile test`     | jest-expo + Testing Library, `src/lib` %80   |
| `pnpm --filter @argus/mobile test:e2e` | Maestro akışları (cihaz veya emülatör ister) |

Maestro kurulumu: <https://docs.maestro.dev>. Akışlar `.maestro/` altında; çalışan bir
uygulama derlemesi (`app.argus.mobile`) ve giriş akışı için doğrulanmış bir kullanıcı gerekir
(hızlı ilan için telefonu da doğrulanmış olmalı, galeride en az bir fotoğraf bulunmalı):

```bash
maestro test .maestro/market-and-language.yaml
maestro test .maestro/register.yaml
maestro test -e EMAIL=kullanici@example.com -e PASSWORD=parola .maestro/login.yaml
maestro test -e EMAIL=kullanici@example.com -e PASSWORD=parola -e QUERY=bisiklet .maestro/discovery.yaml
maestro test .maestro/nearby.yaml
maestro test -e EMAIL=kullanici@example.com -e PASSWORD=parola .maestro/quick-listing.yaml
maestro test -e EMAIL=kullanici@example.com -e PASSWORD=parola -e QUERY=bisiklet .maestro/messaging.yaml
maestro test -e EMAIL=kullanici@example.com -e PASSWORD=parola .maestro/notifications.yaml
maestro test -e EMAIL=kullanici@example.com -e PASSWORD=parola .maestro/orders.yaml
maestro test -e EMAIL=kullanici@example.com -e PASSWORD=parola -e QUERY=bisiklet .maestro/checkout.yaml
```

Maestro CI'da çalışmaz (emülatör yok); mağaza derlemeleri ve test kanalı 9j adımında.

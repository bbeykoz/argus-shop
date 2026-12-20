# CDN ve önbellek yapılandırması

Bu belge, Argus'u üretimde bir CDN (ör. Cloudflare, CloudFront, Bunny) arkasına alırken uygulanacak önbellek kurallarını anlatır. Kararların gerekçesi ADR-0077'dedir. Sağlayıcı seçimi ve hesap açılışı yayına alma (Faz 9j) ile birlikte yapılır.

## Özet

| İçerik                     | Kaynak                          | Önbellek                                                        | CDN kuralı                                 |
| -------------------------- | ------------------------------- | --------------------------------------------------------------- | ------------------------------------------ |
| İlan ve mesaj fotoğrafları | S3 `public/` öneki              | `public, max-age=31536000, immutable` (nesneye yazılır)         | Uzun süre önbellekle; anahtar yalnızca yol |
| Next statik dosyaları      | web `/_next/static/*`           | `public, max-age=31536000, immutable` (Next yazar)              | Uzun süre önbellekle                       |
| Herkese açık API okumaları | api `/v1/...` (aşağıdaki liste) | `public, max-age=30…3600, stale-while-revalidate` + `Vary`      | Anahtara market ve dil başlıklarını ekle   |
| Diğer API yanıtları        | api                             | `no-store`                                                      | Önbelleğe alma (başlık bunu söyler)        |
| HTML sayfaları             | web                             | Next varsayılanı (dinamik sayfa: `private, no-cache, no-store`) | Önbelleğe alma                             |
| Süreli imzalı adresler     | S3 (belge, kanıt, dijital)      | İmzalı URL; `no-store` uçlardan gelir                           | CDN'den geçirme                            |

## Fotoğraflar

- Medya kovası CDN'in kökenidir. `MEDIA_PUBLIC_URL` CDN adresine ayarlanır. API fotoğraf adreslerini bu tabandan üretir; web bu kökene sayfa başında `preconnect` yapar.
- Nesne anahtarı içerik değişince değişir (yeni fotoğraf yeni anahtar). Bu yüzden `immutable` güvenlidir; temizleme (purge) gerekmez.
- Sorgu dizesi önbellek anahtarına katılmaz.
- Kovanın yalnızca `public/` öneki herkese açıktır. Belge, kanıt ve dijital teslim dosyaları özel önekte kalır; bunlara yalnızca kısa süreli imzalı adresle erişilir.

## API

Herkese açık okumalar `@CachePublic` ile işaretlidir (`apps/api/src/common/cache-control.ts`):

| Profil     | Uçlar                                                                                        | max-age | stale-while-revalidate |
| ---------- | -------------------------------------------------------------------------------------------- | ------- | ---------------------- |
| `catalog`  | `/v1/categories/*`                                                                           | 60      | 300                    |
| `places`   | `/v1/places/*`                                                                               | 3600    | 86400                  |
| `listing`  | `/v1/listings/:id`, `/similar`, `/v1/users/:id`, `/listings`, `/reviews`, `/v1/stores/:slug` | 60      | 300                    |
| `search`   | `/v1/search`, `/showcase`, `/suggest`                                                        | 30      | 120                    |
| `legal`    | `/v1/legal/*`                                                                                | 300     | 3600                   |
| `settings` | `/v1/markets/:market/settings`                                                               | 60      | 300                    |
| `sitemap`  | `/v1/sitemap/*`                                                                              | 3600    | 3600                   |

- Yanıt market ve dile göre değişir: `Vary: x-argus-market, x-argus-locale, accept-language`. Market ayrıca alan adından da çıkarılır; ana makine adı zaten anahtardadır.
- **CDN önbellek anahtarı bu üç başlığı içermelidir.** `Vary`'yi yok sayan CDN'lerde (ör. Cloudflare'in standart planı) özel önbellek anahtarı kuralı tanımlanır. Bu yapılamıyorsa API CDN'de önbelleğe alınmaz; tarayıcı ve uygulama önbelleği yine çalışır.
- `Authorization` başlığı olan istekler de bu uçlarda aynı yanıtı alır (kişiye özel alan yok). `public` yönergesi paylaşılan önbelleğe bunu açıkça izin verir.
- Hata yanıtları, POST ve işaretsiz uçlar `no-store`'dur. Bir uca `@CachePublic` eklemeden önce yanıtın kişiye özel alan içermediği doğrulanmalıdır.
- `/metrics` ve `/health` CDN'den geçirilmez; yalnızca iç ağdan erişilir.

## Web

- HTML önbelleğe alınmaz. Sayfalar oturuma, temaya, çerez onayına ve markete göre değişir.
- Yer listeleri web sunucusunda süreç içi önbellekte 1 saat tutulur (`apps/web/src/server/public-cache.ts`). Katalog tutulmaz: API ağacı kendi belleğinde tutar ve panel değişikliğinde hemen yeniler.
- `/_next/static/*` uzun süre önbelleğe alınabilir. Dosya adları içerik özetini taşır.

## Mobil

- `expo-image` disk önbelleği kullanır.
- İlan galerisi ekran genişliğine en yakın boyutu (320, 800 veya 1600 piksel) indirir.
- API yanıtlarına aynı `Cache-Control` başlıkları gelir.

## Doğrulama

```sh
curl -sI https://api.<alan>/v1/categories -H 'x-argus-market: TR' | grep -i -E 'cache-control|vary'
curl -sI https://api.<alan>/v1/me | grep -i cache-control      # no-store
curl -sI https://cdn.<alan>/public/listings/<anahtar>.webp | grep -i -E 'cache-control|age|cf-cache-status|x-cache'
```

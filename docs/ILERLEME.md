# İlerleme

Claude her fazın sonunda bu dosyayı günceller.

- [ ] Faz 0 — Proje iskeleti ve altyapı — **yerelde tamam; "CI yeşil" kriteri ilk push'u bekliyor**
- [ ] Faz 1 — Kullanıcı, kimlik ve güven sistemi — **devam ediyor (1a, 1b tamam)**
- [ ] Faz 2 — Kategori ağacı ve ilan motoru
- [ ] Faz 3 — Arama, filtreleme ve keşif
- [ ] Faz 4 — Mesajlaşma ve bildirimler
- [ ] Faz 5 — Güvenli ödeme (escrow) ve sipariş yönetimi
- [ ] Faz 6 — Dijital ürün, e-pin ve oyun ticareti
- [ ] Faz 7 — İade, uyuşmazlık ve dolandırıcılık önleme
- [ ] Faz 8 — Yönetim paneli, gelir modelleri ve raporlama
- [ ] Faz 9 — Mobil uygulama, performans ve yayına alma

## Faz 1 — Kullanıcı, kimlik ve güven sistemi (devam ediyor)

Proje sahibinin kararları (07.12.2026): market başına ayrı veritabanı (ADR-0005), kendi kimlik
modülümüz (ADR-0006), SMS sağlayıcısı hesap açılınca bağlanacak (şimdilik adaptör + geliştirme
taklidi), Google/Apple girişi en sona, web yolları dile göre çevrilmiş (`/tr/kayit`,
`/bg/registratsiya`, `/en/register`).

| Adım | Kapsam                                                                                                | Durum     |
| ---- | ----------------------------------------------------------------------------------------------------- | --------- |
| 1a   | Kayıt, e-posta doğrulama, giriş, JWT + dönen yenileme tokenı, oturumlar, şifre sıfırlama, kaba kuvvet | Tamam     |
| 1b   | SMS OTP (+90 / +359), TOTP 2FA, şüpheli giriş e-postası                                               | Tamam     |
| 1c   | KYC seviyeleri, NVİ KPS ve BG KYC adaptörleri, IBAN, kurumsal profil (VKN / EIK)                      | Başlamadı |
| 1d   | Profil, rozetler, güven puanı, KVKK/GDPR rızaları, veri dışa aktarma ve silme                         | Başlamadı |
| 1e   | Web ekranları (üç dil, çevrilmiş yollar), uçtan uca testler                                           | Başlamadı |

### 1a — yapılanlar

- **İki veritabanı:** `DATABASE_URL_TR` / `DATABASE_URL_BG`, `DatabaseRouter`, `/health/ready`
  her birini ayrı raporlar (`database_tr`, `database_bg`). `pnpm --filter @argus/api db:deploy`
  eksik veritabanını oluşturup migration'ları ikisine de uygular. Genel kimlikler `tr_<uuid>`.
- **Şema:** `User`, `Profile`, `Session`, `RefreshToken`, `OneTimeToken`, `LegalDocument`,
  `Consent`, `AuditLog` (UUIDv7).
- **Kişisel veri:** e-posta AES-256-GCM (market bağlı AAD), HMAC kör dizin; IP yalnızca özet.
  Anahtarlar market başına ayrı, ortam değişkeninden; aynı anahtarın tekrarı açılışta reddedilir.
- **Uç noktalar:** `POST /v1/auth/{register, verify-email, verify-email/resend, login, refresh,
logout, logout-all, password/forgot, password/reset}`, `GET /v1/auth/sessions`,
  `DELETE /v1/auth/sessions/:id`, `GET /v1/me`. Varsayılan olarak her uç korumalı (`@Public()`
  istisna).
- **Güvenlik:** argon2id; hesap varlığı sızmayan yanıtlar; yenileme tokenı yeniden kullanım
  tespiti; Redis'te anında oturum iptali; hesap (5) ve IP (30) başına giriş kilidi; kimlik
  uçlarına ayrı IP rate limit; denetim kaydı.
- **Rate limit Redis'te** (`RedisThrottlerStorage`, birden çok API örneğinde ortak).
- **Hata yanıtları isteğin dilinde:** `{ statusCode, code, message, fields? }`; doğrulama hatası
  değeri geri yansıtmaz.
- **E-postalar** üç dilde (`email` ad alanı), kullanıcının diliyle; bağlantılar çevrilmiş web
  yollarına (`@argus/config` → `LOCALIZED_PATHS`).
- Çeviri ad alanları: `auth`, `email` eklendi; `common.errors`.
- CI: `quality` işine Postgres + Redis servisleri ve `test:int`; `compose-smoke` işine Mailpit
  üzerinden kayıt → doğrulama → giriş → `/v1/me` kontrolü.
- ADR-0005, ADR-0006.

### 1a — doğrulama (07.12.2026)

- Birim: API 128 test, kapsam eşiği geçti. Turbo `lint typecheck test build i18n:check` 33/33.
- Entegrasyon (`test:int`, gerçek Postgres TR/BG + Redis): 12/12. Kayıt → doğrulama → giriş →
  profil; TR/BG veritabanı ayrımı ve marketler arası giriş; e-posta benzersizliği; yenileme
  tokenı yeniden kullanım tespiti; oturum kapatma; şifre sıfırlama; 5 hatalı denemede kilit
  (429 + Retry-After); kimlik uçlarında IP rate limit.
- `docker compose up --build`: tüm servisler `healthy`; `api-migrate` iki veritabanını oluşturup
  migration'ı uyguladı. Mailpit üzerinden BG kayıt → Bulgarca doğrulama e-postası → doğrulama →
  giriş → `/v1/me` çalıştı; kullanıcı yalnızca `argus_bg`'de.

### 1b — yapılanlar

- **Telefon doğrulama:** `POST /v1/me/phone` (kod gönder), `POST /v1/me/phone/verify`. Numara
  `libphonenumber-js` ile E.164'e çevrilir; yalnızca market yapılandırmasındaki ülkelerin
  (`phoneRegion`: TR, BG) cep numaraları. Doğrulanınca şifreli yazılır, KYC seviyesi en az 1.
  Numara tüm marketlerde benzersiz.
- **SMS:** `SmsProvider` adaptörü; `SMS_PROVIDER=dev` SMS'i Mailpit'e gönderir. Üç dilde SMS
  metni (`sms` ad alanı). Gerçek sağlayıcı hesap açılınca.
- **TOTP:** `POST /v1/me/2fa/totp/{setup, enable, disable}`, girişte `POST /v1/auth/login/mfa`;
  10 yedek kod (`RecoveryCode` tablosu, migration `faz1b_recovery_codes`).
- **Yeni cihaz e-postası** (`email.newSignIn`), `formatDateTime` (`@argus/i18n`).
- `GET /v1/me` artık `phone` ve `twoFactorEnabled` döner.
- E-posta, SMS ve denetim servisleri ortak altyapı modülüne taşındı.

### 1b — doğrulama (07.12.2026)

- Birim: API 161 test, kapsam satır %96 / dal %92.
- Entegrasyon: 20/20 (1a'nın 12'si + 1b'nin 8'i). SMS ile TR/BG numara doğrulama, Bulgarca SMS,
  yeniden gönderme beklemesi, başka hesaptaki numaranın reddi, 5 hatalı kod; TOTP açma, girişte
  ikinci adım, aynı kodun tekrar reddi, yedek kodun tek kullanımı, 5 hatalı denemede yeniden
  giriş, kapatma.

### Açık kalan işler (Faz 1)

- Yerelde eski `argus` veritabanı artık kullanılmıyor (Faz 0'dan kalma, boş). İstenirse silinebilir.
- 1b–1e.

### Teknik borç (Faz 1)

- **E-postalar süreç içinde arka planda gönderiliyor.** Çökmede kaybolabilir; Faz 4'te BullMQ +
  outbox.
- **Oturumun mutlak üst ömrü yok** (30 gün hareketsizlikte düşüyor). Gerekirse eklenecek.
- **Eşzamanlı yenileme için tolerans yok:** aynı yenileme tokenı iki sekmeden aynı anda
  kullanılırsa oturum kapanır. Web BFF yenilemeyi tek noktadan yapacak (1e).
- **E-posta şablonları çeviri dosyasında;** Faz 2'de veritabanı `translations` tablosuna.
- **Kayıtta kullanım koşulu onayı yalnızca doğrulanıyor;** sürümlü rıza kaydı 1d'de yazılacak.
- **Gerçek SMS sağlayıcısı yok** (proje sahibinin hesabı açılınca). Üretime çıkmadan zorunlu;
  env doğrulaması üretimde `dev` sağlayıcıyı reddeder.
- **Yedek kodları yeniden üretme ucu yok.** Kullanıcı kodları biterse TOTP'yi kapatıp yeniden
  açmalı. Gerekirse eklenecek.
- **Yeni cihaz uyarısı yalnızca User-Agent + IP özetine bakıyor;** konum veya cihaz parmak izi
  yok.

## Faz 0 — 07.12.2026

### Kabul kriterleri

| Kriter                                                           | Durum            | Kanıt                                                                                                                                   |
| ---------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `docker compose up` ile tüm servisler ayağa kalkıyor             | Sağlandı (yerel) | 8 servis `healthy`; `api-migrate` ve `s3-init` 0 koduyla bitti. `/health/ready`: database, redis, search, storage `up`                  |
| CI yeşil                                                         | Bekliyor         | `.github/workflows/ci.yml` hazır. Aynı adımlar yerelde önbelleksiz geçti (33/33 turbo görevi). GitHub'a push ve `gh auth login` gerekli |
| Web ve API "merhaba dünya" yanıtı veriyor                        | Sağlandı         | API `GET /v1/hello` ve web `/tr`, `/bg`, `/en` sayfaları. TR → TRY / Türkçe, BG → EUR / Bulgarca, BG + Türkçe arayüz çalışıyor          |
| (Bölüm 6) market + locale, i18n altyapısı, çeviri dosyası yapısı | Sağlandı         | `@argus/types`, `@argus/config`, `@argus/i18n`; `locales/{tr,bg,en}/{common,listing,payment,legal}.json`                                |
| (Bölüm 6) CI'da eksik çeviri kontrolü                            | Sağlandı         | `pnpm i18n:check` (anahtar, boş değer, ICU sözdizimi, argüman adı) + ESLint `i18next/no-literal-string`                                 |

### Tamamlananlar

- Turborepo + pnpm monorepo: `apps/{api,web,admin,mobile}`, `packages/{types,config,i18n,ui,eslint-config}`.
- Docker Compose: PostgreSQL 18, Redis 8.8, Elasticsearch 9.5, RustFS (S3), Mailpit, API, web, admin; migration ve bucket oluşturma görevleri.
- ESLint 10, Prettier, Husky + lint-staged, commitlint (Conventional Commits).
- GitHub Actions: `quality` (format, lint, typecheck, i18n:check, test, build) ve `compose-smoke` (tüm servisler + uç nokta kontrolleri).
- `.env.example`; API ortamı zod ile doğrulanıyor, hata mesajında değer sızmıyor.
- API: pino yapılandırılmış log (istek kimliği, gizli başlıklar maskeli), Sentry (DSN yoksa kapalı, kişisel veri toplama kapalı), helmet, CORS, rate limit (`@nestjs/throttler`), `/health` ve `/health/ready`.
- Prisma 7 + `@prisma/adapter-pg`; ilk migration `Market`, `Locale`, `Currency` enum'larını oluşturuyor.
- `Money` tipi (tam sayı `amountMinor`, baz puanlı komisyon, para birimi karıştırma koruması).
- ADR 0001–0004 (`docs/adr/`), kök `README.md`, CLAUDE.md Bölüm 7.
- Testler: 108 test (api 44, i18n 25, types 14, config 14, web 7, ui 4). Kapsam: api %98, i18n %96, diğerleri %100 satır.

### Açık kalan işler

- İlk commit ve GitHub'a push. Ardından `main` dalı koruması: PR zorunlu, `quality` ve `compose-smoke` geçmeden birleştirme yok. `gh auth login` sonrası `gh api` ile kurulabilir; depoda admin yetkisi gerekir.
- Para ve tarih biçimi kararı (bkz. ADR-0002): CLDR çıktısı `₺1.234,56`, CLAUDE.md örneği `1.234,56 ₺`.

### Teknik borç

- **Mobil testler yok.** Faz 9'da `jest-expo` veya Maestro eklenecek. Şimdilik CI'da typecheck, lint ve Android bundle (`expo export`) çalışıyor.
- **Web sayfa testleri yok.** Yalnızca market çözümleme mantığı test ediliyor. Faz 3'te Playwright ile uçtan uca test.
- **Sentry kaynak haritası yüklemesi yok.** `withSentryConfig` ve tarayıcı tarafı Sentry, DSN alınınca eklenecek.
- ~~**Rate limit bellek içi.**~~ Faz 1a'da Redis deposuna taşındı.
- **Admin panelinde yetkilendirme yok.** Yalnızca `127.0.0.1`'e açık, `noindex`. Faz 8'de RBAC.
- **Elasticsearch `analysis-icu` eklentisi yok.** Faz 3'te özel imaj (Latin↔Kiril).
- **`lint-staged` yalnızca Prettier çalıştırıyor.** ESLint CI'da; commit anında ESLint istenirse eklenebilir.
- **TypeScript 6.0'da kalındı.** `typescript-eslint` 7.x desteğini verince yükseltilecek.
- **Market ayarları kod içi yapılandırma dosyasında.** Faz 8'de veritabanına ve admin paneline taşınacak.

### Notlar

- Bu makinede PATH'teki ilk Node 22.17 eski. Proje Node 26 istiyor (`/opt/homebrew/bin/node`).
- `~/.docker/cli-plugins` içinde eski Docker Desktop'tan kalan kırık bağlantılar var. Homebrew eklentileri `cliPluginsExtraDirs` ile bulunuyor, kırık bağlantılar zararsız.

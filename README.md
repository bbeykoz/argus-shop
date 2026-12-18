# Argus

Türkiye ve Bulgaristan için çok kategorili, güvenli ödemeli (escrow) pazaryeri.
Proje kuralları [CLAUDE.md](CLAUDE.md), faz planı [docs/FAZLAR.md](docs/FAZLAR.md),
ilerleme [docs/ILERLEME.md](docs/ILERLEME.md), mimari kararlar [docs/adr/](docs/adr/).

## Yapı

```
apps/
  api/      NestJS 12 — /health, /health/ready, /v1/hello (port 4000)
  web/      Next.js 16 + next-intl — kullanıcı sitesi (port 3000)
  admin/    Next.js 16 — yönetim paneli (port 3001, yetkilendirme Faz 8'de)
  mobile/   Expo SDK 58 + expo-router — iOS/Android uygulaması (apps/mobile/README.md)
packages/
  types/          Market, Locale, Money
  config/         market yapılandırması, alan adı → market, dil müzakeresi
  i18n/           çeviriler (locales/{tr,bg,en}), Intl biçimlendirme, i18n:check
  ui/             shadcn/ui tabanlı web bileşenleri, tasarım belirteçleri
  eslint-config/  ortak ESLint kuralları
infra/docker/     API ve Next.js Dockerfile'ları
compose.yaml      yerel ortam
```

## Gereksinimler

- Node.js 26 (`.nvmrc`) ve pnpm 10.34.9 (`npm i -g pnpm@10.34.9`)
- Docker. macOS'ta Docker Desktop yerine Colima: `brew install colima docker docker-compose docker-buildx`

## Hızlı başlangıç

```bash
cp .env.example .env
pnpm install
colima start              # Docker motoru (macOS)
pnpm infra:up             # Postgres, Redis, Elasticsearch, S3 (RustFS), Mailpit
pnpm --filter @argus/api db:deploy   # argus_tr ve argus_bg'yi oluştur, migration'ları uygula
pnpm dev                  # api + web + admin + mobil (Expo)
```

- Web (TR): <http://tr.localhost:3000> · Web (BG): <http://bg.localhost:3000>
- API: <http://localhost:4000/v1/hello> · Hazırlık: <http://localhost:4000/health/ready>
- Admin: <http://localhost:3001> · Mailpit: <http://localhost:8025> · S3 konsolu: <http://localhost:9001>

Her şeyi konteynerde çalıştırmak için: `docker compose up --build`. Kapatmak için:
`docker compose down` ve `colima stop`.

## Komutlar

| Komut             | Ne yapar                                |
| ----------------- | --------------------------------------- |
| `pnpm build`      | Tüm paket ve uygulamaları derler        |
| `pnpm lint`       | ESLint (JSX'te sabit metin yasak)       |
| `pnpm typecheck`  | TypeScript kontrolü                     |
| `pnpm test`       | Birim + e2e testleri, %80 kapsam eşiği  |
| `pnpm test:int`   | Entegrasyon testleri (Postgres + Redis) |
| `pnpm i18n:check` | Eksik / fazla / hatalı çevirileri bulur |
| `pnpm format`     | Prettier                                |

Veritabanı (market başına ayrı, ADR-0005): `pnpm --filter @argus/api db:migrate --name <ad>` yeni
migration üretir ve iki veritabanına uygular; `db:status` durumu gösterir.

Commit mesajları [Conventional Commits](https://www.conventionalcommits.org) biçiminde olmalı
(`feat(api): ...`); commitlint hook'u denetler.

## Market ve dil

Market alan adından belirlenir (`MARKET_HOSTS`), dil URL önekinden (`/tr`, `/bg`, `/en`).
BG marketinde Türkçe arayüz tam desteklenir; para birimi her zaman markete bağlıdır
(TR → TRY, BG → EUR). Ayrıntılar: [ADR-0002](docs/adr/0002-market-ve-locale-modeli.md).

Yeni çeviri anahtarı eklerken üç dildeki dosyaya da ekleyin; `pnpm i18n:check` eksikleri gösterir.

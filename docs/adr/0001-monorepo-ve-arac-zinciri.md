# ADR-0001: Monorepo ve araç zinciri

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 0

## Bağlam

Web, admin, mobil ve API aynı alan tiplerini (Market, Locale, Money), aynı çeviri dosyalarını ve
aynı market yapılandırmasını paylaşmalı. Her uygulama ayrı derlenip dağıtılabilmeli.

## Karar

- **Turborepo + pnpm workspaces.** Görev grafiği: `generate → ^build → typecheck/lint/test/build`.
  Kod üretimi (Prisma istemcisi, i18n mesaj modülü) ayrı `generate` görevidir; paralel görevlerin
  aynı dosyayı aynı anda üretmesi böylece engellenir.
- **Node.js 26 LTS** (`.nvmrc`), `engines: ^24.11 || >=26`. Node 25+ corepack içermediği için pnpm
  sürümü `packageManager` alanında sabitlenir, Docker imajında `npm i -g pnpm@<sürüm>` ile kurulur.
- **TypeScript 6.0.** TypeScript 7.0 yayımlandı ancak `typescript-eslint` henüz `<6.1` destekliyor.
  Destek gelince yükseltilecek.
- **Paylaşılan paketler ESM ve derlenmiş** (`dist/`). NestJS 12 yalnızca ESM; tüm paketler
  `"type": "module"`, göreli importlar `.js` uzantılı (nodenext). Next.js ve Metro aynı `dist`
  çıktısını kullanır.
- **Paketler:** `@argus/types` (alan tipleri), `@argus/config` (market yapılandırması ve çözümleme),
  `@argus/i18n` (çeviriler, Intl biçimlendirme, `i18n:check`), `@argus/ui` (shadcn/ui tabanlı web
  bileşenleri), `@argus/eslint-config` (ortak kurallar). ESLint kuralları `@argus/config` yerine
  ayrı pakette, çünkü `config → types → config` döngüsü oluşuyordu.
- **Kod kalitesi:** ESLint 10 (flat config), Prettier, Husky + lint-staged, commitlint
  (Conventional Commits). `i18next/no-literal-string` kuralı JSX'te sabit metni engeller.
- **Test:** Vitest 5 her yerde. NestJS DI için gereken dekoratör metadata'sı Vite 8 ile üretiliyor.
  İş mantığı paketlerinde %80 kapsam eşiği CI'da zorunlu.
- **Sürümler:** Next.js 16.5, NestJS 12.6, Expo SDK 58 (React Native 0.88), React 19.3,
  Prisma 7.10 (8.0 henüz RC), Tailwind CSS 4.3, next-intl 4.16.

## Sonuçlar

- Paylaşılan paket değişince bağımlı uygulamalar turbo önbelleği sayesinde yalnızca gerektiğinde
  yeniden derlenir.
- Paketlerin `dist` çıktısı gerektiği için `pnpm dev`, paketleri önce bir kez derler.
- Mobil uygulama pnpm'in izole (isolated) kurulumuyla çalışıyor (Expo SDK 54+). Sorun çıkarsa
  `nodeLinker: hoisted` seçeneği var.

## Değerlendirilen seçenekler

- **Nx:** daha güçlü kod üreticileri ama daha ağır yapılandırma. Bu ekip boyutunda Turborepo yeterli.
- **Derlenmemiş (JIT) iç paketler:** Next.js için kolay ama NestJS'in tsc derlemesi ve Metro ile
  tutarsız davranıyor.

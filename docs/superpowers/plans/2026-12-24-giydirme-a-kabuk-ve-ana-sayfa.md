# Giydirme a: kabuk ve ana sayfa — uygulama planı

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turuncu/gri Argus kabuğunu kurmak: yeni palet, baloncuklu arka plan (web + yönetim paneli), yeni header/footer, öneri panelli arama, dört dünyanın yapılandırması ve sayfaları, dünya seçimli ana sayfa ve "popüler" sıralaması.

**Architecture:**

- Renk ve hareket yalnızca `packages/ui` içinde. Baloncuk bileşeni ve CSS orada; web ve admin kullanır.
- Dünya → kök kategori eşlemesi `packages/config/src/worlds.config.ts` içinde. Web yalnızca buradan okur.
- Dünya sayfası `/explore/[world]` iç yolunda. Dil bazlı adres `LOCALIZED_PATHS.world` ile gelir.
- Dünya tercihi `argus_world` çerezinde. Ana sayfa çerezi okuyup yönlendirir; `?sec=1` bu yönlendirmeyi atlar.
- Popüler sıralaması için API arama dokümanına `favoriteCount` eklenir. `Favorite` tablosuna bir outbox tetikleyicisi eklenir. Sıralama adı `popular`.

**Tech Stack:** Next.js 16.5 (App Router, next-intl), Tailwind 4 (`@theme`), NestJS 12, Prisma 7, Elasticsearch, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.1–6.4, 7, 8 "a" satırı)

## Global Constraints

- Tüm komutlar `PATH=/opt/homebrew/bin:$PATH` ile çalıştırılır.
- Göreli importlar `.js` uzantılıdır; web ve admin bundler çözümlemesi kullanır, orada uzantı yok. Nest'e enjekte edilen sınıflar `import type` ile alınmaz.
- Market'e göre sabit dallanma yasak. Dünya listesi ve kategori anahtarları yalnızca `worlds.config.ts`'ten okunur.
- Her yeni metin `packages/i18n/locales/{tr,bg,en}/web.json` dosyalarında ICU biçiminde olur. Locale düzenledikten sonra sırayla `pnpm --filter @argus/i18n generate` ve `pnpm --filter @argus/i18n build` çalıştırılır.
- Para gösterimi `formatMoney`, sayı gösterimi `Intl.NumberFormat` ile yapılır.
- Kontrast: normal metin ≥ 4.5:1; büyük metin ve arayüz öğesi ≥ 3:1.
- Hareket: `prefers-reduced-motion: reduce` açıkken baloncuk ve panel animasyonları durur.
- Mevcut `data-testid`'ler korunur: `header-search`, `home-search`, `home-latest`, `home-categories`, `hero-title`.
- Bitti tanımı:
  - `pnpm lint typecheck test build i18n:check` yeşil (39 görev);
  - `pnpm format:check` temiz;
  - `docs/ILERLEME.md` güncel;
  - ADR 0094 yazılmış ve `docs/adr/README.md` satırı eklenmiş.
- Dal adı `feat/giydirme-a`. Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Bozuk ya da eski çerez:** `argus_world` bilinmeyen bir değer taşıyorsa yönlendirme olmaz, seçim ekranı görünür. Döngüye girilmez. (Task 3 testi `worldFromCookie`.)
2. **Boş market:** ilanı olmayan bir dünyada (örneğin taze BG) panel sayısı "0" olur. Şerit boş kalır, düzen kırılmaz. (Task 6 testi `worldCounts` boş facet.)
3. **Arama yarışı ve kesinti:** hızlı yazarken eski yanıt yenisinin üstüne yazmaz. API hatasında panel kapanır, form yine gönderilir. (Task 5 testi `latestOnly`.)
4. **Bulgarca adlar:** uzun Kiril dünya adları paneli taşırmaz. BG slug'ları iki yönde çözülür: `worldFromSlug('igri','bg')`. (Task 3 testi.)
5. **Favori sayısı:** aynı ilan hızla favorilenip bırakılınca sayı negatife düşmez. Silinen ilan dizinden çıkar. (Task 4 testi `buildDocument` + tetikleyici.)

---

### Task 1: Palet ve belirteçler

**Files:**

- Modify: `packages/ui/src/styles.css` (`@theme`, `:root/[data-theme='light']`, `[data-theme='dark']`, `@media … [data-theme='system']`)
- Create: `packages/ui/src/contrast.ts`, `packages/ui/src/contrast.test.ts`

**Interfaces:**

- Produces:
  - Tailwind renkleri `band`, `band-foreground`, `bubble`, `price` (`bg-band`, `text-band-foreground`, `text-price`).
  - `contrastRatio(a: string, b: string): number` (hex, WCAG göreli parlaklık).
  - `readThemeTokens(css: string, theme: 'light' | 'dark'): Record<string, string>`.

- [ ] **Step 1: Write the failing test** `contrast.test.ts`
  - `contrastRatio('#ffffff', '#000000')` ≈ 21; `contrastRatio('#C2410C', '#ffffff') >= 4.5`.
  - `styles.css` okunur. Her tema için şu çiftler ≥ 4.5 olmalı:
    - `primary`/`primary-foreground`;
    - `foreground`/`background`;
    - `foreground`/`card`;
    - `band-foreground`/`band`;
    - `price`/`card`;
    - `muted-foreground`/`card`.
  - Bu çift ≥ 3 olmalı: `trust`/`card`.
- [ ] **Step 2: Run** `pnpm --filter @argus/ui test contrast`. Beklenen: FAIL (dosya yok).
- [ ] **Step 3: Implement `contrast.ts` and the new palette.**
  - Açık tema:

    | Belirteç          | Değer     |
    | ----------------- | --------- |
    | `band`            | `#F97316` |
    | `band-foreground` | `#1F2329` |
    | `bubble`          | `#3A3F47` |
    | `background`      | `#E4E6EA` |
    | `card`            | `#FFFFFF` |
    | `primary`         | `#C2410C` |
    | `foreground`      | `#1F2329` |
    | `price`           | `#B91C1C` |
    - `muted`, `border`, `input` gri tonlara çekilir; değer seçimi uygulayıcının.
    - `trust` mevcut değer.
    - `ring` `#EA580C`.

  - Koyu tema (`dark` ve `system` koyu bloğu aynı değerler):

    | Belirteç             | Değer     |
    | -------------------- | --------- |
    | `background`         | `#1E2126` |
    | `card`               | `#2A2E35` |
    | `bubble`             | `#0B0D10` |
    | `primary`            | `#FB923C` |
    | `primary-foreground` | `#1F2329` |
    | `foreground`         | `#ECEEF1` |
    | `price`              | `#FDBA74` |
    | `band`               | aynı      |

  - `--argus-band-gradient: linear-gradient(90deg,#F97316,#EA580C)` tanımlanır.
  - Dosya başındaki palet yorumu güncellenir.
- [ ] **Step 4: Run** `pnpm --filter @argus/ui test`. Beklenen: PASS. Bir çift kalırsa yalnızca o değeri düzelt.
- [ ] **Step 5: Commit** `feat(ui): orange and charcoal palette with contrast test`

### Task 2: Baloncuk katmanı (web + yönetim paneli)

**Files:**

- Create: `packages/ui/src/bubbles.tsx`, `packages/ui/src/bubbles.test.tsx`
- Modify:
  - `packages/ui/src/styles.css` (keyframes, `.argus-bubbles`);
  - `packages/ui/src/index.ts`;
  - `apps/web/src/app/[locale]/layout.tsx`;
  - `apps/admin/src/app/[locale]/layout.tsx`.

**Interfaces:**

- Produces:
  - `Bubbles(props: { count?: number }): JSX.Element`. Varsayılan 12.
  - `bubbleSpecs(count: number): readonly BubbleSpec[]`.
  - `BubbleSpec = { left: number /* % */; size: number /* px */; duration: number /* s */; delay: number /* s, negatif */; drift: number /* px */; opacity: number }`.

- [ ] **Step 1: Write the failing test** `bubbles.test.tsx`
  - `bubbleSpecs(12)` 12 öğe döner ve deterministiktir (iki çağrı eşit). Sınırlar:
    - `size` 120–420;
    - `duration` 20–45;
    - `delay` −45..0;
    - `left` 0–100.
  - Render edilen kök `aria-hidden="true"` taşır, 12 çocuğu vardır ve `className` `argus-bubbles` içerir.
- [ ] **Step 2: Run** `pnpm --filter @argus/ui test bubbles`. Beklenen: FAIL.
- [ ] **Step 3: Implement.**
  - `bubbleSpecs`: sabit tohumlu küçük bir PRNG (mulberry32, tohum 7). Sunucu ve istemci aynı çıktıyı üretir, hydration uyumsuzluğu olmaz.
  - Her baloncuk bir `span`. Satır içi CSS değişkenleri: `--b-left`, `--b-size`, `--b-dur`, `--b-delay`, `--b-drift`, `--b-op`.
  - `.argus-bubbles`: `position:fixed; inset:0; z-index:0; pointer-events:none; overflow:hidden`.
  - Her `span`:
    - `bottom:-var(--b-size)`;
    - `border-radius:50%`;
    - `background: var(--argus-bubble)`;
    - `opacity: var(--b-op)`;
    - `filter: blur(40px)`;
    - `will-change: transform`;
    - `animation: argus-rise var(--b-dur) linear var(--b-delay) infinite`.
  - `@keyframes argus-rise`: `translate3d(0,0,0)` → `translate3d(var(--b-drift), calc(-100vh - 2 * var(--b-size)), 0)`.
  - `@media (prefers-reduced-motion: reduce) { .argus-bubbles span { animation: none } }`.
  - Dünya tonu:
    - `html:has([data-world='games']) .argus-bubbles span` → koyu ton (`--argus-bubble` koyu değeri, opaklık 0.4).
    - `html:has(.world-panel[data-world]:hover)` → panelin `--world-tint` rengi; Task 7 kullanır.
  - Web layout:
    - `body`'den `bg-background` kaldırılır (kök `[data-theme]` zemini verir).
    - `<Bubbles />` body'nin ilk çocuğu olur.
    - Header, bantlar, `main` ve footer `relative z-10` bir sarmalayıcıya alınır.
  - Admin layout: aynı düzen. Body zemini `bg-muted` yerine kök zemin.
- [ ] **Step 4: Run**
  - `pnpm --filter @argus/ui test`, `pnpm --filter @argus/web build`, `pnpm --filter @argus/admin build`. Beklenen: PASS.
  - localhost:3000 ve :3001'de baloncuklar ilanların arkasında görünmeli.
- [ ] **Step 5: Commit** `feat(ui): floating bubble background for web and admin`

### Task 3: Dünya yapılandırması ve yolu

**Files:**

- Create: `packages/config/src/worlds.config.ts`, `packages/config/src/worlds.config.test.ts`
- Modify:
  - `packages/config/src/index.ts`;
  - `packages/config/src/paths.config.ts`: `world: { tr: '/kesfet/[world]', bg: '/razgledai/[world]', en: '/explore/[world]' }`;
  - `packages/config/src/paths.config.test.ts`.

**Interfaces:**

- Produces:
  - `WORLD_IDS = ['classifieds','secondhand','stores','games'] as const`;
  - `type WorldId`;
  - `interface WorldConfig { id: WorldId; rootKeys: readonly string[]; storesOnly: boolean; template: 'table'|'grid'|'store'|'game'; theme: 'light'|'dark'; stripRoot: string | null; slugs: Record<Locale,string>; tint: string }`;
  - `WORLDS: readonly WorldConfig[]`;
  - `worldById(id: string): WorldConfig | null`;
  - `worldFromSlug(slug: string, locale: Locale): WorldConfig | null`;
  - `worldOfCategoryKey(key: string): WorldId | null` (kök anahtarın önekine bakar; `stores` hiçbir zaman dönmez);
  - `worldFromCookie(value: string | undefined): WorldConfig | null`;
  - `WORLD_COOKIE = 'argus_world'`;
  - `worldCookie(id: WorldId): string` (`Path=/; Max-Age=31536000; SameSite=Lax`).

- [ ] **Step 1: Write the failing test** `worlds.config.test.ts`
  - `classifieds` dünyası: `rootKeys` = `['vehicles','realEstate','parts','machinery','services','lessons','jobs','animals']`, slug'lar `{tr:'vasita-emlak',bg:'avtomobili-imoti',en:'vehicles-property'}`, `template:'table'`, `stripRoot:'vehicles'`.
  - `secondhand` dünyası: `['secondHand','fashion']`, `{tr:'ikinci-el',bg:'vtora-raka',en:'second-hand'}`, `'grid'`, `stripRoot:'secondHand'`.
  - `stores` dünyası: `rootKeys:[]`, `storesOnly:true`, `{tr:'magazalar',bg:'magazini',en:'stores'}`, `'store'`, `stripRoot:null`.
  - `games` dünyası: `['digital']`, `{tr:'oyun',bg:'igri',en:'games'}`, `'game'`, `theme:'dark'`, `stripRoot:'digital'`.
  - Çözümleme testleri:
    - `worldFromSlug('igri','bg')?.id === 'games'`; `worldFromSlug('igri','tr') === null`;
    - `worldOfCategoryKey('vehicles.cars') === 'classifieds'`; `worldOfCategoryKey('digital.epin') === 'games'`; `worldOfCategoryKey('fashion.women') === 'secondhand'`; `worldOfCategoryKey('nope') === null`;
    - `worldFromCookie('games')?.id === 'games'`; `worldFromCookie('x') === null`; `worldFromCookie(undefined) === null`.
  - Tüm kök anahtarlar katalog tohumundaki kök anahtarlarla birebir örtüşür. Hiçbir anahtar iki dünyada birden olmaz.
- [ ] **Step 2: Run** `pnpm --filter @argus/config test worlds`. Beklenen: FAIL.
- [ ] **Step 3: Implement** `worlds.config.ts` (değerler testteki gibi).
  - `tint` değerleri:
    - classifieds `#F97316`;
    - secondhand `#10B981`;
    - stores `#3B82F6`;
    - games `#8B5CF6`.
  - Paths test: `world` sayfası üç dilde var ve BG yolu transliterasyon kuralına uyuyor (mevcut test kalıbı).
- [ ] **Step 4: Run** `pnpm --filter @argus/config test`. Beklenen: PASS.
- [ ] **Step 5: Commit** `feat(config): world catalog mapping and localized world path`

### Task 4: Popüler sıralaması (API)

**Files:**

- Create: `apps/api/prisma/migrations/20270312090000_restyle_popular/migration.sql`
- Modify:
  - `apps/api/src/search/search-document.ts` (+ spec): `ListingDocument.favoriteCount: number`, `DocumentSource.favoriteCount: number`;
  - `apps/api/src/search/search-source.ts` (+ spec): `_count: { select: { favorites: true } }`;
  - `apps/api/src/search/search-index.ts`: mapping `favoriteCount: { type: 'integer' }`, `INDEX_MAPPING_VERSION = 4`;
  - `apps/api/src/search/search.schemas.ts` (+ spec): `SEARCH_SORTS` içine `'popular'`;
  - `apps/api/src/search/search-query.ts` (+ spec): `case 'popular'`.

**Interfaces:**

- Produces: `GET /v1/search?sort=popular`. Sıra: `favoriteCount desc`, sonra `publishedAt desc`, sonra mevcut `tie`.

- [ ] **Step 1: Write the failing tests**
  - `search-document.spec`: `buildDocument({...source, favoriteCount: 3}).favoriteCount === 3`. Negatif kaynakta `0`.
  - `search-query.spec`: `sort: 'popular'` → `sort[0]` = `{ favoriteCount: 'desc' }`, `sort[1]` = `{ publishedAt: 'desc' }`.
  - `search.schemas.spec`: `sort=popular` kabul edilir.
- [ ] **Step 2: Run** `pnpm --filter @argus/api test search`. Beklenen: FAIL.
- [ ] **Step 3: Implement**
  - Migration: `search_outbox_favorite()` fonksiyonu, `AFTER INSERT OR DELETE ON "Favorite"`. `COALESCE(NEW."listingId", OLD."listingId")` için `'LISTING'` outbox kaydı ekler. Mevcut `search_outbox_store` kalıbı izlenir.
  - `buildDocument`: `Math.max(0, source.favoriteCount)`.
  - Mapping sürümü 4. Mevcut `prepare()` sürüm farkında yeniden dizinlemeyi zaten tetikliyor mu, kontrol et; tetiklemiyorsa ADR'ye "deploy sonrası `search-reindex`" notu düş.
- [ ] **Step 4: Run** `pnpm --filter @argus/api test`, ardından `pnpm --filter @argus/api test:int search` (yerel yığın açık). Beklenen: PASS.
- [ ] **Step 5: Commit** `feat(api): popular sort by favorite count`

### Task 5: Kabuk — header, footer ve öneri panelli arama

**Files:**

- Create:
  - `apps/web/src/lib/suggest.ts` + `suggest.test.ts`;
  - `apps/web/src/app/api/suggest/route.ts`;
  - `apps/web/src/components/search-box.tsx` (istemci).
- Modify:
  - `apps/web/src/components/site-header.tsx`, `site-footer.tsx`;
  - `packages/ui/src/feedback.tsx` (`LogoMark` turuncu zemin `var(--argus-band)`, koyu çizgi);
  - `packages/i18n/locales/{tr,bg,en}/web.json` (`web.nav.suggest.*`, `web.nav.shortcut`).

**Interfaces:**

- Consumes: `/v1/search/suggest?q=` → `{ categories: {id,name,slug,path?}[], queries: string[] }`.
- Produces:
  - `suggestGroups(data, q): SuggestGroup[]`. `SuggestGroup = { kind: 'query'|'category'; items: { label: string; href: string; hint?: string }[] }`. Boş grup çıkmaz; sorgu kalın parçası için `highlight(label, q): {text,match}[]`.
  - `latestOnly<T>(): (seq: number, value: T) => T | undefined`: yalnızca en son isteğin yanıtını geçirir.
  - `SearchBox({ action, placeholder, label })`: içinde `<form data-testid="header-search">` ve searchbox/button rolleri.

- [ ] **Step 1: Write the failing tests** `suggest.test.ts`
  - İki kategori ve üç sorgu verilir → iki grup, sıra `query`, `category`. `href`'ler `/arama?q=` ve kategori yoludur.
  - Boş veri → `[]`.
  - `highlight('Mercedes Benz','merc')` → `[{text:'Merc',match:true},{text:'edes Benz',match:false}]`. Türkçe katlama: `highlight('İstanbul','ist')` eşleşir.
  - `latestOnly`: seq 1 ve 2 açılır, önce 2 sonra 1 döner → 1 `undefined` döner.
- [ ] **Step 2: Run** `pnpm --filter @argus/web test suggest`. Beklenen: FAIL.
- [ ] **Step 3: Implement**
  - `route.ts` GET: `q` 1–100 karakter, değilse 400. `sameOrigin` kontrolü yapılır. API'ye `/v1/search/suggest` iletilir (market ve locale başlıkları mevcut yardımcılarla). `Cache-Control: private, max-age=30`.
  - `SearchBox`:
    - Form JS olmadan da gönderilir.
    - 150 ms bekleme ile öneri çeker.
    - Panel `role="listbox"`; input `role="combobox"`, `aria-expanded`, `aria-activedescendant`.
    - ↑↓ seçer, Enter seçili öneriye gider, Esc kapatır.
    - ⌘K / Ctrl+K input'a odaklanır.
    - Hata olursa panel kapanır.
  - Header:
    - `bg-band` gradyanı, yazı `text-band-foreground`.
    - Logo `href={{ pathname: '/', query: { sec: '1' } }}` olur; logo metni `common.appName` kalır.
    - Ortada `SearchBox`. Sağda mevcut öğeler; "İlan ver" `bg-card text-foreground` zıt düğme olur.
  - Footer: `bg-band` zemin, mevcut içerik, `text-band-foreground`.
  - Yeni anahtarlar üç dilde (ör. `suggest.queries` "Arama önerileri", `suggest.categories` "Kategoriler", `shortcut` "⌘K").
  - i18n generate ve build çalıştırılır.
- [ ] **Step 4: Run** `pnpm --filter @argus/web test` ve `pnpm i18n:check`. Beklenen: PASS. Sonra localhost'ta "merc" yazıp öneri paneline bak.
- [ ] **Step 5: Commit** `feat(web): orange shell header, footer and suggesting search box`

### Task 6: Dünya sayfası, menü şeridi ve tercih çerezi

**Files:**

- Create:
  - `apps/web/src/app/[locale]/explore/[world]/page.tsx`;
  - `apps/web/src/components/world/world-strip.tsx`;
  - `apps/web/src/components/world/remember-world.tsx` (istemci);
  - `apps/web/src/lib/worlds.ts` + `worlds.test.ts`.
- Modify:
  - `apps/web/src/lib/sitemap.ts` (+ test): dünya adresleri her dilde, `hreflang` alternatifleri ile;
  - locale `web.json`: `web.worlds.{classifieds,secondhand,stores,games}.{name,tagline}`, `web.worlds.strip`, `web.worlds.empty`.

**Interfaces:**

- Consumes: Task 3 `WORLDS`, `worldFromSlug`, `worldCookie`; arama `facets.categories` ve `store=true`.
- Produces:
  - `worldCounts(facets: {key?: string; id: string; count: number}[], tree: CategoryNode[]): Record<WorldId, number>`. Kök kategori `key` ile dünyaya toplanır; eksikler 0.
  - `worldRoots(world: WorldConfig, tree: CategoryNode[]): CategoryNode[]`. Yalnızca o markette görünen kökler.
  - `WorldStrip({ world, tree })`: kökler ve ilk seviye çocuklar.
  - `RememberWorld({ id })`: ilk çizimde `document.cookie = worldCookie(id)`.

- [ ] **Step 1: Write the failing tests** `worlds.test.ts`
  - Facet `[{vehicles:5},{realEstate:2},{fashion:4},{digital:7}]` → `{classifieds:7, secondhand:4, stores:0, games:7}`.
  - Boş facet → hepsi 0.
  - `worldRoots(classifieds, tree)` sırası config'teki `rootKeys` sırasıdır. Ağaçta olmayan anahtar atlanır.
- [ ] **Step 2: Run** `pnpm --filter @argus/web test worlds`. Beklenen: FAIL.
- [ ] **Step 3: Implement**
  - Sayfa: `worldFromSlug(params.world, locale) ?? notFound()`.
  - İçerik sırası:
    - `WorldStrip`;
    - dünya başlığı (ad + slogan);
    - kök kategori karoları ve sayıları;
    - her kök için en yeni 8 ilanın `CardGrid`'i. `storesOnly` dünyada tek ızgara: `store=true&sort=newest`.
    - Boşsa `web.worlds.empty`.
  - `games` dünyası: içerik `<div data-theme="dark" data-world="games">` içinde (baloncuk tonu Task 2 CSS'inden). Diğer dünyalarda `data-world={id}`.
  - `RememberWorld` sayfanın sonunda.
  - `generateMetadata`: başlık dünya adı, `alternates.languages` üç dil ve `x-default`.
- [ ] **Step 4: Run** `pnpm --filter @argus/web test` ve build. Sonra elle aç: `http://tr.localhost:3000/tr/kesfet/oyun` (koyu) ve `http://bg.localhost:3000/bg/razgledai/vtora-raka`.
- [ ] **Step 5: Commit** `feat(web): world pages with menu strip and remembered choice`

### Task 7: Ana sayfa — dünya seçimi, kategoriler, popüler, vitrin

**Files:**

- Modify: `apps/web/src/app/[locale]/page.tsx`; locale `web.json` (`web.home.choose.*`, `web.home.popularTitle`, `web.home.popularAll`).
- Create:
  - `apps/web/src/components/world/world-chooser.tsx`;
  - `apps/web/e2e/home-worlds.spec.ts`.

**Interfaces:**

- Consumes:
  - Task 3 `WORLDS`, `worldFromCookie`;
  - Task 6 `worldCounts`;
  - Task 4 `sort=popular`;
  - mevcut `/v1/search/showcase`, `CardGrid`, `ListingCard`, `RecentlyViewed`.
- Produces: `WorldChooser({ worlds: { config, name, tagline, count, covers: string[] }[] })`, kök `data-testid="world-chooser"`, paneller `world-panel-${id}`.

- [ ] **Step 1: Write the failing e2e** `home-worlds.spec.ts`
  - Çerezsiz `/tr` → `world-chooser` görünür, 4 panel var, sayı metinleri var.
  - `world-panel-games` tıklanır → URL `/tr/kesfet/oyun`, `[data-world="games"]` görünür.
  - `/tr`'ye geri dönülür → URL `/tr/kesfet/oyun` olur (çerez yönlendirmesi).
  - Logo tıklanır → `/tr?sec=1`, `world-chooser` görünür.
  - Çerez `argus_world=bozuk` → `/tr` seçim ekranında kalır.
  - `home-search` ile arama hâlâ çalışır: mevcut `listing-page.spec` geçer.
- [ ] **Step 2: Run** `pnpm --filter @argus/web exec playwright test home-worlds` (yerel yığın). Beklenen: FAIL.
- [ ] **Step 3: Implement**
  - `page.tsx`:
    - `searchParams.sec` yoksa ve `worldFromCookie(cookie)` doluysa `redirect(getPathname({ href: { pathname: '/explore/[world]', params: { world: slug } }, locale }))`.
    - Paralel yüklemeler:
      - ağaç;
      - `/v1/search?size=1` facets;
      - `/v1/search?store=true&size=1` total;
      - her dünyanın `stripRoot` kategorisinden `sort=newest&size=6` kapakları (stores için `store=true`);
      - `sort=popular&size=12`;
      - showcase;
      - `sort=newest&size=8`;
      - reklamlar.
  - Sıra:
    - kısa başlık + `home-search` formu (mevcut `hero-title`, `home-search`);
    - `WorldChooser`;
    - kategoriler (`home-categories`, ikon + sayı);
    - popüler (yatay kaydırma);
    - vitrin;
    - son eklenenler (`home-latest`);
    - son gezilenler;
    - mevcut "nasıl çalışır" adımları en altta.
  - `WorldChooser`:
    - Masaüstünde `flex` satır. Panel `flex-grow:1`; `:hover` ve `:focus-within` ile `flex-grow:2.2`, geçiş 400 ms.
    - Panel zemini `--world-tint` gradyanı; içinde ad, slogan ve `Intl.NumberFormat` sayı.
    - Kapaklar CSS `@keyframes` ile yatay kayan şerit; yalnızca genişleyen panelde görünür.
    - Mobilde `grid-cols-2`, animasyon yok.
    - Panel `Link`'tir. Tıklama `RememberWorld`'e gerek bırakmaz: dünya sayfası çerezi zaten yazar.
    - Uzun BG adları `text-balance` + `hyphens-auto` ile sarılır.
- [ ] **Step 4: Run**
  - e2e: `home-worlds` ve `listing-page` geçmeli.
  - `pnpm --filter @argus/web test`.
  - Ekran kontrolü: TR ve BG, açık ve koyu tema, dar ekran.
- [ ] **Step 5: Commit** `feat(web): world chooser home with popular and showcase sections`

### Task 8: Belgeler, kapılar ve PR

**Files:**

- Create: `docs/adr/0094-arayuz-giydirme-kabuk-ve-dunyalar.md`
- Modify: `docs/adr/README.md`, `docs/ILERLEME.md` (giydirme bölümü: a tamam, b–e açık; teknik borç; E bölümüne sosyal medya ve PvP kategorileri için hukuk maddesi)
- Add: spec ve bu plan dosyası

- [ ] **Step 1:** ADR'yi yaz: bağlam, karar (tek kabuk, dünya yapılandırması, çerez yönlendirmesi, `popular`, baloncuk), sonuçlar, alternatifler (B seçeneği, maket).
- [ ] **Step 2: Run** `pnpm lint typecheck test build i18n:check` ve `pnpm format:check`. Beklenen: 39/39 yeşil, biçim temiz.
- [ ] **Step 3: Run** `docker compose --env-file infra/k6/bench.env up --build -d --wait`. Sonra arama dizinini yeniden kur: `exec -T api node dist/cli.js search-reindex` (TR ve BG). Sahibine localhost gösterimi yap.
- [ ] **Step 4: Commit and PR**
  - Commit: `docs: restyle part a adr and progress`.
  - `git push -u origin feat/giydirme-a`, `gh pr create`.
  - CI arka planda izlenir (`gh pr checks N | grep -c pending`). Code scanning uyarıları kontrol edilir.
  - Squash-merge, `main`'e dön.

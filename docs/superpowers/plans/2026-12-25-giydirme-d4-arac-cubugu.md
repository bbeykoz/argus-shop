# Giydirme d4 — Mağazalar araç çubuğu ve bölüm kategorileri Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mağazalar dünyasının üstünde trendyol düzeninde araç çubuğu bulunur: 11 bölüm, gruplu seçenekler, "Fiyatı Düşenler" ve "Çok Satanlar". Her seçenek gerçek bir katalog kategorisidir ve yalnızca mağaza ürünü gösterir.

**Architecture:**

- Bölüm, kategori değildir: `departments.config.ts` var olan kategorileri bölümlere ve gruplara dizer. Aynı kategori iki bölümde olabilir (saat hem Kadın'da hem Saat & Aksesuar'da). Ağaç çözümü `resolveDepartments` ile API ve web'de ortaktır; markette kapalı kategori düşer.
- Arama `department` parametresi alır: bölümün bütün kategorilerini süzer, kategori sayımı bölümün seçenekleriyle döner.
- Web'de çubuk ve panel ağaçtan sunucuda kurulur; paneldeki "yeni gelenler" fotoğrafları ilk açılışta istemciden istenir.

**Tech Stack:** NestJS, Prisma, Elasticsearch, Next.js App Router, next-intl, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.7) ve proje sahibinin onayladığı d4 taslağı (25.12.2026).

## Global Constraints

- Çubuk: "Kategoriler | Kadın, Erkek, Anne & Çocuk, Ev & Mobilya, Süpermarket, Kozmetik, Ayakkabı & Çanta, Elektronik, Saat & Aksesuar, Spor & Outdoor, Kitap & Hobi | Fiyatı Düşenler, Çok Satanlar".
- Her grupta 5 seçenek görünür; "Daha Fazla Gör" yerinde açar. Telefonda "Kategoriler" tam ekran açılır.
- Bütün çubuk bağlantıları `store=1` taşır. Çubuk kategori ve arama sonuçlarında da durur.
- `cosmetics` ve `supermarket` kökleri ile iç giyim kategorilerine yalnızca etkin mağaza ilan verir; İkinci El menüsünde yoktur. Market bazında yönetim panelinden kapatılır.
- Katalogda olmayanlar: dijital kod ve e-pin (kendi dünyası), sporcu besini ve takviye, bebek maması, cinsel sağlık, alkol, tütün, ilaç.
- İlanı olabilecek var olan yaprak kategoriye alt kategori eklenmez; yalnızca kardeş ve yeni grup eklenir.
- Yeni metin tr/bg/en. `if (market === …)` yok.

## Review Focus

1. **Mağazasız satıcı:** adresi elle yazarak ya da doğrudan API ile Kozmetik'e ilan veremez; mağazası biten satıcı yayından kalkmış ilanını yeniden açamaz.
2. **Kapalı kategori:** yönetim panelinden kapatılan Süpermarket çubuktan, panelden, ilan formundan ve bölüm aramasından düşer; bozuk bölüm adı 500 değil, süzgeçsiz sayfa verir.
3. **Var olan veritabanı:** tohum ikinci kez çalışınca eski ilanlar, adresler ve yönetici adları değişmez.
4. **Yavaş ağ, hızlı fare:** bölümler arasında hızlı gezinince fotoğraflar yanlış bölümde görünmez.
5. **Klavye ve telefon:** panel Kategoriler düğmesiyle açılır, Esc kapatır ve odağı geri verir; telefonda arka plan kaymaz.

---

### Task 1: Katalog ve yalnızca mağaza kategorileri

**Files:** `apps/api/src/catalog/seed/{catalog.data,catalog.store-data}.ts`, `catalog.data.spec.ts`; `packages/config/src/{worlds.config,listing-card-fields.config}.ts`; `apps/api/src/listings/listings.service.ts`; `packages/i18n/locales/*/listing.json`; `apps/web/src/app/[locale]/post-listing/**`, `apps/web/src/lib/category-search.ts`, `apps/web/src/components/world/mega-menu.tsx`, `glyph.tsx`; `apps/mobile/src/{lib/catalog.ts,components/sell/category-picker.tsx}`.

**Interfaces — Produces:** `STORE_ONLY_CATEGORIES: readonly string[]`, `isStoreOnlyCategoryKey(key: string): boolean`; `WORLDS.stores.rootKeys = ['cosmetics', 'supermarket']`; `withoutStoreOnly<T>(tree: readonly T[]): T[]`; hata `listing.errors.categoryStoreOnly` (409).

- [ ] Test (RED): bütün anahtarlar tekil, üç dil dolu; eski yapraklar hâlâ yaprak (`secondHand.hobby.books`, `secondHand.home.furniture`, …); yeni kökler var.
- [ ] Test (RED, int): mağazasız satıcı Kozmetik taslağı açamaz, taslağın kategorisini Kozmetik yapamaz; mağazası olan yayınlar; mağazası biten satıcı yenileyemez ve yeniden etkinleştiremez.
- [ ] Test (RED, unit): `withoutStoreOnly` kökü ve iç giyimi düşürür, boş kalan grubu kaldırır.
- [ ] Uygula; ilan sihirbazı ve mobil seçici mağazasız satıcıya bu kategorileri göstermez.
- [ ] Commit `feat: catalog for the store world, with store-only categories`.

### Task 2: Bölümler ve bölüm araması

**Files:** `packages/config/src/departments.config.ts` (+ test); `apps/api/src/catalog/catalog.service.ts`, `apps/api/src/search/{search.schemas,search-query,search.service}.ts`; `apps/api/src/saved-searches/saved-searches.schemas.ts`; `apps/web/src/lib/search-url.ts`, `filter-panel.tsx`.

**Interfaces — Produces:**

```ts
type DepartmentId = 'women' | 'men' | 'kids' | 'home' | 'supermarket' | 'cosmetics'
  | 'shoesBags' | 'electronics' | 'accessories' | 'sports' | 'books';
interface CategoryLike<T> { readonly key: string; readonly children: readonly T[] }
interface ResolvedGroup<T> { readonly id: string; readonly category: T | null; readonly options: readonly T[] }
interface ResolvedDepartment<T> { readonly id: DepartmentId; readonly icon: string; readonly groups: readonly ResolvedGroup<T>[] }
resolveDepartments<T extends CategoryLike<T>>(tree: readonly T[]): ResolvedDepartment<T>[]
```

API `GET /v1/search?store=true&department=women`; web durumu `SearchState.department`, adreste `dept=women`.

- [ ] Test (RED): her bölümün her anahtarı katalog tohumunda var; kapalı kategori düşer, boş grup ve bölüm çıkmaz; seçenek verilmeyen grup kategorinin alt kategorilerini alır.
- [ ] Test (RED, int): `department=women` yalnızca bölümün mağaza ürünlerini getirir, `facets.categories` bölümün seçenekleridir; `store=true` olmadan 400; bölüm kapalıysa sonuç boş.
- [ ] Test (RED, web unit): `dept` yalnızca `store=1` ile ve bilinen bölümle okunur; kayıtlı aramada kalır.
- [ ] Commit `feat: departments for store products`.

### Task 3: Araç çubuğu, panel ve telefon menüsü

**Files:** `apps/web/src/components/store/{store-toolbar,department-menu,department-panel}.tsx`, `apps/web/src/lib/departments.ts` (+ test), `apps/web/src/app/api/departments/[id]/route.ts`; `explore/[world]/page.tsx`, `search/page.tsx`, `[...path]/page.tsx`, `stores-world.tsx`; `packages/i18n/locales/*/web.json`; `e2e/store-toolbar.spec.ts`.

- [ ] Test (RED, unit): `departmentMenu(tree, …)` her seçeneğe kökten adres ve `store=1` verir; `storeBreadcrumb` "İkinci El" kökünü "Mağazalar" ile değiştirir.
- [ ] Test (RED, E2E): çubukta 11 bölüm; üzerine gelince panel; sol listeden bölüm değişir; "Daha Fazla Gör" yerinde açar; seçenek `store=1` kategori sayfasına gider ve çubuk orada da durur; Esc odağı döndürür; 390 px'de tam ekran.
- [ ] Uygula; panelde bölümün en yeni mağaza ürünleri fotoğraflarıyla (şaşırtma). Bölüm karoları Mağazalar sayfasında kategori çiplerinin yerini alır.
- [ ] Ekran kontrolü 1440, 1100, 390 px; uzay grisi ve gece; TR ve BG.
- [ ] Commit `feat(web): department toolbar for the store world`.

### Task 4: Belgeler ve doğrulama

- [ ] ADR-0102, `docs/ILERLEME.md` (d4 bölümü; hukuk listesine kozmetik ve gıda satışı bildirim yükümlülükleri).
- [ ] Bütün denetimler, entegrasyon testleri, ilgili E2E; imajlar ve tohum yerelde; son inceleme.

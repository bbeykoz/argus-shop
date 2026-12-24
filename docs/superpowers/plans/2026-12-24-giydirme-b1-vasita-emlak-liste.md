# Giydirme b1 — Vasıta ve emlak listesi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vasıta ve emlak dünyasının kategori ve arama sayfaları sahibinden düzeninde: varsayılan tablo görünümü (kategoriye göre sütunlar), satırda canlı fotoğraf önizlemesi, sık vitrin ızgarası ve en fazla üç ilanı yan yana karşılaştırma.

**Architecture:**

- Sütunlar `@argus/config` `listing-columns.config.ts`'ten okunur (kök kategori anahtarı → alan anahtarları, birim, "daha iyi" yönü).
- API, kategorisi tablo dünyasında olan aramada yanıta `columns` ve her karta `summary` (alan değerleri, seçimlerde etiket) ve `photos` (en fazla 5 küçük görsel) ekler.
- Web'de görünüm `table` eklenir. Tablo dünyasının kategorilerinde varsayılan budur.
- Karşılaştırma tamamen istemcide: seçilen kartın özeti `localStorage`'da, alttaki tepsi ve `<dialog>` tablosu.

**Tech Stack:** NestJS + Elasticsearch (arama belgesi), Next.js App Router (sunucu bileşenleri + küçük istemci adaları), vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.5)

## Global Constraints

- Market'e özgü dallanma yok; sütunlar yapılandırmadan.
- Yeni metin = tr/bg/en anahtarı; `pnpm i18n:check` yeşil.
- Para yalnızca `formatMoney`, sayı `formatNumber`, tarih `formatDate`.
- Mevcut `data-testid`'ler korunur (`search-total`, `view-*`, `listing-card`, `search-results`, `search-categories`, `category-title`).
- Uzay grisi palet belirteçleri; sabit hex yok.
- "Hareketi azalt" tercihinde önizleme animasyonsuz.

## Review Focus

1. **Eksik alan:** sütun değeri olmayan ilan (eski ilan, TEXT marka) tabloda "–" gösterir, satır kaymaz.
2. **Karışık arama:** kategorisiz aramada (`/arama?q=`) farklı köklerden ilanlar gelir; sütunlar yalnızca kategori tablo dünyasındaysa gelir, değilse görünüm galeriye düşer.
3. **Karşılaştırma sınırı ve bayat veri:** dördüncü ilan eklenemez (düğme kapalı, açıklama); `localStorage` bozuk JSON ise tepsi boş başlar; satılmış ilan tıklanınca sayfası açılır.
4. **Önizleme ve dokunmatik ekran:** dokunmatikte üzerine gelme yok; satır tıklaması ilana gider, önizleme açılmaz.
5. **Fotoğraf sayısı:** `photos` boş veya tek fotoğraflı ilanda önizleme kapakla çalışır, bölme göstergesi yok.

---

### Task 1: Sütun yapılandırması

**Files:** Create `packages/config/src/listing-columns.config.ts` + test; export from `index.ts`.

**Interfaces — Produces:**

- `ListingColumn { key: string; unit?: 'km' | 'm2' | 'cc' | 'hours'; better?: 'lower' | 'higher' }`
- `LISTING_COLUMNS: Readonly<Record<string, readonly ListingColumn[]>>` (kök anahtar → sütunlar):
  - `vehicles`: brand, model, year (higher), km (km, lower), color
  - `realEstate`: area (m2, higher), rooms, buildingAge (lower)
  - `parts`: brand, condition
  - `machinery`: brand, year (higher), hours (hours, lower)
- `columnsForCategoryKey(key: string): readonly ListingColumn[]` — kök anahtar (`key.split('.')[0]`) yoksa `[]`.

- [ ] Test: `columnsForCategoryKey('vehicles.cars')` → vehicles sütunları; `('secondHand.phones')` → `[]`; her sütun anahtarı katalog tohumunda var (sabit liste testi).
- [ ] Uygula, `pnpm --filter @argus/config test` yeşil.

### Task 2: API — `columns`, `summary`, `photos`

**Files:** `apps/api/src/search/{search-document,search-source,search-index,search-query,search.service,search.schemas}.ts` + spec'ler, `test/memory-db.ts` gerekirse.

**Interfaces — Produces (search response):**

- `columns?: { key: string; name: string; unit: string | null; better: 'lower' | 'higher' | null }[]` — yalnızca istekte kategori varsa ve `columnsForCategoryKey` boş değilse.
- Kart: `summary?: Record<string, string | number>`; `photos?: string[]` (320 px varyant URL'leri, en fazla 5).
- Belge: `photoKeys: string[]` (en fazla 5, sıra korunur), eşleme `{ type: 'keyword', index: false }`, `INDEX_MAPPING_VERSION = 5`. `CARD_SOURCE`'a `attrs`, `photoKeys` eklenir.

- [ ] `buildDocument`: `photoKeys` ilk 5 fotoğraf. Spec: 7 fotoğraflı kaynak → 5 anahtar.
- [ ] `cards()`: `summary` = sütun anahtarları için `attrs[n_/k_]`; SELECT değerleri `facetSchema(...).labels` ile etikete çevrilir (kategori başına bir kez). Spec: brand `renault` → `Renault`, km sayı kalır, eksik alan yok.
- [ ] `columns`: sütun adları kategori şemasından (`facetSchema` veya `effectiveSchema` çevirisi). Spec: kategorisiz aramada `columns` yok.
- [ ] Int test (`search.int-spec.ts`): Otomobil kategorisinde aramada `columns[0].key === 'brand'` ve kartta `summary.km`.

### Task 3: Web — tablo görünümü

**Files:** `apps/web/src/lib/search-url.ts` (+test), `apps/web/src/lib/listing-api.ts`, `apps/web/src/components/search/{search-results,listing-table}.tsx`, `apps/web/src/components/listing/row-preview.tsx` (istemci), kategori ve arama sayfaları, locale `web.search.views.table`, `web.search.table.*`.

**Interfaces — Produces:** `VIEWS = ['gallery','list','table']`; `defaultView(columns: readonly unknown[] | undefined): View` → sütun varsa `table`, yoksa `gallery`.

- [ ] Test: `decodeSearch({view:'table'})` → `table`; `encodeSearch` açıkça seçilen her görünümü yazar; `defaultView([])` → gallery.
- [ ] `ListingTable`: başlık satırı (foto, başlık, sütunlar, fiyat, tarih, yer), satır `data-testid="listing-row"`, eksik değer "–". Sayılar `formatNumber` + birim anahtarı (`web.search.units.*`). Dar ekranda (`< md`) sıkı satır kartı (foto solda, iki satır bilgi).
- [ ] `RowPreview` (istemci): `pointer: fine` iken satır üzerine gelince sağda sabit 360 px önizleme kutusu; fotoğraf, fare yatay konumuna göre `photos[i]`; alt çizgide bölme göstergesi. Dokunmatikte hiç bağlanmaz.
- [ ] Görünüm seçici `view-table` ekler; tablo dünyası kategorilerinde varsayılan tablo.

### Task 4: Sık vitrin ızgarası

**Files:** `apps/web/src/components/search/dense-grid.tsx`, `search-results.tsx`.

- [ ] Tablo dünyasında `view=gallery` sık ızgara: kare foto, tek satır başlık; üzerine gelince alttan fiyat ve yer kayarak çıkar (`motion-reduce` durağan). `data-testid="listing-card"` korunur.

### Task 5: Karşılaştır

**Files:** `apps/web/src/lib/compare.ts` (+test, saf), `apps/web/src/components/compare/{compare-toggle,compare-tray}.tsx` (istemci), layout'a tepsi, locale `web.compare.*`.

**Interfaces — Produces:**

- `CompareItem { id, slug, title, price: MoneyView|null, cover, place, summary, market }`
- `readCompare(raw: string | null): CompareItem[]` (bozuk → `[]`, en fazla 3), `toggleCompare(items, item): CompareItem[]` (üçte doluysa değişmez), `bestCells(items, columns): Record<string, string>` (sütun anahtarı → en iyi ilanın id'si; `better` yoksa yok; fiyat her zaman lower).
- [ ] Test: bozuk JSON → `[]`; dördüncü eklenmez; aynı id ikinci kez → çıkarılır; `bestCells` km lower, year higher, eşitlikte işaret yok.
- [ ] Tabloda ve kartta "Karşılaştır" onay kutusu (`data-testid="compare-toggle"`). Tepsi altta sabit (`compare-tray`), "Karşılaştır (2)" düğmesi `<dialog>` açar: satırlar sütunlar, en iyi hücre yeşil rozet.
- [ ] Market değişince (diğer marketin ilanı) tepsi o marketin kayıtlarını gösterir (anahtar `argus_compare_<market>`).

### Task 6: E2E, belgeler, kapılar, PR

- [ ] E2E `classifieds-list.spec.ts`: Otomobil kategorisi varsayılan tablo, satırda km sütunu, `view-gallery` sık ızgara, iki ilan karşılaştırmaya eklenir, dialog'da iki sütun, dördüncü eklenemez.
- [ ] ADR-0095, ILERLEME (b1 tamam), kapılar, compose yeniden kurulum + reindex (eşleme 5), localhost gösterimi, PR, CI, merge.

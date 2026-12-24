# Giydirme b2 — Vasıta ve emlak detayı Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vasıta ve emlak ilan sayfası sahibinden düzeninde: üç sütun, iki sütunlu ilan bilgileri, sekmeler, donanım ızgarası, kaydırınca sabit özet çubuğu, fiyat geçmişi grafiği ve etkileşimli boya/değişen şeması (ilan verirken işaretleme, listede "Değişensiz" ve "Boyasız" çipleri).

**Architecture:**

- Boya/değişen parçaları: otomobil kategorisine 13 `SELECT` alanı (`bodyHood` …), seçenekleri `original`, `localPaint`, `painted`, `replaced`. Hangi alanların parça olduğu ve SVG'deki yerleri `@argus/config` `body-parts.config.ts`'te (veritabanında grup sütunu yok).
- Donanım: otomobil kategorisine `MULTISELECT` `equipment` alanı. İlan sayfasında tüm seçenekler tikli/soluk ızgara; API, `MULTISELECT` alanında bütün seçenekleri etiketleriyle döndürür.
- Fiyat geçmişi: ilan görünümüne `priceHistory` (`ListingPriceChange` kayıtlarından).
- Arama belgesine türetilmiş `bodyKnown`, `bodyReplaced`, `bodyPainted`; parametreler `noReplaced`, `noPaint`; eşleme 6.
- Web: sütunu olan kategorinin ilanında yeni üç sütunlu düzen (b1'deki "tablo dünyası" kuralı); diğer ilanlar bugünkü düzende kalır.

**Tech Stack:** NestJS + Prisma (tohum), Elasticsearch, Next.js App Router (sunucu bileşenleri + istemci adaları), vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.5 İlan sayfası, Şaşırtma 1 ve 2)

## Global Constraints

- Market'e özgü dallanma yok; parça listesi ve sütunlar yapılandırmadan.
- Yeni metin = tr/bg/en anahtarı; `pnpm i18n:check` yeşil.
- Para yalnızca `formatMoney`, sayı `formatNumber`, tarih `formatDate`.
- Uzay grisi palet belirteçleri; sabit hex yok (şema renkleri belirteçten).
- Mevcut `data-testid`'ler korunur (`listing-preview`, `preview-title`, `preview-price`, `listing-actions`, `safe-pay`, `sold-banner`, `similar-listings`).
- Parça alanları zorunlu değil; boş parça "belirtilmemiş".

## Review Focus

1. **Eski ilan:** parça ve donanım alanı olmayan otomobil ilanı: şema "belirtilmemiş" gösterir, donanım sekmesi yoksa sekme çizilmez, çip süzgecinde çıkmaz.
2. **Çip anlamı:** "Değişensiz" = en az bir parça belirtilmiş ve hiçbiri `replaced` değil; "Boyasız" = en az bir parça belirtilmiş ve hiçbiri `localPaint`/`painted`/`replaced` değil.
3. **Fiyat geçmişi:** tek değişiklik (iki nokta) ve hiç değişiklik yok (ikon yok); para birimi ilanınki.
4. **Sabit özet çubuğu:** yalnızca fiyat bloğu ekrandan çıkınca; dar ekranda başlığı örtmez; "hareketi azalt"ta kayma yok.
5. **Klavye:** şemada parçalar düğme; sekmeler ok tuşlarıyla; şema sihirbazda seçimi değiştirir ve formdaki değer güncellenir.

---

### Task 1: Katalog — parça ve donanım alanları

**Files:** `packages/config/src/body-parts.config.ts` (+test, `index.ts`), `apps/api/src/catalog/seed/catalog.data.ts`, katalog tohum testi.

**Interfaces — Produces:**

- `BODY_PARTS: readonly { key: string; part: BodyPartId }[]` (13 öğe; `BodyPartId` = `hood | roof | trunk | frontBumper | rearBumper | frontLeftFender | frontRightFender | rearLeftFender | rearRightFender | frontLeftDoor | frontRightDoor | rearLeftDoor | rearRightDoor`), `BODY_STATES = ['original','localPaint','painted','replaced'] as const`, `isBodyPartKey(key): boolean`.
- Tohum: `vehicles.cars` altında 13 `SELECT` (filtrelenemez, zorunsuz) ve `equipment` `MULTISELECT` (16 seçenek, filtrelenemez).

- [ ] Test: `BODY_PARTS` 13 öğe, anahtarlar tekil; her anahtar tohumda `vehicles.cars` altında `SELECT` ve seçenekleri `BODY_STATES`.
- [ ] Uygula; `pnpm --filter @argus/config test` ve API katalog testleri yeşil.

### Task 2: API — ilan görünümü

**Files:** `apps/api/src/catalog/catalog.service.ts` (`displayAttributes`), `apps/api/src/listings/listings.service.ts` (`view`), spec'ler.

**Interfaces — Produces:**

- `DisplayAttribute.options?: { value: string; label: string }[]` yalnızca `MULTISELECT` için (şema sırasıyla, hepsi).
- İlan görünümü `priceHistory: { at: string; amountMinor: number }[]` — değişiklik yoksa `[]`; varsa ilk nokta ilk değişikliğin `oldPriceMinor` değeri ve ilanın `publishedAt`/`createdAt` anı, sonra her `newPriceMinor`.

- [ ] Spec: donanım alanında seçilmeyenler de etiketiyle `options`'da; seçilmeyen SELECT'te `options` yok.
- [ ] Spec: iki değişiklikli ilanda üç nokta, sıra korunur; değişikliksiz `[]`.

### Task 3: Arama — "Değişensiz" ve "Boyasız"

**Files:** `apps/api/src/search/{search-document,search-index,search-query,search.schemas}.ts` + spec'ler; `apps/web/src/lib/search-url.ts` (+test), `apps/web/src/components/search/filter-panel.tsx`, locale.

- [ ] `buildDocument`: `bodyKnown` (en az bir parça), `bodyReplaced`, `bodyPainted`. Eşleme `boolean`, `INDEX_MAPPING_VERSION = 6`.
- [ ] `noReplaced=true` → `bodyKnown:true` ve `bodyReplaced:false`; `noPaint=true` → `bodyKnown:true` ve `bodyPainted:false`.
- [ ] Web adres: `degisensiz=1` / `boyasiz=1` değil, dilden bağımsız `norep=1`, `nopaint=1`; yalnızca parça alanı olan kategoride çip.

### Task 4: Web — boya/değişen şeması

**Files:** `apps/web/src/components/listing/body-diagram.tsx` (sunucu+istemci ortak görünüm), `body-diagram-input.tsx` (istemci, sihirbaz), `details-step.tsx`, `lib/body-parts.ts` (+test), locale `web.body.*`.

- [ ] `nextState(state)`: boş → original → localPaint → painted → replaced → boş (döngü). Test.
- [ ] Görünüm: üstten araç SVG'si, 13 parça yolu `data-part`, renk durumdan (belirteç); lejant; erişilebilir ad "Kaput: boyalı".
- [ ] Sihirbaz: parça alanları tek tek seçim yerine şemada; tıklama/Enter durum değiştirir; altında liste (erişilebilir seçimler) gizli değil, küçük.

### Task 5: Web — üç sütunlu ilan sayfası

**Files:** `apps/web/src/app/[locale]/listing/[slug]/page.tsx`, `components/listing/{classified-detail,info-table,detail-tabs,equipment-grid,price-history,sticky-summary}.tsx`, locale.

- [ ] Sütunu olan kategoride: sol galeri; orta fiyat (+fiyat geçmişi düğmesi), yer yolu, iki sütunlu "İlan Bilgileri" (parça ve donanım alanları hariç); sağ eylemler ve satıcı.
- [ ] Altta sekmeler: Açıklama / Konum / Teknik Özellikler (donanım ızgarası + şema). Sunucu tüm panelleri çizer; istemci sekme geçişi.
- [ ] Sabit özet çubuğu: fiyat bloğu görünmezken üstte fiyat, km, yıl, satıcı adı.
- [ ] Fiyat geçmişi: düğme `<dialog>`/açılır kutuda küçük çizgi grafik + tablo.

### Task 6: E2E, belgeler, kapılar, PR

- [ ] E2E `classified-detail.spec.ts`: otomobil ilanı şemada iki parça işaretlenerek verilir; ilan sayfasında üç sütun, şemada renkler, sekmeler, donanım ızgarası; liste "Değişensiz" çipi ilanı gösterir; fiyat değişince geçmiş grafiği.
- [ ] ADR-0096, ILERLEME (b2 tamam), kapılar, compose + reindex (eşleme 6), localhost gösterimi, PR, CI, merge.

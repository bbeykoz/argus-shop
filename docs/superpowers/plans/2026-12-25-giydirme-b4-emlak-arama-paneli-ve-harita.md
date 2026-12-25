# Giydirme b4 — Emlak: arama paneli, kategoriler ve harita Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Emlak sayfası, sekmesine göre değişen büyük bir sahne ve üzerinde arama paneliyle açılır; konut dışındaki emlak türleri gelir; sonuçlar haritada da aranır.

**Architecture:**

- Sekmeler ve panel alanları `packages/config` `property-panel.config.ts`'ten okunur. Panel, kategori sayfasının GET adresine gider; ayrı arama yolu yoktur.
- Satılık ve kiralık, konuttaki gibi alt kategoridir; sahibinden düzeni ve arama motoru sayfaları böyle kurulur.
- Harita ilçe düzeyindedir: ilanın kesin yeri saklanmaz ve gösterilmez (KVKK/GDPR). Baloncukta ilçedeki ilan sayısı ve en düşük fiyat yazar.

**Tech Stack:** Prisma, NestJS, Elasticsearch, Next.js App Router, MapLibre GL (kurulu), next-intl, Expo, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.5); ADR-0012, ADR-0095, b3'teki araç çubuğu; proje sahibinin isteği ve referansları (25.12.2026).

## Global Constraints

- Yeni metin tr/bg/en; market'e özgü alan ve sekme yapılandırmadan; `if (market === …)` yok.
- Sahne görselleri kendi çizimimizdir (SVG); referans fotoğrafları kullanılmaz ve depoya girmez.
- Panel JavaScript olmadan çalışır; sekmeler bağlantıdır.
- TR'de lisanslı mahalle verisi yok (ADR-0012): mahalle, ilçe seçilince açılan serbest metin alanıdır ve satıcının yazdığı mahallede arar.
- Yalnızca marketin para birimi gösterilir (TR: TL, BG: €).

## Review Focus

1. **Eski ilan:** alt kategorisi olmayan arsa ve iş yeri ilanları "Satılık" altına taşınır; adresleri ve aramaları bozulmaz.
2. **Sekme değişimi:** il, ilçe ve fiyat kalır; yeni sekmede olmayan alan (oda sayısı) düşer.
3. **Harita kapalı:** WebGL ya da karo sunucusu yoksa ilçe listesi sayılarıyla görünür.
4. **Yeri eksik ilan:** koordinatı olmayan ilan haritada sayılmaz; harita bunu yazar.
5. **Kiralık fiyat:** m² fiyatı satılıkta gösterilir; kiralıkta ve alanı yazılmamış ilanda gösterilmez.

---

### Task 1: Emlak kategorileri

**Files:** Create `apps/api/src/catalog/seed/real-estate.data.ts` (+ spec), `apps/api/prisma/migrations/<tarih>_property_categories/migration.sql`; Modify `catalog.data.ts`, `bench-generator.ts`; Test `apps/api/test/catalog.int-spec.ts`.

**Interfaces — Produces:** `realEstate.{housing,commercial,land,projects,building,timeshare,tourism}`; altlarında `.sale` ve `.rent` (projede yok; arsada ayrıca `.flatForLand`); alanlar `propertyType`, `floorCount`.

- [ ] Test (RED): her türün satılık ve kiralığı iki markette, üç dilde; bina `floorCount` (1–200) ister; türler: konutta daire, rezidans, müstakil ev, villa, yazlık; iş yerinde dükkân, ofis, depo, fabrika; arsada imar seçenekleri.
- [ ] Test (RED, int): arsa ve iş yeri ilanları geçişle `.sale` altına taşınır, kategori kimliği ve arama kaydı güncellenir.
- [ ] Commit `feat: property categories for buildings, timeshare and tourism`.

### Task 2: Sahne ve arama paneli

**Files:** Create `packages/config/src/property-panel.config.ts` (+ test), `apps/web/src/components/property/{property-hero,property-panel,scene}.tsx` (+ test), `apps/web/src/app/api/places/route.ts`; Modify `apps/web/src/app/[locale]/[...path]/page.tsx`; i18n `web`.

**Interfaces — Produces:** `PROPERTY_TABS: readonly { id: 'housing' | 'commercial' | 'land' | 'building' | 'timeshare' | 'tourism'; categoryKey; fields: readonly string[] }[]`.

- [ ] Altı sekme, altı sahne: salon, ofis, arazi, apartman, tatil köyü, havuzlu otel. Gece temasında gökyüzü kararır ve pencereler yanar; sekme değişince sahne yumuşak geçer, "hareketi azalt" tercihinde geçmez.
- [ ] Panel: satılık/kiralık, tür, il → ilçe → mahalle, en az ve en çok fiyat, oda ya da kat sayısı; "Daha fazla seçenek" m², bina yaşı ve ısıtmayı açar. "Ara" düğmesinde canlı sayı, yanında "Haritada ara".
- [ ] Solda sayılı emlak kategorileri, altta "Emlak Vitrin" sık ızgarası.
- [ ] Commit `feat(web): property search hero`.

### Task 3: Haritada arama

**Files:** Create `apps/api/src/search/search-map.ts` (+ spec), `apps/web/src/components/search/map-view.tsx`, `apps/web/src/app/api/search/map/route.ts`; Modify `search.controller.ts`, `search-url.ts` (`view=map`), `search-results.tsx`.

**Interfaces — Produces:** `GET /v1/search/map?<arama>` → `{ total, unplaced, places: { id, name, lat, lng, count, minPrice }[] }`.

- [ ] Test (RED): sayılar aynı aramanın toplamını verir (`unplaced` dahil); yanıtta ilan kimliği ya da kesin konum yok.
- [ ] Baloncuğa basınca o ilçenin ilanları yanda açılır ve adres güncellenir; klavyeyle ilçe listesinden aynı iş yapılır. Harita vasıtada da açılır.
- [ ] Commit `feat: search listings on a map by district`.

### Task 4: Liste, mobil ve doğrulama

**Files:** `packages/config/src/{listing-columns,search-toolbar}.config.ts`; `apps/web/src/components/search/{listing-table,dense-grid}.tsx`; `apps/mobile/src/components/discovery/*`; `apps/web/e2e/{property-search,classifieds-list}.spec.ts`; `docs/adr/0105-*.md`, `docs/ILERLEME.md`.

- [ ] b3 araç çubuğu emlakta: fiyat, m², oda, bina yaşı, ısıtma. Satılık ilanda m² fiyatı (`formatMoney`).
- [ ] Mobil: yeni kategoriler ve türler süzgeçte ve ilan vermede. Mobil harita bu parçada yok; açık kalanlara yazılır.
- [ ] E2E: TR'de konut paneli ve arsa sekmesi, haritadan ilçe seçimi; BG'de Bulgarca; panel JavaScript'siz çalışır.
- [ ] Bütün kontroller, yerel yığın ve yeniden dizinleme, ekran görüntüleri, son inceleme (`code-review` high), PR.

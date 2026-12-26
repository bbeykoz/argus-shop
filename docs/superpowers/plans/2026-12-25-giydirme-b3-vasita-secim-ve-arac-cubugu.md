# Giydirme b3 — Vasıta: marka, seri, model seçimi ve araç çubuğu Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Alıcı otomobilde marka → seri → model → yıl seçer; seçimden sonra sonuçların üstündeki araç çubuğundan kilometre, beygir, motor hacmi, yıl ve fiyatı daraltır. Vasıta kategorileri ve marka listesi sahibinden genişliğine gelir.

**Architecture:**

- Bugünkü `model` alanı gerçekte seridir (Clio, 3 Serisi). Veri geçişi onu `series` yapar; altına `model` (320i, 1.5 dCi) eklenir. Zincir: `brand` → `series` → `model`, hepsi mevcut `dependsOn` ile.
- Eski adresler çalışır: `/tr/vasita/otomobil/renault/clio` artık marka ve seridir; üçüncü parça modeldir.
- Araç çubuğu hangi alanları göstereceğini `packages/config` `search-toolbar.config.ts`'ten okur. Emlak (b4) aynı bileşeni kullanır.
- Aralık seçicinin dağılım çubukları ve canlı ilan sayısı yalnızca panel açılınca istenir; liste araması ağırlaşmaz.

**Tech Stack:** Prisma (PostgreSQL), NestJS, Elasticsearch, Next.js App Router, next-intl, Expo, vitest, jest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.5); ADR-0011, ADR-0021, ADR-0095; proje sahibinin isteği ve referansları (25.12.2026).

## Global Constraints

- Yeni metin tr/bg/en; market'e özgü ayar yapılandırmadan; `if (market === …)` yok.
- Süzgeçler JavaScript olmadan da çalışır (GET formu); mevcut `data-testid`'ler korunur.
- Marka logosu kullanılmaz (tescilli marka); marka karosu yazıyla çizilir. Referans ekran görüntüleri depoya girmez.
- Marka, seri ve model listesi açık lisanslı kaynaklardan üretilir (RDW CC0, turkey-car-models-dataset MIT) ve elle tamamlanır; ilan sitelerinden kopyalanmaz. Her marka ve seride "Diğer" bulunur; liste panelden genişletilir.
- Beygir: `powerHp` (1–2.000), motor hacmi: `engineCc` (0–10.000 cc). İkisi de isteğe bağlı ve süzülebilir; eski ilanlar geçerli kalır.
- Yeni `model` alanı isteğe bağlıdır; `series` zorunludur.

## Review Focus

1. **Eski ilan:** yalnızca markası ve serisi olan ilan düzenlenir, yayında kalır ve seri süzgecinde çıkar; model sütunu "–" gösterir.
2. **Yarım zincir:** marka değişince adresteki eski seri ve model düşer; sonuç boş kalmaz.
3. **Ters aralık:** en az değer en çoktan büyükse yerleri değişir; sayfa boş liste göstermez.
4. **Aynı adlı model:** iki seride de "1.6" olabilir; değer serisini taşır, sayımlar karışmaz.
5. **Boş alanlı ilan:** beygiri yazılmamış ilan, beygir süzgeci kapalıyken görünür, açıkken görünmez; araç çubuğu bunu söyler.

---

### Task 1: Katalog ve veri geçişi

**Files:** Create `apps/api/src/catalog/seed/vehicles.data.ts` (+ spec), `apps/api/prisma/migrations/<tarih>_vehicle_series/migration.sql`; Modify `apps/api/src/catalog/seed/catalog.data.ts`, `apps/api/src/bench/bench-generator.ts`; Test `apps/api/test/catalog.int-spec.ts`.

**Interfaces — Produces:** alanlar `brand`, `series`, `model`, `powerHp`, `engineCc`; seçenek değeri `<marka>-<seri>` ve `<marka>-<seri>-<model>`; `VEHICLE_BRANDS: readonly { value; label; series: readonly { value; label; models: readonly string[] }[] }[]`.

- [ ] Test (RED): en az 45 marka ve 300 seri; değerler tekil ve adres kuralına uygun; her marka ve seride `other`; eski 21 değer (`renault-clio`, `bmw-3-series`…) seri olarak duruyor.
- [ ] Test (RED, int): geçişten önceki ilan `{ brand, model: 'renault-clio' }` geçişten sonra `{ brand, series: 'renault-clio' }`; kayıtlı aramalar da çevrilir; tohum iki kez çalışınca kayıt eklenmez.
- [ ] Geçiş: tanımın anahtarı ve kimliği (`stableId('attribute:vehicles.cars:series')`) değişir, çevirisi "Seri / Серия / Series" olur; ilan ve kayıtlı arama JSON'u çevrilir.
- [ ] Yeni kategoriler: Arazi, SUV ve Pickup; Elektrikli Araçlar; Minivan ve Panelvan; Kiralık Araçlar; Deniz Araçları; Hasarlı Araçlar; Karavan; Klasik Araçlar; Hava Araçları; ATV; UTV. Otomobil benzeri olanlar aynı marka zincirini kullanır. Sıra referanstaki gibidir.
- [ ] Commit `feat: vehicle brand, series and model catalog`.

### Task 2: Uzun seçenek listeleri

**Files:** `apps/api/src/catalog/{catalog.service,catalog.controller,catalog.schemas}.ts` (+ spec); `apps/web/src/components/listing/{details-step,attribute-field}.tsx`, `apps/web/src/lib/listing-api.ts`; `apps/mobile/src/components/sell/attribute-fields.tsx`, `apps/mobile/src/lib/search.ts`.

**Interfaces — Produces:** bağımlı alan şemada seçeneksiz gelir; var olan `GET /v1/categories/:id/attributes/:key/options?parent=<değer>` → `{ value, label }[]`.

- [ ] Test (RED): büyük alan şemada seçeneksiz gelir; uç nokta yalnızca üstün seçeneklerini, dilde sıralı döner; bilinmeyen üst için boş liste.
- [ ] İlan verme (web ve mobil): marka → seri → model sırayla açılır; üst değişince alttakiler temizlenir; liste gelmezse "yeniden dene" görünür ve ilan modelsiz verilebilir.
- [ ] Commit `feat: load long dependent option lists on demand`.

### Task 3: Adres ve arama

**Files:** `apps/web/src/lib/search-url.ts` (+ test), `apps/web/src/app/[locale]/[...path]/page.tsx`, `apps/mobile/src/lib/search.ts`; `apps/api/src/search/{search-query,search.service,search.controller}.ts` (+ spec); `packages/config/src/listing-columns.config.ts`.

**Interfaces — Produces:** `pathAttributes(attributes): readonly FilterAttribute[]` (zincir, en çok 3); `GET /v1/search/distribution?attribute=<anahtar>&<arama>` → `{ total, min, max, buckets: { from, to, count }[] }` (en çok 24 aralık; `attribute=price` da olur).

- [ ] Test (RED): `bmw/3-series/320i` çözülür ve aynı adrese yazılır; `renault/clio` seri olur; `bmw/clio` 404; ters aralık düzelir.
- [ ] Test (RED, api): dağılım kendi süzgecini saymaz, diğerlerini uygular; toplam, aynı aramanın toplamına eşittir.
- [ ] Sütunlar: marka, seri, model, yıl, km, renk; seçilen marka ve seri sütunu tablodan düşer (referanstaki gibi). Sayım sınırı 100'den 200'e çıkar.
- [ ] Commit `feat: series in search paths and value distribution endpoint`.

### Task 4: Seçim yolu ve araç çubuğu

**Files:** Create `packages/config/src/search-toolbar.config.ts` (+ test), `apps/web/src/components/search/{search-toolbar,range-popover,option-popover,active-filters,brand-wall,category-tree}.tsx` (+ test), `apps/web/src/app/api/search/distribution/route.ts`; Modify `search-shell.tsx`, `filter-panel.tsx`; i18n `web`.

**Interfaces — Produces:** `SEARCH_TOOLBARS: Record<kök, { fields: readonly { key; presets?: readonly { min?; max? }[] }[] }>`; `<SearchToolbar state attributes facets hrefFor action />`.

- [ ] **Marka duvarı:** Otomobil'de marka seçilmemişse sonuçların üstünde yazıyla çizilmiş marka karoları ve ilan sayıları; harfle süzülür. Marka seçilince yerini seri, seri seçilince model karoları alır.
- [ ] **Sol ağaç:** Vasıta › Otomobil › BMW › 3 Serisi › 320i; her adımda sayılar ve geri dönüş.
- [ ] **Araç çubuğu:** yapışkan şerit: Yıl, Kilometre, Beygir, Motor hacmi, Fiyat, Yakıt, Vites, Kasa. Aralıkta dağılım çubukları, çift tutamaç, elle yazma ve hazır aralıklar (0–50 bin km, 150 beygir üstü, 1.4–1.6 lt). Düğmede canlı sayı: "1.284 ilanı göster".
- [ ] **Satıcı sekmeleri:** Tümü, Sahibinden, Mağazadan; seçili süzgeçler tek tek kapatılan çip olur.
- [ ] Klavye, ekran okuyucu ve "hareketi azalt"; 390 px'te çubuk yana kayar, paneller alttan açılır.
- [ ] Commit `feat(web): vehicle picker and search toolbar`.

### Task 5: Vasıta sayfası, mobil ve doğrulama

**Files:** `apps/web/src/app/[locale]/[...path]/page.tsx`, `apps/web/src/components/search/category-showcase.tsx`; `apps/mobile/src/components/discovery/*`; `apps/web/e2e/{vehicle-picker,classifieds-list,classified-detail}.spec.ts`; `docs/adr/0104-*.md`, `docs/ILERLEME.md`.

- [ ] Vasıta kökünde: solda sayılı kategoriler, ortada "Aracını bul" seçicisi (marka, seri, model, yıl), altında "Vasıta Vitrin" sık ızgarası; yanda ilgili kategoriler (yedek parça, servis).
- [ ] Mobil süzgeç sayfası: marka → seri → model zinciri, km, beygir ve motor hacmi aralığı.
- [ ] E2E: TR'de BMW → 3 Serisi → 320i, yıl, km ve beygir süzülür, adres paylaşılınca aynı sonuç gelir; BG'de Bulgarca; eski `/renault/clio` adresi açılır.
- [ ] Bütün kontroller, yerel yığın ve yeniden dizinleme, ekran görüntüleri, son inceleme (`code-review` high), PR.

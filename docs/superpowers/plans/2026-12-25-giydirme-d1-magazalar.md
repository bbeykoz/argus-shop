# Giydirme d1 — Mağazalar (trendyol deseni) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mağaza dünyasında trendyol düzeni: mağaza ürün kartı (mağaza adı + tik, puan, favori, kampanya şeridi), hızlı filtre çipleri, ilan sayfasında mağaza kutusu ve sabit özet çubuğu, sekmeli mağaza sayfası (mağaza içi arama), mağaza takibi ve takip edilen mağazaların yeni ilan özeti. Sepet d2'de.

**Architecture:**

- Mağaza sinyalleri (puan, yorum sayısı, tik, hızlı teslimat) saklanmaz; sorgu anında hesaplanır ve Redis'te kısa süre tutulur (`ReviewStatsService`, `StoreStatsService` deseni). Arama kartı sonuçtaki mağaza satıcıları için toplu hesaplar.
- "Yüksek puanlı" ve "Hızlı teslimat" süzgeçleri: market başına uygun mağaza satıcılarının kümesi (önbellekli) ES'e `sellerId` terimleri olarak gider. "Kargo bedava" belgedeki `freeShipping` alanından.
- Eşikler yapılandırmada: `stores.signals = { topRatedMin, fastShippingHours, cacheMinutes }`.
- Takip: `StoreFollow (userId, storeUserId, createdAt, lastNotifiedAt)`. Günlük özet işi (kayıtlı arama özeti deseni) kullanıcı başına tek bildirim `storeNewListings` (yeni kategori `storeFollows`).
- Web: mağaza dünyası, `store=true` araması ve mağaza sayfası `StoreCard` kullanır. Etkin mağazalı ilanın sayfasında mağaza kutusu (her dünyada). Izgara (ürün) şablonunda sabit özet çubuğu.

**Tech Stack:** NestJS, Prisma, Elasticsearch, BullMQ, Next.js App Router, next-intl, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.7). Owner decisions (25.12.2026): takip kalır; sepet tek ödeme (d2).

## Global Constraints

- Market'e özgü dallanma yok; eşikler `markets.config.ts`.
- Yeni metin = tr/bg/en anahtarı; `pnpm i18n:check` yeşil. Bildirim şablonları üç dilde.
- Para `formatMoney`, sayı `formatNumber`, tarih `formatDate`. Palet belirteçleri; tik rengi `info`.
- Mevcut `data-testid`'ler korunur (`store-page`, `store-name`, `store-badge`, `store-rating`, `store-about`, `store-listings`, `listing-card`, `listing-actions`, `safe-pay`, `seller-card`).
- Public önbellekli yanıta kişiye özel veri girmez: "takip ediyor muyum" ayrı, kimlikli uçtan.
- Hareket `motion-safe:`; dokunmatikte fare efekti yok.

## Review Focus

1. **Kendi mağazasını takip:** reddedilir (400); düğme sahibine görünmez.
2. **Aboneliği biten mağaza:** takip satırı kalır ama özet o mağazayı atlar; mağaza sayfası 404; kartta mağaza satırı yok.
3. **Takip / bırak tekrarı:** idempotent (iki kez takip tek satır; olmayan takibi bırakmak 204).
4. **Puanı yetersiz yorumlu mağaza** (`minCount` altı): rozet ve yıldız çizilmez, boş satır kalmaz; "Yüksek puanlı" süzgecine girmez.
5. **Mağaza içi arama boş sonuç:** "sonuç yok" metni ve aramayı temizle bağlantısı; sekme durumu adreste (`?tab=`), geçersiz sekme Ürünler'e düşer.

---

### Task 1: API — mağaza takibi ve özet bildirimi

**Files:** `apps/api/prisma/schema.prisma` + migration `20270315090000_store_follow`, `apps/api/src/stores/store-follows.service.ts` (+spec), `store-follow-digest.{service,queue}.ts` (+spec), `stores.controller.ts`, `stores.module.ts`, `packages/config/src/schema.ts` (`storeNewListings: 'storeFollows'`), bildirim şablonları (`packages/i18n/locales/*/notifications.json` ya da mevcut şablon yeri), `apps/api/test/store-follow.int-spec.ts`.

- [ ] `StoreFollow`: `@@id([userId, storeUserId])`, `@@index([storeUserId])`, iki ilişki `onDelete: Cascade`.
- [ ] `PUT /v1/stores/:slug/follow` (204, idempotent; kendi mağazası 400 `stores.errors.ownStore`; etkin değil 404), `DELETE` aynı yol (204), `GET /v1/stores/:slug/follow` → `{ following: boolean }`. `GET /v1/me/followed-stores` → `{ items: { slug, name, logoUrl }[] }`.
- [ ] `publicStore` yanıtına `followers: number`.
- [ ] Özet: günde bir; `lastNotifiedAt ?? createdAt` sonrası yayınlanan ilan sayısı mağaza başına; kullanıcı başına tek `storeNewListings` bildirimi `{ stores: { slug, name, count }[] }`; işlenen satırların zamanı ilerler; etkin aboneliği olmayan mağaza atlanır.
- [ ] Int test: takip, tekrar takip, kendi mağaza 400, bırak, takipçi sayısı, özet bildirimi bir kez gider ve ikinci çalışmada gitmez.

### Task 2: API — mağaza sinyalleri, kart ve süzgeçler

**Files:** `packages/config/src/{schema,markets.config}.ts` (`stores.signals`), `apps/api/src/stores/store-signals.service.ts` (+spec), `apps/api/src/search/{search.schemas,search-query,search.service}.ts`, `stores.service.ts` (`publicStore`, `GET /v1/stores` listesi), `apps/web/src/lib/listing-api.ts`, int test.

- [ ] `StoreSignalsService.forSellers(market, ids)` → `Map<id, { rating: number|null; reviewCount; verified; fast }>`; `verified` = KYC ≥ 2; `fast` = `shippingMinutes` veya `digitalDeliveryMinutes` ≤ `fastShippingHours*60`.
- [ ] `qualifying(market, 'topRated'|'fast')` → satıcı kimlikleri (etkin mağazalar), `cacheMinutes` önbellek.
- [ ] Arama sorgusu: `freeShipping`, `topRated`, `fast`, `seller` (genel kimlik; `decodeId`, market uymazsa boş sonuç). Kart `store`: `{ slug, name, verified, rating, reviewCount, fast }`.
- [ ] `publicStore`: `rating`, `reviewCount`, `verified`, `fast`, `followers`, `listingCount`, `coverCollage: string[]` (kapak yoksa en yeni 4 ilanın kapağı).
- [ ] `GET /v1/stores?size=12` (public, önbellekli): takipçiye göre sıralı etkin mağazalar `{ slug, name, logoUrl, rating, followers, verified }`.
- [ ] Int test: süzgeçler doğru ilanları döndürür; puanı `minCount` altı mağaza `rating: null` ve `topRated`'a girmez.

### Task 3: Web — mağaza kartı, çipler ve mağaza dünyası

**Files:** `components/store/{store-card,store-chips,featured-stores}.tsx`, `lib/store-card.ts` (+test), `search-results.tsx`, `search-shell.tsx`, `[...path]`/`search` sayfaları, `explore/[world]/page.tsx`, `components/secondhand/product-card.tsx` (mağaza satırı + tik), locale.

- [ ] `StoreCard`: üst satır **mağaza adı** + tik (`verified`), ürün adı 2 satır, yıldız + (yorum sayısı), "X kişi favoriledi", fiyat `text-price`; fotoğraf altında kampanya şeridi (Kargo Bedava / Hızlı Teslimat / Öne Çıkan doping). `data-testid="listing-card"` korunur, `data-store-card`.
- [ ] Çipler (`store-chips`): Kargo Bedava, Yüksek Puanlı Satıcılar, Güvenli Öde, Hızlı Teslimat; adres parametreleri `free=1`, `top=1`, `safe=1`, `fast=1`; `aria-pressed`.
- [ ] Mağaza dünyası: öne çıkan mağazalar şeridi (logo, ad, tik, puan, takipçi; "MAĞAZAYA GİT"), çipler, `StoreCard` ızgarası.

### Task 4: Web — ilan sayfasında mağaza kutusu, takip ve sabit özet

**Files:** `components/store/{store-box,follow-button,sticky-summary}.tsx`, `server/actions/stores.ts` (takip/bırak), `server/stores.ts`, `listing/[slug]/page.tsx`, locale.

- [ ] Mağaza kutusu (`store-box`): ad, tik, puan rozeti, takipçi, Takip Et (`follow-button`, `aria-pressed`, girişsiz giriş sayfasına `next` ile), "Satıcıya soru sor" (mesaj), "MAĞAZAYA GİT".
- [ ] Sabit özet (`sticky-summary`): ürün şablonunda, fiyat kutusu görünümden çıkınca (IntersectionObserver) altta küçük fotoğraf, ad, fiyat, ana eylem; `motion-safe`.

### Task 5: Web — mağaza sayfası

**Files:** `store/[slug]/page.tsx`, `components/store/store-header.tsx`, locale, `apps/web/e2e/stores.spec.ts`.

- [ ] Başlık: kapak (yoksa ürün kolajı), logo, ad + tik, puan rozeti, takipçi, Takip Et.
- [ ] Sekmeler `?tab=products|reviews|about` (`role="tablist"` bağlantılar): Ürünler (mağaza içi arama `q` + `StoreCard` ızgarası, `/v1/search?seller=`), Değerlendirmeler (mevcut `SellerReviews`), Hakkında (tanıtım, şehir, açılış, kategoriler, istatistikler).
- [ ] E2E: dünya sayfası öne çıkan mağaza → mağaza sayfası; takip et/bırak; sekmeler; mağaza içi arama; çip süzgeci; ilan sayfasında mağaza kutusu.

### Task 6: Belgeler

- [ ] ADR-0099, ADR README satırı, ILERLEME d1 bölümü (yapılanlar, doğrulama, açık kalanlar).

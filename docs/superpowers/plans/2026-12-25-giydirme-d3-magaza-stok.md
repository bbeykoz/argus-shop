# Giydirme d3 — Mağaza stoğu, Çok Satanlar, Fiyatı Düşenler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mağaza fiziksel üründe stok adedi girer, aynı ürün birden çok alıcıya satılır; Mağazalar dünyasında gerçek satışa dayanan "Çok Satanlar" ve gerçek fiyat geçmişine dayanan "Fiyatı Düşenler" bulunur.

**Architecture:**

- `Listing.stock` (elle teslimli dijitalde kullanılan sayaç) fiziksel mağaza ürününe de açılır. `null`: tek ürün, bugünkü rezervasyon aynen sürer. Dolu: sipariş sayaçtan adet kadar düşer, ilan yayında kalır.
- Siparişin sayaçtan ayırdığı `Order.stockReserved` alanında durur; bırakma ve satma buna bakar. Sipariş durum makinesi değişmez: `listing: 'release'` adedi geri verir, `listing: 'sold'` stok ve açık sipariş kalmadıysa ilanı kapatır.
- Arama belgesine `stock`, `soldCount`, `priceDrop` (referans fiyat ve bitişi) eklenir. Tetikleyiciler belgeyi tazeler; süzgeç ve sıralama buradan okur.

**Tech Stack:** NestJS, Prisma, Elasticsearch, Next.js App Router, next-intl, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.7). Proje sahibinin kararları (25.12.2026): mağazada aynı üründen stok olabilir (ör. 20 giysi), "bir ilan bir kez satılır" kuralı mağazalarda geçmez; "Çok Satanlar" ve "Fiyatı Düşenler" yalnızca mağazalar kısmındadır.

## Global Constraints

- Platform parayı tutmaz; defter ve ödeme kodu değişmez.
- Stok yalnızca etkin mağazası olan satıcının kargolu, güvenli ödemeli, kapora kategorisi olmayan fiziksel ilanında girilir. Mağazasız satıcının ilanı tek üründür.
- Üst sınırlar market yapılandırmasında: `stores.stock.max`, `stores.stock.maxQuantityPerOrder`, `stores.stock.lowAt`; `stores.bestSellers.windowDays`; `stores.priceDrop.{windowDays,referenceDays,minHeldDays}`. Yönetim panelinde üç dilde adları var.
- Bir siparişte adet ne olursa olsun tek paket, tek kargo ücreti.
- Yeni metin = tr/bg/en anahtarı. Para `formatMoney`.
- Mevcut `data-testid`'ler korunur.

## Review Focus

1. **Aşırı satış:** son adede aynı anda gelen iki sipariş; biri `outOfStock` alır, sayaç eksiye düşmez.
2. **Stok kaybı veya çoğalması:** ödenmeyen, vazgeçilen, iptal ve iade edilen her sipariş adedini tam bir kez geri verir; tekrar gelen olay iki kez vermez.
3. **Tek ürünle karışma:** sipariş açıkken stok girilmesi tek ürün siparişini bozmaz; rezerve ilana stok girilemez.
4. **Mağazası biten satıcı:** stoklu ilanın açık siparişleri tamamlanır, geri bırakma çalışır.
5. **Sahte indirim:** fiyatı yükseltip düşüren ya da yeni ilanı şişirip indiren satıcı "Fiyatı Düşenler"e giremez.

---

### Task 1: API — stoklu fiziksel sipariş

**Files:** `apps/api/prisma/schema.prisma` + `20270317090000_store_stock`; `packages/config/src/{schema,markets.config}.ts`; `apps/api/src/digital/code-stock.ts`, `apps/api/src/orders/{orders.service,order-transitions.service}.ts`, `apps/api/src/cart/cart.service.ts`; testler `orders.spec.ts`, `test/store-stock.int-spec.ts`.

**Interfaces — Produces:** `Order.stockReserved: Boolean @default(false)`; `reserveUnits(tx, order)`, `releaseUnits(tx, order)`, `sellUnits(tx, order, now, actorId)`; `PreparedOrder.maxQuantity: number`, `PreparedOrder.stocked: boolean`; fiyat önizlemesinde `maxQuantity`; config `stores.stock`.

- [ ] Test (RED, int): stok 3; iki alıcı 2 ve 1 adet alır, ilan `ACTIVE` kalır, sayaç 0; üçüncü alıcı `digital.errors.outOfStock`.
- [ ] Test (RED, int): son adede eşzamanlı iki sipariş; biri açılır, sayaç 0.
- [ ] Test (RED, int): süre dolunca, vazgeçince ve satıcı iptalinde adet geri gelir; aynı olay ikinci kez gelince değişmez.
- [ ] Test (RED, int): son sipariş tamamlanınca ilan `SOLD`; açık sipariş varken kapanmaz.
- [ ] Test (RED, int): stoksuz ilan bugünkü gibi rezerve olur ve adet 1'dir.
- [ ] Test (RED, int): sepette adet 5, stok 3 kalınca satır kalan adedi söyler; tutar adetle çarpılır, kargo tektir.
- [ ] Göç: `Order.stockReserved`; `Order_open_listing_key` koşuluna `AND NOT "stockReserved"`; `Listing_stock_check` (`stock >= 0`).
- [ ] Uygula, commit `feat(api): let stores sell many units of one listing`.

### Task 2: API + web — satıcı stok girer, alıcı adet seçer

**Files:** `apps/api/src/digital/digital-delivery.service.ts` (`setStock`), `apps/api/src/listings/listings.service.ts` (`stock` özeti); web: `account/listings`, `account/listings/[id]/stock`, `components/digital/stock-form.tsx`, `components/orders/checkout-form.tsx`, `components/cart/*`, ilan sayfası.

**Interfaces — Produces:** `ownView.stock` ve `mine[].stock`: `{ count: number | null } | null` (null: stok girilemez); `publicView.stock: number | null`.

- [ ] Test (RED, int): mağaza satıcısı kargolu ilanına stok girer; mağazasız satıcı `store.errors.stockStoreOnly`; rezerve ilan `digital.errors.listingClosed`; biten ilan yeni stokla yayına döner.
- [ ] Test (RED, unit web): stok etiketi — 0 "Tükendi", `lowAt` ve altı "Son N ürün", üstü etiketsiz.
- [ ] Uygula: "İlanlarım"da "Stok: N", stok sayfası fiziksel metinle; ilan sayfasında adet seçici ve etiket; ödeme sayfasında adet.
- [ ] Commit `feat: stock for store products`.

### Task 3: API — Çok Satanlar ve Fiyatı Düşenler

**Files:** `apps/api/src/search/{price-drop,search-source,search-document,search-index,search-query,search.schemas,search.service}.ts`; göç (Order tetikleyicisi); günlük tazeleme `stores` kuyruğunda; testler `price-drop.spec.ts`, `search-query.spec.ts`, `test/store-signals.int-spec.ts`.

**Interfaces — Produces:** `priceDrop(changes, listing, rules, now): { from: number; until: Date } | null`; arama `sort=bestselling`, `priceDrop=true`; kart `stock`, `soldCount`, `previousPrice`.

- [ ] Test (RED): 10 gün 1000 olan fiyat 800'e inince referans 1000. Fiyat 1000→1500→900 ise referans son 30 günün en düşüğü olan 1000. 1000→1500→1200 düşüş değildir. Yayının 2. gününde yapılan indirim sayılmaz. 14 günden eski indirim sayılmaz.
- [ ] Test (RED): `sort=bestselling` yalnızca satışı olanları, çoktan aza sıralar; iptal ve iade edilen sipariş sayılmaz; `priceDrop` süresi geçeni göstermez; ikisi de `store=true` olmadan 400.
- [ ] Uygula, commit `feat(api): best sellers and honest price drops for stores`.

### Task 4: Web — kart rozetleri, E2E, belgeler

**Files:** `components/secondhand/product-card.tsx`, `lib/store-card.ts`, `lib/search-url.ts`, `components/store/stores-world.tsx`; `e2e/store-stock.spec.ts`; ADR-0101; `docs/ILERLEME.md`.

- [ ] Kart: üstü çizili eski fiyat ve yüzde, "Son N ürün", "Tükendi", "N satıldı". Dünya sayfasında "Çok Satanlar" ve "Fiyatı Düşenler" rafları (3 üründen azsa çizilmez).
- [ ] E2E: mağaza stok 2 girer; iki alıcı alır; üçüncü "Tükendi" görür.
- [ ] Tam doğrulama, ekran kontrolü 1440 ve 390 px, bağımsız inceleme.

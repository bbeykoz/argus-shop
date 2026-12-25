# Giydirme d2 — Sepet ve tek ödeme Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mağaza ürünleri sepete eklenir; farklı mağazalardan ürünler tek ödemeyle alınır; her ürün ayrı sipariş ve ayrı emanet kaydı olur.

**Architecture:**

- Tek ödeme oturumu (`GroupPayment`) N siparişi kapsar. Oturumun altında **her sipariş için ayrı `Payment` satırı** durur: kendi tutarı, kendi `itemRef`'i. Bu yüzden onay, iade, uyuşmazlık, geç ödeme iadesi ve defter kodu sipariş bazında aynen çalışır; sipariş durum makinesi değişmez.
- `CheckoutGroup` sepetten açılan siparişleri bağlar (`Order.checkoutGroupId`). Tek ürünlü "Satın Al" akışı ve `charge()` sözleşmesi değişmez; kuruluşa ikinci sözleşme eklenir: `chargeBasket()`.
- Siparişler tek veritabanı işleminde, ya hep ya hiç açılır. Fiyat ve stok bu anda yeniden doğrulanır; istemcinin gördüğü toplam gönderilir, farklıysa 409.
- Sepet satırı ödeme **başarılı olunca** silinir. Ödeme bekleyen ürün sepette "ödeme bekliyor" bölümünde görünür; süre dolarsa kendiliğinden sepete döner.

**Tech Stack:** NestJS, Prisma, Next.js App Router, next-intl, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.7, Sepet). Proje sahibinin kararları (25.12.2026): sepet yalnızca mağaza ürünlerinde; tek ödeme; ürün başına ayrı sipariş ve emanet.

## Global Constraints

- Platform parayı tutmaz; tutar bölünmesi kuruluşta (kalem başına alt üye). Her defter kaydı sipariş bazında.
- Sepet yalnızca kullanıcının kendi marketindedir. Kapıda ödeme, kapora ve elden teslim sepette yok.
- Sepete girebilen ilan: etkin mağaza abonelikli satıcı, yayında, fiyatlı, `safePayment`, kapora kategorisi değil ve (`SHIPPING` veya anında teslimli dijital). Elle teslimli dijital ve hesap satışı yalnızca "Satın Al".
- Adet yalnızca anında teslimli dijitalde 1'den fazla. Fiziksel ilan tek üründür.
- Üst sınır `payments.cart.maxItems` (20) market yapılandırmasında; yönetim panelinde üç dilde adı var.
- Yeni metin = tr/bg/en anahtarı. Para `formatMoney`. Tutarlar yalnızca API'nin hesabı.
- Mevcut `data-testid`'ler korunur. Hareket `motion-safe:`.

## Review Focus

1. **Çift ödeme:** aynı sepet iki sekmede ödenirse ikinci tahsilatın her sipariş payı kendi satırından iade edilir; bildirim tekrarı hiçbir şeyi iki kez yazmaz.
2. **Bir kalem bozuk:** ödeme geldiğinde siparişlerden biri düşmüşse yalnızca onun payı iade edilir, diğerleri ödenmiş olur; bir siparişteki hata ötekileri engellemez.
3. **Sepetteki ürün değişti:** fiyat değişti, satıldı, mağaza kapandı, satıcı engelledi. Sepet açılır, satır neden alınamadığını söyler; ödeme eski tutarla başlamaz.
4. **Başkasının grubu:** başka kullanıcının ya da başka marketin grup kimliği 404.
5. **Hesap silme ve veri dökümü** sepeti kapsar.

---

### Task 1: API — tek oturumla çok siparişli ödeme

**Files:** `apps/api/prisma/schema.prisma` + migration `20270316090000_cart_checkout`; `src/payments/{payment.provider,dev-payment.provider,payments.service,payment-webhooks.service,payment-commands.service,settlement-records}.ts`; `src/payments/payments.controller.ts` (dev oturumu); testler `src/payments/payments.spec.ts`, `test/cart-checkout.int-spec.ts`.

**Interfaces — Produces:**

- Modeller: `CheckoutGroup {id, buyerId, currency, totalMinor, paymentDeadline, createdAt}`, `GroupPayment {id, groupId, provider, sessionRef @unique, providerRef, status, amountMinor, currency, failureCode, paidAt, createdAt, updatedAt}`, `Order.checkoutGroupId?`, `Payment.groupPaymentId?`, `CartItem {userId, listingId, quantity, addedPriceMinor, createdAt, @@id([userId, listingId])}`.
- `PaymentProvider.chargeBasket(input: BasketChargeInput)`: `ChargeInput` gibi, `item` yerine `items: {paymentId, id, title, amount, subMerchantRef, subMerchantAmount}[]` ve `groupId`.
- `payment.succeeded` olayında isteğe bağlı `items: {paymentId, itemRef}[]`. `refund()` girdisinde isteğe bağlı `itemRef`.
- `PaymentsService.startGroupCheckout({market, group, orders, buyer, locale, returnUrl, now}): CheckoutStart`.

- [ ] Test (RED): iki satıcı, iki sipariş, tek oturum. Başarı bildirimi iki siparişi `PAID` yapar, iki `Payment` satırı ayrı `itemRef` taşır, emanet toplamı iki siparişin toplamıdır. Aynı bildirim tekrar gelince değişiklik yok.
- [ ] Test (RED): oturum tutarı farklıysa hiçbir sipariş ödenmez. Siparişlerden biri `CANCELLED` ise yalnızca onun payı `late` olur ve iade komutu yazılır; diğeri `PAID`.
- [ ] Test (RED): aynı grubun ikinci oturumu da başarılı olursa iki pay da iade edilir.
- [ ] Test (RED): iade ve onay komutu kuruluşa kalemin kendi `itemRef`'iyle gider. Mutabakatta tek tahsilat kaydı olur (toplam tutar).
- [ ] Uygula; `payment.failed` grubu ve alt satırları `FAILED` yapar. Geliştirme oturumu `purpose: 'cart'`, `groupId` döner.
- [ ] Commit `feat(api): one payment session over many orders`.

### Task 2: API — sepet ve sepetten sipariş

**Files:** `src/cart/{cart.module,cart.controller,cart.service,cart.schemas,cartable}.ts` (+spec); `src/orders/orders.service.ts` (sipariş taslağı ve kayıt adımı ayrılır); `packages/config` (`payments.cart.maxItems`); `src/privacy/privacy-jobs.service.ts`; `packages/i18n/locales/*/{payment,settings}.json`; `test/cart-checkout.int-spec.ts`.

**Interfaces — Produces:**

- `GET /v1/cart` → `{count, maxItems, stores: [{slug, name, logoUrl, verified, items: CartLine[]}], unavailable: CartLine[], pending: {id, total, deadline, count}[], totals: {items, shipping, serviceFee, total}, needsAddress, pointDelivery, postalCode}`; `CartLine = {listingId, title, cover, quantity, maxQuantity, fulfillment, price, addedPrice, amounts|null, reason|null}`.
- `GET /v1/cart/count` → `{count}`. `PUT /v1/cart/items/:listingId {quantity}` ve `DELETE` → 204, idempotent.
- `POST /v1/cart/checkout` (`Idempotency-Key`, KYC 1, güncel sözleşme) `{address?, expectedTotalMinor}` → `{group: GroupView, checkout: {redirectUrl}|null}`.
- `GET /v1/checkouts/:id`, `POST /v1/checkouts/:id/pay`. `GroupView = {id, status: 'PENDING'|'PAID'|'PARTIAL'|'EXPIRED', total, deadline, orders: OrderSummary[]}`.
- Hatalar: `payment.errors.cartNotEligible`, `cartFull`, `cartEmpty`, `cartChanged`.

- [ ] Test (RED): ekle/çıkar idempotent; mağaza olmayan satıcı 409; kendi ilanı 409; sınır aşımı 409; fiziksel üründe adet 2 → 400.
- [ ] Test (RED): iki mağazadan iki ürün → tek ödeme → iki sipariş, sepet boş. Biri bu arada satılmışsa 409 ve hiçbir ilan rezerve edilmez, sipariş açılmaz. Beklenen toplam farklıysa 409 `cartChanged`.
- [ ] Test (RED): ödeme beklerken satırlar `pending` altında; süre dolunca ilanlar ve satırlar geri gelir. Aynı `Idempotency-Key` tek grup üretir. Başkasının grubu 404.
- [ ] Test (RED): hesap silme sepeti siler, veri dökümü sepeti içerir.
- [ ] Uygula. `OrdersService.create` davranışı değişmez (`orders-flow.spec`, `orders.int-spec` yeşil kalır). Gruptaki siparişin `pay` ucu grubun oturumunu açar.
- [ ] Commit `feat(api): cart for store products with a single checkout`.

### Task 3: Web — sepete ekle, üst şerit, sepet sayfası

**Files:** `packages/config/src/paths.config.ts` (`cart` `/sepet` `/kolichka` `/cart`; `cartCheckout`; `checkoutGroup`); `apps/web/src/{lib/cart.ts (+test), server/cart.ts, server/actions/cart.ts}`; `components/cart/{cart-link,add-to-cart,cart-line,cart-summary}.tsx`; `app/[locale]/cart/page.tsx`; `site-header.tsx`; `listing/[slug]/page.tsx`; `sticky-summary` eylemi.

- [ ] Üst şeritte sayaçlı sepet simgesi (`nav-cart`, `nav-cart-count`); girişsiz kullanıcıda da görünür, sepet sayfası giriş ister.
- [ ] "Sepete Ekle" (`add-to-cart`) yalnızca sepete girebilen ilanda ve sahibi olmayana. **Sürpriz:** ürün fotoğrafı küçülerek sepet simgesine uçar, sayaç zıplar (`motion-safe`; hareket kapalıysa yalnızca metin). Eklenmiş üründe düğme "Sepete git" olur.
- [ ] Sepet sayfası mağazaya göre gruplu; adet, çıkar, alınamayan satır nedeni, "eklediğinden beri X ucuzladı / pahalandı", ödeme bekleyen sepet bandı, toplam özeti (mobilde altta sabit), boş sepet.
- [ ] Commit `feat(web): cart page, header counter and add to cart`.

### Task 4: Web — sepet ödemesi ve sonuç

**Files:** `app/[locale]/cart/checkout/page.tsx`, `app/[locale]/checkout-group/[id]/page.tsx`; `components/orders/address-fields.tsx` (adres kartı ortaklaşır); `components/cart/cart-checkout-form.tsx`; `server/actions/{cart,orders}.ts`; `dev-payment/[session]/page.tsx`.

- [ ] Tek adres, mağazaya göre özet, tek "Güvenli Öde" düğmesi (tutar API'den). `cartChanged` hatasında sepet yenilenir ve mesaj görünür.
- [ ] Sonuç sayfası (`checkout-group`): durum, her sipariş satırı kendi sayfasına bağlı, ödenmemişse "Ödemeye devam et".
- [ ] Commit `feat(web): cart checkout with one payment`.

### Task 5: E2E, belge, son inceleme

- [ ] `apps/web/e2e/cart.spec.ts`: iki mağaza, iki ürün, tek ödeme, iki sipariş; kart reddinden sonra yeniden deneme; mağaza olmayan ilanda düğme yok.
- [ ] ADR-0100, `docs/ILERLEME.md`, ekran görüntüleri (1440 ve 390 px), `pnpm lint typecheck test build i18n:check format:check`, tam entegrasyon paketi, bağımsız son inceleme.

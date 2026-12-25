# Giydirme d5 — Sepetin kalanları ve Perakende paketi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** d2'den kalan on sepet maddesi kapanır (girişsiz sepet ve mobil sepet dahil); giyim, ev, kozmetik ve süpermarket satıcısı "Perakende" paketiyle mağaza açar ve proje sahibi paket fiyatlarını panelden kolayca değiştirir.

**Architecture:**

- Paketler dizi olarak kalır; `stores.plans` artık `code` ile birleşir (`mergeBy`). Panelde değişen fiyat yalnızca fark olarak yazılır, dosyaya sonradan eklenen paket kaybolmaz.
- Satın alma koşullarının tek kaynağı `OrdersService.prepare` kalır. Kuralları, ilan kümesi için bir kez yüklenen bağlamla çalışır; sepet, girişsiz önizleme ve "Hemen Al" aynı kodu kullanır.
- Girişsiz sepet sunucuda tutulmaz: web'de httpOnly çerez, mobilde cihaz deposu yalnızca ilan kimliği ve adet taşır. Girişte hesabın sepetine bir kez eklenir.

**Tech Stack:** NestJS, Prisma, Next.js App Router, next-intl, Expo, vitest, jest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md`; ADR-0057, ADR-0064, ADR-0100, ADR-0101; `docs/ILERLEME.md` "d2 — açık kalanlar"; proje sahibinin kararı (25.12.2026): Perakende paketi eklenir, fiyatları panelden kendisi ayarlar.

## Global Constraints

- Perakende: kod `retail`; kökler `fashion`, `secondHand`, `cosmetics`, `supermarket`; kota yok; 3 çalışan. Yer tutucu fiyatlar 1/3/12 ay: TR 999 / 2.699 / 9.999 TL, BG 39 / 99 / 399 €. Aylık doping kredisi o marketteki `epinDealer` ile aynı.
- Alıcıdan, ekranda gördüğünden farklı bir tutar onayı olmadan tahsil edilmez (sepet, sipariş ve mağaza paketi).
- Tahsil edilmiş ama işlenmemiş ödeme varken yeniden ödeme açılmaz ve vazgeçilmez.
- Girişsiz sepette kişisel veri yok; en çok `payments.cart.maxItems` satır. Ödeme giriş ve telefon doğrulaması ister.
- Yeni metin tr/bg/en; yeni ayar `settings.json` etiketiyle. `if (market === …)` yok.
- Gerçek kuruluşlarda `chargeBasket` bu parçada değildir (proje sonu bağlaması).

## Review Focus

1. **Eski ödeme sayfası:** satıcısı kapanan sipariş ayrıldıktan sonra alıcı eski sekmede tam tutarı öderse ayrılan siparişin parası iade edilir, diğerleri işlenir.
2. **Panelde eski kayıt:** `stores.plans` daha önce dizinin tamamı olarak kaydedildiyse okunur ve Perakende yine görünür.
3. **Bozuk veya şişirilmiş çerez:** sayfa 500 vermez; geçersiz satır atlanır, sınırın üstü okunmaz.
4. **Girişte birleştirme:** ürün iki yerde de varsa adetler toplanmaz, büyük olan kalır; kendi ilanı, dolu sepet veya tükenen ürün girişi bozmaz ve kullanıcıya söylenir.
5. **Çift tıklama:** "Vazgeç" ile "Öde" aynı anda gelirse sipariş ya ödenir ya iptal olur; stok bir kez döner.

---

### Task 1: Perakende paketi ve panelden fiyat

**Files:** `packages/config/src/{markets.config,schema,settings}.ts` (+ test); `packages/i18n/locales/*/{listing,settings,admin,web}.json`; `apps/admin/src/lib/settings.ts`, `apps/admin/src/components/settings/{settings-form,plan-prices-field}.tsx` (+ test); `apps/api/src/stores/{store-subscriptions.service,stores.schemas}.ts` (+ spec); `apps/web/src/components/store/store-forms.tsx`.

**Interfaces — Produces:** şema üst verisi `.meta({ mergeBy: 'code' })` (`plans`) ve `.meta({ mergeBy: 'months' })` (`periods`), `mergeValue`/`diffValue` bunu izler; plan alanı `onSale: boolean` (varsayılan `true`); `FieldNode` türü `{ kind: 'plans'; path: string }`; satın alma gövdesinde `expectedPriceMinor: number`, hata `payment.errors.planPriceChanged` (409).

- [ ] Test (RED, config): yalnızca `retail` 1 ay fiyatı değişince fark `[{ code: 'retail', periods: [{ months: 1, priceMinor }] }]`; dizinin tamamı olan eski farkta dosyadaki yeni paket kalır; bilinmeyen paket kodu hata verir.
- [ ] Test (RED, api): iki markette `retail` satın alınır ve mağaza etkinleşir; `onSale: false` paket listede ve satın almada yok ama abonesi yenilenir; ekrandaki fiyat değiştiyse 409 ve cüzdandan para çıkmaz.
- [ ] Test (RED, admin): alan paket × dönem tablosu çizer; "1.249,90" yazınca değer `124990` olur; boş, sıfır veya harf hata verir ve kaydı kapatır.
- [ ] Uygula. Panel tablosu paketi adıyla gösterir, fiyatı TL/€ olarak alır, dönem başına aylık karşılığını yazar. Kalan alanlar (kota, çalışan, kredi) aynı kartta sayı olarak durur.
- [ ] Commit `feat: retail store plan with prices editable in the panel`.

### Task 2: Ödeme güvenliği (madde 1, 6, 7)

**Files:** `apps/api/src/payments/payments.service.ts` (+ spec), `apps/api/src/orders/{order-machine,orders.service,orders.controller,order-view}.ts` (+ spec), `apps/api/test/cart-checkout.int-spec.ts`; `apps/web/src/server/actions/orders.ts`, `apps/web/src/components/orders/order-actions.tsx`, `components/cart/pay-group-button.tsx`; i18n `payment`, `web`, `mobile`.

**Interfaces — Produces:** sipariş olayı `sellerUnavailable` (`SYSTEM`, `PENDING_PAYMENT` → `CANCELLED`, ilan ve stok serbest); hata `payment.errors.cartSellerRemoved` (409); `POST /v1/orders/:id/abandon`; alıcı işlemi `'abandon'`; `PaymentsService.assertOrderNotCollected(market, orderId)`.

- [ ] Test (RED, int): iki satıcılı grupta birinin kuruluş kaydı kapanır. İlk "Öde" yalnızca o siparişi iptal eder ve 409 döner; ikinci "Öde" kalan toplamla açılır. Bütün satıcılar kapandıysa grup iptal olur.
- [ ] Test (RED, int): eski oturum tam tutarla ödenince ayrılan siparişin payı iade edilir, diğer sipariş `PAID` olur.
- [ ] Test (RED, unit): `SUCCEEDED` ödemesi olan bekleyen siparişte `pay` ve `abandon` 409 `paymentProcessing`.
- [ ] Test (RED, int): `abandon` ilanı ve stoğu döndürür, tekrarı zararsızdır; satıcı çağırınca 404; gruptaki siparişte 409 (vazgeçme sepet sayfasından).
- [ ] Uygula; web sipariş sayfasında "Vazgeç" onay ister. Teklifle açılan siparişte onay metni, kabul edilen teklifin yeniden kullanılamayacağını söyler.
- [ ] Commit `feat: separate unavailable sellers and let buyers give up unpaid orders`.

### Task 3: Sepetin hızı ve doğruluğu (madde 2, 4, 8)

**Files:** `apps/api/src/orders/orders.service.ts`, `apps/api/src/cart/{cart.service,cart.controller,cart.schemas}.ts`, `apps/api/test/cart-checkout.int-spec.ts`; `apps/web/src/server/actions/cart.ts`; `apps/web/e2e/{cart.spec,support}.ts`.

**Interfaces — Produces:**

```ts
type OrderContext; // ilanlar, kategori anahtarları, engeller, satıcı kayıtları, ücretler
loadContext(market: Market, buyerId: string | null, listingIds: readonly string[]): Promise<OrderContext>
prepare(auth: AuthUser, input: QuoteInput, context?: OrderContext): Promise<PreparedOrder>
```

`POST /v1/cart/items/:listingId` `{ quantity }` var olan adede ekler, en çok alınabilir adette durur ve `{ count, quantity }` döner. `PUT` adedi yazar (sepet sayfası).

- [ ] Test (RED, int): 20 ürünlü sepetin sorgu sayısı 2 ürünlü sepetinkiyle aynıdır (Prisma `query` olayı sayılır).
- [ ] Test (RED, int): sepette 3 adet varken eski sekmeden 1 eklenince 4 olur; sınırda kalır; tek adetlik ürün 1 kalır.
- [ ] Test (RED, E2E): BG'de iki mağazadan EUR sepet; tek ödeme, iki sipariş, `1234,56 €` biçimi (ADR-0002).
- [ ] Uygula; "Hemen Al" testleri değişmeden geçer.
- [ ] Commit `perf(api): load the cart in a fixed number of queries`.

### Task 4: Girişsiz sepet ve klavye odağı (madde 3, 9)

**Files:** `apps/api/src/cart/*`; `apps/web/src/lib/guest-cart.ts` (+ test), `apps/web/src/server/{cart,session}.ts`, `apps/web/src/server/actions/{cart,auth}.ts`, `apps/web/src/components/cart/*`, `app/[locale]/cart/page.tsx`; i18n `web`, `legal` çerez listesi; `e2e/cart.spec.ts`.

**Interfaces — Produces:** çerez `argus_cart` (httpOnly, `SameSite=Lax`, 30 gün, market başına); `parseGuestCart(value: string | undefined, max: number): GuestLine[]`, `serializeGuestCart(lines: readonly GuestLine[]): string`, `GuestLine { listingId: string; quantity: number }`; herkese açık ve hız sınırlı `POST /v1/cart/preview` `{ items }` → `CartView`; girişli `POST /v1/cart/merge` `{ items }` → `{ count, skipped }`.

- [ ] Test (RED, unit): bozuk, yinelenen ve fazla satır atılır; yazılan değer geri okunur.
- [ ] Test (RED, int): önizleme hesaplı sepetle aynı toplamı verir ve veritabanına yazmaz; birleştirme büyük adedi tutar, uygun olmayanı `skipped` sayar.
- [ ] Test (RED, E2E): girişsiz ekle, sayaç 1, sepet sayfasında toplam; "Ödemeye geç" girişe gider, dönüşte ürün hesabın sepetindedir ve çerez silinir.
- [ ] Test (RED, E2E): klavyeyle "Sepete Ekle" sonrası odak "Sepete git"te; "Çıkar" sonrası sıradaki satırın "Çıkar" düğmesinde, son satırda sepet başlığında.
- [ ] Uygula. Şaşırtma: çıkarılan ürün için 6 saniye "Geri al"; girişten dönünce "Sepetin seni bekliyordu" bandı eklenen ürünlerin fotoğraflarıyla.
- [ ] Commit `feat: cart for visitors, merged on sign-in`.

### Task 5: Mobil sepet (madde 5, 10)

**Files:** `apps/mobile/src/lib/{cart.tsx,use-cart.ts}` (+ test), `apps/mobile/src/lib/api/cart-types.ts`, `apps/mobile/src/components/cart/{cart-button,cart-line}.tsx`, `apps/mobile/src/app/{cart,cart-checkout}.tsx`, `app/cart-order/[id].tsx`, `app/listing/[id].tsx`, `app/order/[id].tsx`, `app/(tabs)/_layout.tsx`, `apps/mobile/src/test/screens/cart.test.tsx`; `packages/i18n/locales/*/mobile.json`.

**Interfaces — Consumes:** Task 3 ve 4 uçları, `/v1/checkouts/:id`. **Produces:** `CartProvider`, `useCart(): { count, has(listingId), add(listingId, quantity), remove(listingId), setQuantity(listingId, quantity) }`; girişsizde cihaz deposu, girişte `merge`.

- [ ] Test (RED): mağaza ürününde "Sepete Ekle"; başlıktaki sepet simgesinde sayaç; sepet mağazaya göre gruplu; adet, çıkarma ve alınamama nedeni.
- [ ] Test (RED): adres ve toplamla tek ödeme ortak tarayıcı sayfasını açar; 409'da güncel sepet görünür.
- [ ] Test (RED): gruptaki siparişte "Öde" yerine "Sepetin tamamını öde (3 ürün, toplam)" yazar ve grup sayfasına gider; tek siparişte "Vazgeç" onayla çalışır.
- [ ] Uygula; alt sekme sayısı değişmez.
- [ ] Commit `feat(mobile): cart with a single payment`.

### Task 6: Belgeler ve doğrulama

- [ ] ADR-0103 (paket birleştirme, girişsiz sepet, satıcı ayırma); `docs/ILERLEME.md`: d2 listesindeki on madde ve d4'teki paket maddesi kapanır, d5 bölümü.
- [ ] Bütün denetimler, entegrasyon testleri, ilgili E2E, mobil testler; imajlar yerelde. Ekran kontrolü 1440 ve 390 px, uzay grisi ve gece, TR ve BG; panelde paket tablosu.
- [ ] Son inceleme (`code-review`), bulgular RED→GREEN, PR.

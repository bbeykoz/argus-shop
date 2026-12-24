# Giydirme c — İkinci el (dolap deseni) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** İkinci el ve moda dünyasında dolap düzeni: 3:4 ürün kartı (marka, favori sayısı, durum, kargo bedava), fareyle ikinci fotoğrafa geçiş ve "Hızlı bak" penceresi, iki sütunlu mega menü, ürün odaklı ilan sayfası ve "Satıcının diğer ürünleri".

**Architecture:**

- Kart alanları yapılandırmadan: `packages/config/src/listing-card-fields.config.ts`, kök anahtar → `{ brand?, condition?, size? }` alan anahtarları (secondHand, fashion). Arama yanıtı bu kökler için kartta `facts` (etiketli) döndürür.
- Arama kartı her zaman en fazla 5 küçük görsel (`photos`) taşır (b1'de yalnızca sütunlu kategoride). Belgeye `favoriteCount` zaten var; karta eklenir. Belgeye `freeShipping` (satıcı öder ve kargo teslimi var) eklenir; eşleme 7.
- İlan görünümüne `favoriteCount`.
- Web: dünyanın şablonu `grid` olan kökte (`worlds.config.ts`) yeni kart, mega menü ve ilan sayfası. Diğer dünyalar bugünkü gibi.

**Tech Stack:** NestJS, Elasticsearch, Next.js App Router (sunucu bileşenleri + istemci adaları), vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.6, şaşırtma 3)

## Global Constraints

- Market'e özgü dallanma yok; kart alanları ve dünya şablonu yapılandırmadan.
- Yeni metin = tr/bg/en anahtarı; `pnpm i18n:check` yeşil.
- Para `formatMoney`, sayı `formatNumber`, tarih `formatDate`.
- Palet belirteçleri; fiyat `text-price`. Sabit hex yok.
- Mevcut `data-testid`'ler korunur (`listing-card`, `preview-title`, `preview-price`, `listing-actions`, `safe-pay`, `sold-banner`, `similar-listings`).
- Hareket: `motion-reduce` ve dokunmatikte (`hover: none`) fare efekti ve "Hızlı bak" düğmesi yok.

## Review Focus

1. **Tek fotoğraflı / fotoğrafsız ilan:** geçiş yerine hafif yakınlaşma; fotoğrafsız kartta yer tutucu, kayma yok (CLS).
2. **Marka ve durum yok:** eski ilanda boş satır bırakılmaz; kart yüksekliği ızgarada eşit.
3. **Hızlı bak:** klavyeyle açılır ve kapanır (Esc), odak düğmeye döner; ilan kalkmışsa (404) pencere hata metni gösterir.
4. **Mega menü:** klavye (Tab, Enter, Esc), dokunmatikte tıklamayla açılır; dar ekranda yatay kayan şerit olarak kalır.
5. **Satıcının diğer ürünleri:** bulunulan ilan listede yok; satıcının başka ilanı yoksa bölüm çizilmez.

---

### Task 1: Yapılandırma ve API — kart bilgileri

**Files:** `packages/config/src/listing-card-fields.config.ts` (+test), `apps/api/src/search/{search-document,search-index,search-query,search.service}.ts`, `apps/api/src/listings/listings.service.ts`, specler, `apps/web/src/lib/listing-api.ts`.

- [ ] `CARD_FIELDS`: `secondHand: { brand: 'brand', condition: 'condition' }`, `fashion: { brand: 'brand', condition: 'condition', size: 'size' }`; `cardFieldsForCategoryKey(key)`.
- [ ] Belge: `freeShipping` (shippingPayer SELLER ve teslimatta kargo), eşleme 7.
- [ ] Arama kartı: `photos` her zaman; `favoriteCount`; `freeShipping`; `CARD_FIELDS` kökünde `facts` (seçim etiketli, metin olduğu gibi). Test: int-spec'te fashion ilanı marka/durum/beden ile döner.
- [ ] İlan görünümü: `favoriteCount`.

### Task 2: Web — ikinci el kartı ve "Hızlı bak"

**Files:** `components/secondhand/{product-card,quick-look}.tsx`, `lib/product-card.ts` (+test), `search-results.tsx`, ana sayfa/dünya ızgaraları, locale.

- [ ] Kart: 3:4 görsel, sağ üstte kalp + sayı, BÜYÜK HARF marka, 2 satır başlık, fiyat, durum ve "Kargo bedava" / "Güvenli Öde" çipleri. `data-testid="listing-card"` korunur.
- [ ] Fare üstünde (yalnızca `hover: hover`): 4 px kalkış, ikinci fotoğrafa geçiş (opacity); tek fotoğrafta `scale-105`. "Hızlı bak" düğmesi altta belirir.
- [ ] Hızlı bak: `<dialog>`; kart verisiyle anında açılır, kaydırmalı fotoğraflar, fiyat, bilgiler, "İlana git". Esc ve odak geri dönüşü.
- [ ] Şablonu `grid` olan dünya köklerinde arama sonucu ve dünya sayfası bu kartı kullanır.

### Task 3: Web — mega menü

**Files:** `components/world/mega-menu.tsx`, dünya şeridi kullanan yerleşim, locale.

- [ ] `grid` dünyasında şerit: ilk seviye alt kategoriler (Kadın, Erkek, Çocuk, Ayakkabı, Çanta, Elektronik, Ev …). Her biri açılır düğme; panel iki sütun alt kategoriler. Fare üstünde ve tıklamayla açılır; Esc kapatır; `aria-expanded`.

### Task 4: Web — ürün ilan sayfası

**Files:** `components/secondhand/product-detail.tsx`, `[slug]/page.tsx`, `server/listings.ts` (`loadSellerListings`), locale.

- [ ] Sol: büyük fotoğraf, sayaç (3/12), küçük resimler (mevcut galeri bileşeni genişletilir).
- [ ] Sağ: MARKA + favori sayısı, başlık; fiyat kartı ve çipler (durum, beden, "Teklif verilebilir"); Satın Al (Güvenli Öde) ve Teklif Ver (sohbeti teklif formu açık başlatır); "Alıcı Koruması" kutusu; açılır "Açıklama" ve "Ürün detayları" (`<details>`); satıcı kartı ("Profili gör").
- [ ] Altta "Benzer ürünler" ve "Satıcının diğer ürünleri" (en fazla 8, bulunulan ilan hariç).

### Task 5: E2E, belgeler, kapılar, PR

- [ ] E2E `secondhand.spec.ts`: moda ilanı (marka, durum, iki fotoğraf) yayınlanır; listede kart marka ve çiplerle; fareyle ikinci fotoğraf; Hızlı bak açılır/kapanır; mega menü klavyeyle; ilan sayfasında sayaç, Alıcı Koruması, Teklif Ver, satıcının diğer ürünleri.
- [ ] ADR-0097, ILERLEME (c), kapılar, compose (web api api-seed api-migrate) + reindex (eşleme 7), ekran kontrolü, bağımsız son inceleme, PR.

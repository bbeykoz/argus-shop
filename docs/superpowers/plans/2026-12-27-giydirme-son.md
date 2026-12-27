# Giydirme son — Geçişler, mobil başlık, ölçüm ve demo verisi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Arayüz giydirmeyi bitirmek: karttan ilana akan görsel geçişler, telefonda tek satırlık başlık, ölçülmüş hız ve okunurluk, canlı görünen deneme sitesi.

**Architecture:**

- İki PR: **son1** web (geçişler, mobil başlık, kalan küçük işler, kontrast ve Lighthouse); **son2** demo verisi ve mobil uygulamada oyunlar.
- Geçişler React `ViewTransition` ile (React 19.3, Next 16.5; ek ayar gerekmez). Ad yalnızca tıklanan karta verilir: aynı ilan sayfada iki kez görünebilir ve yüzlerce adlı öğe geçişi yavaşlatır.
- Mobil menü `popover` özniteliğiyle açılır, JavaScript olmadan da çalışır.
- Ölçüm GitHub'da, uçtan uca testlerin kurduğu yığında yapılır. Bilgisayarda hiçbir şey çalışmaz.

**Tech Stack:** Next.js App Router, React ViewTransition, Tailwind 4, Lighthouse CI, Playwright, Prisma, Expo.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.9, 7, 8)

## Global Constraints

- Yeni metin tr/bg/en; sabit metin yok; market ayarı yapılandırmadan.
- "Hareketi azalt" tercihinde geçiş ve menü animasyonu yok.
- `ViewTransition` desteklemeyen tarayıcıda sayfa normal açılır.
- Kontrast: metin 4.5:1, büyük metin ve arayüz öğesi 3:1. LCP < 2.5 sn, CLS < 0.1.
- Mevcut `data-testid` değerleri korunur.
- Demo verisi yalnızca `TRIAL_LOGIN_DOMAIN` doluyken yazılır; gerçek kişi, marka görseli ve oyun görseli içermez.

## Review Focus

1. **Aynı ilan iki yerde:** vitrinde ve listede duran ilana tıklanınca yalnızca tıklanan kart büyür, konsolda yinelenen ad uyarısı çıkmaz.
2. **Yeni sekme ve orta tık:** geçiş hazırlığı bağlantının normal davranışını bozmaz.
3. **Uzun Bulgarca metin, 320 px:** başlık tek satırda kalır, sayfa yana kaymaz.
4. **Klavye ve ekran okuyucu:** menü Esc ile kapanır, odak düğmeye döner.
5. **Demo komutunun ikinci çalışması:** sipariş, soru ve yorum çoğalmaz; defter dengede kalır.

---

## son1 — Web

### Task A: Reklam yerlerinin işareti (proje sahibinin eki, 27.12.2026)

**Files:** Create `apps/web/src/components/ads/ad-place.tsx`; Modify `lib/ads.ts`, `server/ads.ts`, `ad-area.tsx`, `env.ts`, `globals.css`, `infra/vps/compose.yaml`; Test `lib/ads.test.ts`.

- [ ] `AD_PLACEHOLDERS=true` iken boş yer sınırları, adı ve boyutuyla çizilir: turuncu "Reklam alanı", mavi "Google reklam alanı". Kapalıyken boş yer yine çizilmez.
- [ ] Köşedeki düğme sayfadaki yerleri listeler; satıra basınca sayfa yere kayar. Açılır pencere yeri listede durur.
- [ ] Gösterim sayılmaz, reklam ağının betiği yüklenmez. Yalnızca deneme sunucusunda açıktır.

### Task B: Boş arama kutusunun önerileri (proje sahibinin eki, 27.12.2026)

**Files:** Create `lib/search-start.ts`, `server/search-start.ts`, `app/api/suggest/start/route.ts`, `components/search-start.tsx`; Modify `search-box.tsx`, ana sayfa; Test `lib/search-start.test.ts`, `e2e/search-start.spec.ts`.

- [ ] Başlık araması: mağazalar, önerilen ürünler, indirimdekiler. Ana sayfa araması: dört kategoriden ikişer gerçek ilan.
- [ ] İkisinde de son aramalar; yalnızca tarayıcıda tutulur, silinebilir.

### Task 1: Görsel geçişler

**Files:** Create `apps/web/src/components/transition/{morph.tsx,morph-store.ts}` (+ test); Modify kart bileşenleri (`listing-card-view`, `product-card`, `game-card`, `dense-grid`, `listing-table`), `listing-gallery.tsx`, `game-poster.tsx`, `game-hub.tsx`, `globals.css`; Test `apps/web/e2e/transitions.spec.ts`.

**Interfaces — Produces:** `<MorphSource id kind="listing" | "game">` (tıklanınca adlanır), `<MorphTarget id kind>` (ilan galerisi, oyun sayfası afişi); ad `morph-<kind>-<id>`.

- [ ] Test (RED): birincil tıklamada yalnızca o kaynak adlanır; değiştirici tuşla ya da orta tıkla adlanmaz; ikinci tıklama öncekinin adını bırakır.
- [ ] E2E: ikinci el kartından ilana geçişte `::view-transition-group(morph-listing-…)` animasyonu oluşur; oyun afişinden oyun sayfasına aynısı; "hareketi azalt" açıkken oluşmaz.
- [ ] Commit `feat(web): morph covers into the listing page`.

### Task 2: Telefonda tek satır başlık ve menü

**Files:** Create `apps/web/src/components/mobile-menu.tsx`; Modify `site-header.tsx`, `globals.css`, `packages/i18n/locales/*/web.json`; Test `apps/web/e2e/mobile-header.spec.ts`.

- [ ] Düzen (`< md`): birinci satır logo, sepet, bildirim, İlan ver, menü düğmesi; ikinci satır tam genişlik arama. `md` ve üstü değişmez.
- [ ] Menü: dört dünya (kendi simgesi ve rengiyle), hesap ve iletiler ya da Giriş ve Üye ol, dil, tema, çıkış. Yandan kayarak açılır.
- [ ] E2E (320, 360, 390 px; tr ve bg; girişli ve girişsiz): birinci satır tek satırdır, sayfa yana kaymaz, Esc kapatır ve odak döner, dil değişir, JavaScript kapalıyken açılır.
- [ ] Commit `feat(web): single row header and menu on phones`.

### Task 3: a parçasından kalan küçük işler

- [ ] Arama ve kayıtlı aramada "popüler" sıralaması; ana sayfadaki popüler şeridinde "tümünü gör".
- [ ] Ana sayfaya canonical; Windows ve Linux'ta Ctrl+K ipucu; kategori önerisi yeni adrese gider; kullanılmayan `home.heroTitle` silinir.
- [ ] Commit `feat(web): popular sort in search and home leftovers`.

### Task 4: Kontrast ve Lighthouse

**Files:** Modify `packages/ui/src/contrast.test.ts`, `.github/workflows/ci.yml`; Create `apps/web/lighthouse/{config.json,pages.mjs}`; ADR `docs/adr/0110-giydirme-son.md`.

- [ ] Kontrast testine eksik belirteç çiftleri ve saydam kartın zeminle karışmış rengi eklenir.
- [ ] Erişilebilirlik (kontrast dahil) 14 sayfada: ana sayfa, dört dünya, dört liste, dört ilan türü, Bulgarca ana sayfa. Kontrast hatası CI'yı kırar.
- [ ] Hız dört sayfada, üçer ölçümün ortancası: masaüstü profilinde LCP < 2.5 sn ve CLS < 0.1 CI'yı kırar. Telefon profili raporlanır: paylaşılan CI makinesinde yavaş telefon benzetimi oynaktır.
- [ ] Baloncuk açık ve kapalı farkı ölçülüp ADR'ye yazılır. Çıkan sorunlar düzeltilir.
- [ ] Commit `test: contrast and lighthouse budgets`; PR.

## son2 — Demo verisi ve mobil oyunlar

### Task 5: Canlı görünen deneme sitesi

**Files:** Create `apps/api/src/demo/demo-activity.ts` (+ spec); Modify `demo-seed.ts`, `demo-content.ts`; Test `apps/api/test/demo-seed.int-spec.ts`.

- [ ] Test (RED): iki kez çalıştırınca sayılar aynı; defterde borç ve alacak eşit; teslim süresi ucu en az üç satır döner.
- [ ] Tamamlanmış dijital siparişler (son 30 gün, farklı teslim süreleri), değerlendirmeler, sorular ve cevaplar, favoriler, fiyatı düşen ilanlar, mağaza takipçileri. TR ve BG kendi dilinde.
- [ ] Commit `feat(api): activity in the demo data`.

### Task 6: Mobil uygulamada Tüm Oyunlar ve oyun sayfası

**Files:** Create `apps/mobile/src/app/games.tsx`, `apps/mobile/src/app/game/[value].tsx`, `apps/mobile/src/components/game-tile.tsx` (+ ekran testleri); Modify keşif ekranı, `mobile.json`.

- [ ] Aranabilir oyun ızgarası (yüklenen afiş, yoksa oyunun renginde karo ve adı), oyun sayfasında sayılı tür çipleri ve ilanlar. Yasak oyunda hesap türü yok.
- [ ] Commit `feat(mobile): games screen and game page`.

### Task 7: Deneme sunucusu ve kapanış

- [ ] Deneme sunucusuna yeni sürüm, demo verisi, arama dizini. TR ve BG giriş denemesi.
- [ ] 1440 ve 390 px ekran görüntüleri (TR ve BG), `code-review` high, ILERLEME, PR.
- [ ] Giydirme "Tamam" olur; sıra proje sonu bağlama listesine (A–E) gelir.

## Bu parçada olmayanlar

- Tarayıcının geri düğmesinde geçiş animasyonu yok: Next.js bunu desteklemiyor.
- Gerçek logo (proje sahibinden gelecek).
- Yük testi (proje sonu bağlaması).

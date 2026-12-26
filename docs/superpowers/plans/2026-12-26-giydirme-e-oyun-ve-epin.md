# Giydirme e — Oyun ve e-pin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Oyun dünyası kendi yüzüne kavuşur: oyun afişleri, oyun sayfaları, tam oyun ve platform listesi, gerçek siparişlerden canlı teslim süresi ve oyuna uygun ilan sayfası.

**Architecture:**

- Üç parça, üç ayrı PR: **e1** katalog, afişler ve "Tüm Oyunlar"; **e2** oyun sayfası, oyun kartı ve teslim sayacı; **e3** ilan sayfası ve Soru-Cevap.
- `game` alanı, her alt kategoride ayrı durmak yerine `digital` köküne taşınır. Tek liste olur ve kök kategoride oyuna göre süzme ile sayım kendiliğinden çalışır. `platform` (Steam, Netflix…) aynı listeye katılır.
- Oyun sayfası ayrı bir adres değildir: `/tr/e-pin-ve-oyun/valorant`. Aynı ilanların iki adresi olmaz; `hreflang` ve canonical hazırdır. Alt kategorisi `/tr/e-pin-ve-oyun/oyun-hesabi/valorant`.

**Tech Stack:** Prisma, NestJS, Elasticsearch, sharp, S3/R2, Next.js App Router, next-intl, Expo, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md` (6.8); ADR-0037…0041 (dijital teslim), ADR-0059 (reklam), ADR-0094 (dünyalar), ADR-0104 (ortak seçenek listesi).

## Spec'ten sapmalar (proje sahibinin onayına)

- Adres `/oyun/valorant` değil, kategori yolu (yukarıdaki gerekçe).
- `iconKey` yok: simge, yüklenen afişten üretilir; oyun başına tek görsel yüklenir.
- PvP sunucuları `server` alanına değil yeni `gameServer` alanına yazılır: `server` serbest metindir ve başka oyunlarda kullanılır.

## Global Constraints

- Yeni metin tr/bg/en; market'e özgü ayar yapılandırmadan; `if (market === …)` yok. Yeni ayarın yönetim paneli etiketi de yazılır.
- Oyunların kapak görselleri telifli olabilir: depoya hiçbir oyun görseli girmez, referans ekran görüntüleri kullanılmaz. Görsel yüklenene kadar kendi çizimimiz afişler gösterilir.
- "Sponsorlu" ve reklam karoları "Reklam" etiketi ve reklamveren bilgisiyle çıkar (DSA md. 26; ADR-0059).
- Teslim süresi yalnızca gerçek siparişlerden; veri azsa hiç gösterilmez. Alıcı, satıcı ve sipariş kimliği yanıtlarda yoktur.
- Yeni ilan alanları isteğe bağlıdır: yayındaki ilanlar düzenlenirken hata vermez.
- "Hareketi azalt" tercihinde eğilme, parıltı ve kayan bant durur.

## Review Focus

1. **Eski ilanlar:** `platform` değeri `game` olur; ilan, kayıtlı arama ve arama dizini aynı sonuçları verir.
2. **Yasaklı oyun:** `digital.accountBannedGames` içindeki oyunda hesap ilanı yine verilemez; oyun sayfasında "Hesap" karosu görünmez.
3. **Az veri:** üç teslimattan azı olan ilanda sayaç yok; tek gecikmiş sipariş ortalamayı bozmaz (ortanca).
4. **Panelden eklenen oyun:** türü ve görseli olmayan oyun da düzgün afiş, adres ve sayfa alır.
5. **Bozuk ya da büyük görsel:** yükleme anlaşılır hata verir, eski afiş kalır.

---

## e1 — Katalog, afişler ve Tüm Oyunlar

### Task 1: Ortak oyun listesi

**Files:** Create `apps/api/src/catalog/seed/games.data.ts` (+ spec), `apps/api/prisma/migrations/<tarih>_games_catalog/migration.sql`; Modify `catalog.data.ts`, `apps/api/prisma/schema.prisma`, `bench-generator.ts`; Test `apps/api/test/catalog.int-spec.ts`.

**Interfaces — Produces:** `GAMES: readonly SeedOption[]`; `digital` kökünde `game` (SELECT, zorunlu, süzülür) ve `gameServer` (SELECT, `dependsOn: 'game'`, isteğe bağlı); `AttributeOption.imageKey String?`, `AttributeOption.addedAt DateTime?` (yalnızca panelden eklenince dolar), `Category.imageKey String?`.

- [ ] Test (RED): liste spec 6.8'deki bütün oyun ve platformları içerir, değerler tekildir; bugünkü `game` ve `platform` değerlerinin hepsi durur; `metin2-pvp` altında 14 sunucu.
- [ ] Test (RED, int): geçişten sonra `platform: 'steam'` ilanı `game: 'steam'`; `a.platform` süzgeçli kayıtlı arama `a.game`; eski alan kayıtları kalmaz; tohum ikinci çalışmada bir şey eklemez.
- [ ] Commit `feat: one shared game list for the digital category`.

### Task 2: Yeni türler ve hesap alanları

**Files:** Modify `catalog.data.ts`, `packages/i18n/locales/*/web.json`; Test `catalog.data.spec.ts`, `digital-codes.service.spec.ts`.

**Interfaces — Produces:** `digital.{topUp,cdKey,software,socialMedia,freelance,adSales,randomAccounts,other}`; `digital.gameAccount` alanları `accountRegion`, `firstMail`, `mailTransfer`, `nameChange`, `phoneVerified`.

- [ ] Test (RED): sekiz tür iki markette ve üç dilde açık. Teslim: Random Hesaplar anında ya da elle; ID Yükleme, Sosyal Medya, Freelancer ve Reklam Satışı yalnızca elle. Freelancer, Yazılım ve Diğer'de `game` isteğe bağlı.
- [ ] Sosyal medya türü panelden market bazında kapatılabilir; `docs/ILERLEME.md` E bölümüne avukat maddesi.
- [ ] Commit `feat: new digital categories and account details`.

### Task 3: Afişler

**Files:** Create `packages/config/src/games.config.ts` (+ test), `apps/web/src/components/games/{game-poster,poster-art}.tsx` (+ test), `apps/api/src/catalog/catalog-images.service.ts` (+ spec); Modify `catalog-admin.controller.ts`, `catalog.service.ts`, `apps/admin/src/components/catalog/{option-panel,category-form}.tsx`.

**Interfaces — Produces:** `gameArt(value: string): { genre: GameGenre; hue: number }` (`GameGenre = 'shooter' | 'mmo' | 'moba' | 'racing' | 'sports' | 'sandbox' | 'social' | 'streaming' | 'wallet' | 'other'`); `POST /v1/admin/:market/catalog/{options,categories}/:id/image/upload-url` ve `PUT|DELETE …/image`; `<GamePoster game size>`.

- [ ] Test (RED): aynı oyun her zaman aynı renk ve sahneyi alır; listede olmayan oyun `other` sahnesiyle renk alır; afişte oyun adı her üç dilde taşmaz.
- [ ] Test (RED): JPEG/PNG/WebP, en az 600×800 kabul; sharp ile 600×800 ve 96×96 WebP üretir; bozuk, küçük ya da 5 MB üstü dosya reddedilir ve eski afiş kalır; denetim kaydı yazılır.
- [ ] **Şaşırtma:** on türe on ayrı çizim sahne (nişangâh ve duman, ejderha kapısı, neon pist…). Fareyle afiş üç boyutlu eğilir ve holografik parıltı imleci izler.
- [ ] Commit `feat: game posters with generated artwork and admin uploads`.

### Task 4: Tüm Oyunlar sayfası

**Files:** Create `apps/web/src/components/games/{games-world,game-wall,game-hero}.tsx` (+ test), `apps/api/src/catalog/games.service.ts` (+ spec); Modify `apps/web/src/app/[locale]/explore/[world]/page.tsx`, `packages/config/src/{schema,markets.config}.ts`; E2E `apps/web/e2e/games.spec.ts`; ADR-0106.

**Interfaces — Produces:** `GET /v1/games` → `{ value, name, imageUrl, iconUrl, count, isNew, isPopular }[]`; market ayarı `games: { popularCount: 12, newDays: 30 }`; reklam yeri `GAMES_SPONSORED`, biçim `GAME_POSTER` (600×800, `DIRECT`).

- [ ] Test (RED): sayılar aramanın sayılarıyla aynı; "Popüler" ilan sayısına, "Yeni" `addedAt` tarihine göre; kapalı kategorinin ilanı sayılmaz.
- [ ] Sayfa: solda başlık ve arama, sağda süzülen afişler; altında tür şeridi (ID Yükleme, CD Key…), A–Z ve afiş duvarı. Arama yazdıkça duvar süzülür; JavaScript'siz bütün oyunlar bağlantıdır.
- [ ] Bütün kontroller, yerel yığın, yeniden dizinleme, ekran görüntüleri, `code-review` high, PR.

---

## e2 — Oyun sayfası, kart ve teslim sayacı

### Task 5: Teslim süresi

**Files:** Create `apps/api/src/digital/delivery-stats.service.ts` (+ spec); Modify `search-source.ts`, `search-document.ts`, `search-index.ts` (eşleme 9), `search.service.ts`, `digital` ayarı; Test `apps/api/test/search.int-spec.ts`.

**Interfaces — Produces:** kartta ve ilanda `delivery: { instant: boolean; medianSeconds: number | null }`; `GET /v1/digital/recent-deliveries` → `{ game, category, seconds, deliveredAt }[]` (en çok 12); ayar `digital.deliveryStats: { windowDays: 30, minOrders: 3 }`.

- [ ] Test (RED): `paidAt`–`deliveredAt` ortancası; önce ilanın, azsa satıcının aynı türdeki siparişleri; iptal ve aracılı siparişler sayılmaz; yanıtta kişi, ilan ve sipariş kimliği yok.
- [ ] Commit `feat: median delivery time from real orders`.

### Task 6: Oyun kartı

**Files:** Create `apps/web/src/components/games/{game-card,delivery-badge}.tsx` (+ test); Modify `search-results.tsx`, `digital-showcase.tsx`, dünya sayfası.

- [ ] Kart: kapak, sol üstte "Vitrin", sol altta oyun etiketi, fiyat, satıcı ya da mağaza adı ve puanı, "19 dk önce", anında teslimde ⚡ ve "ortalama teslim: 2 dk". Vitrin kartı altın çerçeveli.
- [ ] Commit `feat(web): game listing card`.

### Task 7: Oyun sayfası

**Files:** Create `apps/web/src/components/games/{game-hub,delivery-ticker}.tsx` (+ test); Modify `[...path]/page.tsx`, `server/search-pages.ts`, `server/sitemap.ts`; E2E `games.spec.ts`; ADR-0107.

- [ ] Test (RED): `/tr/e-pin-ve-oyun/valorant` oyun sayfasıdır; oyun adıyla aynı adlı alt kategori varsa kategori kazanır; ilanı olmayan oyun sayfası `noindex`.
- [ ] Sayfa: kapak ve açıklama, sayılı tür karoları, "Güvenli İşlem" ve "Anında Teslimat" kutuları, tür çipleri, arama, sıralama, ilan ızgarası. Kapağın rengi sayfanın zeminine yayılır.
- [ ] **Şaşırtma:** "Son teslimatlar" bandı gerçek siparişlerden akar: "Valorant E-pin, 38 saniyede teslim edildi". Üçten az teslimat varsa bant yok.
- [ ] Bütün kontroller, yeniden dizinleme, ekran görüntüleri, `code-review` high, PR.

---

## e3 — İlan sayfası ve Soru-Cevap

### Task 8: Oyun ilan sayfası

**Files:** Create `apps/web/src/components/games/{game-detail,account-tiles}.tsx` (+ test); Modify `listing/[slug]/page.tsx`; E2E `games.spec.ts`.

- [ ] Üç sütun: görsel; başlık ve bilgi tablosu (ilan no, yayın, teslim süresi, güncellenme, kalan süre); satıcı ve fiyat kutusu (stok, adet, satın al). Hesap ilanında simgeli kutucuklar: bölge, sunucu, rank, seviye, ilk mail, mail devri. Sekmeler: Açıklama, Değerlendirme, Güvenli Ticaret, Soru-Cevap.
- [ ] Reklam yerleri ve `data-testid`'ler korunur; boş alanın kutucuğu çizilmez.
- [ ] Commit `feat(web): game listing page`.

### Task 9: Soru-Cevap

**Files:** Create `apps/api/src/listings/listing-questions.{controller,service}.ts` (+ spec), geçiş `<tarih>_listing_questions`, `apps/web/src/components/listing/questions.tsx`; Modify `privacy-jobs.service.ts`, bildirim şablonları, `apps/mobile/src/app/listing/*`.

**Interfaces — Produces:** `ListingQuestion { id, listingId, askerMarket, askerId, text, answer?, status }`; `GET|POST /v1/listings/:id/questions`, `POST /v1/questions/:id/answer`.

- [ ] Test (RED): IBAN, telefon ve dış bağlantı içeren soru ve cevap yayımlanmaz, uyarı döner; soran kişinin adı kısaltılır ("B*** K."); yalnızca satıcı cevaplar; engellenen ve yaptırımlı hesap soramaz; hesap silinince soru anonimleşir; dakikada soru sınırı.
- [ ] Bildirim: satıcıya yeni soru, sorana cevap (üç dilde). Şikâyet ve moderasyon mevcut akışla.
- [ ] Commit `feat: public questions on listings`.

### Task 10: Mobil ve doğrulama

**Files:** `apps/mobile/src/components/discovery/*`, `docs/adr/0108-*.md`, `docs/ILERLEME.md`.

- [ ] Mobil: yeni türler ve oyun süzgeci, kartta teslim rozeti, ilanda bilgi kutucukları ve soru-cevap. Mobilde ayrı oyun duvarı yok; "son" parçasına yazılır.
- [ ] Bütün kontroller, yerel yığın, ekran görüntüleri (1440 ve 390 px, TR ve BG), `code-review` high, PR.

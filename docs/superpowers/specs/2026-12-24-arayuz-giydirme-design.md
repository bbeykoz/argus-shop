# Arayüz giydirme: dört dünya, tek Argus kabuğu

- Tarih: 24.12.2026
- Durum: onaylandı (24.12.2026)
- Kapsam: web sitesi (`apps/web`); mobil uygulama ayrı bir adımda aynı tasarımla
- Referans görseller: `~/Desktop/argus-referans/` (42 ekran görüntüsü). Repoya konmaz: repo herkese açık ve görseller o sitelere ait.

## 1. Amaç ve neden

Argus tek çatıda dört farklı alışveriş alışkanlığını birleştiriyor. Her birinin Türkiye'de alıştığı bir sitesi var. Proje sahibi her segmentin kendi tanıdık düzenini görmesini istiyor:

| Dünya                        | Referans           | Alınacak                                                                                                            |
| ---------------------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------- |
| Vasıta ve emlak (genel ilan) | sahibinden         | sayılı kategori ağacı, sık vitrin ızgarası, tablo satırlı liste, bilgi tablolu ilan sayfası                         |
| İkinci el                    | dolap              | büyük fotoğraflı kart, marka/durum/kargo satırı, fiyat kartlı ilan sayfası, "satıcının diğer ürünleri"              |
| Mağazalar                    | trendyol           | kartta mağaza adı + mavi tik, puan, kampanya şeridi, mağaza kutusu ve mağaza sayfası                                |
| Oyun ve e-pin                | itemci + itemsatis | koyu tema, oyun poster karoları, oyun sayfası + alt kategori karoları, satıcı avatarlı kart, hesap bilgisi ızgarası |

Sahibin cümlesi: "Sonunda gerçekten beni şaşırtmanı bekliyorum." Başarı ölçütü şudur: sahibi siteyi açtığında hem tanıdık hem kendine özgü, canlı bir pazar yeri görmeli. Her dünyada ilanlar ön planda olmalı.

## 2. Hedefler, hedef olmayanlar, kaçınılacaklar

**Hedefler**

- Turuncu üst ve alt şerit, gri orta alan.
- Orta alanın arkasında saydam koyu gri baloncuklar yukarı doğru süzülür.
- Ana sayfada dünya seçimi; altında kategoriler, popüler ve vitrin ilanları (kategoriden bağımsız).
- Dört dünyanın liste ve ilan sayfaları kendi referans düzeninde.
- itemsatis/itemci'deki tüm oyun ve platform kategorileri katalogda olur.
- Tüm metinler üç dilde. Kiril karakterler düzgün görünür. TR ve BG aynı koddan çalışır.

**Hedef olmayanlar**

- Mobil uygulama: ayrı adımda yapılır.
- Logo: sahibi daha sonra gönderecek. Şimdilik geçici yazı logosu kullanılır, tek yerden değişir.
- Dış sağlayıcı bağlantıları: proje sonu listesi A–E'de kalır.

**Kaçınılacaklar.** Teknik olarak çalışsa bile aşağıdakiler başarısızlık sayılır:

- Referans sitelerin birebir kopyası. Logo, görsel, marka, birebir renk ya da birebir yazı kopyalanmaz; düzen desenleri alınır, Argus markası korunur.
- Başka sitelerin sunucusundan görsel çekmek (hotlink).
- Baloncukların ilanların önüne geçmesi, okumayı zorlaştırması ya da sayfayı yavaşlatması. LCP < 2.5 sn kalır.
- Mevcut akışları bozmak: Güvenli Öde, teklif, mesaj, ilan verme, mağaza yönetimi, yönetim paneli. Mevcut `data-testid`'ler korunur.
- Market'e göre koddan dallanma. Dünya → kategori eşlemesi yapılandırmadan okunur.

## 3. Kısıtlar

- Kurallar CLAUDE.md'den gelir:
  - i18n: `next-intl`, ICU, `pnpm i18n:check`, ESLint `no-literal-string`.
  - Para `formatMoney` ile, tarih `formatDate` ile gösterilir.
  - Market ayarları yalnızca `packages/config`'ten okunur.
- Tasarım belirteçleri yalnızca `packages/ui/src/styles.css` içinde. Yönetim paneli de bu dosyayı kullanır, bu yüzden yeni palet orada da çalışmalı.
- Kontrast WCAG AA:
  - normal metin 4.5:1;
  - büyük metin ve arayüz öğeleri 3:1.
- Hareket: `prefers-reduced-motion` açıksa baloncuklar durur, sayfa geçiş animasyonları kapanır.
- Çerez: dünya tercihi işlevsel bir tercih çerezidir (tema çerezi gibi). Reklam ve analitik izninden bağımsızdır.
- Sahibinin kararıyla sosyal medya etkileşimi (takipçi, beğeni, abone), rastgele hesap, reklam satışı, freelancer ve Metin2 PvP sunucusu kategorileri de eklenir.
  - Bu kategorilerin platform kurallarına, DSA'ya ve fikrî haklara aykırı olma riski sahibine anlatıldı; sahibi yine de istedi.
  - Bu kategoriler market bazında kapatılabilir kalır.
  - Proje sonu listesinin E (hukuk) bölümüne avukata sorulacak bir madde olarak yazılır.

## 4. Yaklaşımlar

| Yol                           | Ne                                                                                                     | Artısı / eksisi                                                                                               | Karar       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- | ----------- |
| 1. Parça parça, gerçek sitede | Beş parça (a–e). Her biri gerçek Next.js sitesinde, demo verilerle yapılır ve localhost'ta gösterilir. | Erken geri bildirim alınır, iş tekrarlanmaz, gerçek veri kullanılır. Görünüşün tamamı ancak e bitince oturur. | **Seçildi** |
| 2. Önce tıklanabilir maket    | Tüm görünüm ayrı HTML maket olarak çizilir, sonra siteye taşınır.                                      | Tümü erken görülür, ama iş iki kez yapılır ve maket gerçek veriyi göstermez.                                  | Hayır       |
| 3. Hepsi tek seferde          | Beş parça birlikte biter, en sonda gösterilir.                                                         | Yön düzeltme şansı yok; tek dev PR CI'da ve incelemede zorlanır.                                              | Hayır       |

Kabuk konusunda iki seçenek vardı:

- **A:** Tek Argus kabuğu; dünyaya göre menü şeridi ve sayfa şablonları değişir.
- **B:** Her dünya ayrı bir alt site gibi görünür.

Sahibi **A**'yı seçti.

## 5. Sahibinin verdiği kararlar

1. **Kabuk:** A. Tek kabuk; dünyaya göre menü şeridi, liste ve ilan şablonları değişir. Oyun dünyasında gri alan koyulaşır.
2. **Renkler:** Üst ve alt şerit turuncu. Orta alan gri. Arkada saydam, daha koyu gri baloncuklar yukarı süzülür. Tekrar eden bir video etkisi verir. Ön planda her zaman ilanlar durur.
3. **Ana sayfa:** Ziyaretçi dünyasını kendi seçer. Aşağı kaydırınca kategoriden bağımsız popüler ve vitrin ilanları görünür. "Karmaşıklığa gerek yok."
4. **Kategoriler:** itemsatis/itemci'deki kategorilerin hepsi alınır (bkz. 3. bölüm). Kategori görselleri bizim depomuzda tutulur.
5. **Mağazalar:** Mağaza adı kartta ve ilan sayfasında trendyol'daki gibi görünür.
6. **Yol:** Parça parça, gerçek sitede.
7. **Sepet:** "Sepete Ekle" yalnızca mağaza ürünlerinde (trendyol mantığı).
8. **Yönetim paneli:** yeni renkleri ve baloncukları alır.

## 6. Tasarım

### 6.1 Renk ve belirteçler

Lacivert/turkuaz palet turuncu/koyu gri ile değişir. Değerler başlangıç önerisidir; kontrast denetimiyle ayarlanır (bkz. 7).

| Belirteç                         | Açık tema                         | Koyu (oyun) tema          | Kullanım                                                                  |
| -------------------------------- | --------------------------------- | ------------------------- | ------------------------------------------------------------------------- |
| `--argus-band` (yeni)            | `#F97316` → `#EA580C` gradyan     | aynı                      | üst ve alt şerit zemini                                                   |
| `--argus-band-foreground` (yeni) | `#1F2329` (koyu antrasit)         | aynı                      | şerit üstündeki yazı ve ikonlar. Beyaz yazı turuncu üstünde AA'yı geçmez. |
| `--argus-background`             | `#E4E6EA` (orta gri)              | `#1E2126`                 | orta alan                                                                 |
| `--argus-bubble` (yeni)          | `#3A3F47`, %10–16 opaklık         | `#0B0D10`, %35–45 opaklık | baloncuklar                                                               |
| `--argus-card`                   | `#FFFFFF`                         | `#2A2E35`                 | ilan kartları. Baloncukların üstünde opak yüzey.                          |
| `--argus-primary`                | `#C2410C` (beyaz metinle ≥ 4.5:1) | `#FB923C`                 | ana düğmeler (İlan Ver, Satın Al)                                         |
| `--argus-foreground`             | `#1F2329`                         | `#ECEEF1`                 | metin                                                                     |
| `--argus-trust`                  | mevcut yeşil/turkuaz korunur      | mevcut                    | Güvenli Öde, doğrulama rozetleri                                          |
| `--argus-price` (yeni)           | `#B91C1C`                         | `#FDBA74`                 | ikinci el ve mağaza fiyatı (dolap/trendyol'daki kırmızı fiyat deseni)     |

Kullanıcının mevcut tema seçimi (açık/koyu/sistem) diğer dünyalarda geçerli kalır: koyu seçen kullanıcı turuncu şerit ve koyu gri orta alan görür. Oyun dünyası her zaman koyudur. Yönetim paneli aynı belirteçleri (turuncu/gri) ve baloncuk katmanını alır (sahibinin kararı).

Yazı tipi Inter olarak kalır (Kiril destekli). Başlıklarda daha ağır ağırlık (700–800) ve sıkı harf aralığı kullanılır.

### 6.2 Kabuk

```
┌───────────── TURUNCU ŞERİT (header) ─────────────┐
│ ARGUS  [Kategoriler ▾]  [ ara… ⌘K          ]  ✉ 🔔 ☆  Giriş  [İlan Ver] │
├──────────── dünya menü şeridi (açık gri cam) ────┤
│ Otomobil · Emlak · Yedek Parça · İş Makinesi …    │
├──────────── GRİ ORTA ALAN + baloncuklar ─────────┤
│         (içerik: opak kartlar, ilanlar)          │
├───────────── TURUNCU ŞERİT (footer) ─────────────┤
```

- **Baloncuk katmanı:** tek bir `<div aria-hidden>`, `position: fixed`, `z-index: -1`, `pointer-events: none`.
  - 10–14 adet bulanık (`filter: blur`), farklı boy ve hızda daire.
  - Yalnızca `transform` ve `opacity` animasyonu, GPU'da.
  - 20–45 sn süren döngüyle aşağıdan yukarı süzülür ve yatayda hafif salınır.
  - JavaScript yok, sunucuda üretilir.
  - `prefers-reduced-motion` açıkken durur; sekme arka plandayken tarayıcı zaten durdurur.
- **Komut paleti arama:** header'daki kutuya tıklanınca ya da ⌘K / Ctrl+K basılınca açılır (itemsatis ve trendyol deseni).
  - Gruplar: öneriler, kategoriler, oyunlar, mağazalar.
  - Kaynak mevcut `/v1/search/suggest`. Klavyeyle gezilir.
- **Kategoriler mega menüsü:**
  - Solda dünyalar ve kök kategoriler, sağda alt kategoriler.
  - Oyun dünyasında sağ taraf ikonlu oyun listesidir; arama kutusu ve A–Z sırası vardır (itemsatis deseni).
- **Alt şerit:** turuncu, mevcut footer içeriği (yasal bağlantılar, çerez ayarları) yeni düzende.

### 6.3 Dünyalar (yapılandırma)

`packages/config/src/worlds.config.ts` (yeni):

| id            | Ad (tr)        | Kök kategori anahtarları                                                 | Liste şablonu | Tema |
| ------------- | -------------- | ------------------------------------------------------------------------ | ------------- | ---- |
| `classifieds` | Vasıta & Emlak | vehicles, realEstate, parts, machinery, services, lessons, jobs, animals | `table`       | açık |
| `secondhand`  | İkinci El      | secondHand, fashion                                                      | `grid`        | açık |
| `stores`      | Mağazalar      | tüm fiziksel kategoriler, `store=true` filtresiyle                       | `store`       | açık |
| `games`       | Oyun & E-pin   | digital                                                                  | `game`        | koyu |

- **Benim kararım:** hizmet, iş, ders ve hayvan ilanları sahibinden düzeniyle `classifieds` dünyasında. Sahibinden de bunları aynı yerde gösteriyor.
- **Adresler:** her dünyanın yerelleştirilmiş bir adresi var. Örneğin TR `/vasita-emlak`, `/ikinci-el`, `/magazalar`, `/oyun`; BG transliterasyonlu slug.
- **SEO:** sayfa `hreflang` ve site haritasına girer.

### 6.4 Ana sayfa ve dünya seçimi

```
┌────────────────────────────────────────────────────────┐
│  Bugün ne arıyorsun?                                   │
│ ┌──────────┐┌──────────┐┌──────────┐┌──────────┐       │
│ │ VASITA & ││ İKİNCİ   ││ MAĞAZA-  ││ OYUN &   │       │
│ │ EMLAK    ││ EL       ││ LAR      ││ E-PİN    │       │
│ │ 12.430   ││ 8.210    ││ 340 mağ. ││ 5.120    │  ← canlı ilan sayısı
│ │ ▸ şerit  ││ ▸ şerit  ││ ▸ şerit  ││ ▸ şerit  │  ← o dünyadan kayan gerçek ilan fotoğrafları
│ └──────────┘└──────────┘└──────────┘└──────────┘       │
├────────────────────────────────────────────────────────┤
│ Kategoriler (ikonlu, sayılı ızgara)                     │
│ Popüler ilanlar (yatay kaydırma)                        │
│ Vitrin ilanları (sık ızgara)                            │
│ Son gezilenler (mevcut)                                 │
└────────────────────────────────────────────────────────┘
```

- **Panel davranışı:**
  - Masaüstünde fareyle üzerine gelinen panel genişler (flex-grow), diğerleri daralır.
  - Genişleyen panelde o dünyanın gerçek ilan fotoğrafları yavaşça kayar.
  - Arka plandaki baloncukların tonu o dünyaya doğru hafifçe değişir.
  - Mobilde 2×2 ızgara, dokununca girilir.
- **Tercih çerezi:** seçim `argus_world` çerezine yazılır.
  - Sonraki ziyarette `/` sunucuda o dünyanın adresine yönlendirir.
  - Logo `/?sec=1` adresine gider: seçim ekranını gösterir ve yönlendirmeyi atlar.
  - Arama motoru botları çerez taşımadığı için her zaman seçim ekranını görür.
- **"Popüler":** yeni `popular` sıralaması.
  - Puan son 7 günün favori ve görüntüleme sayısından hesaplanır, arama dokümanına yazılır.
  - Tam formül builder'a bırakılmıştır.
  - "Vitrin" mevcut `/v1/search/showcase` uç noktasından gelir.

### 6.5 Vasıta ve emlak (sahibinden deseni)

**Kategori/dünya ana sayfası**

- Solda sayılı kategori ağacı: "Otomobil (359)" biçiminde.
- Sağda sık vitrin ızgarası:
  - kare fotoğraf, tek satır başlık;
  - üzerine gelince fiyat ve konum belirir.

**Liste**

- Solda filtre sütunu (mevcut `filter-panel`).
- Sağda tablo satırları. Sütunlar kategoriye göre:
  - araçta foto / marka-model / başlık / yıl / km / renk / fiyat / tarih / il-ilçe;
  - emlakta m² / oda.
- Tablo ve galeri görünümü arasında geçiş düğmesi.

**İlan sayfası**

- Kategori yolu.
- Başlık satırı: favori, yazdır, paylaş.
- Üç sütun:
  - sol: büyük fotoğraf ve küçük resim şeridi;
  - orta: fiyat (fiyat geçmişi ikonuyla), il/ilçe/mahalle, iki sütunlu "İlan Bilgileri" tablosu;
  - sağ: satıcı kutusu, Güvenli Öde, güvenlik ipuçları.
- Altta sekmeler: İlan Detayları / Konumu / Teknik Özellikler.
  - Çoklu seçim alanları (donanım) tikli ızgara olarak gösterilir.
  - Seçilmeyenler soluk renkte.
- Dar ekranda tablo satırları sıkı satır kartlarına dönüşür (foto solda, iki satır bilgi).
- Sayfa kayınca üstte sabit bir özet çubuğu belirir: fiyat, km, yıl, satıcı (sahibinden ekran 5 deseni).

**Şaşırtma 1: boyalı / değişen parça şeması**

- Araç ilanında etkileşimli bir SVG araç şeması: her parça orijinal / lokal boyalı / boyalı / değişen.
- İlan verirken parçalara tıklayarak işaretlenir. İlan sayfasında renkli gösterilir.
- Veri modeli:
  - Yeni alan tipi gerekmez.
  - Otomobil kategorisine 13 adet `SELECT` alanı eklenir (`part.hood`, `part.roof`…). Seçenekleri: original, localPaint, painted, replaced.
  - Bu alanlar ortak bir `group: 'bodyParts'` işaretiyle şemada toplanır.
  - Alanlar zorunlu değildir; boş bırakılan parça şemada "belirtilmemiş" görünür.
  - Filtrede "değişensiz" ve "boyasız" hızlı çipleri olur.

**Şaşırtma 2: fiyat geçmişi**

- Fiyatın yanındaki ikona basınca küçük bir fiyat geçmişi grafiği açılır.
- Kaynak mevcut `ListingPriceChange`.

### 6.6 İkinci el (dolap deseni)

**Kart**

- 3:4 fotoğraf.
- Sağ üstte kalp ve favori sayısı.
- Altında sırayla:
  - BÜYÜK HARFLE MARKA;
  - 2 satır başlık;
  - fiyat (`--argus-price`);
  - durum ve "Kargo bedava" / "Güvenli Öde".

**Fare üstünde (şaşırtma 3)**

- Kart 4 px yükselir, gölge derinleşir.
- Fotoğraf ikinci fotoğrafa yumuşakça geçer (cross-fade). Fotoğraf yoksa hafif zoom yapar.
- Altta "Hızlı bak" düğmesi belirir.
- Dokunmatik cihazlarda bu efekt yoktur.

**Menü**

- Kadın / Erkek / Çocuk / Ayakkabı / Çanta & Aksesuar / Elektronik / Ev …
- Açılınca alt kategoriler iki sütunlu mega menüde.

**İlan sayfası**

- Sol: büyük fotoğraf, sayaç (1/12) ve küçük resimler.
- Sağ:
  - MARKA ve favori sayısı, başlık;
  - fiyat kartı ve etiket çipleri (durum, teslim aralığı, "Teklif verilebilir");
  - Satın Al / Teklif Ver;
  - Alıcı Koruması kutusu (Güvenli Öde açıklaması);
  - açılır Açıklama / Ürün detayları;
  - satıcı kartı (avatar, puan, "Dolabı gör" yerine "Profili gör").
- Altta "Benzer ürünler" ve "Satıcının diğer ürünleri".

### 6.7 Mağazalar (trendyol deseni)

**Kart**

- İlk satır: **Mağaza adı** ✓ (mavi tik) + ürün adı.
- Yıldız puanı (yorum sayısı), "X kişi favoriledi", fiyat ve varsa eski fiyat.
- Fotoğrafın altında kampanya şeridi: "Kargo Bedava", "Hızlı Teslimat", doping.

**Liste**

- Üstte hızlı filtre çipleri: Kargo Bedava, Yüksek Puanlı Satıcılar, Güvenli Öde, Hızlı Teslimat.
- Solda filtreler: kategori, marka, fiyat, puan.

**İlan sayfası**

- Sağ sütunda mağaza kutusu:
  - ad, tik, puan rozeti (ör. 9.1);
  - takipçi sayısı ve "Takip Et";
  - "Satıcı soruları";
  - "MAĞAZAYA GİT".
- Ortada fiyat, "Satın Al", "Sepete Ekle" ve "Teklif Ver".
- Sabit özet çubuğu.

**Mağaza sayfası**

- Kapak görseli ve logo, ad, puan, takipçi, "Takip Et".
- Sekmeler: Ürünler / Değerlendirmeler / Hakkında.
- Mağaza içi arama ve ürün ızgarası.

**Gerekenler (API)**

- Kart verisine `store.verified`, `store.rating`, `favoriteCount`, `seller.rating` eklenir.
- Mağaza takibi yoktur. Yeni `StoreFollow` (kullanıcı, mağaza), takip ve bırakma uçları ve takipçi sayısı eklenir.
- Takip edilen mağaza yeni ilan verince bildirim gider. Bildirim altyapısı mevcut.
- Mağaza takibi sahibinin istediği bir şey değil, benim önerim (trendyol'daki "Takip Et" deseni). İstenmezse d parçasından çıkar.
- **Sepet (sahibinin kararı):** "Sepete Ekle" yalnızca mağaza ürünlerinde görünür (trendyol mantığı). Diğer dünyalarda yalnızca "Satın Al" / "Teklif Ver" kalır.
  - Sepette birden çok mağazadan ürün olabilir. Ödeme tek seferde alınır; her ürün için ayrı sipariş ve ayrı escrow kaydı açılır (mevcut sipariş durum makinesi değişmez).
  - Sepet yalnızca aynı market içindir (CLAUDE.md 6.1) ve stok/fiyat ödeme anında yeniden doğrulanır.
  - Sepet ikonu header'da, sayaçla. Ayrıntılı tasarım d parçasının planında.

### 6.8 Oyun ve e-pin (itemci + itemsatis deseni)

- **Tema:** bu dünya `data-theme="dark"` ile açılır. Orta alan `#1E2126`, kartlar `#2A2E35`, vurgu turuncu (itemci deseni).
- **Tüm Oyunlar:**
  - dikey poster karolar (3:4) ve oyun adı;
  - üstte arama ve A–Z;
  - "Popüler", "Yeni" ve "Sponsorlu" rozetleri. Sponsorlu karolar mevcut reklam/doping altyapısına bağlanır.
- **Oyun sayfası (ör. `/oyun/valorant`):**
  - solda büyük kapak ve açıklama kutusu;
  - sağda alt kategori karoları (VP / Hesap / Boost / Item…) ve ilan sayıları;
  - altta "Güvenli İşlem" ve "Anında Teslimat" kutuları;
  - ardından alt kategori çipleri (Tümü / VP / Hesap …), arama, sıralama ve ilan ızgarası.
- **Kart:**
  - kapak görseli;
  - sol üstte VİTRİN rozeti, sol altta kategori etiketi;
  - başlık ve fiyat;
  - alt satırda satıcı avatarı, satıcı adı ve "19 dakika önce";
  - otomatik teslimde ⚡ "Anında teslim" rozeti.
- **İlan sayfası:**
  - sol: görsel;
  - orta: başlık, etiket, bilgi tablosu (ilan no, yayın tarihi, teslim süresi, güncellenme, kalan süre);
  - sağ: satıcı kutusu (kimlik doğrulandı, satış adedi, puan, Mesaj, Profil) ve fiyat kutusu ("İlanı satın al", stok/adet).
  - Hesap ilanlarında bilgi kutucuk ızgarası: Bölge / Sunucu / Rank / Seviye / İlk mail / Mail devri…
  - Sekmeler: Açıklama / Değerlendirme / Güvenli Ticaret / Soru-Cevap.
- **Şaşırtma 4: teslim sayacı.** Anında teslimli ürünlerde kartta ve ilan sayfasında küçük, canlı bir "ortalama teslim: 2 dk" göstergesi. Kaynak mevcut sipariş verileri; hesaplama builder'a bırakılmıştır.

**Katalog genişletme**

- **Oyun/platform yapısı:** mevcut "tür kategorisi + `game` seçeneği" yapısı korunur. Oyun sayfası, `game` seçeneği üzerinden açılan bir merkez sayfasıdır. 873 ayrı kategori açılmaz, ilan verme akışı değişmez.
- **Görsel alanları:**
  - `AttributeOption`'a `imageKey` (poster), `iconKey` (ikon) ve `description` (çeviriyle) eklenir.
  - `Category`'ye `imageKey` eklenir.
  - Görseller yönetim panelinden yüklenir, S3/R2'de durur.
  - Görsel yüklenene kadar oyun adından üretilen bir karo gösterilir: oyuna özgü sabit renk gradyanı ve büyük baş harf.
- **Yeni tür kategorileri:** ID Yükleme (Top Up), CD Key, Yazılım Ürünleri, Sosyal Medya, Freelancer, Reklam Satışı, Random Hesaplar, Diğer Ürünler. Mevcut: E-pin, Oyun Parası, Hesap, Boost, Item & Skin, Hediye Kartı, Abonelik.
- **`game` seçenekleri:** ekran görüntülerindeki oyun ve platformların tamamı. Örnekler:
  - Steam, Roblox, Valorant, League of Legends, PUBG Mobile, CS2, Metin2, Knight Online, Zula, Point Blank, Silkroad, Travian, Apex Legends, Brawl Stars, Mobile Legends, eFootball, FC 27, GTA 6, Forza Horizon 6, Call of Duty, Rust, ARC Raiders, Car Parking Multiplayer, FiveM, PK XD;
  - Discord, Instagram, TikTok, YouTube, X (Twitter), Facebook, Netflix, Spotify;
  - PlayStation, Xbox, Microsoft, Epic Games, Razer, Google Play, Apple, ChatGPT, Claude.
- **Metin2 PvP sunucuları:**
  - `metin2-pvp` oyun seçeneği altında, `server` alanı `dependsOn: game` ile seçmeli olur.
  - Seçenekler: Kader2, Likya2, Gökbörü, M2Hype, Mavera2, Tarantin2, Ahir2, Asena, Aura2, Azap2, Birlikmt2, Hace2, Hafiye2, Karven2…
  - Liste tohum verisindedir, yönetim panelinden genişler.
- **Çeviri:** tüm yeni adlar üç dilde. Oyun adları özel isim olduğu için çoğu üç dilde aynıdır.

### 6.9 Ortak: sayfa geçişleri (şaşırtma 5)

- Karttan ilan sayfasına geçerken kapak fotoğrafı yerinden büyüyerek ilan galerisine dönüşür. Bunu tarayıcının View Transitions API'si yapar.
- Desteklemeyen tarayıcıda normal geçiş olur.
- `prefers-reduced-motion` açıkken kapalıdır.

## 7. Doğrulama

Her parça için:

- `pnpm lint typecheck test build i18n:check` ve `format:check` yeşil olmalı.
- Mevcut web testleri ve e2e testleri geçmeli; `data-testid`'ler korunur.
- Yeni bileşenlerin birim testleri yazılır.
- Kontrast denetimi yapılır: belirteç çiftleri bir betikle 4.5:1 / 3:1 eşiğine karşı test edilir.
- Lighthouse ile ana sayfa ve bir ilan sayfası ölçülür: LCP < 2.5 sn, CLS < 0.1. Baloncuklar açıkken ve kapalıyken fark ölçülür.
- Demo veriyle localhost'ta TR ve BG ekran kontrolü yapılır.
- Sahibine gösterim yapılır: her parça sonunda adresler ve neyin değiştiği anlatılır.

## 8. Parçalar ve sıra

| Parça | İçerik                                                                                                                                                               | Bağımlılık |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| a     | Belirteçler, kabuk (header, footer, menü şeridi, baloncuklar), komut paleti arama, `worlds.config`, dünya adresleri, ana sayfa ve seçim ekranı, `popular` sıralaması | yok        |
| b     | Vasıta/emlak liste, kategori ana sayfası ve ilan sayfası; donanım ızgarası; boyalı/değişen şeması; fiyat geçmişi; sabit özet çubuğu                                  | a          |
| c     | İkinci el kart ve fare efekti, mega menü, ilan sayfası, satıcının diğer ürünleri                                                                                     | a          |
| d     | Mağaza kartı, mağaza kutusu, mağaza sayfası, mağaza takibi (API + bildirim), mağaza ürünleri için sepet (API + web)                                                  | a          |
| e     | Koyu oyun dünyası, Tüm Oyunlar, oyun sayfaları, oyun kartı ve ilan sayfası, katalog genişletme ve görsel alanları (API + yönetim paneli)                             | a          |
| son   | Sayfa geçişleri, toplu Lighthouse ve kontrast denetimi, demo verinin yeni kategorilerle zenginleştirilmesi                                                           | a–e        |

Her parça ayrı bir PR'dır. Her biri için ILERLEME güncellenir, ADR yazılır ve sahibine localhost'ta gösterilir.

## 9. Builder'a bırakılanlar

- Baloncukların kesin sayısı, boyu ve hızı. Hedef: sakin ve "video gibi" bir his.
- `popular` puan formülü ve dokümana yazılma sıklığı.
- Ortalama teslim süresinin hesaplanması ve önbelleği.
- Geçici yazı logosunun biçimi.
- Bileşenlerin dosyalara bölünmesi ve mevcut bileşenlerin ne kadarının yeniden kullanılacağı.
- Yönetim panelinde görsel yükleme formunun yeri.

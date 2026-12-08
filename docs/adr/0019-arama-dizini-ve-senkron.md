# ADR-0019: Arama dizini, analizörler ve outbox senkronu

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 3a

## Bağlam

Faz 3 aramayı Elasticsearch'e taşır (ADR-0003). Bu kayıt dizinin kendisini ve veritabanıyla
senkronunu kapsar. Arama API'si ve ekranlar sonraki adımlardadır (3b, 3c).

Gereksinimler:

- "telefon" ve "телефон" aynı sonucu vermeli (CLAUDE.md 6.2).
- Türkçe İ/ı kuralı yalnızca Türkçe alanlarda uygulanmalı.
- "İstanbul Kadıköy 2+1 kiralık" gibi sorgu yer, kategori ve alan değerini birlikte bulmalı.
- Dizin veritabanıyla tutarlı kalmalı: hiçbir değişiklik kaybolmamalı, eski bir değişiklik
  yenisinin üstüne yazılmamalı.

Proje sahibinin onayladığı kararlar (08.12.2026):

- Eş anlamlılar şimdilik depoda dosya olarak tutulur. Panel ekranı Faz 8'de gelir.
- Bulgarca rakamlı yazım (`4` = ч, `6` = ш) yalnızca harfe bitişik rakamlara, düşük ağırlıklı
  ayrı bir alt alanda uygulanır.

## Karar

### Dizinler

- Her market kendi dizinindedir. Uygulama takma ada yazar ve okur: `<önek>-listings-tr`.
- Asıl dizin sürümlüdür: `<önek>-listings-tr-<yyyymmddhhmmssSSS>`.
- Eşleme değişince `INDEX_MAPPING_VERSION` artırılır. İşçi açılışta eski sürümü görürse yeni
  dizini arka planda kurar; bu sırada eski dizine yazmaya devam eder.
- Önek ortamdan gelir (`SEARCH_INDEX_PREFIX`). Testler `argus-test` önekini kullanır.
- Dizinde yalnızca herkese açık ilanlar bulunur:
  - ilan `ACTIVE` durumunda;
  - satıcı etkin veya kısıtlı (`ACTIVE`, `RESTRICTED`);
  - kategori ve bütün üstleri açık ve arşivlenmemiş.

### Belge

**Metin alanları.** Başlık, açıklama, `categoryText` (yoldaki kategorilerin üç dildeki adları),
`attributeText` (seçenek etiketleri üç dilde ve metin alanları), `placeText` (yer adları yerel ve
Latin yazımla, mahalle).

**Süzme ve sıralama alanları.**

- Kategori yolu ve yer yolu kimlik listesi olarak tutulur. Böylece üst kategori veya il seçince
  alt birimler de bulunur.
- Kategori alanları tipe göre önekle yazılır: sayı `attrs.n_<key>`, seçim `attrs.k_<key>`,
  evet/hayır `attrs.b_<key>`, tarih `attrs.d_<key>`. Dinamik şablonlar tipi belirler.
- Diğerleri: fiyat (kuruş), para birimi, teslimat, Güvenli Öde, kurumsal satıcı, fotoğraf
  sayısı, yayın tarihi.
- Konum `geo_point` olarak tutulur. İlanın kendi koordinatı yoktur; yerin (ilçe/yerleşim)
  merkezi kullanılır, yoksa üst birimin merkezi.

**Kart verisi.** Kategori ve yer adları sorgu anında önbellekten dile göre çözülür. Vitrin
fotoğrafının adresi de sorgu anında depo anahtarından (`coverKey`) üretilir.

### Analizörler

ICU eklentili imaj kullanılır (`infra/elasticsearch/Dockerfile`).

Her metin alanının ana analizörü `fold`'dur:

1. `2+1` tek terim kalır (`2plus1`). Standart ayırıcı onu "2" ve "1" diye bölerdi.
2. Türkçe `ı` ve `İ` harfleri `i` olur.
3. Kelime sonundaki Bulgarca "ия" harfleri "ia" olur.
4. Kiril harfler Bulgaristan'ın resmî transliterasyonuyla (2009) Latin'e çevrilir:
   `ж → zh`, `щ → sht`, `ъ → a`, `ю → yu`, `я → ya`.
5. Kalan yazılar ICU `Any-Latin` ile çevrilir, sonra `icu_folding` ile büyük/küçük harf ve
   aksanlar sadeleşir.

Sonuç: "Телефон" → `telefon`, "Kadıköy" → `kadikoy`, "България" → `balgaria`.

**Alt alanlar.**

- `tr`, `bg`, `en`: dile özgü kök bulma ve durak kelimeler. Türkçe küçük harf kuralı yalnızca
  `tr` alt alanındadır.
- `digits`: rakamlı Bulgarca yazım ("4erna" → `cherna`). Yalnızca harfe bitişik rakamlar
  çevrilir; "iphone 14" değişmez.

**Eş anlamlılar.**

- Dosyalar dil başına tutulur (`infra/elasticsearch/synonyms/{tr,bg,en}.txt`). İmaj kurulurken
  tek dosyada birleştirilir.
- Zincirlenen üç `synonym_graph` filtresi birbirinin çıktısını okuyamaz ve sorguyu boşaltır.
  Bu yüzden tek filtre kullanılır.
- Yalnızca arama analizöründe ve `updateable` uygulanır. Dosya değişince imaj yeniden kurulur ve
  `_reload_search_analyzers` çağrılır; dizinin yeniden kurulması gerekmez.

### Senkron: veritabanı tetikleyicileri ve outbox

**Tetikleyiciler.** Değişiklikle aynı işlemde `SearchOutbox` tablosuna yazar:

- `Listing`: yayında olan veya yayından çıkan ilan. Yalnızca moderasyon sayacı veya zaman
  damgası değiştiyse yazılmaz.
- `ListingPhoto`: yalnızca yayındaki ilan için.
- `User`: durum veya hesap tipi değişince, yayında ilanı varsa (`SELLER`).
- `Category`: açık/kapalı, arşiv, taşıma, ilan tipi değişince (`CATEGORY`).
- `Translation`: kategori adı veya seçenek etiketi değişince (`CATEGORY`).

Servis koduna dokunulmadı. İlanı değiştiren 18 yer var; tetikleyici hepsini ve gelecekte
eklenecekleri yakalar.

**İşçi.** Yalnızca `JOBS_WORKER_ENABLED` olan süreçte çalışır. Her market için ayrı döngü vardır
(varsayılan 500 ms, en fazla 500 kayıt). Her tur:

1. Bir işlemde `FOR UPDATE SKIP LOCKED` ile kayıt alır. Birden çok süreç aynı kaydı işlemez.
2. `SELLER` ve `CATEGORY` kayıtlarını o anki yayındaki ilanlara açar (tek `INSERT … SELECT`).
3. Aynı ilanın kayıtlarını birleştirir.
4. Kaynağı toplu okur. Önbellek kullanılmaz: görünürlük değişikliği hemen yansısın.
5. Elasticsearch'e toplu yazar veya siler.
6. Kayıtları `processedAt` ile işaretler.

**Hata durumları.**

- Elasticsearch erişilemezse işlem geri alınır, kayıtlar sonraki turda denenir. Bekleme süresi
  en fazla 30 sn'ye kadar katlanarak artar.
- Tek belge hatası `attempts` sayacını artırır. Beşinci denemede kayıt bırakılır ve günlüğe
  yazılır.

**Sıra güvenliği.** Sürüm, outbox sıra numarasıdır ve `version_type: external_gte` ile yazılır.
Eski bir değişiklik yenisinin üstüne yazılamaz. Aynı değişikliğin tekrarı zararsızdır.

**Saklama.** İşlenmiş kayıtlar 24 saat tutulur (`SEARCH_OUTBOX_RETENTION_HOURS`).

### Yeniden dizinleme

Komut: `node dist/cli.js search-reindex [--market TR]`. İşçi açılışta takma ad yoksa aynı işi
kendisi yapar.

1. Redis kilidi alınır: aynı anda tek kurulum.
2. O anki en büyük outbox numarası işaret olarak alınır.
3. Yeni dizin kurulur. Yayındaki bütün ilanlar işaret sürümüyle yazılır.
4. Takma ad tek işlemde taşınır, eski dizinler silinir.
5. İşaretten sonra işlenmiş ilan kayıtları yeniden kuyruğa alınır. Böylece kurulum sırasında
   eski dizine giden değişiklikler yeni dizine de yazılır.

Kurulum yarıda kalırsa yeni dizin silinir; takma ad eski dizinde kalır.

## Sonuçlar

- Bütün yazma yolları tetikleyiciyle yakalanır. Bedeli: iş kuralının bir kısmı SQL'de durur
  (migration `20261208200000_faz3a_search_outbox`). Bellek içi test veritabanı tetikleyicileri
  çalıştırmaz; bu davranış entegrasyon testlerinde gerçek PostgreSQL ile sınanır.
- Dizin veritabanının ~0,5–1 sn gerisindedir. İlanlarım, ilan sayfası ve yönetim ekranları
  veritabanından okumaya devam eder.
- Entegrasyon testleri ve CI artık ICU eklentili Elasticsearch ister. CI imajı kendisi kurar.
- **Teknik borç:**
  - Kategori yapısındaki diğer değişiklikler tetikleyici yazmaz: yeni alan, alan veya seçenek
    arşivi, adres verisi. Bunlarda eski değerler dizinde kalır, süzme ekranı arşivli alanı
    göstermez. Gerekirse `search-reindex` çalıştırılır.
  - Silinen belgenin izi Elasticsearch'te 60 sn tutulur (`index.gc_deletes`). Bu süreden uzun
    takılan bir işçinin eski yazması silinmiş belgeyi geri getirebilir. Pratikte olasılık
    düşüktür; sonraki değişiklik düzeltir.
  - Outbox işlemi Elasticsearch yazması süresince satır kilidi tutar (500 kayıtlık toplu yazma,
    milisaniyeler).
  - Yeniden dizinleme kilidi 1 saattir. 1 milyon ilanla süresi 3e'de ölçülecek.
- Faz 3b'de arama API'si bu dizini kullanır. Kategori sayfası Postgres'ten buraya taşınır.

# ADR-0021: Arama ve kategori sayfaları, adres yapısı

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 3c

## Bağlam

Faz 2'de kategori sayfası `/tr/kategori/otomobil` adresindeydi ve ilanları veritabanından
listeliyordu. Faz 3b arama API'sini getirdi (ADR-0020).

Proje sahibinin Faz 3 kararı (08.12.2026): kategori adresleri kökte olacak, marka ve model
adreste yer alacak (`/tr/vasita/otomobil/renault/clio?yil_min=2018`). Eski adresler 308 ile
yönlenecek.

## Karar

### Adresler

**Kategori sayfası.**

- Adres kökte, kategorilerin dildeki adres parçalarından oluşur: `/tr/vasita/otomobil`,
  `/bg/prevozni-sredstva/avtomobili`.
- Next.js'te `[locale]/[...path]` sayfasıdır. Sabit sayfalar (`/tr/ilan/...`, `/tr/arama`)
  önceliklidir.
- Sabit sayfaların ilk yol parçaları kategori adresi olamaz. Liste `reservedSegments`
  işlevindedir. Katalog yönetimi ve tohum, böyle bir adı dolu sayıp sıradakini seçer
  (`arama-2`). Elle verilen çakışan adres reddedilir.
- Yol kökten ağaçta yürünerek çözülür. Ara kategori yanlışsa sayfa düzgün yola yönlenir.

**Marka ve model yolda.**

- Bağımlı alanı olan ilk seçimli alan (marka) ve bağımlısı (model) yola yazılır. Bu, yalnızca
  tek değer seçildiğinde olur: `/tr/vasita/otomobil/renault/clio`.
- Model değeri marka önekiyle saklanır (`renault-clio`); yolda önek atılır.
- Yol parçaları dilden bağımsız seçenek anahtarlarıdır. Böylece hreflang adresleri ek sorgu
  olmadan üretilir.
- Birden çok marka seçilince değerler sorguda kalır: `?marka=renault&marka=bmw`.

**Sorgu parametreleri.**

- Kategori alanları o dildeki alan adıyla yazılır: `?yil_min=2018&yakit=diesel`,
  `?godina_min=2018`.
  - Ad genel bir parametreyle veya başka bir alanla çakışırsa alan anahtarı kullanılır.
  - Değerler seçenek anahtarlarıdır. Evet/hayır alanında `1` veya `0` yazılır.
- Genel parametreler dilden bağımsızdır: `q`, `place`, `min`, `max`, `safe`, `photos`,
  `seller`, `since`, `sort`, `page`, `view`, `interpret`.
- Tutar ve sayılar yerel biçimde yazılır (`250.000,50`).

**Düzgün adres.** Sayfa, gelen adresi çözüp yeniden kodlar. Sonuç farklıysa düzgün adrese
yönlendirir:

- boş form alanları atılır;
- tek marka yola taşınır;
- ilçe seçimi tek `place` parametresine iner.

Böylece süzgeç formu JavaScript olmadan çalışır.

**Arama sayfası.** `/tr/arama`, `/bg/tarsene`, `/en/search`.

- Kategorisiz metin araması yapılır. Kök kategoriler sayılarıyla listelenir.
- `category` parametresiyle gelinirse kategori sayfasına yönlendirir. Örnek: kayıtlı aramanın
  açılış adresi `?category=<id>&a.brand=renault`. API adlı alan süzgeçleri orada dile göre
  adlandırılır.

**Eski adres.** `/tr/kategori/<slug>` 308 ile yeni yola yönlenir. Eski süzgeç parametreleri
düşer.

### Sayfa

- **Solda:**
  - alt kategoriler, sayılarıyla;
  - süzgeç formu: metin, il ve ilçe, fiyat, kategori alanları, Güvenli Öde, fotoğraflı,
    satıcı tipi, ilan tarihi, sıralama;
  - "aramayı kaydet".
- **Seçimli alanlar** sayılarıyla listelenir. İlk 8 değer görünür, kalanı "Diğerleri"
  altındadır. Bağımlı alan (model) üst alan seçilince görünür.
- **Sayı alanları** için en az ve en çok girişi vardır. Yer tutucu, sonuçlardaki aralığı
  gösterir.
- **Sonuçlar:**
  - toplam;
  - galeri veya liste görünümü (`view=list`);
  - sorgu yorumu notu ve "kelime olarak ara" bağlantısı (`interpret=0`);
  - sayfa numaraları, en çok 200.
- **Başlıktaki arama kutusu** arama sayfasına gider. Öneri listesi (yazarken) sonraki adımdadır.

### Dizine alma (SEO)

- Yalnızca kategori, marka ve model adresleri ile sayfa numarası dizine girer. Kanonik adres
  `?page` dışındaki parametreleri içermez.
- Diğer süzgeçli adresler `noindex, follow` alır. Sonsuz süzgeç birleşimi dizini şişirmesin.
- hreflang adresleri her dilin kategori yolundan ve aynı marka/model parçalarından üretilir.
  Bunun için kategori uç noktası her dil için kökten yolu verir (`paths`).
- Arama sayfası `noindex, follow` alır.

### Kayıtlı arama

Süzgeç şeması arama API'sinin kalıcı parçasına genişledi:

- metin, Güvenli Öde, satıcı tipi, fotoğraflı;
- kategori alanları;
- `recommended` sıralaması.

Faz 2e kayıtları bu şemaya uyar. Konum, sayfa ve tarih penceresi kaydedilmez. Sayfa,
süzgeçleri durumdan çıkarıp sunucu eylemine verir. API şemayla doğrular.

### Kaldırılanlar

- `GET /v1/listings` (Postgres liste uç noktası). Kategori sayfası artık arama API'sini
  kullanır.
- Web'deki `lib/browse.ts`.

## Sonuçlar

- Kategori sayfası Elasticsearch'e bağlıdır. Arama motoru erişilemezse sayfa hata notu gösterir
  (API 503, ADR-0020). Kategori başlığı ve süzgeçler yine çizilir.
- Yeni yayınlanan ilan dizine ~1 sn sonra girer. Uçtan uca testler sayfayı ilan görünene kadar
  yeniler (`untilIndexed`).
- **Teknik borç:**
  - Süzgeç formu her değişiklikte sayfayı yeniler. Anında güncelleme ve mobilde açılır süzgeç
    paneli sonraki adımlardadır.
  - Bağımlı alan seçenekleri yalnızca sonuçlarda geçen değerlerden gelir. Sonucu olmayan model
    listede görünmez.
  - Alan adı değişirse (çeviri) adresteki parametre adı da değişir. Eski adresteki o süzgeç
    yok sayılır; sayfa açılır.

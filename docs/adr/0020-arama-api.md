# ADR-0020: Arama API'si, sorgu yorumu ve süzgeç sayımları

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 3b

## Bağlam

ADR-0019'daki dizini okuyan herkese açık arama uç noktası gerekiyor. Web arama ve kategori
sayfaları (3c), ana sayfa ve kayıtlı arama e-postası (3d) bu uç noktayı kullanacak.

Gereksinimler:

- Metin araması yazım farkını, alfabeyi ve küçük yazım hatalarını tolere etmeli.
- "İstanbul Kadıköy 2+1 kiralık" gibi bir sorgu yeri süzgece çevirmeli.
- Kategoriye özel süzgeçler (marka, km, hasar kaydı) seçilen değerin dışındaki değerlerin
  sayılarını da göstermeli.
- Derin sayfalama dizini zorlamamalı.

## Karar

### Uç noktalar

- `GET /v1/search`: arama, süzgeçler, sayımlar.
- `GET /v1/search/suggest?q=`: arama kutusu önerileri.

İkisi de herkese açıktır. Market ve dil isteğin bağlamından gelir.

### Parametreler

| Parametre                       | Anlam                                                                                |
| ------------------------------- | ------------------------------------------------------------------------------------ |
| `q`                             | Metin (en çok 200 karakter)                                                          |
| `category`                      | Kategori ve bütün alt kategorileri                                                   |
| `place`                         | Yer ve bütün alt birimleri; yakınlık sırasında merkez                                |
| `near=lat,lng`, `radiusKm`      | Konum; yarıçap verilirse süzgeç (1–500 km)                                           |
| `priceMin`, `priceMax`          | Kuruş veya cent cinsinden tam sayı                                                   |
| `safePay`, `business`, `photos` | Güvenli Öde, kurumsal veya bireysel satıcı, fotoğraflı                               |
| `since`                         | `24h`, `7d`, `30d`                                                                   |
| `sort`                          | `recommended`, `newest`, `priceAsc`, `priceDesc`, `nearest`, `attr:<alan>:asc\|desc` |
| `page`, `size`, `cursor`        | Sayfa (en çok 200), boyut (en çok 48), imleç                                         |
| `interpret=false`               | Sorgudaki yer adını süzgece çevirme                                                  |
| `a.<alan>=v1,v2`                | Seçimli alan değerleri; evet/hayır alanında `true` veya `false`                      |
| `a.<alan>.min`, `a.<alan>.max`  | Sayı alanı aralığı                                                                   |

Kurallar:

- Bilinmeyen parametre 400 döner (`unknownParameter`).
- Kategoride olmayan veya süzülemeyen alan sessizce yok sayılır. Böylece eski bir adres
  kırılmaz.
- Alan süzgeçleri yalnızca kategori seçiliyken uygulanır.
- `nearest` sırası konum ister; `radiusKm` için `near` gerekir (`locationRequired`).

### Sorgu yorumu: yer adları

Sorgudaki yer adları yer süzgecine çevrilir (`PlaceMatcher`). Karşılaştırmada yazım farkı
önemsizdir: "kadikoy" = "Kadıköy", "sofia" = "София". Kural temkinlidir, çünkü yanlış süzgeç
sonuç kaybettirir:

- En üst birim (il, област) tek başına süzgeç olur.
- Alt birim (ilçe, община, yerleşim) yalnızca üstü de yazılırsa süzgeç olur. "Pazar" veya
  "Merkez" tek başına metin olarak aranır.
- Aynı adı taşıyan başka ildeki bir birim varsa ad tek başına süzgeç olmaz. Örnek: "Sofia" hem
  Sofya ili hem başkentteki şehir. "Varna" ise il olarak süzülür, çünkü Varna şehri Varna
  ilinin içinde.
- İlişkisiz iki yer yazılırsa süzgeç uygulanmaz.

Yorum yanıtta `interpreted` alanıyla döner. Arayüz bunu kaldırılabilir bir etiket olarak
gösterir. Kullanıcı etiketi kaldırınca istek `interpret=false` ile tekrarlanır.

Açık `place` veya `near` verildiyse yorum yapılmaz.

### Metin araması

- `cross_fields` ve `operator: and` kullanılır. Kelimeler farklı alanlarda olabilir: başlık,
  kategori adı, seçenek etiketi, yer adı, açıklama.
- Aynı analizördeki alanlar tek alan gibi aranır. Dil alt alanları kök bulmayla eşleşir
  ("kılıflar" = "kılıf").
- İkinci bir `should` dalı yazım hatasını tolere eder: `fuzziness: AUTO`, ilk harf sabit.
  - Yalnızca başlık, kategori ve seçenek etiketinde çalışır.
  - Eş anlamlı genişletmesi olmayan `fold` analizörünü kullanır.
  - Ağırlığı 0,3'tür; doğru yazım önde kalır.

### "Önerilen" sırası

Metin varsa varsayılan sıradır. Metin yoksa varsayılan "en yeni"dir.

Puan şöyle hesaplanır: metin uygunluğu × (1 + yenilik + fotoğraf).

- Yenilik: yayın tarihine göre Gauss eğrisi. İlk gün tam puan alır; 14 günde puan yarıya iner.
- Fotoğraf: fotoğraflı ilan +0,5 alır.

Sonuç olarak yeni ve fotoğraflı bir ilan en çok 2,5 kat öne çıkar. Eski ama çok uygun bir ilan
kaybolmaz.

### Süzgeç sayımları

**Sayılmayan süzgeçler.** Kategori, yer, konum, anahtarlar ve tarih ana sorgudadır.

**Sayılan süzgeçler.** Fiyat ve kategori alanları `post_filter` ile sonuçlara uygulanır. Her
sayım kendi süzgeci dışındakilerle hesaplanır. Örnek: "Renault" seçiliyken BMW'nin sayısı da
görünür, ama km süzgeci BMW sayısını da daraltır.

**Sayım tipleri:**

- Seçimli ve evet/hayır alanları: değer sayıları (en çok 100 değer).
- Sayı alanları ve fiyat: en küçük ve en büyük değer.
- Alt kategoriler: sayısı olanlar. Kategori seçilmediyse kök kategoriler sayılır.

Seçenek etiketleri yalnızca dönen değerler için ve istenen dilde çözülür. Evet/hayır etiketleri
istemcinin çeviri dosyasındadır.

### Sayfalama

- Toplam en çok 10 000'e kadar kesin sayılır. Ötesi `exact: false` döner ("10 000+").
- Sayfa numarası en çok 200'dür. 48'lik sayfalarla 9 600 sonuç eder; dizin penceresi aşılmaz.
- Daha derine imleçle gidilir (`search_after`).
  - İmleç, sıralama adını ve son ilanın sıralama değerlerini taşır (base64url JSON).
  - Başka sıralamanın imleci 400 döner (`invalidCursor`).
- Her sıralama ilan kimliğiyle biter: aynı değerli ilanların sırası kararlıdır.

### Kart

Kart, ilan listeleriyle aynı biçimdedir (`ListingsService.cards`). Böylece web aynı kart
bileşenini kullanır.

Yer adı ve vitrin fotoğrafının adresi sorgu anında dile göre üretilir. Dizinde yalnızca kimlik
ve depo anahtarı durur.

### Öneriler

- **Kategoriler:** adı yazılan metinle başlayan veya bir kelimesi böyle başlayan kategoriler (en
  çok 5). Ağaç süreç içinde 60 sn önbellekte tutulur.
- **Başlıklar:** son kelimesi önek olarak aranan başlıklar (`match_bool_prefix`). Tekrarlar
  atılır, en çok 5 döner.
- Elasticsearch erişilemezse yalnızca kategoriler döner.

### Hata durumları

- Bilinmeyen yer veya görünmeyen kategori: 404.
- Elasticsearch erişilemezse arama 503 döner (`common.errors.unavailable`). Veritabanına
  dönülmez: yük altındaki bir arama motorunun yükü veritabanına taşınmasın.

## Sonuçlar

- Web kategori sayfası 3c'de bu uç noktaya taşınır. Eski `GET /v1/listings` listesi
  (Postgres) o zaman kaldırılır.
- Yer yorumu yalnızca adres verisindeki adlarla çalışır. Kategori ve seçenek adları süzgece
  çevrilmez, metin olarak aranır. Kategori adı eşleşmesi için öneri uç noktası kullanılır.
- **Teknik borç:**
  - Alt birim tek başına süzgeç olmaz ("Kadıköy" yalnız yazılınca metin olarak aranır). Metin
    araması yer adlarını da kapsadığı için sonuç kaybolmaz; yalnızca sıralama ve sayımlar
    süzgeç kadar keskin değildir.
  - Sayım boyutu 100'dür. Yüzden çok markası olan bir kategoride az ilanlı markalar sayım
    listesinde görünmez. Süzgeç yine çalışır.
  - Tarih tipli alanlar için süzgeç yoktur.

## Ek (10.12.2026, Faz 7a)

"Önerilen" sıralamanın yenilik puanı (`gauss`, `publishedAt`) artık sabit bir zaman çapasıyla
hesaplanır. İlk sayfada çapa "şimdi"dir ve imlece (`o`, epoch ms) yazılır; sonraki sayfalar aynı
çapayla puanlanır. Önceden çapa her istekte `now` olduğu için puan sayfalar arasında değişiyor,
sayfa sınırındaki ilan tekrar geliyor veya atlanıyordu.

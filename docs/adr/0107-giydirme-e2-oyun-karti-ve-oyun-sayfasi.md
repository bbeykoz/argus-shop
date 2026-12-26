# ADR-0107: Arayüz giydirme e2 — teslim süresi, oyun kartı ve oyun sayfası

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Arayüz giydirme, parça e (ikinci bölüm)

## Bağlam

Oyun ilanında alıcının ilk sorusu "ne zaman gelir?"dir. Referans siteler satıcının yazdığı süreyi ya da kaynağı belli olmayan bir ortalamayı gösterir. e1'de oyunların afişi ve duvarı vardı; ama afişe tıklayan, genel kategori listesine düşüyordu.

## Karar

### Teslim süresi

- Süre gerçek siparişlerden hesaplanır: ödemeden teslime geçen sürenin ortancası, son 30 gün. İlanın kendi teslimleri azsa satıcının aynı tür ve teslimattaki teslimleri kullanılır. O da azsa süre yazılmaz.
- İade edilen, uyuşmazlığa düşen (sonradan kapanmış olsa da) ve destek aracılı siparişler sayılmaz.
- Pencere, en az sipariş sayısı ve önbellek süresi market ayarıdır (`digital.deliveryStats`).
- Süre arama dizinine yazılmaz. Okurken veritabanından hesaplanır ve Redis'te kısa süre tutulur. Böylece zaman penceresi hep doğrudur ve her siparişte dizin yenilenmez. Bunun karşılığı: süreye göre sıralama ve süzme yoktur.
- Metin "Genelde teslim: 4 dk" biçimindedir. Değer ortanca olduğu için "ortalama" denmez.
- "Son teslimatlar" bandı (`GET /v1/digital/recent-deliveries`) yalnızca oyun, tür, süre ve zamanı verir. Kişi, ilan ve tutar bilgisi yoktur. Teslimat azsa bant gösterilmez; sahte satır üretilmez.

### Oyun kartı

- Dijital bölümün bütün listelerinde yeni kart vardır: görsel ya da oyunun afişi, tür, fiyat, teslim süresi, satıcı ve puanı.
- Kart üstüne gelince kalkar ve oyununun renginde parlar. Altın çerçeve yalnızca ücretli yerdedir (vitrin rafı ve öne çıkanlar bandı) ve etiketi yazıyla söyler.

### Oyun sayfası

- Adresi değişmedi: `/tr/e-pin-ve-oyun/valorant`, türle birlikte `/tr/e-pin-ve-oyun/e-pin/valorant`. Yolda tek oyun varsa sayfa oyunun kendi girişiyle açılır.
- Girişte afiş (bulanık hâli zemine yayılır), oyunun içinde arama, sayılı tür karoları, güven kutuları ve son teslimatlar vardır. Tür değişince oyun, metin ve genel süzgeçler korunur.
- Hesap satışı yasak oyunda hesap türleri gösterilmez.
- Hızlı süzgeçler ve sıralama bağlantıdır; JavaScript olmadan çalışır.
- İlanı olan oyun site haritasına girer. İlanı olmayan oyunun sayfası açılır ama `noindex` olur.

## Sonuçlar

- Yeni bir pazarda ve yeni satıcıda süre bir süre boş kalır. Bu bilinçli bir seçimdir: uydurma süre yazmayız.
- Türlere yüklenen afişler tür karolarında kullanılmaz; karolar simgelidir.
- İlan sayfasında teslim süresinin gösterimi e3'tedir; API değeri şimdiden verir.

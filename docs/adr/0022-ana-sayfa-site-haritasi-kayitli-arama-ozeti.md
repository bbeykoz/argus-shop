# ADR-0022: Ana sayfa, site haritaları ve kayıtlı arama özeti

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 3d

## Bağlam

Faz 3c arama ve kategori sayfalarını getirdi (ADR-0021). Faz 3'ün kalan keşif işleri:

- ana sayfada arama, son eklenen ilanlar ve son gezilen ilanlar;
- arama motorları için dil bazlı site haritaları (CLAUDE.md 6.2);
- kayıtlı aramada yeni ilan bildirimi.

Proje sahibinin Faz 3 kararları (08.12.2026):

- Son gezilenler yalnızca tarayıcıda (localStorage) tutulur.
- Kayıtlı arama bildirimi Faz 3'te e-posta özetidir; uygulama içi bildirim ve push Faz 4'te.

## Karar

### Kayıtlı arama özeti

- Günde bir kez, kullanıcı başına tek e-posta. Zaman `SAVED_SEARCH_DIGEST_CRON` (varsayılan
  `0 8 * * *`) ile ayarlanır ve marketin saat diliminde uygulanır. BullMQ zamanlayıcısının
  kimliği sabittir (`saved-search-digest-TR`); birden fazla süreç işi çoğaltmaz.
- Taranan aramalar: bildirimi açık, kullanıcısı etkin veya kısıtlı ve e-postası doğrulanmış.
  Tek taramada en çok 5000 arama işlenir; en eski özetten başlanır, kalanlar ertesi gün.
- Her arama arama API'siyle aynı sorguyla yeniden çalıştırılır. Ek olarak
  `publishedAt > son özet` (yoksa kayıt zamanı) süzgeci uygulanır. Sayı `size=1` sorgusunun
  toplamından okunur.
- Arama zamanı e-postadan **önce** ilerletilir. Tarama tekrar çalışırsa aynı ilanlar ikinci kez
  bildirilmez. Bunun bedeli: e-posta gönderimi başarısız olursa o günün bildirimi kaybolur.
- Kategori kapandıysa veya yer silindiyse (404) arama 0 ilan sayılır. Arama motoru kapalıysa
  (503) tarama durur, zaman ilerlemez; ertesi gün yeniden denenir.
- E-postadaki bağlantı web arama sayfasıdır. Süzgeçler web parametre adlarıyla yazılır, sayfa
  kategori sayfasına yönlendirir (ADR-0021).
- Elle çalıştırma: `node dist/cli.js saved-searches [--market TR]`.

### Site haritaları

- **Kaynak API'dir:**
  - `GET /v1/sitemap/categories`: görünür kategoriler ve her dilde kökten adres yolu;
  - `GET /v1/sitemap/listings`: yayın günleri, ilan sayısı, dosya sayısı, son değişiklik;
  - `GET /v1/sitemap/listings/:day/:page`: o günün bir dosyası (`id`, `slug`, `updatedAt`).
- İlanlar arama dizininden okunur. Dizinde yalnızca herkese açık ilanlar vardır: satıcı,
  kategori ve ilan görünürlüğü dizinlemede uygulanır (ADR-0019). Sitemap kuralları ayrıca
  yazılmaz.
- İlanlar marketin saat dilimindeki **yayın gününe** göre parçalanır. Bir gün dosyasının adresi
  sabittir; yeni ilan yalnızca bugünün dosyasını değiştirir. Arama motoru eski dosyaları
  `lastmod` ile atlar.
- Bir dosyada en çok 10.000 ilan (protokol sınırı 50.000). Kalabalık gün birden çok dosyaya
  bölünür. Sonraki dosyalar önceki dosyaları `search_after` ile yalnızca sıralama değerlerini
  okuyarak atlar; derin `from` sınırına takılmaz.
- **Web dosyaları:**
  - `/sitemap.xml`: sitemap dizini. Her dil için `categories.xml` ve gün dosyaları;
  - `/sitemaps/{dil}/categories.xml`, `/sitemaps/{dil}/listings-{gün}-{sayfa}.xml`: dilin
    adresleri. Her adreste diğer dillerin `hreflang` karşılıkları ve `x-default` (marketin
    varsayılan dili) vardır;
  - `/robots.txt`: sitemap dizini ve kapalı yollar (giriş, kayıt, şifre, hesap, ilan ver).
- Market alan adından belirlenir; adresler `APP_BASE_URL_*` değerinden üretilir. Dosyalar bir
  saat önbellekte kalır (`Cache-Control: public, max-age=3600`).
- Süzgeçli kategori adresleri (marka, model) site haritasına girmez. Sayıları çok ve çoğu az
  ilanlıdır; arama motoru onları kategori sayfasındaki bağlantılardan bulur.

### Ana sayfa

- Hero bölümünde arama kutusu. JavaScript'siz GET formu, arama sayfasına gider.
- Son eklenen 8 ilan arama API'sinden (`sort=newest`).
- **Son gezilenler:**
  - ilan sayfası, yayındaki veya satılmış ilanın kartını tarayıcıya yazar;
  - anahtar market başınadır (`argus:recent:TR`); en çok 12 kart, en yeni başta;
  - ana sayfa listeyi tarayıcıda okur (`useSyncExternalStore`). Sunucu çiziminde liste boştur;
    sayfa önbelleğe alınabilir kalır;
  - kart tarayıcıdaki kopyadır; fiyat değişikliği ilan yeniden gezilince güncellenir;
  - okunan veri şemayla doğrulanır. Bozuk öğe atılır; kapak yalnızca `http(s)` adresi olabilir;
  - "Listeyi temizle" düğmesi tarayıcıdaki listeyi siler.
- Kart görünümü sunucu ve istemci bileşenleri arasında ortaktır (`ListingCardView`); metinler
  dışarıdan verilir.

## Sonuçlar

- Site haritası arama dizinine bağlıdır. Dizin kapalıysa dosyalar 503 döner; arama motoru
  sonra yeniden dener.
- İlan gününün dosyası, aynı gündeki ilanların sırası değişmediği sürece sabittir. Gün içinde
  silinen ilan dosyadan düşer; sonraki dosyadaki ilanlar bir önceki dosyaya kayabilir. Arama
  motoru için zararsızdır.
- Özet e-postası en çok günde birdir. Daha sık bildirim ve uygulama içi bildirim Faz 4'te
  (bildirim altyapısıyla).
- Son gezilenler cihazlar arasında taşınmaz (karar gereği).

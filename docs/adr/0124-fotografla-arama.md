# ADR-0124: Fotoğrafla arama

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Rakip 3c

## Bağlam

Moda, ikinci el ve eşya alıcısı aradığı ürünün adını bilmeyebilir ama fotoğrafı vardır. Hazır görsel arama servisleri arama başına ücret alır ve kullanıcının fotoğrafını üçüncü tarafa gönderir. Deneme sunucusunda 4 GB bellek var ve ekran kartı yok.

## Karar

- **Model:** Meta DINOv2-small (Apache-2.0), 8 bite indirilmiş 24 MB'lık ONNX dosyası. Fotoğraftan 384 sayılık bir görsel özet çıkarır. Sürümü ve SHA-256 özeti sabittir, imaj derlenirken indirilir; çalışırken dışarı istek yoktur.
- **Çalıştırıcı:** `onnxruntime-web` (WebAssembly). Yerel `onnxruntime-node` Alpine Linux'u desteklemez. Hesap ayrı iş parçacığındadır, API'nin diğer istekleri beklemez. Model ilk istekte yüklenir, beş dakika kullanılmayınca bellekten atılır.
- **İlan tarafı:** yalnızca vitrin fotoğrafı işlenir. Özet `ListingPhoto.embedding` sütununda 384 bayttır: `NULL` hesaplanmadı, boş değer okunamadı demektir. Arama dizini özetsiz vitrin fotoğrafı görünce kuyruğa iş ekler, veritabanı tetikleyicisi ilanı yeniden dizinler. Aynı anda tek fotoğraf işlenir.
- **Arama:** Elasticsearch `dense_vector` alanında yakınlık araması (`knn`). Kategori, fiyat, yer ve metin süzgeçleri aramanın içindedir: en benzer 200 ilan uyanların arasından seçilir. Belirli bir benzerliğin altındaki ilan gelmez. Varsayılan sıra yalnızca benzerliktir.
- **Gizlilik:** tarayıcı fotoğrafı 640 piksele küçültüp gönderir; bu sırada konum bilgisi de düşer. Sunucu fotoğrafı saklamaz. Yalnızca özeti Redis'te bir saat durur ve arama ona rastgele bir kimlikle ulaşır. Sonuç sayfasındaki önizleme kullanıcının sekmesinden okunur.
- **Yük sınırı:** giriş uçlarının sıkı hız sınırı geçerlidir. Sekizden fazla istek beklerse yenisi "biraz sonra dene" yanıtı alır.

## Sonuçlar

- Arama başına ücret yok; bedeli işlemci ve model yüklüyken bellektir. Deneme sunucusunda fotoğraf başına yaklaşık 1 saniye ve model yüklüyken 200 MB ek bellek ölçüldü.
- Model değişirse eski özetler yenileriyle karşılaştırılamaz: sütun boşaltılıp dizin yeniden kurulmalıdır.
- `IMAGE_MODEL_PATH` boşsa (yerel geliştirme) özellik "şu anda kullanılamıyor" der; ilan verme ve metin araması etkilenmez.
- Model nesnenin görünüşüne bakar, markasını ya da adını tanımaz.

# ADR-0114: Mağazalar çubuğu yazıyla, kısayollar yuvarlak

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Arayüz giydirme sonrası görsel düzeltmeler, dördüncü bölüm

## Bağlam

Mağazalar sayfasının kategori çubuğunda her bölümün üstünde renkli simge vardı. Adlar farklı uzunlukta olduğu için simgelerin arası eşit durmuyordu ve aynı simgeler hemen altta bir kez daha görünüyordu. Proje sahibi çubukta yalnızca kategori adını, ama göze çarpan bir çubuk istedi; örnek olarak trendyol'un çubuğunu gösterdi.

## Karar

- **Çubukta yalnızca bölüm adı yazar.** Zemin sayfadan açık renklidir, adlar kalındır, bulunulan bölüm turuncu yazı ve alt çizgiyle işaretlenir. "Kategoriler" turuncu dolu düğmedir. 1440 piksel genişlikte on bir bölüm Türkçede kaydırmadan sığar; testle denetlenir.
- **Raflar ve hızlı filtreler sayfada yuvarlak kısayoldur** (`StoreShortcuts`). Çizimler kendi çizimlerimizdir. Arama sayfasında filtreler açılıp kapandığı için çip olarak kalır.
- **Bölüm kartları fotoğraflıdır:** bölümün en çok favorilenen mağaza ürünlerinden birinin kapağı. Aynı ürün iki kartta görünmez; Kadın ve Erkek kartı giyimden seçer. Fotoğraf yoksa bölümün rengi ve simgesi görünür.

## Sonuçlar

- Mağazalar sayfası bölüm başına bir arama daha yapar; yanıtlar iki dakika önbellekte durur.
- Bölüm adları uzun olan dillerde çubuk yana kayar.

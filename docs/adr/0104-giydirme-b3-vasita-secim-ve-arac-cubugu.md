# ADR-0104: Arayüz giydirme b3 — vasıta listesi, marka/seri/model seçimi ve araç çubuğu

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça b (üçüncü bölüm)

## Bağlam

Vasıta sayfasında marka ve model listesi kısaydı (7 marka, 21 model) ve süzgeçler yalnızca yan paneldeydi. Proje sahibi sahibinden düzenini istedi: marka, seri, model ve yıl adım adım seçilsin; kilometre, beygir ve motor hacmi üstteki araç çubuğundan daraltılsın. Model listesinde eksik kalmasın.

## Karar

### Üç basamaklı araç listesi

- Eski `model` alanı gerçekte seriydi (Clio, 3 Serisi). Veri geçişi onu `series` yapar; altına isteğe bağlı `model` (320i, 1.5 dCi) eklenir. İlanlar, kayıtlı aramalar ve seçenek kimlikleri korunur.
- Liste `scripts/vehicles` ile üretilir ve `prisma/data/vehicles.json` dosyasında durur: 200 marka, 3.061 seri, 6.412 model.
- **Kaynaklar:** Hollanda'nın açık araç kaydı RDW (CC0); Türkiye'deki motor adları ve küçük markalar için `turkey-car-models-dataset` (MIT, lisans metni `scripts/vehicles/SOURCES.md` içinde); TR ve BG'ye özgü modeller elle yazıldı. mobile.bg ve cars.bg listeleri yalnızca eksik marka denetiminde kullanıldı, veri kopyalanmadı.
- Üretim betiği, kayıttaki otomobillerin en az %99'u bir seriye düşmezse durur (bugün %99,27).
- Her markada ve modeli olan her seride "Diğer" vardır. Donanım paketleri (Icon, Touch) ayrı basamak değildir.
- Otomobile benzeyen kategoriler (SUV, elektrikli, minivan, hasarlı…) aynı listeyi `optionsFrom` ile paylaşır; liste veritabanında bir kez durur.
- **Sıra:** tohum listesine yeni seçenek eklenince tohum seçeneklerinin sırası yeniden yazılır. Liste değişmediyse personelin verdiği sıra korunur.

### Adres

- Yolda en çok üç parça vardır: `/tr/vasita/otomobil/bmw/3-series/320i`. Eski marka/model adresleri marka/seri olarak çalışmayı sürdürür.
- Üstü seçilmemiş ya da üstüne ait olmayan değer düşer; yolda bilinmeyen değer 404'tür. Ters yazılmış aralığın uçları yer değiştirir.

### Araç çubuğu ve dağılım

- Çubuğun alanları ve hazır aralıkları `search-toolbar.config.ts` dosyasındadır; emlak (b4) aynı bileşeni kullanır.
- `GET /v1/search/distribution` alanın dağılımını (en çok 24 aralık), toplamı ve bu bilgiyi yazmamış ilan sayısını verir. Alan kendi süzgecini saymaz, diğerlerini uygular. Yalnızca panel açılınca istenir.
- Paneller düz GET formudur; JavaScript yoksa yan paneldeki süzgeçler çalışır.
- Aralık süzgeci açıkken o bilgiyi yazmamış ilanlar görünmez; panel sayısını söyler.
- Marka logosu kullanılmaz (tescilli marka). Marka karosu, marketin plakasına benzeyen yazılı karodur.
- Uzun listelerdeki arama kelime başından eşleşir; kısaltmayı (VW), alt markayı (Range Rover) ve Bulgarca söylenişi (бмв, рено) tanır. Web ve mobil aynı kodu kullanır.

### Vasıta giriş sayfası

- Süzgeçsiz ilk sayfada "Aracını bul" seçicisi, sık vitrin ızgarası ve ilgili kategoriler vardır (`category-landing.config.ts`). Seçim değiştikçe gösterge uyan ilanları sayar.
- Ücretli vitrin ile yeni ilanlar ayrı başlıktadır; ücretli olmayan ilan vitrin diye gösterilmez.

## Sonuçlar

- Modeli bilinmeyen seride model sorulmaz.
- Yeni markalar ya panelden eklenir ya da betik yeniden çalıştırılır.
- Listede bir seri kalkarsa veritabanındaki seçenek silinmez; personel arşivler.

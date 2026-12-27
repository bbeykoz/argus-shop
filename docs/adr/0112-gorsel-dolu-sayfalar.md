# ADR-0112: Dolu sayfalar — ilan sayfası düzeni, koyu dijital kategori, giriş panosu, alt bilgi

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Arayüz giydirme sonrası görsel düzeltmeler, ikinci bölüm

## Bağlam

İlan sayfalarında galerinin altı geniş ekranda boş kalıyordu; metin ve sorular sayfanın dibindeydi. Dijital kategori sayfaları oyun dünyasının koyu görünüşünü taşımıyordu. Giriş ve kayıt sayfası boş ekranda küçük bir formdu, alt bilgi birkaç bağlantıdan ibaretti.

## Karar

- **Galerinin altı içerikle dolar.** Üründe açıklama, ayrıntılar, teslimat ve sorular; araç ve emlakta öne çıkan bilgiler ile sekmeler; oyunda sekmeler. Sağ sütun iki satır boyunca iner. Belge sırası değişmez: telefonda galeriden sonra fiyat ve eylemler gelir.
- **Öne çıkan bilgiler yapılandırmadan gelir** (`keyFacts`): önce kökün tablo sütunları, sonra kalan alanlar; satır yarım kalmasın diye altı ya da üç tane.
- **Dijital bölümün bütün kategori sayfaları koyu temadadır.** Ortam ışığı oyunun, oyun yoksa kategorinin renginden gelir (`hueOf`). Süzgeçsiz sayfada türün oyunları afişleriyle görünür (`categoryGames`).
- **Giriş ailesindeki sayfalarda yan pano vardır.** Panonun yazısı yalnızca sitede gerçekten olan özellikleri söyler.
- **Alt bilgi dört sütundur:** kategoriler, dünyalar, destek, yasal metinler. Sosyal hesap bağlantısı yoktur; hesaplar açılınca eklenir.

## Sonuçlar

- Alt bilgi her sayfada kategori ağacını ister. Ağaç istek başına bir kez okunur, API onu bellekte tutar.
- Yeni dijital kategori rengini `category-look.config.ts` içinden alır; ayrı ayar gerekmez.

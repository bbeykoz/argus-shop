# ADR-0115: Ana sayfanın kayan afişi market ayarıdır

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Vitrin 1

## Bağlam

Proje sahibi ana sayfada, panelden değiştirebildiği büyük bir kampanya alanı istedi. Reklam alanları (ADR-0059) reklamverenlere aittir ve reklam etiketi taşır; sitenin kendi tanıtımı için uygun değildir.

## Karar

- **Afişler `homeHero` market ayarıdır** (ADR-0064). Yeni tablo açılmaz: sürüm, gerekçe, geçmiş, geri alma ve denetim kaydı hazır gelir. Afişler kimliğiyle birleşir (`mergeBy: 'id'`); panel yalnızca değişen alanı yazar.
- **Hazır beş afişin metni çeviri dosyasındadır.** Panelde bir dile yazılan metin yalnızca o dilde onun yerine geçer. Panelden eklenen afişte eksik dil, marketin varsayılan dilinin metnini gösterir.
- **Hedef listeden seçilir** (Mağazalar, Fiyatı düşenler, İlan ver …). Kendi adresi yalnızca site içidir: başka siteye giden afiş, sahte ödeme sayfasına yönlendirme aracı olabilirdi.
- **Görsel yüklenmez.** Afişin yanında, gösterdiği bölümün son ilanları durur; fiyat düşenlerde indirim oranı da yazar.
- **Geçiş süresini etkin noktanın dolma animasyonu tutar.** Durdur düğmesi vardır; fare üstündeyken ve odak içerideyken bekler. Azaltılmış hareket tercihinde geçiş başlamaz. Liste betiksiz de kayar.

## Sonuçlar

- Her ziyaretçi afişi görmez: dünyasını seçmiş ziyaretçi doğrudan o dünyaya gider (ADR-0094).
- Afişe özel görsel istenirse ayara görsel alanı ve yükleme ucu eklenmelidir.

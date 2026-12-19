# ADR-0071: Mobil hızlı ilan

- **Durum:** Kabul edildi
- **Tarih:** 19.12.2026
- **Faz:** 9d-2

## Bağlam

Faz 9, letgo tarzı hızlı ilanı istiyor: fotoğraf çek, öneriyi al, fiyatı yaz, yayınla. Web'deki ilan sihirbazı (Faz 2) bütün türleri ve alanları kapsıyor; mobilde aynı API ile daha kısa bir akış gerekiyor. Fotoğraftan öneri uç noktası 9d-1'de (ADR-0070) hazırlandı.

Proje sahibinin kararları (19.12.2026):

- Mobilde ürün, araç, emlak ve hizmet ilanı verilir. Dijital ürün ve iş ilanında taslak açılır, ilan sitede tamamlanır.
- İlan vermek telefonu doğrulanmış (KYC 1) kullanıcıya açık; doğrulanmamışa önce doğrulama gösterilir.
- Taslak sunucuda tutulur.

## Karar

- **Giriş (Ekle sekmesi):** oturum yoksa giriş, telefon doğrulanmamışsa doğrulama ekranı. Doğrulanmışsa "Fotoğraf çek" veya "Galeriden seç"; seçilen kaynak `/sell` ekranı açılınca bir kez çalışır. Kamera izni yalnızca o dokunuşla istenir.
- **Adımlar:** fotoğraf → ayrıntılar → fiyat ve seçenekler → konum → ön izleme ve yayın. Her adım önce istemcide denetlenir (`quick-listing.ts`; sınırlar `@argus/types` ve market ayarından).
- **Fotoğraf:**
  - Kamera veya galeri (çoklu, sıralı seçim). HEIC dahil her görsel JPEG'e çevrilir: uzun kenar 2048 px, kalite 0,82.
  - Kapak seçilebilir, fotoğraf kaldırılabilir. Sayı sınırı market ayarından (`listing.photos`).
  - İlk fotoğrafın 1024 px kopyası öneri için yüklenir (ADR-0070). Önerilen başlık boş başlığı doldurur, önerilen kategoriler seçilebilir çip olarak gösterilir.
- **Taslak:** ayrıntılar adımından sonra `POST /v1/me/listings` ile açılır, sonraki adımlarda `PATCH` ile güncellenir. Fotoğraflar taslak açılınca arka planda sırayla yüklenir (imzalı PUT, sonra ilana bağlama).
- **Kategori:** öneri çipleri, başlıktan arama (`/v1/search/suggest`) veya ağaçtan seçim. Yalnızca yaprak kategori seçilir. Alan şeması `GET /v1/categories/:id/attributes` ile gelir; zorunlu, sayı, tarih ve uzunluk kuralları istemcide de denetlenir; bağımlı alanların seçenekleri üst seçime göre istenir.
- **Fiyat:** fiyat, pazarlık ve takas (türe göre), teslimat, kargo paketi ve ödeyen, Güvenli Öde. Güvenli Öde açıkken satıcıya kalacak tutar ödeme sayfasıyla aynı hesapla (`quoteOrder`) gösterilir; komisyon tablosu `GET /v1/fees`'ten, gelmezse market ayarından. Kapora kategorilerinde Güvenli Öde kaporadır.
- **Konum:** il → ilçe zorunlu (dijital hariç), mahalle isteğe bağlı. Seçici keşifteki konum süzgeciyle ortak (`PlacePicker`).
- **Yayın:**
  1. Bütün adımlar yeniden denetlenir.
  2. Bekleyen yüklemeler tamamlanır, sıra `PUT .../photos/order` ile yazılır.
  3. Sunucunun fotoğrafları işlemesi beklenir (1,5 sn aralıkla, en çok 90 sn). İşlenemeyen fotoğraf fotoğraf adımına döner; süre aşımında "biraz sonra tekrar dene".
  4. `POST .../publish`. API'nin alan hataları ilgili adıma döner.
  5. Sonuç: "yayında" (ilanı gör) veya "incelemede".
- **Dijital ürün ve iş:** kategori seçilince akış durur; "Sitede devam et" taslağı açar ve web'deki ilan düzenleme sayfasını uygulama içi tarayıcıda açar.
- **İzinler:** iOS'ta kamera ve fotoğraf metinleri üç dilde. Android'de `CAMERA`; mikrofon ve harici depolama izinleri engellenir (galeri sistem seçicisiyle açılır, izin istemez).

## Sonuçlar

- Mobil ilan akışı web sihirbazıyla aynı API kurallarına dayanır; kural değişikliği sunucuda yapılır, istemci denetimi yalnızca erken uyarıdır.
- Alan formu mantığı (`attribute-form.ts`) web'deki `listing-wizard.ts` ile benzer; ortak pakete taşınması teknik borç.
- Taslak cihazda saklanmaz: uygulama kapanırsa sunucudaki taslak kalır, mobilde "İlanlarım" gelene kadar web'den tamamlanır.
- Fotoğraf sırası yalnızca kapak seçimiyle değişir; sürükleyerek sıralama sonra.
- Uçtan uca akış Maestro ile yazıldı (`.maestro/quick-listing.yaml`); CI'da emülatör olmadığı için elle çalıştırılır.

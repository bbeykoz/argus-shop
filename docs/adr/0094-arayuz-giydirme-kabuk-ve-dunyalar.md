# ADR-0094: Arayüz giydirme — tek kabuk, dört dünya ve ana sayfada dünya seçimi

- **Durum:** Kabul edildi
- **Tarih:** 24.12.2026
- **Faz:** Arayüz giydirme, parça a

## Bağlam

- Fazlar bitti, ama web arayüzü hâlâ fazlar sırasında kurulan sade görünümdeydi. Proje sahibi, proje sonu bağlamasından önce sitenin "giydirilmesini" istedi (24.12.2026).
- Her ürün dünyası için ayrı bir referans verildi:
  - vasıta ve emlak için sahibinden;
  - ikinci el için dolap;
  - oyun ve e-pin için itemsatis ve itemci;
  - profesyonel mağazalar için trendyol.
- Renk kararı da verildi: üst ve alt bant turuncu, orta alan gri. Orta alanda saydam koyu gri baloncuklar sürekli yukarı süzülür. İlanlar her zaman önde kalır.
- İlk kez gelen ziyaretçi dünyasını kendisi seçer. Ana sayfada aşağı kaydırınca kategoriler, popüler ilanlar ve vitrin ilanları kategoriden bağımsız görünür.
- Tasarım belgesi: `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md`. Bu ADR'nin uygulama planı: `docs/superpowers/plans/2026-12-24-giydirme-a-kabuk-ve-ana-sayfa.md`.
- Referans ekran görüntüleri depoya girmez. Depo herkese açık ve görsellerin hakları o sitelere aittir.

## Karar

### Tek Argus kabuğu (A seçeneği)

- Başlık, alt bilgi, renkler ve baloncuklar her sayfada aynıdır.
- Dünyaya göre değişen yalnızca iki şeydir:
  - başlığın altındaki menü şeridi;
  - liste ve detay şablonları (parça b–e).
- Oyun dünyası koyu temayla açılır.

### Renk ve baloncuklar

- İlk palet turuncu bant ve açık gri zemindi. Proje sahibi önizlemeden sonra uzay grisini seçti (24.12.2026, itemci örneği):
  - üst ve alt şerit açık uzay grisi (`#2e3038`), orta alan koyu uzay grisi (`#1f2127`);
  - zeminin üst kısmı daha açık bir parlamayla başlar, aşağı doğru koyulaşır;
  - kartlar koyu gri ve hafif saydam (`--argus-card-opacity: 90%`), yazılar açık renk;
  - İlan ver, Giriş yap ve Üye ol düğmeleri turuncu; diğer yerlerde uygun renkler serbestçe kullanılır (yeşil güven, lacivert-mavi bilgi, ikincil gri düğmeler).
- "Koyu" tema aynı paletin gece tonudur. Tema seçicide adları "Uzay grisi" ve "Gece".
- Açılır listeler gibi içerik üstünde duran yüzeyler saydam değildir (`bg-card-solid`).
- Renkler yalnızca `packages/ui/src/styles.css` belirteçlerindedir. Mobil palet aynı değerleri taşır (`tokens.test.ts`).
- `contrast.test.ts`, metin çiftlerinin WCAG 4.5:1 oranını sağladığını denetler (Güvenli Öde rozeti için 3:1). Turuncu düğmede yazı koyudur: beyaz yazı turuncuda 2.8:1 kalır.
- `Bubbles` bileşeni sabit konumlu bir katmandır (z-0). İçerik z-10'dadır, bu yüzden ilanlar her zaman önde kalır. Web ve yönetim paneli aynı katmanı kullanır.
- Baloncukların konumu tohumlu üreteçle belirlenir; sunucu ve tarayıcı aynı çıktıyı verir.
- Hareket CSS animasyonudur. "Hareketi azalt" tercihinde durur.
- Maliyet ölçüldü: GPU'suz tarayıcıda baloncuklar sekme başına işlemci kullanımını yaklaşık 7 kat artırıyor. Duraklatılınca fark kalmıyor. Bu yüzden:
  - Dar ekranda 12 yerine 6 baloncuk gösterilir.
  - Playwright testleri "hareketi azalt" tercihiyle çalışır. CI'da uçtan uca testler 4 dakikadan 17 dakikaya çıkmıştı.
- Ana sayfada üzerine gelinen dünya panelinin rengi baloncuklara geçer.
- İlan ve kategori kartları üzerine gelince hafifçe kalkar ve çerçeveleri turuncu olur ("hareketi azalt" tercihinde kalkmaz).
- Oyun dünyası sayfası bütün sayfayı (şeritler dahil) gece tonuna çeker. Dünya sayfası kendi zeminini çizmez, bu yüzden baloncuklar görünür kalır.

### Dünyalar yapılandırmada

- `@argus/config` `worlds.config.ts` dört dünyayı tanımlar: `classifieds`, `secondhand`, `stores`, `games`. Her dünyanın şu alanları vardır:
  - kök kategori anahtarları;
  - şablon ve tema;
  - şerit kökü;
  - üç dildeki adres parçası;
  - renk tonu.
- Kodda dünya adına dallanma yoktur.
- Dünya sayfası `/[locale]/explore/[world]` yolundadır. Başka dilin slug'ıyla gelen adres (dil seçici) o dilin adresine kalıcı olarak yönlendirilir. TR'de `/tr/kesfet/oyun`, BG'de `/bg/razgledai/igri`. Ön ek, kategori yakalayıcı yoluyla çakışmayı önler. Dünya sayfaları site haritasındadır.
- Mağaza dünyası kategoriye bağlı değildir. Etkin mağazaların ilanlarını (`store=true`) listeler.

### Seçim hatırlanır

- Dünya sayfası seçimi `argus_world` çerezine yazar: bir yıl, `SameSite=Lax`.
- `/` isteğinde geçerli bir çerez varsa sayfa o dünyaya yönlendirir. Bozuk değer yok sayılır.
- Logo `/?sec=1` adresine gider ve yönlendirmeyi atlar: ziyaretçi seçim ekranına her an döner.

### Arama kutusu önerir

- Başlıktaki arama kutusu bir ARIA combobox'tır. 150 ms beklemeden sonra `/api/suggest` üzerinden `/v1/search/suggest`'i çağırır.
- Önce aramalar, sonra kategoriler listelenir. Ok tuşları, Enter ve Esc çalışır; ⌘K / Ctrl+K kutuya odaklanır.
- Yalnızca son isteğin yanıtı gösterilir (`latestOnly`). Kutu boşaltılınca bekleyen yanıt da iptal edilir.
- Alan denetimsizdir: sayfa etkileşime hazır olmadan yazılan metin hidrasyonda silinmez.

### Popüler = favori sayısı

- İlan başına görüntülenme sayılmıyor; sayaç yalnızca kategori düzeyinde. Bu yüzden "popüler" favori sayısına göre sıralar.
- Arama belgesine `favoriteCount` eklendi; dizin eşlemesi 4'e çıktı.
- `Favorite` tablosuna bir tetikleyici eklendi. Favori eklenip silinince ilan arama kuyruğuna (outbox) girer.
- `sort=popular` önce favori sayısına, sonra yayın tarihine göre sıralar.

### Ana sayfa

- Sıra:
  1. kısa başlık ve arama;
  2. dünya seçimi;
  3. kategoriler (simge ve ilan sayısı);
  4. yatay kayan popüler şeridi;
  5. vitrin;
  6. son eklenenler;
  7. son gezilenler;
  8. en altta "Güvenli Öde nasıl çalışır".
- Dünya seçimi:
  - Masaüstünde yan yana dört paneldir. Üzerine gelinen panel genişler ve o dünyanın son ilan kapakları kayan bir şeritte geçer.
  - Mobilde 2×2 ızgaradır, animasyon yoktur.
  - JavaScript gerektirmez; yalnızca CSS kullanır.
- Sayım, kapak, popüler ve son eklenen okumaları 30 saniye süreç içi önbellekte tutulur (`PUBLIC_TTL.discovery`). Bir görüntüleme yaklaşık 10 arama isteği yapıyordu; önbellek olmadan aynı IP'yi paylaşan mobil kullanıcılar API hız sınırına takılabilirdi.

## Sonuçlar

- Parça b–e (vasıta/emlak, ikinci el, mağaza ve sepet, oyun) bu kabuğun üzerine kurulur. Şablon seçimi dünya yapılandırmasındaki `template` alanından okunur.
- Kategori simgeleri kendi çizdiğimiz küçük SVG'lerdir. Dış simge kütüphanesi eklenmedi.
- Bilinen eksikler:
  - Arama sayfasında henüz "popüler" sıralaması yok. Kayıtlı aramalar da bu sıralamayı kabul etmiyor, bu yüzden ana sayfanın popüler şeridinde "tümünü gör" bağlantısı yok.
  - Mobil başlık dar ekranda iki satıra sarılıyor. Tam mobil başlık "son" parçada yapılacak.

## Değerlendirilen alternatifler

- **B seçeneği: her dünyaya ayrı kabuk** (referans sitenin başlığı ve renkleri). Proje sahibi A seçeneğini seçti: tek marka, tek kabuk.
- **Önce ayrı bir maket, sonra gerçek site.** Bunun yerine parça parça gerçek sitede ilerlendi. Her parça localhost'ta gösterilir.
- **Popüler için görüntülenme sayısı.** İlan başına sayaç yok. Eklemek yeni bir yazma yükü getirirdi; favori sayısı şimdilik yeterli.

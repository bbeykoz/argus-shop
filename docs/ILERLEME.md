# İlerleme

Claude her fazın sonunda bu dosyayı günceller.

- [x] Faz 0 — Proje iskeleti ve altyapı
- [x] Faz 1 — Kullanıcı, kimlik ve güven sistemi (Google/Apple girişi proje sahibinin kararıyla en sona)
- [x] Faz 2 — Kategori ağacı ve ilan motoru
- [x] Faz 3 — Arama, filtreleme ve keşif
- [x] Faz 4 — Mesajlaşma ve bildirimler
- [x] Faz 5 — Güvenli ödeme (escrow) ve sipariş yönetimi
- [x] Faz 6 — Dijital ürün, e-pin ve oyun ticareti
- [x] Faz 7 — İade, uyuşmazlık ve dolandırıcılık önleme
- [x] Faz 8 — Yönetim paneli, gelir modelleri ve raporlama
- [x] Faz 9 — Mobil uygulama, performans ve yayına alma (mağaza test kanalı ve VPS yük testi proje sonu bağlamada)
- [x] Teknik borç temizliği (T1–T5)
- [ ] Arayüz giydirme (a–e ve son; proje sonu bağlamasından önce)
- [ ] Proje sonu bağlama oturumu (Faz 9'daki liste)

## Arayüz giydirme — sürüyor (24.12.2026)

Proje sahibinin kararı (24.12.2026): proje sonu bağlamasından önce web arayüzü giydirilir. Tek Argus kabuğu kullanılır: uzay grisi (itemci düzeni), açık gri üst ve alt şerit, koyu gri orta alan, hafif saydam kartlar ve süzülen baloncuklar. Ana düğmeler turuncu. Dört dünyanın her biri kendi referansını izler. Tasarım belgesi: `docs/superpowers/specs/2026-12-24-arayuz-giydirme-design.md`. Referans görüntüler depo dışında (`~/Desktop/argus-referans`). Her parça ayrı PR'dır ve localhost'ta gösterilir.

| Parça | Kapsam                                                                                                                      | Durum |
| ----- | --------------------------------------------------------------------------------------------------------------------------- | ----- |
| a     | Kabuk, renkler, baloncuklar, öneren arama, dünya sayfaları, ana sayfada dünya seçimi, popüler sıralaması                    | Tamam |
| b1    | Vasıta ve emlak listesi (sahibinden): tablo görünümü, satırda fotoğraf önizlemesi, sık vitrin ızgarası, karşılaştırma       | Tamam |
| b2    | Vasıta ve emlak detayı: üç sütunlu detay, donanım ızgarası, boya-değişen şeması, fiyat geçmişi, sayılı kategori ana sayfası | Tamam |
| b3    | Vasıta: 200 markalık marka/seri/model listesi, "Aracını bul" seçicisi, marka duvarı, araç çubuğu (km, beygir, motor hacmi)  | Tamam |
| b4    | Emlak: arama paneli, yeni türler, harita görünümü ve m² fiyatı                                                              | Tamam |
| c     | İkinci el (dolap): kart ve üzerine gelme efekti, mega menü, detay, satıcının diğer ürünleri                                 | Tamam |
| d1    | Mağazalar (trendyol): mağaza kartı ve kutusu, hızlı filtre çipleri, mağaza sayfası, takip ve günlük özet                    | Tamam |
| d2    | Sepet: yalnızca mağaza ürünlerinde "Sepete Ekle", tek ödeme, ürün başına ayrı sipariş ve escrow                             | Tamam |
| d3    | Mağaza stoğu (aynı üründen çok adet), Çok Satanlar ve Fiyatı Düşenler rafları                                               | Tamam |
| d4    | Mağazalar araç çubuğu ve bölüm kategorileri (trendyol menüsü)                                                               | Tamam |
| d5    | Sepet: d2'den sonraya kalanlar, ziyaretçi ve mobil sepet, perakende mağaza paketi (proje sahibinin isteği, 25.12.2026)      | Tamam |
| e1    | Oyun kataloğu (108 oyun, 15 tür), oyun afişleri ve Tüm Oyunlar sayfası (itemsatis, itemci); deneme sunucusu                 | Tamam |
| e2    | Oyun sayfası, oyun kartı ve teslim sayacı                                                                                   | Tamam |
| e3    | Oyun ilan sayfası ve Soru-Cevap                                                                                             | Tamam |
| son   | Sayfa geçişleri, Lighthouse ve kontrast denetimi, zengin demo verisi, tam mobil başlık                                      | Açık  |

### a — yapılanlar (ADR-0094)

- Renkler: uzay grisi palet (proje sahibinin önizleme sonrası seçimi), "Gece" tonu, mobil belirteçler aynı. Kontrast testi WCAG 4.5:1 oranını denetler.
- `Bubbles`: web ve yönetim panelinde arka planda süzülen baloncuklar. "Hareketi azalt" tercihinde durur.
- Uzay grisi başlık ve alt bilgi; İlan ver, Giriş yap, Üye ol turuncu. Öneren arama kutusu: combobox, ⌘K, aramalar ve kategoriler.
- `worlds.config.ts`: dört dünya. Dünya sayfası `/tr/kesfet/[dünya]` ve `/bg/razgledai/[dünya]`; menü şeridi, kök karoları ve en yeni ilanlar. Dünya sayfaları site haritasında.
- `argus_world` çerezi: ana sayfa seçilen dünyaya gider. Logo `?sec=1` ile seçim ekranına döner.
- Arama: `favoriteCount` alanı, `sort=popular`, `Favorite` tablosunda arama kuyruğu tetikleyicisi. Dizin eşlemesi 4.
- Ana sayfa: dünya seçimi (genişleyen paneller, kayan kapaklar), simgeli ve sayılı kategoriler, popüler şeridi, vitrin, son eklenenler, "Güvenli Öde nasıl çalışır".

### a — doğrulama (24.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil, `pnpm format:check` temiz.
- E2E: `home-worlds` (yeni: seçim, çerez, logo, bozuk çerez, dil değişiminde yönlendirme, 360/768 px ad taşması), `listing-page`, `listing-wizard` geçti.
- Son inceleme (bağımsız): dil değişiminde 404, uzun adların kesilmesi, boşaltılan kutuda eski öneriler, sayfa başına çok arama isteği, yeniden kurulumda popüler sıralama hatası, oyun dünyasında görünmeyen baloncuklar ve zayıf odak halkası düzeltildi.
- Ekran kontrolü yapıldı: TR ve BG, açık ve koyu tema, 390 px dar ekran. Yatay taşma yok.
- Yerel yığın yeniden kuruldu ve arama dizinleri yeniden oluşturuldu (TR, BG).

### a — açık kalanlar

- Arama sayfasında ve kayıtlı aramalarda "popüler" sıralaması yok. Bu yüzden ana sayfanın popüler şeridinde "tümünü gör" bağlantısı yok.
- Mobil başlık dar ekranda iki satıra sarılıyor. Dil ve tema seçicileri bir menüye taşınacak ("son" parçası).
- Logo proje sahibinden gelecek; şimdilik `LogoMark`.
- Küçük işler: Windows/Linux'ta ⌘K yerine Ctrl+K ipucu; favori tetikleyicisinde yalnızca yayındaki ilan; kategori önerisinin eski `/category/` adresi; ana sayfaya canonical; kullanılmayan `home.heroTitle`; API'de `size=1` sayım sorgusunun vitrin sorgusunu atlaması.

### b1 — yapılanlar (ADR-0095)

- `listing-columns.config.ts`: kök kategoriye göre tablo sütunları ve "daha iyi" yönü. Ad ve birim katalogdan.
- Arama: istekte tablo dünyası kategorisi varsa yanıtta `columns`, kartta `summary` (seçimler etiketli) ve `photos` (en fazla 5). Belgede `photoKeys`; dizin eşlemesi 5.
- Web: `table` görünümü (sütunlu kategoride varsayılan), satırda fareyle fotoğraf önizlemesi, sık vitrin ızgarası, en fazla üç ilanı yan yana karşılaştırma (tepsi ve pencere, "En iyi" rozeti).

### b1 — doğrulama (24.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (39/39), `pnpm format:check` temiz.
- E2E: `classifieds-list` (yeni: tablo, km sütunu, hücre tıklaması, önizleme, sık ızgara, karşılaştırma, dolu liste, 360 px tepsi), `listing-wizard`, `home-worlds`, `listing-page` geçti.
- Son inceleme (bağımsız): biçimi bozuk karşılaştırma kaydının sayfayı çökertmesi (alan doğrulaması, sürümlü anahtar), tablo satırı bağlantısının tarayıcı farkı (istemci tıklama iletimi), 360 px'de taşan tepsi düzeltildi.
- Ekran kontrolü: TR otomobil ve emlak, BG vasıta; 1366 px'de tablo sığar, 390 px'de sıkı satır kartı.

### b1 — açık kalanlar

- Karşılaştırma kayıtlarının süresi yok (eski fiyat kalabilir); öne çıkan bandı kart ızgarasında kalır; detay sayfasında tepsi yok (b2).
- Satır önizlemesi 320 px görseli 360 px kutuda biraz büyütür.

### b2 — yapılanlar (ADR-0096)

- Katalog: otomobile 13 boya/değişen parça alanı (seçim) ve 16 seçenekli donanım alanı. Parça listesi `body-parts.config.ts`'te.
- API: çoklu seçimde bütün seçenekler etiketli; ilan görünümünde `priceHistory`; arama belgesinde `bodyKnown`/`bodyReplaced`/`bodyPainted`, `noReplaced`/`noPaint` parametreleri, dizin eşlemesi 6.
- Web: sihirbazda tıklanarak işaretlenen araç şeması; listede "Değişensiz" ve "Boyasız" çipleri; tablo sütunlu kökte üç sütunlu ilan sayfası (İlan Bilgileri, sekmeler, donanım ızgarası, şema, sabit özet çubuğu, fiyat geçmişi grafiği, yazdır).
- Sayılı kategori ağacı ve sık vitrin ızgarası zaten vardı (arama kabuğu ve b1); ayrı bir kategori ana sayfası yapılmadı.

### b2 — doğrulama (25.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (39/39), `pnpm format:check` temiz. Arama entegrasyon testleri 12/12.
- E2E: `classified-detail` (yeni: şema tıklama ve klavye, donanım, üç sütun, fiyat geçmişi, sekmeler, sabit çubuk, yazdırma, çipler), `classifieds-list`, `listing-wizard`, `listing-page`, `home-worlds` geçti.
- Son inceleme (bağımsız): arama kuyruğunda daha eski bekleyen kayıt yüzünden kategori değişikliğinin kaybolabilmesi (yalnızca daha yeni bekleyen kayıt atlatır) ve eksik yazdırma çıktısı düzeltildi.
- Ekran kontrolü: TR otomobil ve emlak, BG otomobil; 1440, 1100 ve 390 px.

### b2 — açık kalanlar

- Çipler kayıtlı aramaya yazılmaz; parça ve donanım süzülebilir değil.
- İlan numarası kimliğin ilk 8 hanesidir; aranabilir bir numara değildir.
- Arama kuyruğu: birden çok işçi süreçte, kategori işleminden önce kaydedilip yüklenen daha yeni ilan kaydı için dar bir pencere kalır (ADR-0096).
- Küçük işler (son inceleme): sabit çubukta aynı metinli iki alan React anahtarı çakıştırır; parça durum etiketleri ("Orijinal", "Değişen") tam metin aramaya girer; sıfır fiyattan sonraki adım "İlk fiyat" yazar; parça alanının sunucu hatası sihirbazda görünmez; başlık satırında favori ve paylaş yok (eylem kartında); harita gizli sekmede kurulur.

### b3 — yapılanlar (ADR-0104)

- Araç listesi üç basamaklı: 200 marka, 3.061 seri, 6.412 model. Kaynaklar açık lisanslı (RDW CC0, turkey-car-models-dataset MIT). Eski ilanlar ve adresler çalışmayı sürdürür.
- Yeni vasıta kategorileri: SUV ve pickup, elektrikli, minivan, kiralık, deniz araçları, hasarlı, karavan, klasik, hava araçları, ATV, UTV. Otomobil benzerleri aynı marka listesini kullanır.
- İlanda motor gücü ve motor hacmi alanları.
- Vasıta girişi: "Aracını bul" seçicisi (seçim değiştikçe ibre uyan ilanları gösterir), 21'lik sık vitrin, ilgili kategoriler.
- Otomobil sayfası: plaka görünümlü marka duvarı, solda basamaklı ağaç, üstte yapışkan araç çubuğu (dağılım çubuklu aralıklar, hazır aralıklar, canlı ilan sayısı), Sahibinden/Galeriden sekmeleri, tek tek kapatılan süzgeç çipleri.
- Mobil: ilan verirken ve süzerken marka, seri, model zinciri; uzun listede arama.
- İlan formundaki "çeviri isteğe bağlı görünür" ipucu kaldırıldı: makine çevirisi yok.

### b3 — doğrulama (26.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. API birim 1378/1378, API entegrasyon 238/238, web 210/210, mobil 314/314, yönetim paneli 95/95.
- E2E'nin tamamı koşuldu: 75 testin 74'ü geçti. Kalan test (otomobil ilanı sihirbazı) kapalı gelen çoklu marka seçimini açmadan işaretlemeye çalışıyordu. Test düzeltildi ve dosyası yeniden koşuldu: 3/3.
- Yeni E2E senaryoları (`vehicle-picker.spec.ts`): araç seçiciden km ve beygir aralığına, eski marka/seri adresi ve kısaltmayla marka arama, BG'de Kiril yazımla marka arama.
- 100 bin ilanlı yerel yığında 1440 ve 390 px ekran kontrolü, TR ve BG. Mobil uygulama yalnızca testlerle denendi, telefonda açılmadı.
- Son inceleme 6 önemli bulgu verdi, hepsi önce kırılan testle düzeltildi: çipte ham seçenek kodu, seçenek panelinde yanlış ilan sayısı, bağımlılık döngüsünde çökme, listesi paylaşılan alanın arşivlenmesi, arşivden dönen alanın eski listeyi ödünç alması, vitrinin 8 ilanla sınırlı kalması.

### b3 — açık kalanlar

- Donanım paketi (Icon, Touch, Joy) ayrı seçim değil; istenirse dördüncü basamak ya da serbest alan olarak eklenebilir.
- Yayın öncesinde lisans metni (`scripts/vehicles/SOURCES.md`) depoda kalmalı.
- Listesi değişen kurulumda kaldırılan seçenek silinmez; personel panelden arşivler.

### b4 — yapılanlar (ADR-0105)

- Emlak kategorileri: bina, devremülk, turistik tesis; arsada satılık, kiralık ve kat karşılığı. Eski arsa ve işyeri ilanları veri geçişiyle satılık altına taşındı.
- Yeni alanlar: emlak tipi, kat sayısı, daire sayısı, oda adedi, dönem, yılda gece, teslim durumu.
- Emlak girişi: altı sekmeli arama paneli. Arkasında türe göre değişen kendi çizimimiz; gece temasında pencereler yanar, "Satılık/Kiralık" tabelası sallanır, bina istenen kat sayısına göre yükselir.
- Harita görünümü (vasıta ve emlak): ilçe baloncukları, yanında ilçe listesi, ilçe seçilince ilanları. Harita açılmasa da liste çalışır.
- Satılık emlakta metrekare fiyatı (tablo ve sık ızgara).
- Mobil: yeni kategoriler, tipler ve süzgeçler katalogdan gelir.
- Yük testi verisi: yeni emlak türleri, gerçekçi alan ve fiyat.

### b4 — doğrulama (26.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. Birim testleri 2.323 (API 1388, web 225, mobil 314, yönetim paneli 95, paketler 301), API entegrasyon 241/241.
- E2E'nin tamamı 79/79. Yeni senaryolar (`property-search.spec.ts`): panelden arama, haritadan ilçe seçimi, m² fiyatı, dar ekranda harita, sekme değişince kalan seçimler, Bulgarca panel, JavaScript kapalıyken panel.
- 100 bin ilanlı yerel yığında 1440 ve 390 px ekran kontrolü. Mobil uygulama yalnızca testlerle denendi, telefonda açılmadı.
- Son inceleme 6 önemli bulgu verdi, hepsi düzeltildi: sayfa yeniden çizilince silinen harita baloncukları, haritada yanlış sayfa numaraları, ilçesi yazılmamış ilde boş liste, süzgeç panelinin haritayı kapatması, panelde yazılanların silinmesi, bir kez gelmeyen ilçe listesinin kilitli kalması. Sonuncusunun otomatik testi yok.
- Ekran kontrolünde çıkan hata düzeltildi: dar ekranda harita kendi kutusunun dışına kayıyordu.

### b4 — açık kalanlar

- Mobilde harita görünümü yok.
- Mahalle katalogda yok; panelde metin olarak aranır.
- Haritadaki ilçe sayıları seçili ili hesaba katmaz (komşu ilçeler görünsün diye).

### e1 — yapılanlar (ADR-0106)

- Katalog: dijital kökte tek ortak oyun listesi (108 oyun ve platform), 15 dijital tür, hesap ilanında yeni alanlar, Metin2 PvP sunucuları. Eski ilanlar ve kayıtlı aramalar veri geçişiyle taşındı.
- Oyun afişleri: 11 sahnelik kendi çizimimiz; sahne oyunun türünden, renk ve kadraj oyunun kendisinden gelir. Yönetim panelinden afiş ve tanıtım yazısı eklenir.
- Tüm Oyunlar: yazdıkça süzülen arama (kısaltma ve Kiril yazım dahil), afiş yelpazesi, sayılı tür şeridi, popülerler, harf çubuğu ve A–Z afiş duvarı. Afişler fareyle eğilir, üstünde parıltı gezer, sayfanın ışığı oyunun rengine döner.
- Sponsorlu afiş için yeni reklam yeri (`GAMES_SPONSORED`).
- Yük testi verisi: oyun ilanlarında gerçek oyun adları ve fiyatlar.

### e2 — yapılanlar (ADR-0107)

- Teslim süresi: gerçek siparişlerin ortancası (ilan, yoksa satıcının aynı türü). Az veride hiçbir süre yazılmaz. Ayarlar market bazında ve panelde.
- Oyun kartı: kapak ya da oyunun afişi, tür, fiyat, "Anında teslim" ve teslim süresi, satıcı ve puanı. Ücretli yerde altın çerçeve.
- Oyun sayfası: afişli giriş, oyunun içinde arama, sayılı tür karoları, güven kutuları, hızlı süzgeçler ve bağlantılı sıralama.
- "Son teslimatlar" bandı: gerçek teslimatlar; kişi bilgisi yok, durdurulabilir.
- Site haritasında ilanı olan oyunlar; ilansız oyun sayfası `noindex`.

### e2 — doğrulama (27.12.2026)

- CI: kod testleri ve kapsam eşiği yeşil; uçtan uca 99/99 (yeni: oyun sayfası, teslim süresi, oyun kartı).
- Son inceleme (bağımsız) bulguları ayrı işlemede düzeltildi.

### e3 — yapılanlar (ADR-0108)

- Oyun ilanı sayfası: afiş ya da fotoğraf, simgeli bilgi kutucukları, teslimat tablosu, stok, kalan süre ve sekmeler (açıklama, değerlendirme, Güvenli Ticaret adımları, Soru-Cevap).
- Soru-Cevap bütün ilanlarda: soruyu ilanın marketindeki hesap sorar, satıcı bir kez cevaplar. İletişim bilgisi ve yasaklı ifade reddedilir; günlük ve ilan başına sınır vardır. Ayarlar panelde.
- Şikâyet ve moderatör kuyruğu, gizleme gerekçesi bildirimi, yeni bildirim kategorisi, şeffaflık raporu ve hesap silme akışı.
- Mobil: kartta ve ilanda teslim süresi, dijital ilanda bilgi kutucukları ve stok, Soru-Cevap (sorma, cevaplama, şikâyet).

### e3 — doğrulama (27.12.2026)

- CI: kod testleri yeşil, API dal kapsamı %80 eşiğinin üstünde; uçtan uca 99/99.
- Son inceleme (bağımsız) bulguları ayrı işlemede düzeltildi.

### son1 — yapılanlar (ADR-0110)

- Kapaktan sayfaya geçiş: tıklanan kapak ya da oyun afişi, açılan sayfadaki büyük görselin yerine uçar.
- Boş arama kutusu öneri açar: başlıkta mağazalar, önerilen ve indirimdeki ürünler; ana sayfada araba, ev ve telefon gibi konular ile popüler ilanlar. Son aramalar tarayıcıda durur.
- Telefonda tek satır başlık ve kayan menü (dünyalar, hesap, dil, tema). JavaScript kapalıyken de açılır.
- Deneme sitesinde boş reklam yerleri sınırı, boyutu ve sahibiyle görünür (`AD_PLACEHOLDERS`).
- Aramada ve kayıtlı aramada (web ve mobil) popüler sıralaması; ana sayfaya canonical; Windows ve Linux'ta Ctrl+K ipucu.
- Kontrast testi genişledi ve üç hata buldu: dolu yıldızlar görünmüyordu; turuncu ve kırmızı yazı soluk zeminde eşiğin altındaydı.
- CI'da Lighthouse işi: 14 sayfada kontrast, dört sayfada LCP ve CLS bütçesi.

### son1 — doğrulama (27.12.2026)

- CI: kod testleri yeşil; uçtan uca 117/117 (yeni: `transitions`, `search-start`, `mobile-header`).
- Lighthouse: 14 sayfada erişilebilirlik 100; masaüstünde LCP en çok 0,43 sn, CLS 0. Ölçüler ADR-0110'da.
- Son inceleme (bağımsız) sekiz bulgu verdi, hepsi giderildi: yüzde yuvarlaması, Esc ve "Temizle" sonrası öneri paneli, yavaş tıklamada kapanan panel, klavyeyle seçilen aramanın hatırlanması, kendiliğinden kapanan ve eski tarayıcıda sayfayı bozan telefon menüsü.
- Deneme sunucusuna kuruldu.

### son2 — yapılanlar

- Örnek veri canlandı: ilanların çevresinde tamamlanmış siparişler (farklı teslim süreleri), yorumlar ve satıcı yanıtları, sorular ve cevaplar, favoriler, mağaza takipçileri; TR ve BG kendi dilinde. Defter kayıtları sipariş akışının kurallarıyla yazılır ve dengelidir. İkinci çalıştırma bir şey eklemez.
- Mobil: Tüm Oyunlar (yazdıkça süzülen afişler), oyun sayfası (sayılı türler, anında teslim, öne çıkan ilanlar), Keşfet'te oyun şeridi, dijital kategoride giriş. Fotoğrafsız oyun ilanı oyunun renginde karo gösterir.
- `GET /v1/games` satırında hesap satışı yasağı (`accountsBanned`): mobil uygulama panelden değişen ayarı görür.
- Reklam yerleri (proje sahibinin isteği): oyun bölümündeki altı kare kapatıldı (panelden açılabilir); ana sayfada üst bant en üste taşındı, sol ve sağ dikey banner eklendi (1400 px ve üstü).

### son2 — açık kalanlar

- Örnek siparişlerin ödeme kaydı yoktur; panelde ödeme ayrıntısı boş görünür. 30 günden eski örnek siparişler teslim süresinde sayılmaz ve yeniden üretilmez.
- Mobilde oyunların afişi web'deki sahneler değil, renkli karo ve simgedir.

### görsel 1 — yapılanlar

- Kategoriler ilk bakışta görünür: başlığın altında renkli simgeli şerit (ana sayfa, ilan dünyası, İkinci El, Mağazalar, oyun türleri), altında büyük renkli karolar, kategori sayfalarının başında alt kategori satırı. Renkler `category-look.config.ts` içindedir (ADR-0111).
- Vasıta ve emlak tablosu: fotoğraf ezilmez, fiyat ve yer hep görünür; marka, seri ve model başlığın altında.
- Telefonda süzgeçler kapalı gelir, "Filtreler" ile tam ekran açılır.
- Bulunamayan sayfa sitenin içinde, üç dilde, arama ve kategorilerle.
- Satıcı kutusunda puan kendi satırında; dijital teslimat süzgecinde çevrilmemiş seçenek ve örnek ilan başlığında "other" yok.
- Arama ve dijital sayfalar başlıkla aynı genişlikte.

### rakip 3c — fotoğrafla arama, yapılanlar (ADR-0124)

- Arama kutusunda kamera düğmesi (başlık, ana sayfa, telefon). Fotoğraf seçilir, yapıştırılır ya da kutuya bırakılır; benzer ilanlar en çok benzeyenden başlayarak gelir. Kategori, fiyat, yer ve metin süzgeçleri sonuçları daraltır.
- Aranan fotoğraf sunucuda saklanmaz ve dışarı gönderilmez. Görsel modeli API imajının içindedir, arama başına ücret yoktur.
- İlanların vitrin fotoğrafı arka planda işlenir; eski ilanlar yeniden dizinlenirken kendiliğinden sıraya girer.
- Market ayarından kapatılabilir (`listing.photoSearch.enabled`).
- Deneme sunucusunda ölçüldü (4 çekirdek, 4 GB): fotoğraf başına yaklaşık 1 saniye, arama sorgusu 15 ms. API'nin belleği model yüklüyken 220 MB'tan 420 MB'a çıkar, beş dakika boşta kalınca geri iner. 1413 ilanlık iki pazarın ilk işlenmesi 45 dakika sürdü.
- 60 saniyelik 4K video yaklaşık bir dakikada dönüşür ve 190 MB ek bellek ister; API'nin sınırı deneme sunucusunda 900 MB yapıldı.
- Eşleşme ölçümü (28.12.2026, deneme sunucusu): kırpılmış, döndürülmüş ve aydınlatılmış 21 gerçek fotoğrafın 21'inde kendi ilanı ilk sırada (benzerlik 0,90; en yakın yanlış ilan 0,21). İlan görselindeki filigran sonucu bozmuyor. Rastgele renkli kareleri model birbirinden ayıramaz; E2E bu yüzden tek nesneli çizim kullanır.

### rakip 3c — açık kalanlar

- Mobil uygulamada fotoğrafla arama yok.
- Yalnızca vitrin fotoğrafı karşılaştırılır.
- Fotoğraf araması kayıtlı arama yapılamaz: arama bir saat sonra silinir.

### göze çarpanlar — plan (28.12.2026)

Proje sahibinin onayı (28.12.2026): eksik analizinin "hemen göze çarpanlar" ve "rakip farkı" paketleri. Çekiliş, plaka hasar sorgusu, ekspertiz ve yapay zekâ asistanı beklemede.

- 1: telefonun alt menüsü ve ilan çubuğu, ana sayfa, benzer ilanlar, kaydırma okları, küçük kusurlar
- 2: satıcı özet ekranı, ilanlarda toplu işlem, dosya seçme alanları
- 3: iki bölmeli mesajlar, adres defteri, aramada kategori süzgeçleri
- 4: Hakkımızda, İletişim, SSS, alt bilgi, bağımlılık güncellemesi
- 5: örnek ilanlarda başlık ve fotoğraf uyumu

### göze çarpanlar 1 — yapılanlar

- Telefonda alt menü: ana sayfa, arama, "İlan ver", mesajlar, hesap. "İlan ver" alt menüdeyken başlıkta yinelenmez. Yazı alanına yazılırken gizlenir.
- İlan sayfasında telefonda işlem çubuğu (fiyat, mesaj, satın alma, sepet); alt menünün yerini alır. Üstteki özet çubuğu artık yalnızca geniş ekranda.
- Ana sayfada kökleri yineleyen büyük karolar yerine fotoğraflı sekiz popüler alt kategori (`HOME_TOPICS`). Üst şerit aynı.
- Benzer ilanlar bir satırı doldurmazsa üst kategoriden tamamlanır (`CatalogService.branches`).
- Popüler ilanlar, çok satanlar, fiyatı düşenler ve öne çıkan mağazalar geniş ekranda oklarla kayar (`ScrollRail`).
- Açık oturumlarda ve yeni giriş bildiriminde cihaz adı ("Chrome · Windows", `deviceLabel`). Aidat alanının birimi marketin para birimi (`currencyUnit`).

### rakip farkı 7 — rötuşlar

- Emlak endeksi haritasında yer adı dairenin altına sığmazsa üstüne ya da yanına yazılır. Sıralama ilk açılışta harita boyunda durur; liste açılınca harita ekranda kalır.
- "Nasıl hesaplanır" kutusu ev değeri kartının altına taşındı, kart boşuna uzamıyor.
- Konut ilanından endekse bağlantı, benzer ilan karşılaştırması olmayan ilanda da görünür.
- "Takip ettiklerim" sayfasında uzun mağaza adı telefonda iki satıra iner.

### Küçük tamamlamalar 1 — yapılanlar (ADR-0153)

- Süresi dolan alım ilanı tek dokunuşla yeniden yayınlanır: süre baştan başlar, ilan listenin başına çıkar, gelen öneriler durur. Yeni ilan sınırlarına sayılır ve metin güncel kurallarla yeniden taranır. Alıcının kapattığı ilan açılmaz.
- İlan videosu onaylanınca ya da reddedilince sahibine bildirim gider. Rette gerekçe ve görevlinin notu yazar, e-posta da gönderilir; bildirim yeni videonun yükleneceği sayfayı açar.
- Sık sorulan sorular panelden yönetilir (ADR-0153): hazır sorunun metni dil dil değiştirilir, gizlenir, sıralanır, yeni soru eklenir. Komisyon ve süre gibi değerler metne düğmeyle yerleşir ve ayar değişince kendiliğinden güncellenir. Formda sitedeki görünüş anında çizilir; hazır soru ilk hâline döndürülebilir.

### Küçük tamamlamalar 1 — açık kalanlar

- İlanın kendisi onaylanınca ya da reddedilince satıcıya bildirim gitmez; durumu yalnızca "İlanlarım" sayfasında görünür.

### Mağaza gücü 3 — yapılanlar (ADR-0151, ADR-0152)

- Excel ile fiyat ve stok güncelleme: satıcı ürünlerini güncel fiyat ve adetleriyle indirir, yalnızca değişecek satırı doldurur, yükler ve neyin neye döneceğini görüp onaylar. "Stoğu azalanlar" ayrı indirilebilir.
- Dosya doldurulurken ürün satıldıysa o adet yazılmaz, güncel sayı gösterilir. %50'den büyük fiyat değişikliği ayrıca onaylanır. Uygulanan değişiklikler hazır geri alma dosyasıyla döner.
- Bedene göre fiyat: pahalı bedene ya da renge fark yazılır, alıcı seçince fiyat değişir. Sepet, sipariş, kupon, çoklu alım ve teklif seçilen bedenin fiyatını kullanır. Excel dosyasında her bedenin fiyatı kendi satırındadır.
- Renge göre fotoğraf: satıcı fotoğrafta hangi rengin göründüğünü seçer. Alıcı renge basınca galeri o fotoğrafa döner; renk düğmesinde ve sepette de o fotoğraf görünür.

### Mağaza gücü 3 — açık kalanlar

- Dosyayla yeni beden veya renk eklenmez; mağaza çalışanı toplu güncelleme yapamaz.
- Yeni ürün yükleme dosyasında bedenlere ayrı fiyat yazılamaz; kartlarda ve aramada en düşük fiyat görünür.

### Göze çarpanlar 10 — yapılanlar (ADR-0150)

- Bedenim: kadın ve erkek giyim, ayakkabı bedenleri bir kez seçilir ve cihazda durur. İkinci El ve moda sayfalarında tek dokunuşla "bana olanlar"; ürün sayfasında "senin bedenin var" ya da "senin bedenin yok" yazar. Beden tablosunun önerisi de kaydedilebilir.
- Ana sayfada ürün kartının menüsü: bu ürünü ya da bu markayı gösterme. Yerinde geri alınır, sayfada kaç ürünün gizli olduğu yazar. Arama sonuçları değişmez.
- Hikâye kartı: ilanın fotoğrafı, fiyatı, üç bilgisi ve karekoduyla 1080×1920 görsel. Telefonda doğrudan Instagram ya da WhatsApp'a gider, bilgisayarda indirilir. Fiyat düşünce kart da değişir.
- CS2 skinlerinde dış görünüm ve aşınma değeri: ilanda sorulur, kartta ve ilan sayfasında renkli çubukta görünür, aralıkla süzülür. Örnek skin ilanları eklendi.

### Göze çarpanlar 10 — açık kalanlar

- Bedenler başka cihaza taşınmaz; mobil uygulamada bedenim, gizleme ve hikâye kartı yok.

### Göze çarpanlar 9 — yapılanlar (ADR-0147, ADR-0148, ADR-0149)

- Aylık masraf: otomobil ilanında yakıt, vergi, sigorta, bakım ve isteğe bağlı kredi taksiti tek toplamda. Kilometre, tüketim ve yakıt fiyatı ekranda değişir. Tutarlar yönetim panelinden ayarlanır, sonuç tahminidir.
- Takas masası: takasa açık ilanda alıcı kendi ilanını karşıya koyar; terazi farkı gösterir, fark değiştirilebilir. Teklif sohbete düşer, kabul edilince ödeme sayfası açılmaz.
- Ev gezme randevusu: satıcı ilanına saat açar, alıcı ilan sayfasında gün ve saat seçer. Açık adres şifreli durur, yalnızca randevu alana görünür. İki tarafa 24 ve 2 saat kala hatırlatma gider; randevu takvime eklenir, iki taraf da iptal edebilir.
- Hesapta "Gezme randevularım" sayfası. Örnek emlak ilanlarının yarısında açık saat vardır.
- Garaj hatırlatmasının eksik e-posta şablonu eklendi; alım ilanı bildirimi kendi sayfasını açar.

### Göze çarpanlar 9 — açık kalanlar

- Mobil uygulamada takas teklifi okunur ama gönderilemez; aylık masraf ve gezme randevusu yok.
- Yakıt, vergi ve sigorta tutarları Aralık 2026 tahminidir, yayından önce güncellenmeli.

### Göze çarpanlar 8 — yapılanlar (ADR-0146)

- İlan notu: alıcı ilanın altına kendine not yazar; ilan favoriye eklenir, notu yalnızca kendisi görür ve favorilerinde bulur.
- Trend aramalar: arama kutusuna dokununca ve sonuçsuz aramada, son günlerde en çok kişinin aradığı kelimeler. Kelimeyi en az beş kişi aramış olmalı; yasaklı kelime ve iletişim bilgisi girmez. Ayarları yönetim panelinde.
- Favorilerde arama, sıralama (indirim oranı, fiyat), "fiyatı düşenler" ve "yayından kalkanlar" süzgeci; İlanlarım'da başlık ve ilan numarasıyla, siparişlerde ürün adı ve duruma göre arama. Telefonda satırlar kısaldı.
- Arama sonuçlarının sıralaması süzgeç kutusunun altından sonuçların üstüne taşındı.
- İlan sayfasında "Argus dışında ödeme yapmayın" uyarısı üç yerine bir kez yazar. Satıcının diğer ürünleri aynı türden gelir: elbisenin altında otomobil çıkmaz.
- Satış grafiği biten günleri çizer, bugünün sayıları ayrı satırda. Cüzdan hareketlerinde ürünün adı yazar.
- Telefonda bildirim ayarları tablosu ekrana sığar; canlı destek sayfanın üstünde durmaz, menüden açılır.
- Örnek ilanlarda fotoğraf ürünüyle eşleşir; karşılığı olmayan ürün çizimle kalır.

### Göze çarpanlar 8 — açık kalanlar

- Mobil uygulamada ilan notu, trend aramalar ve liste araması yok.

### Kombin yap — yapılanlar (ADR-0145)

- Yeni sayfa: kadın ve erkek için üst, alt, ayakkabı, dış giyim ve çanta ya da aksesuar. Her parça bir rafta yana kayar; mağazaların en beğenilen ürünleri gelir.
- "Şaşırt beni" bütçeye göre karıştırır; sabitlenen parça yerinde kalır, dış giyim ve çanta çıkarılabilir.
- Toplam canlı yazar. Parçalar aynı mağazadansa çoklu alım kazancı da görünür.
- "Bu kombini al": bedenler tek yerde seçilir, hepsi tek düğmeyle sepete gider.
- Kombin adrestedir: bağlantı aynı parçaları açar. "Arkadaşlara sor" kombini oylamaya gönderir.
- Mağaza giysisinin sayfasında "Bununla kombin yap"; Mağazalar sayfasında tanıtım, alt bilgide bağlantı.

### Kombin yap — açık kalanlar

- Renk uyumu önerisi yok: renk ilanda zorunlu değil. Elbise kombine girmez.
- Mobil uygulamada sayfa yok.

### Çoklu alım indirimi — yapılanlar (ADR-0144)

- Mağaza "3 al 2 öde" ya da "3 ve üstü %15 indirim" kampanyası açar; bütün ürünlerinde veya bir kategoride. Form, satıcının kendi ürünleriyle örnek hesabı yazarken gösterir; kampanya listesinde satış, ciro ve verilen indirim durur.
- İndirim sepette kendiliğinden düşer, kod yok. Sepet ve ödeme sayfası bir sonraki indirime kaç ürün kaldığını yazar.
- Paket kurucu: mağaza sayfasında ürünler kutulara dokunarak konur, bedava gelen ürün ve toplam hemen görünür; beden ve renk orada seçilir, paket tek düğmeyle sepete gider.
- Ürün sayfasında kampanya ve "Paketi kur" bağlantısı; Mağazalar sayfasında "Çok Al Az Öde" rafı.
- Bedava ürünün tutarı paketteki ürünlere bölünür: her sipariş kendi ödenen fiyatını korur, iade ve defter değişmez.
- Yönetim panelinde ayarları: açık/kapalı, kampanya sayısı, adet, en yüksek indirim, süre. Örnek mağazalarda dört kampanya.

### Çoklu alım indirimi — açık kalanlar

- Mobil uygulamada indirim sepette görünür; paket kurucu ve kampanya açma yok.

### Şaşırtan dörtlü 2 — yapılanlar (ADR-0143)

- Camına as: vasıta ve emlak ilanı için basılacak A4 afiş. Büyük SATILIK / KİRALIK yazısı, fiyat, dört bilgi, karekod ve altta koparılan kuponlar. Üç renk (turuncu, uzay grisi, siyah beyaz); fiyat ve kuponlar kapatılabilir.
- Karekod ilanı açar (`/i/<ilan numarası>`), telefon numarası yazmaz. İlan sahibi afişini kaç kişinin okuttuğunu görür.
- Birlikte seçelim: favorilerden ya da karşılaştırmadan seçilen 2–10 ilan tek bağlantıyla gönderilir. Açan kişi üye olmadan adını yazıp oy verir: Bayıldım, Olabilir, Olmaz.
- Öne çıkan ilan işaretlenir; herkes aynı ilanı beğenince sayfa bunu yazar. Oylamayı açana her yeni kişi için bildirim gider.
- Oylama 30 gün sonra oylarıyla silinir. Yönetim panelinde ayarları: açık/kapalı, ilan, süre, oylama ve kişi sınırı.

### Şaşırtan dörtlü 2 — açık kalanlar

- Mobil uygulamada afiş ve oylama açma yok; bağlantı web sayfasını açar.

### Şaşırtan dörtlü 1 — yapılanlar (ADR-0142)

- Haritada çiz: vasıta ve emlak haritasında parmakla ya da fareyle bir çevre çizilir; çizerken içerideki ilan sayısı canlı yazar, bırakınca yalnızca o alanın ilanları gelir. Alanın dışı koyulaşır, içindeki ilçeler adıyla yazar.
- Çizilen alan adreste durur (paylaşılabilir) ve kayıtlı aramaya girer: bu alana yeni ilan gelince haber verilir. İlansız alanda harita açık kalır.
- Sohbette hazır sorular kategoriye göre: araçta hasar kaydı, takas, ekspertiz; evde aidat, kredi, eşya; giyimde kalıp. Yanıtı ilanda yazan soru satıcıya gitmeden orada yanıtlanır.
- Satıcı, son soruya uyan tek dokunuşluk yanıtları görür. Başka dilde sorulan hazır soru okuyanın dilinde de yazar.
- Aynı sorular ilan sayfasındaki ilk ileti kutusunda da var.
- Eski kusur giderildi: form gönderince açılan sayfa Bulgaristan alan adında Türkiye pazarıyla geliyordu (Next.js hedef sayfayı `localhost` üzerinden çeker, `Host` kaybolur). Market artık bu istekte ziyaretçinin alan adından okunur.

### Şaşırtan dörtlü 1 — açık kalanlar

- Mobil uygulamada haritada çizim ve kategoriye göre sorular yok.

### Garajım ve Evim — yapılanlar (ADR-0141)

- Hesabım altında yeni sayfa: kullanıcı aracını (otomobil, SUV, elektrikli, ticari, motosiklet) veya evini ekler, bugünkü tahmini değerini görür.
- Değer fiyat göstergesiyle aynı hesaptan gelir: yayındaki benzer ilanların ortancası ve aralığı, kaç ilandan hesaplandığı yazılır. Yeterli ilan yoksa değer gösterilmez.
- Değer her hafta kaydedilir; üçüncü haftadan sonra grafik ve ilk kayda göre değişim görünür. Araçta bir yaş büyüğünün bugünkü değeri de yazar.
- Muayene, trafik sigortası, kasko (BG'de vinyet), DASK ve konut sigortası günleri; 30, 7 ve 1 gün kala bildirim (üç dilde, ayarlardan kapatılır).
- "Tek dokunuşla ilana çevir": başlığı, özellikleri, konumu ve tahmini fiyatı dolu ilan taslağı açılır. Açık ilanı varsa yenisi açılmaz.
- Vasıta ve emlak sayfalarında tanıtım kutusu. Plaka ve açık adres sorulmaz; sayfayı yalnızca sahibi görür, hesap silinince kayıtlar da silinir, veri dökümünde yer alır.
- Yönetim panelinde ayarları: açık/kapalı, kişi başına kayıt, geçmiş süresi, hatırlatma günleri, yıllık kilometre.
- Deneme hesabında geçmişi uydurma bir araç ve bir ev.
- Hız: çerez bildirimi sayfanın başında gönderilir; uzun oyun sayfasında telefonda geç belirip LCP'yi uzatıyordu.

### Garajım ve Evim — açık kalanlar

- Kiralık ev, arsa ve diğer araç türleri (tekne, karavan) yok.
- Mobil uygulamada sayfası yok; bildirim web sayfasını açar.

### Göze çarpanlar 7 — yapılanlar (ADR-0140)

- İlan numarası artık gerçekten benzersiz (önceden aynı dakikada açılan ilanlar aynı numarayı gösteriyordu) ve arama kutusuna yazılınca o ilan en üstte çıkar.
- Oyun sayfalarında "En hızlı teslim" sıralaması; otomatik teslim önde, ölçümü olmayan sonda.
- Sonuçsuz aramada boş sayfa yerine en yakın sonuçlar (süzgeçsiz veya tek kelimeyle), popüler ilanlar ve son gezilenler.
- İlan verirken karanlık, bulanık veya küçük fotoğraf uyarısı. Ölçüm tarayıcıda yapılır, yayınlamayı engellemez; eşikler 81 fotoğrafta ayarlandı.
- Oyun ilanının altında benzer ilan azsa oyunun ve bölümün diğer ilanları.
- Telefon: vasıta ve emlak sayfalarındaki bölümler yana kayar, kartın özellik satırı kesilmez, Bulgarca kısa kelimeler hecelenmez, Mağazam görsel kutusu karttan taşmaz.
- Baş harfli profil daireleri kişiye göre renklidir (kontrast en az 4,5:1). Yeniden kullanılan örnek fotoğrafın kapağı yakın plandır.

### Göze çarpanlar 7 — açık kalanlar

- Teslim süresi arama dizininde ilan yeniden dizinlendikçe yenilenir; satıcının ortancası değişince kendiliğinden dizinleme yok.
- Az örnek fotoğraflı konulara (perde, parfüm, bebek) yeni CC0 fotoğraf eklenecek.

### Mağaza gücü 2 — yapılanlar (ADR-0138, ADR-0139)

- Beden ve renk: mağaza stok sayfasında ürünün bedenlerini ve renklerini işaretler, her birleşimin adedini ayrı yazar. İlanın stoğu toplamlarıdır.
- İlan sayfasında seçici: renkler dolgulu daire, bedenler düğme; tükenen seçenek üstü çizili. Seçim yapılmadan sepete eklenmez ve satın alınmaz.
- Sepette iki beden iki satırdır (girişsiz sepette de). Siparişin başlığında seçenek yazar: "Tişört (M, Siyah)".
- Aramada beden ve renk süzgeci stoktaki seçeneklere bakar.
- Değerlendirme dağılımı çubukları koyu temada okunur; tatildeki mağazanın boş listesi nedenini yazar.
- Örnek veride mağaza ürünlerinin bedenleri, üçte birinde renkleri var.
- Excel ile toplu yükleme: mağaza kategoriyi seçer, hazır şablonu indirir, doldurup yükler. Hatalar satır ve sütun adıyla görünür; onaylanınca ürünler taslak olur. Fotoğraflar adındaki ürün koduyla eşleşir, fotoğraflı ürünler tek düğmeyle yayınlanır.
- Aynı ürün kodunun satırları tek ürünün beden ve renkleridir. Aynı dosya ikinci kez yüklenince ürün yinelenmez.
- İlanlarım'da seçili taslaklar toplu yayınlanır.

### Mağaza gücü 2 — açık kalanlar

- Mobil uygulamada seçici yok: seçenekli ürünü sepete eklemek "önce beden seçin" uyarısı verir; sepette ve siparişte seçenek görünür.
- Bedene göre fiyat ve renge göre fotoğraf yok.
- Excel'de tarih ve üst seçime bağlı alanlar (ör. marka → model) yok; taslakta doldurulur. Yayındaki ürünün fiyatı ve stoğu Excel'den güncellenmez.

### Mağaza gücü 1 — yapılanlar (ADR-0136, ADR-0137)

- Tatil modu: satıcı "İlanlarım" sayfasında dönüş gününü seçer. İlanları listeden ve aramadan çıkar, sayfası dönüş gününü yazar, satın alma sunucuda durur. Anında teslimli kod satılmaya devam eder. Tatilde favoriye ekleyen alıcıya dönüşte haber verilir.
- Fotoğraflı yorum: alıcı değerlendirmesine en çok 4 fotoğraf ekler, sonradan değiştirir. Fotoğraf pencerede büyür; satıcı ve mağaza sayfasında fotoğraf şeridi ve "Fotoğraflı" süzgeci var.
- Ürün sayfasında "Bu ürünü alanlar": ürünün puanı, alıcı fotoğrafları ve son yorumlar.
- Fotoğraftaki telefon, IBAN ve e-posta reddedilir. Moderatör yalnızca fotoğrafları kaldırabilir.
- Aramada kısa sözcüklerde yazım hoşgörüsü daraltıldı: "utv" artık "ütü" getirmez.
- Örnek veride market başına 60 yorumda alıcı fotoğrafı.

### Mağaza gücü 1 — açık kalanlar

- Mobil uygulamada tatildeki satıcının satın alma düğmesi görünür (sunucu açıklamalı hata döner); yoruma fotoğraf eklenemez ve yorum fotoğrafları görünmez.

### göze çarpanlar 6 — yapılanlar (ADR-0135)

- "Bütçene göre bul" (Vasıta & Emlak): tutar kaydırılır, o paraya kaç otomobil ve satılık ev olduğu en yakın üç ilanın fotoğrafıyla görünür. Kiralıklar aylık bütçeyle ayrı ölçekte. Duraklar market ayarında (`budget-finder.config.ts`).
- Site simgesi (web ve panel) ve paylaşım görselleri: ana sayfa, dünyalar, kategoriler, fırsatlar, emlak endeksi; üç dilde, `/share/<dil>/<konu>.png`.
- Mağazalar sayfasının ürün sıralarında ev, araç, iş makinesi, hizmet, ders, iş ve hayvan ilanı yok. Galeri ve emlakçının ilanları kendi sayfasında, kategorisinde ve aramada durur.
- Vitrin fiyatları küsuratsız (`formatPrice`): ₺59.600. Ödeme, sepet, cüzdan ve siparişte kuruş yazılır.
- Araç, emlak ve iş makinesi kartında bilgi satırı: "2022 · 84.500 km · Dizel", "3+1 · 152 m²".
- Başlıkta dil ve tema tek düğmede; temaların renk örneği var. Betiksiz de açılır.
- Ana sayfada tek arama kutusu (başlıkta), her türden ilan önerir.
- Telefonda Tüm Oyunlar 18 afişle açılır; harf, "Tüm oyunları göster" ve süzgeç hepsini açar. Çekilebilir bakiye ortasından bölünmez.
- Örnek veride epilatör, saç kurutma, beşik, ATV ve UTV ilanlarının fotoğrafı ürünüyle eşleşir.

### göze çarpanlar 6 — açık kalanlar

- Paylaşım görseli ve simge geçici logodan; gerçek logo gelince güncellenir.
- Bütçe bulucu ve kart bilgi satırı mobil uygulamada yok.

### rakip farkı 6 — yapılanlar (ADR-0134)

- Alım ilanı: alıcı aradığını, bütçesini ve ilini yazar; satıcılar aynı kategorideki ilanlarını tek dokunuşla önerir. Alışveriş önerilen ilanın sayfasında sürer.
- Pano sayfası (kategori sekmeleri, sayfalama), önizlemeli form, ayrıntı sayfası ve hesapta "Alım ilanlarım". Ana sayfada şerit, sonuçsuz aramada yönlendirme, alt bilgide ve site haritasında bağlantı.
- Bildirim ve e-posta (öneri, gizleme), üç dilde. Şikâyet, yönetim panelinde kuyruk ve karar, şeffaflık raporunda kendi satırı.
- Sınırlar market ayarında (`buyRequests`) ve panelden değişir. Örnek veride 18 alım ilanı.

### rakip farkı 6 — açık kalanlar

- Mobil uygulamada alım ilanı yok; bildirimi web sayfasına götürür.
- Süresi dolan alım ilanı yenilenmez, yeniden yazılır.

### rakip farkı 5 — yapılanlar (ADR-0133)

- Satıcı takibi: ilan sayfasındaki satıcı kartında ve profilde "Takip et". Profilde takipçi sayısı; takip edenler gösterilmez.
- "Takip ettiklerim" sayfası mağaza ve satıcıları birlikte listeler, altında onların en yeni ilanları vardır.
- Günlük özet iki takibi tek bildirimde toplar; metinler üç dilde genişledi.
- Örnek veride mağazasız satıcıların da takipçileri var.

### rakip farkı 5 — açık kalanlar

- Mobil uygulamada satıcı takibi ve akış yok; bildirimi gelir.

### rakip farkı 4 — yapılanlar (ADR-0132)

- Emlak endeksi: ülke, il ve ilçe sayfası. Satılık ve kiralık konutun ortanca metrekare fiyatı, kirayla geri dönüş süresi, fiyat haritası, sıralama, haftalık geçmiş ve "evinizin değeri" hesabı.
- Harita kendi yer verimizden çizilir; dış harita servisi kullanılmaz. Beş ilan ve üç satıcıdan azı olan yer fiyat almaz.
- Haftalık kayıt işi (pazartesi 04.40) ve `PropertyIndexPoint` tablosu. Arama dizini eşlemesi 12.
- Emlak girişinde bant, konut ilanında ve alt bilgide bağlantı; fiyatı bilinen yerler site haritasında.

### rakip farkı 4 — açık kalanlar

- Mobil uygulamada endeks sayfası yok.
- Grafik yayına alındıktan dört hafta sonra dolmaya başlar; geçmiş geriye dönük üretilemez.

### rakip farkı 3 — yapılanlar (ADR-0131)

- Haftanın fırsatları sayfası: bütün dünyalarda son 7 günde fiyatı en az %10 düşen ilanlar; dünya sekmeleri, ilk üç indirim, sayfalama.
- Ana sayfada fırsat şeridi (satıcı başına tek ilan), alt bilgide ve site haritasında bağlantı.
- Gerçek fiyat düşüşü kuralı mağazasız ilanlarda da işler. Arama dizini eşlemesi 11.
- Örnek veride indirimlerin oranı değişken, günü her yüklemede yenilenir.

### rakip farkı 3 — açık kalanlar

- Mobil uygulamada fırsatlar sayfası yok.

### rakip farkı 2 — yapılanlar (ADR-0130)

- Favorilere özel fiyat: satıcı İlanlarım'dan, ilanı favorileyenlere 24 saatlik bir fiyat verir. Kaç kişiye gideceğini görür, kimler olduğunu görmez.
- Hazır indirimler ve alıcının göreceği kutunun önizlemesi. İndirim son 30 günün en düşük fiyatına göre ölçülür.
- Alıcı fiyatı ilan sayfasında ve favorilerinde görür, bildirim alır. "Bu fiyata al" kilitli tutarla ödemeye, araç ve emlakta sohbete götürür.

### rakip farkı 2 — açık kalanlar

- Mobil uygulamada özel fiyat kutusu yok; bildirimi ve sohbetteki teklif kartı görünür.

### rakip farkı 1 — yapılanlar (ADR-0129)

- Satıcı seviyesi: bronz, gümüş, altın, elmas. Toplam satış, teslim oranı ve puandan hesaplanır; eşikler panelden değişir.
- Seviye ve satış sayısı ilan sayfasında, mağaza ve profil sayfalarında; madalya oyun kartında ve öne çıkan mağazalarda.
- Satış özetinde seviye yolu: bulunulan basamak ve bir üstüne kalanlar.

### rakip farkı 1 — açık kalanlar

- Mobil uygulamada seviye yok. Seviyeye bağlı komisyon indirimi yok.

### göze çarpanlar 5 — yapılanlar (ADR-0128)

- Örnek araç ilanları artık fotoğraflarındaki araçtır: 125 araç, marka, model, renk, yıl ve fiyatıyla. Her otomobil ve SUV ilanının fotoğrafı başkadır.
- Çok ürünlü kategorilerde ürün adları; hasarlı ve kiralık araç, arsa, kiralık konut ve iş ilanlarında uygun cümleler.
- Örnek veri yeniden çalışınca eski örnek ilanlar yenilenir, elle düzenlenen kalır. Satış özetinde örnek görüntülenmeler.
- Grafikte uzun eksen etiketleri ("100.000") artık kesilmez; Hakkımızda'daki sayılar binlik ayırıcılı.

### göze çarpanlar 4 — yapılanlar (ADR-0127)

- Üç yeni sayfa, üç dilde: Hakkımızda (paranın yolu, dört dünya, canlı ilan sayıları), İletişim (konuya göre yol, canlı destek saatleri, şirket bilgileri), Sık sorulan sorular (18 soru, anında süzme, arama motoru verisi).
- Sorulardaki süre, oran ve tutarlar panel ayarlarından gelir. Kapıda ödeme sorusu yalnızca açık olduğu markette görünür.
- Alt bilgide "Kurumsal" sütunu, kabul edilen kartlar ve sosyal hesaplar.
- Panelde yeni bölüm: Ayarlar > Şirket bilgileri. Kabul edilen kartlar Ödeme bölümünde.

### göze çarpanlar 4 — açık kalanlar

- **Proje sahibi dolduracak:** ticaret unvanı, adres, MERSİS / ЕИК, vergi no, e-posta, telefon ve sosyal hesaplar. Boş alan sitede görünmez. 6563 sayılı Kanun ve AB e-ticaret kuralları bu bilgilerin yayından önce sitede olmasını ister.
- Soru metinleri çeviri dosyasındadır, panelden düzenlenmez. Yayından önce hukukçu cayma ve kapıda ödeme yanıtlarını okumalı.

### göze çarpanlar 3 — yapılanlar (ADR-0126)

- Mesajlar geniş ekranda iki bölme: solda sohbet listesi, sağda açık sohbet. Telefonda eskisi gibi tek bölme.
- Adres defteri: Hesabım > Adreslerim (en çok 10, şifreli). Ödeme ve sepet sayfasında kayıtlı adres tek dokunuşla seçilir; yeni adres istenirse kaydedilir.
- Metin aramasında ("telefon") sonuçların en az %60'ı bir kategorideyse o kategorinin süzgeçleri (marka, hafıza) sayılarıyla sol sütunda. Seçilince arama o kategorinin sayfasında sürer.

### göze çarpanlar 3 — açık kalanlar

- Mobil uygulamada adres defteri yok. Uyuşmazlıktaki iade adresi defterden seçilemez.

### göze çarpanlar 2 — yapılanlar (ADR-0125)

- Hesabım > Satış özeti: görüntülenme, favoriye ekleyen, yeni mesajlaşma, satış ve net kazanç; 7, 30 ve 90 gün, önceki dönemle karşılaştırma, iki grafik, gün gün tablo ve ilan ilan ilgi. Yayındaki ilana tek öneri (fotoğraf, fiyat, öne çıkarma).
- İlanlarım'da toplu işlem: seç, yüzdeyle fiyat değiştir (yeni fiyat önce gösterilir), yenile, yayından kaldır, yeniden yayına al, satıldı işaretle. Yapılamayan ilan nedeniyle yazılır.
- Bütün dosya alanları (site ve panel) sitenin dilinde ve görünümünde: `FileInput` (`@argus/ui/file-input`); sürükleyip bırakılabilir.
- Günlük grafik ortak pakete taşındı (`@argus/ui/trend-chart`).

### göze çarpanlar 2 — açık kalanlar

- Görüntüleme saatte bir yazılır; bugünün sayısı en çok bir saat geriden gelir. Önceki günlerin ilan bazında verisi yok.
- Satış özeti ve toplu işlem mobil uygulamada yok.

### rakip 3b — ilan videosu, yapılanlar (ADR-0123)

- İlan verirken fotoğrafların altında video: en fazla 60 saniye ve 50 MB, gerçek ilerleme çubuğu, durum ve silme. Boyut ve süre yüklemeden önce söylenir.
- Sunucu videoyu 720p'ye çevirir, konum ve cihaz bilgisini atar. Karelerde telefon, IBAN veya e-posta varsa video reddedilir.
- Panelde İçerik > Videolar: oynatıcı, altı kare, onay ve ret. İlan inceleme sayfasında da aynı kart. Video onaylanana kadar yalnızca satıcı ve moderatör görür.
- İlan sayfasında galerinin ikinci sırasında sessiz oynar; ilan, ürün, galeri ve tablo kartlarında "Video" rozeti.
- Sınırlar market ayarında (`listing.video`). Örnek ilanlarda fotoğraflarından yapılmış videolar.

### rakip 3b — açık kalanlar

- Mobil uygulamada video yükleme ve oynatma yok.
- Video onayı ve reddi için bildirim gitmez; satıcı durumu ilan düzenlemede görür.

### rakip 3a — giriş ve bülten, yapılanlar (ADR-0121, ADR-0122)

- Giriş ve üyelik sayfalarında Google ve Apple düğmeleri; şimdilik geliştirme onay sayfasıyla. Aynı e-postalı üyelik bir kez şifre sorularak bağlanır. Güvenlik sayfasında bağlı hesaplar.
- Haftalık bülten: kampanya izni açık üyelere fiyatı düşenler, çok ilgi görenler ve Argus kuponları. Panelde Gelir ve tanıtım > Bülten: önizleme (üç dil), kendine deneme, alıcı sayısı, geçmiş. Kapalı gelir.
- Her e-postada tek dokunuşla çıkış; e-posta uygulamasının kendi çıkış düğmesi de çalışır.

### rakip 3a — açık kalanlar

- Gerçek Google ve Apple hesapları ile İYS kaydı bağlama listesinde. İYS olmadan bülten TR'de açılmamalı.
- Mobil uygulamada Google / Apple düğmesi yok.

### rakip 2 — kuponlar, yapılanlar (ADR-0119)

- Mağaza kuponu: satıcı "Mağazam > Kuponlarımı yönet" sayfasında yüzde ya da tutar kuponu açar, kullanımı ve verdiği indirimi görür, kapatır. İndirimi satıcı karşılar.
- Argus kuponu: panelde Gelir ve tanıtım > Kuponlar. İndirim siparişin komisyonuyla sınırlıdır.
- Alıcı: kuponlar bilet olarak mağaza sayfasında, ürün sayfasında (kuponla fiyat), sepette (alt sınıra kalan tutar çubukta) ve Kuponlarım sayfasında. Sepette ve tek ürün alımında kod alanı.
- İptal ve iadede hak geri döner. Son hakkı iki kişi alamaz.
- Örnek mağazalarda altı kupon ve herkese açık ARGUS50.

### rakip 2 — davet, yapılanlar (ADR-0120)

- Kuponlarım sayfasında davet bağlantısı, paylaş düğmesi, adımlar ve sayılar. Bağlantı kimin çağırdığını ve kuponu gösteren sayfayı açar; kod üyelik formuna taşınır.
- Davet edilenin ilk siparişi tamamlanıp 14 gün geçince iki tarafa kişiye özel kupon ve bildirim (uygulama içi, e-posta).
- Aynı cihaz, IBAN ya da telefonda ödül yok; davet edene 30 günde en çok 10 ödül.

### rakip 2 — açık kalanlar

- Mobil uygulamada kupon alanı ve davet ekranı yok.
- Davette saklanan telefon özetinin süresi hukukçuyla netleşmeli.
- Komisyonun tamamını kullanan Argus kuponunda ödeme kuruluşunun ücreti Argus'a kalır; tutarları belirlerken hesaba katılmalı.

### rakip 1 — yapılanlar (ADR-0118)

- "Bu fiyat iyi mi?" göstergesi: araç ve konut ilanının fiyatı benzer yayındaki ilanlarla karşılaştırılır. Az benzer ilan varsa çıkmaz; çok ucuz ilanda kapora uyarısı gösterir.
- Kredi hesaplama: fiyatın altında örnek taksit, pencerede peşinat, vade ve oran. Sınırlar ve örnek oranlar market ayarında (panelden değişir).
- Beden tablosu: moda ürününde bedenin ölçüsü ve AB, İngiltere, ABD karşılığı; ölçüsünü yazana uyan bedeni söyler.
- Örnek ilanlarda popüler modeller kümelendi, fiyatlar modele, yaşa ve şehre göre gerçekçi oldu.

### rakip 1 — açık kalanlar

- Yayından önce: taşıt kredisinin ara kademeleri (4,5 / 6 / 7,5 milyon ₺) ve iki ülkenin örnek oranları resmî kaynaktan doğrulanmalı.
- Fiyat göstergesi ve kredi hesaplama mobil uygulamada yok.

### vitrin 3 — yapılanlar (ADR-0117)

- Yönetim panelinin menüsü altı başlıkta ve simgeli; telefonda düğmeyle açılır.
- Özet sayfasında role göre bekleyen işler (16 kuyruk), son 30 günün cirosu, siparişi, yeni üyesi ve ilanı, günlük sipariş ve ziyaretçi grafikleri.
- Finans ve analitik kartlarında uzun tutarlar kutudan taşmaz.

### vitrin 2 — yapılanlar (ADR-0116)

- Tema seçiminde "Açık" artık gerçekten açık: beyaz kart ve şerit, açık gri zemin. Uzay grisi varsayılan kalır; oyun dünyası her temada gece tonunda.
- Satın alma ve sepet ödemesi iki sütun: solda teslim şekli ve adres, sağda ekranda kalan özet, ödeme düğmesi ve paranın üç adımı (öde, güvende beklesin, onayla).
- Ana sayfa afişinde telefonda noktalar ve durdur düğmesi ürün kartlarının altında kalmıyor.

### vitrin 1 — yapılanlar (ADR-0115)

- Mağazalar çubuğunda Fiyatı Düşenler ve Çok Satanlar dolu renkli düğme: kategori adlarından ayrılır, üstünden ışık geçer; telefonda listenin başında durur.
- Ana sayfanın en üstünde kayan afiş. Sıra, renk, hedef ve üç dilde metin panelden (Market ayarları › Ana sayfa afişi) önizlemeyle değişir, geçmişten geri alınır. Yandaki ürünler gerçek ilanlardır.
- Canlı destek ve reklam haritası düğmeleri yalnızca simge kadar yer tutar; adı üzerine gelince açılır.
- Örnek mağazaların kendi çizimimiz logoları ve kapakları var.

### görsel 4 — yapılanlar (ADR-0114)

- Mağazalar çubuğu yalnızca bölüm adlarından oluşur; turuncu "Kategoriler" düğmesi, bulunulan bölümde alt çizgi.
- Mağazalar sayfasında sekiz yuvarlak kısayol (Fiyatı düşenler, Çok Satanlar, Popüler, Yeni gelenler ve hızlı filtreler) ve fotoğraflı bölüm kartları.

### görsel 3 — yapılanlar (ADR-0113)

- Hesabım özetle açılır; menü gruplu, telefonda kapalı. Siparişlerde ürün görseli, favoriler küçük kartlarda.
- Mesajlar boşken yönlendirme; deneme hesabında örnek sohbetler.
- Ürün kartları kare, seçim kutuları ve dosya alanları sitenin görünüşünde.
- İlan ver ekranında kategoriler renkli ve simgeli.
- Örnek ilanlarda çizim yerine CC0 lisanslı fotoğraflar (`demo-seed --photos`); dosyalar yalnızca deneme sunucusunda.
- Ekran incelemesinden gelen düzeltmeler: alt bilgi simgeleri, büyük karolarda simge ile yazının üst üste gelmesi, yatay şeritlerin sol kenarı, oyun ilanında yan sütunun yanındaki boşluk.
- Ana sayfanın dünya panoları sabit sütunda durur: sayfa açılırken yer değiştirmez (CLS). Hesap özeti sırası gelen siparişleri sunucuda sayar (`GET /v1/orders/waiting`); sayı okunamazsa çizgi görünür.
- Uçtan uca testin gösterdiği üç hata: tek kampanya, başka yere ait kampanya varken ana sayfanın yalnızca bir yanında çıkıyordu; oyun hesabı kontrol listesi ve sipariş sohbeti çeviri yerine anahtar gösteriyordu (denetimi artık birim testte); kare ürün kartının ortasına basınca ilan yerine Hızlı bak açılıyordu (düğme görselin köşesine alındı).

### görsel 2 — yapılanlar (ADR-0112)

- İlan sayfasında galerinin altı dolu: üründe açıklama, ayrıntılar ve sorular; araç ve emlakta öne çıkan bilgi kutuları ve sekmeler; oyunda sekmeler.
- Dijital kategori sayfaları koyu temada: büyük simge ve başlık, türün oyunlarının afişleri, kategorinin renginde ışık.
- Giriş, kayıt ve şifre sayfalarında dört dünyayı ve üyeliğin getirdiklerini anlatan pano.
- Alt bilgi: güven satırı, kategoriler, dünyalar, destek ve yasal metinler. Sosyal hesap bağlantıları hesaplar açılınca eklenecek.

### son1 — açık kalanlar

- Yavaş telefon benzetiminde ana sayfanın LCP değeri 4,7 sn (hedef 2,5); en büyük öğe CI'da aranıyor.
- Tarayıcının geri düğmesinde geçiş canlandırması yok.
- Dünya sayfalarında (İlanlar, İkinci El, Mağazalar) reklam yeri yok; yeni yerler proje sahibinin kararını bekler.

### e3 — açık kalanlar

- Mağaza ekibi üyesi soruyu cevaplayamaz; yalnızca mağaza sahibi.
- Soran kendi sorusunu silemez (hesap silinince cevapsız soruları silinir).
- Gizlenen soru panelden geri açılamaz (itirazda kullanıcı yeniden sorar).
- Mobilde bildirim ilanı açar, Soru-Cevap bölümüne kaydırmaz.

### e2 — açık kalanlar

- Teslim süresine göre sıralama ve süzme yok.

### Deneme sunucusu — yapılanlar (ADR-0109)

- Çalışma geliştirme bilgisayarından sunucuya ve GitHub'a taşındı (proje sahibinin kararı, 26.12.2026). İmajlar ve testler GitHub'da, site deneme sunucusunda. Kurulum: `docs/runbook/deneme-sunucusu.md`.
- Aynı sunucuda başka bir canlı proje vardır; ona dokunulmaz.

### e1 — açık kalanlar

- Türlere yüklenen afişler e2'deki oyun sayfasında görünecek; şimdilik yalnızca oyun afişleri gösterilir.
- Eski afiş dosyaları depodan silinmez.
- Deneme sunucusunun yedeği yok ve mobil uygulama ona bağlanamaz (API dışarı kapalı).

### c — yapılanlar (ADR-0097)

- Yapılandırma: kartta gösterilecek alanlar `listing-card-fields.config.ts`'te; ürün kartı şablonu `grid` olan dünyada.
- API: arama belgesinde `brand` ve `freeShipping`, dizin eşlemesi 7; arama kartında favori sayısı, kargo bedava ve marka/durum/beden; ilan görünümünde favori sayısı.
- Web: dolap tarzı ürün kartı (fare üstünde ikinci fotoğraf, "Hızlı bak" penceresi), ikinci el dünyasında mega menü, ürün ilan sayfası (sayaçlı galeri, Satın Al ve Teklif ver, Alıcı Koruması, açılır bölümler, satıcının diğer ürünleri).

### c — doğrulama (25.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. API birim testleri 1296/1296 (bir fotoğraf testi E2E ile eşzamanlı koşuda zaman aşımına düştü, tek başına geçti). Web birim testleri 151/151.
- E2E: yeni `secondhand` (kart, fare üstünde ikinci fotoğraf, Hızlı bak ve Esc, mega menü klavye ve fare, ürün sayfası, Teklif ver) ve `listing-page`, `home-worlds`, `messaging`, `orders`, `stores`, `promotions`, `listing-wizard`, `classified-detail`, `security-headers` geçti (20/20).
- E2E bir hata yakaladı: satıcının diğer ürünleri UUID denetimi yüzünden hiç gelmiyordu; satıcı kimliği genel kimliktir (`tr_…`). Düzeltildi.
- Ekran kontrolü: TR ikinci el dünyası ve mega menü, kadın moda listesi (fare üstü), Hızlı bak, ürün sayfası; 1440 ve 390 px; BG ikinci el dünyası.
- Son inceleme (bağımsız): "Teklif ver" her tıklamada satıcıya ileti gönderiyordu (artık tutar sayfada girilir); ürün sayfasında teslimat, yer, harita ve yan reklam eksikti; mega menü fareyle açılıp tıklanınca kapanıyordu ve klavyede odak panele en son geliyordu; azaltılmış harekette kart yine kalkıyordu. Hepsi E2E ile düzeltildi.

### c2 — yapılanlar (ADR-0098, proje sahibinin c sonrası isteği)

- Katalog: moda ilk seviyelerine gruplar ve yapraklar (Üst Giyim › Tişört …), ikinci elde yeni yapraklar; kök adı "İkinci El" (göç, eski bağlantılar çalışır).
- Mega menü dolap düzeninde: şeritte Kadın, Erkek, Çocuk, Ayakkabı, Çanta ve Aksesuar, Elektronik, Ev ve Yaşam, Hobi ve Oyuncak; panelde gruplu alt kategoriler doğrudan seçilir.
- Dünya sayfasında tek "İlanları Keşfet" ızgarası: moda ve ikinci el karışık.
- Şerit Moda ile başlar (dünya yapılandırmasında kök sırası).
- Doğrulama: lint, tip, birim testler, i18n ve biçim yeşil; API entegrasyon 183/183; E2E `secondhand` (yeni: dolap şeridi, gruplu panel, karışık ızgara), `home-worlds`, `listing-page`, `listing-wizard`, `orders`, `stores` geçti.
- Yerel yığında Docker diski %93'e çıkınca Elasticsearch dizini salt okunur oldu; askıdaki imajlar temizlenip dizin yeniden kuruldu (yalnızca yerel ortam).

### c — açık kalanlar

- Benzer ürünler ve satıcının diğer ürünleri kartlarında marka, durum ve beden yok (ilan hizmeti kartı).
- Hızlı bak 320 px küçük görselleri kullanır.
- Küçük işler (son inceleme): kartta favori sayısı ekran okuyucuda yalnızca sayı okunur; Hızlı bak sayacı en fazla 5 fotoğraf sayar; API hatasında Hızlı bak "yayında değil" der; pencere arka plana tıklayınca kapanmaz; satıcının diğer ürünlerinde başka kategoriler ve benzer ürünlerle tekrar olabilir; Alıcı Koruması kutusu satın alamayan ziyaretçiye de görünür; aramada seçenek etiketleri önbelleksiz ve hatası aramayı düşürür; girişten sonra `?offer=1` kaybolur.

### d1 — yapılanlar (ADR-0099)

- API: mağaza takibi (`StoreFollow`, tekrarı zararsız takip ve bırakma), günde en fazla bir "yeni ürün" özeti (yeni bildirim türü, üç dil), mağaza işaretleri (onaylı, puan, hızlı teslimat; eşikler market yapılandırmasında), aramada kargo bedava, yüksek puanlı satıcı, hızlı teslimat ve tek mağaza süzgeçleri, öne çıkan mağazalar.
- Web: trendyol tarzı mağaza kartı (ilk satırda mağaza adı ve onay işareti, puan), hızlı filtre çipleri, ilan sayfasında mağaza kutusu ve kaydırınca yapışan özet, sekmeli mağaza sayfası (Ürünler, Değerlendirmeler, Hakkında) ve mağaza içi arama, "Takip ettiğim mağazalar".
- Kapağı olmayan mağazanın kapağı en yeni ürün fotoğraflarından kendiliğinden kolaj olur.
- Ödeme akışı değişmedi; sepet d2'dedir.

### d1 — doğrulama (25.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. API entegrasyon testleri 190/190.
- E2E: `stores` (yeni: kart, çipler, takip, sekmeler, mağaza içi arama), `secondhand`, `home-worlds`, `listing-page`, `reviews` geçti (15/15).
- Birim testleri yönetim panelinde eksik ayar adlarını yakaladı (`stores.signals`); üç dilde eklendi.
- Ekran kontrolü: mağaza dünyası, mağaza sayfası, mağaza araması, ilan sayfası; 1440 ve 390 px, uzay grisi ve gece teması. Koyu zeminde kaybolan çip ikonları ve onay işareti düzeltildi; fotoğrafsız ilana işaret eklendi.
- Son inceleme (bağımsız): hesap silinince takipler kalıyordu ve veri dökümünde yoktu; "Aramayı kaydet" mağaza ve çip süzgeçlerini düşürüyordu (yanlış bildirim); kapanan mağaza takip listesinde 404'e gidiyordu; mağaza içi arama sayfaları indekslenebiliyordu. Hepsi düzeltildi.

### d1 — açık kalanlar

- Ölçek: özet taraması için `(sellerId, status, publishedAt)` dizini ve 20.000 takip üstünde toplu işleme; mağaza işaretleri önbelleği her aramada bütün mağazaları okur.
- Arama kartında üstü çizili eski fiyat yok (arama belgesinde önceki fiyat tutulmuyor).
- Küçük işler (son inceleme): geri tuşunda takip durumu eski görünebilir; mağaza kutusunda kurumsal rozeti ve güven puanı yok; takip edilirken düğmenin erişilebilir adı görünen metinden farklı; aralık dışı mağaza sayfası "ilan yok" der; takip listesi 200 mağazada kesilir.

### d2 — yapılanlar (ADR-0100)

- API: sepet (`/v1/cart`), tek onayla çok sipariş (`POST /v1/cart/checkout`), birlikte ödenen siparişler (`/v1/checkouts/:id`). Kuruluşta tek tahsilat, her siparişin kendi `Payment` kaydı, kendi iadesi ve aktarımı vardır. Sipariş durum makinesi değişmedi.
- Sepete yalnızca etkin mağazanın kargolu ya da anında teslimli ürünü girer. Kurallar "Satın Al" ile aynı denetimden gelir. En fazla ürün sayısı market yapılandırmasındadır (20).
- Web: ürün sayfasında "Sepete Ekle" (fotoğraf üst şeritteki sepete uçar), sayaç, mağazaya göre gruplu sepet, "eklediğinizden beri … ucuzladı" işareti, alınamayan ürünün nedeni, tek adres ve tek ödeme, sonuç sayfası.
- Kart reddedilirse sonuç sayfası bunu söyler; ürünler sepette "ödeme bekliyor" altında durur ve tek düğmeyle yeniden ödenir.
- "Vazgeç, sepete geri al" (proje sahibinin kararı): ödenmemiş sepetin ürünleri beklemeden sepete döner ve başkaları da satın alabilir. Açık kalmış eski ödeme sayfası sonradan ödenirse para iade edilir.
- Mağazalar dünyasından oyun ve e-pin çıktı (proje sahibinin isteği, ADR-0099): ürünler, kategoriler, sayaç, popüler ürünler ve öne çıkan mağazalar. Yalnızca oyun dünyasında, mağazanın kendi sayfasında ve metinle aramada görünür.

### d2 — doğrulama (25.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. API entegrasyon testleri 203/203.
- E2E `cart` (yeni): iki mağaza, tek ödeme, iki sipariş; kart reddi, vazgeçme ve yeniden ödeme; mağaza olmayan satıcıda düğme yok; telefonda onay düğmesi.
- Ekran kontrolü 1440 ve 390 px, uzay grisi ve gece, TR ve BG dilinde. Telefonda "Canlı destek" düğmesi sepetin onay düğmesini örtüyordu; düzeltildi.
- Son inceleme (bağımsız): iki ödeme oturumu aynı anda kesinleşirse ikincisi iade edilmiyordu; geç gelen ödemede sonuç sayfası "para çekilmedi" diyordu; tahsil edilmiş ama işlenmemiş sepet yeniden ödenebiliyordu; dolandırıcılık skoru sepetteki ürünleri tek tek görüyordu; telefonu doğrulanmamış üye adres formunu boşuna dolduruyordu. Hepsi önce kırmızı testle düzeltildi.

### d2 — açık kalanlar

Proje sahibinin kararı (25.12.2026): bu liste d5 parçasında düzeltildi.

- [x] Satıcının kuruluş hesabı ödeme sırasında kapanırsa bütün grubun ödemesi bekler; yalnızca o satıcının siparişi ayrılmalı.
- [x] Bayat sekmeden yeniden ekleme adedi 1'e çeker.
- [x] "Sepete Ekle" ve "Çıkar" sonrası klavye odağı kaybolur.
- [x] 20 ürünlü sepet sayfası çok sorgu yapar.
- [x] Mobilde gruptaki siparişin "Öde" düğmesi sepet toplamını açıklamadan açar.
- [x] Tekli siparişte tahsil edilmiş ama işlenmemiş ödeme varken yeniden ödeme açılabilir.
- [x] "Satın Al" ile açılan tekli siparişte ödemeden vazgeçme düğmesi yok; ilan süre dolana kadar ayrılmış kalır.
- [x] BG (EUR) sepeti için otomatik test yok.
- [x] Ziyaretçinin sepeti yok; "Sepete Ekle" girişe yönlendirir.
- [x] Mobil uygulamada sepet yok; ürünler "Satın Al" ile alınır.

Gerçek ödeme kuruluşunda sepet tahsilatı (`chargeBasket`) d5'te değil, proje sonu bağlamasındadır.

### d3 — yapılanlar (ADR-0101)

- API: mağaza ürününde stok; sipariş adet kadar ayırır, iptal ve iade geri verir, ilan stok bitene kadar yayında kalır. Tek ürün kuralı mağaza dışında aynen sürer.
- Arama: satış adedi, gerçek fiyat düşüşü ve kalan stok arama belgesinde; `sort=bestselling` ve `priceDrop=true` yalnızca mağazalarda. Penceresi dolan kayıtları gece işi tazeler.
- Web: satıcı stoğu "İlanlarım"dan girer; alıcı adet seçer (Satın Al ve sepet). Mağaza kartında üstü çizili eski fiyat ve yüzde, "Son N ürün", "Tükendi" ve satış adedi; "Çok Satanlar" (ilk üçe sıra numarası) ve "Fiyatı Düşenler" rafları, "Fiyatı düşenler" çipi.

### d3 — doğrulama (25.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. API entegrasyon testleri 218/218.
- E2E `store-stock` (yeni): satıcı stok girer, iki alıcı üç adedi alır, ürün "Tükendi" olur ve çok satanlarda görünür. `cart`, `stores`, `secondhand`, `home-worlds` da geçti.
- Ekran kontrolü 1440 ve 390 px. Masaüstünde kırpılan beşinci çip ve arkasını gösteren çerez bandı düzeltildi.
- Son inceleme: form açıkken satılan adet üzerine yazılabiliyordu (aşırı satış); mağazası biten satıcı stoğunu azaltamıyordu; elden teslime çevrilen ürünün stoğu kalıyordu; gizliyken yükseltilen ya da silinip yeniden girilen fiyat sahte indirim verebiliyordu; dolandırıcılık retinde adet geri gelmiyordu; son iki sipariş aynı anda tamamlanınca ilan kapanmıyordu; tükenen ürüne teklif verilebiliyor ve arama motoruna "stokta" deniyordu. Hepsi önce kırmızı testle düzeltildi.

### d3 — açık kalanlar

- Beden ve renk seçeneği yok: ilan başına tek stok; farklı beden ayrı ilandır.
- Mobil uygulamada adet yalnızca sepetten seçilir (d5); "Satın Al" bir adet alır.
- Çok adetli sipariş tek koli sayılır; koli büyüklüğünü satıcı seçer.
- Satıcının ilk iki siparişi aynı anda tamamlanırsa defter hesabı açılırken biri hata verir; yeniden denenince geçer (d3 öncesinden, `ledgerAccount.upsert`).
- Kayıtlı arama çok satanlar sıralamasını ve fiyatı düşenler süzgecini tutmaz.

### d4 — yapılanlar (ADR-0102)

- Katalog: Kozmetik ve Süpermarket kökleri, iç giyim, giyilebilir teknoloji, oyuncu ekipmanı, ev tekstili alt türleri gibi eksik kategoriler üç dilde. Kozmetik, Süpermarket ve iç giyimde yalnızca mağazası etkin satıcı ilan açar.
- API: aramada `department` süzgeci (yalnızca mağaza aramasında); kategori sayımları bölümün gruplarını verir; kayıtlı arama bölümü tutar.
- Web: Mağazalar araç çubuğu (11 bölüm, "Fiyatı Düşenler", "Çok Satanlar"), üzerine gelince açılan panel (solda bölümler, gruplu seçenekler, "Daha Fazla Gör", fotoğraflı "Yeni gelenler"), telefonda tam ekran menü, bölüm sayfaları ve Mağazalar sayfasında bölüm karoları.
- Kozmetik ve süpermarket ürünleri de ürün kartı ve ürün sayfası düzeniyle açılır.

### d4 — doğrulama (25.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. API entegrasyon testleri 226/226.
- E2E `store-toolbar` (yeni): panel, sol liste, "Daha Fazla Gör", klavye ve Esc, telefonda tam ekran, alınamayan önizleme. `stores`, `secondhand`, `home-worlds`, `cart`, `store-stock`, `classifieds-list`, `classified-detail`, `listing-page` ve `listing-wizard` da geçti (29/29).
- Ekran kontrolü 1440, 1100 ve 390 px, uzay grisi ve gece, TR ve BG dilinde.
- Son inceleme: mağazası biten satıcının ilanı moderatör onayıyla ya da stokla yeniden açılabiliyordu; markette kapalı ve panelden eklenen alt kategoride kural işlemiyordu; sütyen ve çorap harfli giyim bedeni istiyordu; kozmetik ürünü eski ilan sayfasında açılıyordu; "Temizle" seçilmemiş mağaza süzgeci ekliyordu; önizleme alınamayınca "ürün yok" deniyordu; telefonda geri dönünce menü sayfayı örtebiliyordu. Hepsi testle düzeltildi. E2E, bu düzeltmelerden birinin kategori sayfalarını bozduğunu yakaladı; o da düzeltildi.

### d4 — açık kalanlar

- [x] Perakende mağaza paketi d5'te açıldı; fiyatları panelden değişir.
- Mağaza ürünü web'den girilir; mobil ilan formunda mağazaya özel kategoriler yok.

### d5 — yapılanlar (ADR-0103)

- Perakende mağaza paketi (TR ve BG). Paket fiyatları, kredi, çalışan sayısı ve "Satışta" durumu yönetim panelinde tablodan değişir; aylık karşılığı ve aylık pakete göre kazancı yazarken görünür.
- Ödeme: hesabı kapanan satıcının ürünü sepetten ayrılır, kalanlar ödenir; ödenmemiş tekli siparişte "Siparişten vazgeç"; işlenmekte olan ödeme varken ikinci ödeme açılmaz.
- Ziyaretçi sepeti: giriş yapmadan ekleme, adet ve çıkarma; girişte hesaba geçer, "Sepetiniz sizi bekliyordu" bandı eklenen ürünlerin fotoğraflarını gösterir.
- Çıkarılan ürün için altı saniye "Geri al"; klavye odağı ekleme ve çıkarmada kaybolmaz.
- Sepet sayfası sabit sayıda sorguyla açılır.
- Mobil: sepet, adet seçimi, tek ödeme, birlikte ödenen siparişler, vazgeçme.

### d5 — doğrulama (25.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz. API birim 1354/1354, API entegrasyon 235/235, web 179/179, mobil 311/311, yönetim paneli 95/95.
- E2E'nin tamamı 73/73. Yeni senaryolar: ziyaretçi sepeti (klavye, geri alma, satıştan kalkan ürün, girişte hesaba geçiş), BG'de iki mağazadan avroyla sepet, mağaza paketinin fiyatını panelden değiştirme ve geri alma.
- Yük testi yığınında defter okuyan testler için `E2E_DB_PREFIX=argus_bench` gerekir.
- Ekran kontrolü 1440 ve 390 px, uzay grisi ve gece, TR ve BG; panelde paket tablosu. Mobil ekranlar yalnızca testlerle denendi, telefonda açılmadı.
- BG satıcı doğrulama sayfasında vergi ve şirket formlarının şehir ve posta kodu alanları aynı kimliği taşıyordu; etiket yanlış alana gidiyordu. Düzeltildi.
- Son inceleme 14 bulgu verdi, 13'ü düzeltildi: aynı anda gelen eklemelerden biri kayboluyordu; hesabın sepeti doluyken giremeyen ürün "artık alınamıyor" denip siliniyordu; satıştan kalkan ürün ziyaretçinin sayacında kalıyordu; oturum bilgisi alınamayınca üyenin işlemi ziyaretçi çerezine yazılıyordu; mobilde Android ödeme dönüşü, kesinti sonrası yeniden deneme, sayaç ve stok azalınca adet düşürme eksikti.

### d5 — açık kalanlar

- Paketin tek bir dönemi panelden satıştan çekilemez, yalnızca paketin tamamı.
- Perakende paketinin fiyatları başlangıç değeridir; proje sahibi panelden belirler.
- Çerez metinlerine sepet eklendi; metinler hâlâ avukat onayı bekler. Yayımlanmış metni olan kurulumda yeni sürüm panelden yayımlanır.

## Teknik borç temizliği — tamamlandı (24.12.2026)

Proje sahibinin kararı (23.12.2026): fazlar bitti; proje sonu bağlamasından önce fazlarda biriken kod borcu kapatılır. Her adım ayrı PR. Hesap ve sağlayıcıya bağlı maddeler bağlama listesinde kalır.

| Adım | Kapsam                                                                                                                           | Durum |
| ---- | -------------------------------------------------------------------------------------------------------------------------------- | ----- |
| T1   | Ortak iş kuralları: web, mobil ve API'deki kopyalar tek pakette                                                                  | Tamam |
| T2   | Arka plan temizlik işleri: ödenmemiş alımlar, webhook ve kargo kayıtları, yetim yüklemeler, anahtar döndürme, resmî tatiller     | Tamam |
| T3   | Güvenlik ve KVKK: IBAN yarışı, video meta verisi, uyuşmazlık verisi dışa aktarımı, 429/503'te oturum, yedek kodlar               | Tamam |
| T4   | Kararsız testler ve CI: E2E kararsızlıkları, Redis kapanış hataları, shellcheck                                                  | Tamam |
| T5   | Mobil eksik ekranlar: satıcı profili ve mağaza, İlanlarım ve taslak, son gezilenler, mesaj bağlantıları, pazarlar arası bağlantı | Tamam |

| Alt adım | Kapsam                                                                                  | Durum |
| -------- | --------------------------------------------------------------------------------------- | ----- |
| T1-1     | Sipariş, Güvenli Öde, yaptırım ve sohbet kuralları `@argus/types` ve `@argus/config`'te | Tamam |
| T1-2     | Uyuşmazlık sebepleri, İlanlarım işlemleri, ilan özellik formu; API ortak kuralları okur | Tamam |
| T2-1     | Bakım işi: ödenmemiş alımlar, eski ödeme ve kargo bildirimleri, yetim yüklemeler        | Tamam |
| T2-2     | Dijital kod anahtar döndürmesinde yeniden şifreleme; iş günü hesabında resmî tatiller   | Tamam |
| T3-1     | IBAN tekil dizini, video meta verisi, uyuşmazlık verisinin dışa aktarımı                | Tamam |
| T3-2     | `/v1/me` 429/503'te oturum korunur; 2FA yedek kodlarını yenileme                        | Tamam |
| T4       | Canlı sohbette ilk bağlanışta kaçan ileti, hidrasyon öncesi gönderim, CI shellcheck     | Tamam |
| T5-1     | Mobil satıcı profili ve mağaza, son gezilenler, kayıtlı aramalar                        | Tamam |
| T5-2     | Mobil İlanlarım ve taslağa devam                                                        | Tamam |
| T5-3     | Mesajdaki bağlantılar, tam ekran görsel, diğer marketin bağlantısı                      | Tamam |

### T1-1 — yapılanlar (ADR-0085)

- `@argus/types`:
  - `order.ts`: durum rozeti, adımlar, bulunulan aşamanın süresi, dikkat, elden teslim kodu, `TRACKING_NUMBER`, `HANDOVER_QR_PREFIX`, `canSafePay`;
  - `messaging.ts`: ileti ve şikâyet sınırları, şikâyet sebepleri, hazır cevaplar, birleştirme, son teklif, okundu;
  - `standing.ts`: yaptırım ve kapalı işlemler.
- `@argus/config`: `checkoutFulfillments` (kapora ve kapıda ödeme market ayarıyla), `safeRedirectUrl`.
- Web `lib/orders.ts`, `lib/messaging.ts` ve `lib/standing.ts` ortak kuralları yeniden dışa aktarır. Mobilde kopyalar silindi.
- API ileti uzunluğu, şikâyet sebepleri ve not sınırı, takip numarası ve QR önekini ortak paketten okur.
- Mobil aracılı hesap devrinde doğrulama süresini artık web gibi gösterir (kopyalar ayrışmıştı).

### T1-1 — doğrulama (23.12.2026)

- Testler kuralın yanında: `@argus/types` 46, `@argus/config` 56 test. Web 136, mobil 233 (kapsam satır %94,85, dal %86,52), API 1259 test geçti.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T1-2 — yapılanlar (ADR-0085)

- `@argus/types`:
  - `dispute.ts`: açılabilir sebepler, teslim şekli ve sipariş durumuna göre sebep listesi, kanıt türleri ve zorunluluğu, iade gereği;
  - `listing.ts`: yenileme kuralı ve İlanlarım işlemleri;
  - `attribute-form.ts`: özellik tipleri, API gövdesi, eksik zorunlu alanlar, bağımlı alan temizliği, görünür alanlar. Sayı ayrıştırıcı dışarıdan verilir.
- API: uyuşmazlık şeması `OPENABLE_DISPUTE_REASONS`'u, kanıt denetimi ortak tür listelerini, `listing-rules.ts` ortak `renewCheck`'i, katalog şeması ortak `AttributeType`'ı kullanır.
- Web `lib/disputes.ts`, `lib/listing-actions.ts`, `lib/listing-wizard.ts` ortak kuralları yeniden dışa aktarır. Mobil `lib/attribute-form.ts` ortak formu kendi ayrıştırıcısıyla sarar.
- Yalnızca boşluk içeren zorunlu alan artık iki uygulamada da eksik sayılır.

### T1-2 — doğrulama (23.12.2026)

- `@argus/types` 57, `@argus/config` 56 test. Web 131 (taşınan testler pakette), mobil 233, API 1259 test geçti.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T2-1 — yapılanlar (ADR-0086)

- Yeni `maintenance` kuyruğu, market başına iki iş: `sweep` saatlik (`MAINTENANCE_SWEEP_MINUTES`), `uploads` günlük (`UPLOAD_SWEEP_HOURS`).
- Kartlı doping ve mağaza alımı ödeme sayfası süresi dolunca `FAILED` ("Ödenmedi"). Geç gelen ödeme bildirimi alımı yine tamamlar.
- İşlenmiş ham ödeme ve kargo bildirimleri 90 gün sonra silinir (proje sahibinin kararı). Süre market ayarında (`payments.webhookRetentionDays`, `shipping.webhookRetentionDays`, en az 30), panelde üç dilde etiketli. Hatalı bildirim kalır.
- 24 saatten eski, kayda bağlanmayan yüklemeler silinir: geçici `uploads/` dosyaları (işlenmeyi bekleyen ilan fotoğrafı hariç), avatar, mağaza görseli, KYC belgesi, dijital teslim kanıtı. Veritabanı okunamazsa hiçbir dosya silinmez.
- `StorageService.list` (sayfalı listeleme); `ShippingWebhookEvent.processedAt` indeksi (göç `20270310090000_t2_maintenance`).
- Runbook: medya kovasına yaşam döngüsü kuralı gerekmez.

### T2-1 — doğrulama (23.12.2026)

- Yeni testler: `maintenance.spec.ts` (9: süre dolan alım, bildirim saklama, geçici ve kalıcı yüklemeler, veritabanı hatasında silme yok, önek uyumu, kuyruk yönlendirmesi) ve `StorageService.list` sayfalama. API 1269 test geçti.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T2-2 — yapılanlar (ADR-0087)

- `DigitalRekeyService`: eski anahtarla yazılmış dijital kod ve hesap bilgilerini bakım işinde yeni anahtarla yazar. Yalnızca `DIGITAL_ENC_KEY_PREVIOUS_*` tanımlıyken çalışır; koşullu güncelleme, 200'lük sayfa, 60 saniye sınırı; açılamayan satır sayılır.
- Runbook'a döndürme adımları eklendi.
- Market ayarında `holidays` (panelde "Resmî tatiller"); `addBusinessDays` tatilleri atlar. Varsayılan 2027 listesi: TR ulusal ve dini bayramlar, BG İş Kanunu md. 154 günleri ve Paskalya, hafta sonundan kaydırılan günler.

### T2-2 — doğrulama (23.12.2026)

- Yeni testler: `digital-rekey.spec.ts` (4), `DigitalCrypto` döndürme yardımcıları, `addBusinessDays` tatil ve saat dilimi, tatil listesinin doğrulanması (geçersiz ve yinelenen tarih).
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T2-2 — açık kalanlar

- Tatil tarihleri haber kaynaklarından; Diyanet takvimi ve Bulgaristan Bakanlar Kurulu kararıyla doğrulanmalı. 2028 listesi 2027 sonunda eklenmeli.
- Kişisel veri şifrelemesinde (`PiiCrypto`) anahtar kimliği yok; döndürme için biçim sürümü (`v2`) ve aynı yeniden şifreleme işi gerekir.

### T3-1 — yapılanlar (ADR-0088)

- IBAN: silinmemiş kayıtlarda kısmi benzersiz dizin (göç `20270311090000_t3_iban_unique`); yarışta 409 (`ibanExists` / `ibanInUse`). Ad-soyad eşleşme kuralı değişmedi, bireysel uyuşmazlık testi eklendi.
- Uyuşmazlık videosu: `udta`, `meta`, XMP `uuid` kutuları ve meta veri izleri aynı boyutta `free` kutusuna çevrilir; yeniden kodlama yok. Yapısı bozuk video reddedilir. `StorageService.range` ve akışla `rewrite`.
- KVKK dışa aktarma: `disputes` bölümü (kendi açıklaması, itirazı, karar, kendi kanıt listesi; karşı tarafın metni yok).

### T3-1 — doğrulama (23.12.2026)

- Yeni testler: `video-metadata.spec.ts` (konum, Apple meta verisi, meta izi, XMP, 64 bit ve boyut 0 kutular, bozuk dosyalar, eksik okuma, parça sınırı), depolama `range`/`rewrite`, IBAN ad uyuşmazlığı ve yarış, dışa aktarmada uyuşmazlık. Entegrasyon testi gerçek kutu yapılı videoyla konumun silindiğini denetler.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T3-2 — yapılanlar (ADR-0089)

- `/v1/me` yanıtı üç duruma ayrıldı (`sessionState`, `@argus/types`): kullanıcı, oturum yok (401/403), geçici hata. `currentUser()` başlık ve genel sayfalar için `null` döner; `signedInUser()` sayfa kapılarında (web `requireUser`, panel `requireSignedIn`) geçici hatada hata sayfası gösterir. Web ve panele `error.tsx` ("Yeniden dene").
- 2FA yedek kodları: kalan sayı (`GET /v1/me/2fa/totp/recovery-codes`) ve parola + ikinci faktörle yenileme (`POST`); eskiler geçersiz, denetim kaydı. Web güvenlik sayfasında sayı, azalınca uyarı ve yenileme formu (üç dilde).

### T3-2 — doğrulama (23.12.2026)

- Yeni testler: `session.test.ts` (401/403 oturum yok, 429/503/500 geçici), `TotpService` kalan kod ve yenileme (yanlış parola, yanlış kod, eski kodların silinmesi, özetli kayıt, denetim).
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T4 — yapılanlar (ADR-0090)

- Kök neden 1, `digital.spec` aracılı devir: sohbet kaçan iletileri yalnızca yeniden bağlanınca alıyordu. Sunucu çizimi ile soketin ilk bağlanışı arasında gelen ileti kayboluyordu. Artık her bağlanışta (ilki dahil) ve soket zaten bağlıysa dinleme başlarken son sayfa REST'ten alınır. Düzeltilen yerler: web sipariş sohbeti, web mesajlaşma (`onReconnect` yerine `onSync`), mobil sohbet.
- Kök neden 2, `listing-page` BG: süzgeç formu `GET` ile tam sayfa yükler. Test "Kaydet"e hidrasyon bitmeden tıklıyordu. Form tarayıcının yerel POST'uyla gidiyor, yanıt hiç dönmüyordu. Web ve paneldeki `SubmitButton` hidrasyona kadar kilitli (`useHydrated`). Yavaş cihazda erken tıklayan kullanıcıyı da korur.
- `ads.spec` aynı gün tekrar sorunu 8m-2'de giderilmişti; iki tam koşuyla doğrulandı.
- Redis kapanış hatası 8g-1'de giderilmişti; Redis kapalıyken `app.e2e-spec` 5 kez art arda temiz.
- CI: `curl … | grep -q` satırları `grep … >/dev/null` oldu. `grep -q` ilk eşleşmede çıkınca `curl` SIGPIPE alıyor, `pipefail` ile adım ara sıra kırılıyordu. Kullanılmayan döngü değişkenleri `_`. `actionlint` temiz.

### T4 — doğrulama (23.12.2026)

- `digital.spec` ve `listing-page.spec` 4'er tekrar, 8 işçiyle: önce 4/16 düşüyordu, sonra 16/16.
- Tüm E2E paketi yeniden deneme kapalı, aynı gün art arda iki kez: 46/46 ve 46/46.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T4 — açık kalanlar

- JavaScript kapalıyken kategori sayfasında "Aramayı kaydet" gönderimi kaydı oluşturuyor ama sayfa yanıtı dönmüyor. Giriş formu JS'siz çalışıyor. Kök neden Next.js'in JS'siz Server Action yanıtında; araştırılmalı. Düğme kilidi kullanıcı tarafını kapatıyor.

### T5-1 — yapılanlar (ADR-0091)

- Proje sahibinin onayı (24.12.2026): T5 üç PR; T5-1 satıcı profili, mağaza, son gezilenler, kayıtlı aramalar.
- API: herkese açık profil (`GET /v1/users/:id`, ilan sayfasındaki satıcı da) etkin abonelikli mağazayı döner (`store: {slug, name} | null`). Web satıcı kartında "Mağaza: …" bağlantısı.
- Mobil ekranlar:
  - `user/[id]`: güven puanı, çevrimiçi durumu, puan, tamamlanan satış, rozetler, tanıtım, mağaza düğmesi, imleçli ilanlar;
  - `store/[slug]`: kapak, logo, şehir, tarih, kategoriler, tanıtım, satıcı profili, ilanlar;
  - `saved-searches`: aramaya git (il/ilçe adı `chain` ile çözülür), bildirim anahtarı (iyimser, hata olursa geri alınır), silme onayı;
  - arama ekranında yer imi düğmesi: önerilen adla kaydet; cihaz konumu kaydedilmez, notu gösterilir; oturum yoksa giriş ister.
- İlan ekranında satıcı adı profile, mağaza düğmesi mağazaya gider. İlan açılınca son gezilenlere yazılır (market başına, uygulama belgeler klasöründe JSON; sunucuya gitmez). Keşfet'te "Son gezdiklerin" şeridi ve "Temizle".
- Ortak kurallar `@argus/types`'ta: son gezilenler (`parseRecent`, `addRecent`, `RECENT_MAX`) web'den taşındı; mağaza adresi kuralı (`STORE_SLUG`, `isStoreSlug`) API, web ve mobilde tek.
- Uygulama bağlantıları: profil ve mağaza adresleri (`/kullanici/…`, `/magaza/…` ve diğer diller) uygulamada açılır.
- Çeviriler üç dilde (`mobile.profile`, `mobile.store`, `mobile.recent`, `mobile.savedSearches`, `web.listingPage.sellerStore`).

### T5-1 — doğrulama (24.12.2026)

- Yeni testler: mobil `saved-searches.test.ts` (5), `recently-viewed.test.tsx` (4), `sellers.test.tsx` (10 ekran testi), bağlantı eşlemesi; `@argus/types` `store.test.ts`; API profil mağazası (birim ve entegrasyon).
- Mobil 252 test. `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T5-2 — yapılanlar (ADR-0092)

- Proje sahibinin kararı (24.12.2026): yayındaki ilanın düzenlenmesi mobile alınmaz; "Düzenle" sitenin düzenleme sayfasını açar.
- Mobil `my-listings` ekranı:
  - "Tümü" ve durum sekmeleri sayılarla; imleçli liste; kapak, durum, kategori, fiyat, bitiş veya son değişiklik tarihi, ret nedeni;
  - işlemler ortak kuraldan (`listingActions`, `allowedListingActions`): taslak ve reddedilen ilan formda açılır; yayındaki ilan sitede düzenlenir; yenile, yayından kaldır, yeniden yayına al, satıldı ve yeniden yayın tek istek; taslak silme onaylı;
  - Hesabım'da "İlanlarım" düğmesi; sitenin İlanlarım adresi (`/hesabim/ilanlar` ve diğer diller) uygulama bağlantısı.
- Sunucudaki taslağa devam (`/sell?draft=<id>`): form doldurulur, ilk eksik adım açılır (eksik yoksa ön izleme). İşlenemeyen fotoğraflar silinir.
- Cihazdaki yarım taslak: her değişiklikte belgeler klasörüne yazılır (market başına). Açılışta "Devam et / Yeni ilan başlat" sorulur. Yayınlanınca veya silinince kaldırılır. Kapatırken "Taslağı sil" seçeneği.
- `attributeFormValues` web'den `@argus/types`'a taşındı (sayı biçimleyici dışarıdan).
- Çeviriler üç dilde (`mobile.myListings`, `mobile.sell.resume`, `mobile.sell.close.device`, `mobile.sell.close.discard`); mobil `listing` ad alanını da yükler (durum ve ret nedeni adları).

### T5-2 — doğrulama (24.12.2026)

- Yeni testler: mobil `my-listings.test.ts` (4), `sell-draft.test.ts` (5), `quick-listing.test.ts` taslağa devam (3), `my-listings.test.tsx` (5 ekran testi), `sell.test.tsx` taslağa devam (6 ekran testi); `@argus/types` `attributeFormValues`; uygulama bağlantısı eşlemesi.
- Test altyapısı: `expo-file-system` sahtesi bellek içi belgeler klasörüyle (`src/test/files.ts`).
- Mobil 275 test. `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T5-2 — açık kalanlar

- Bütün paketlerin testleri birlikte koşarken mobil `push.test.tsx` "öneri bir kez gösterilir" bir kez kırmızı oldu; tek başına 6 kez yeşil. Yük altında zamanlama hassas; izlenmeli.
- Bir testte aynı ekran kapatılıp yeniden çizilince geri yüklenen taslak ekrana yansımadı (yalnızca test ortamında; ayrı testlerle doğrulandı). Kök neden araştırılmadı.

### T5-3 — yapılanlar (ADR-0093)

- Proje sahibinin kararları (24.12.2026): diğer marketin bağlantısında market sorulmadan değişir; yakınlaştırma için gesture kütüphanesi eklenir.
- Bağlantı kuralı web'den `@argus/config` `links.ts`'e taşındı (`parseOutbound`, `isPlatformUrl`, `externalLinkPath`, `messageParts`); web ve mobil aynı kodu kullanır.
- İletideki bağlantılar dokunulabilir:
  - platform bağlantısı uygulama ekranında açılır; ekranı yoksa uygulama içi tarayıcıda;
  - platform dışı bağlantıda uyarı (alan adı, Güvenli Öde hatırlatması); onaylanırsa açılır.
- Siteden gelen bağlantı `open` ara durağından geçer:
  - ilan ve mağaza başka marketteyse misafirde market sorulmadan değişir;
  - oturum açıksa (hesabın marketi kilitli) sitede açılır;
  - profil, sohbet ve sipariş kimliği marketi taşıdığı için market değişmeden açılır.
- Tam ekran görüntüleyici (`ImageViewer`): yana kaydırma, sayaç, iki parmakla (en çok 4 kat) ve çift dokunuşla (2,5 kat) yakınlaştırma, yakınken sürükleme. İlan galerisi ve ileti fotoğrafı kullanır.
- Yeni paketler: `react-native-gesture-handler`, `react-native-reanimated`, `react-native-worklets` (`expo install` sürümleri).
- Çeviriler üç dilde (`mobile.links`, `mobile.viewer`).

### T5-3 — doğrulama (24.12.2026)

- Yeni testler: `@argus/config` `links.test.ts` (taşınan kurallar), mobil `links.test.ts` (5), `links.test.tsx` (5 ekran testi: ara durak, görüntüleyici), sohbette bağlantılar; ileti fotoğrafı testi görüntüleyiciye göre güncellendi.
- Jest: reanimated ve worklets JS uygulamalarıyla (`resolver`); worklets'te `getUIRuntimeHolder` sahtesi.
- Mobil 286 test. `expo export --platform android` başarılı (worklets Babel eklentisiyle).
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### T5-3 — açık kalanlar

- Yakınlaştırma jest'te yalnızca çizimle doğrulandı; hareketler cihazda (Maestro veya elle) denenmeli.
- `expo install --check` önceden kalan küçük sürüm farkları gösteriyor (`react-native` 0.88.2, `expo-status-bar`, `jest-expo`); proje sonu bağlamada güncellenmeli.
- Oturum açık kullanıcı diğer marketin ilanını uygulamada göremiyor (çok marketli oturum gerekir); sınır ötesi satış fazına bırakıldı.

## Faz 9 — Mobil uygulama, performans ve yayına alma — tamamlandı (23.12.2026)

Proje sahibinin kararları (18.12.2026):

- Mağaza: `eas.json`, build profilleri ve üç dilde mağaza metinleri hazırlanır. Apple Developer, Google Play ve Expo hesapları şirket kurulunca açılır; yükleme proje sahibince yapılır. Kabul kriterinin "test kanalında" kısmı o zamana kadar açık kalır.
- Mobil kapsam: çekirdek akışlar (giriş, keşif, hızlı ilan, mesaj, push, siparişler, uygulama içi tarayıcıda Güvenli Öde). Mağaza paneli, kapora ve DSA formu web'e yönlendirilir.
- Fotoğraftan kategori ve başlık önerisi: adapter ve geliştirme stub'ı; gerçek görsel modeli anahtar ve sözleşmeyle sonra.
- Yasal metinler: veritabanında market, dil ve sürüm bazında; panelden yayım. Taslakları Claude yazar (avukat onayı notuyla). Diller: TR'de tr+en, BG'de bg+tr+en. Sözleşmenin yeniden onay isteyen sürümünde kapatılamayan bant; kabul edene kadar ilan yayını ve güvenli ödemeli sipariş kapalı.

| Adım | Kapsam                                                                                                    | Durum |
| ---- | --------------------------------------------------------------------------------------------------------- | ----- |
| 9a   | Yasal metinler: veri, taslaklar, API, web sayfaları, panel ekranı, yeniden onay                           | Tamam |
| 9b   | Mobil temel: gezinme, API istemcisi, giriş/kayıt/OTP/2FA, market ve dil, biyometrik kilit, test altyapısı | Tamam |
| 9c   | Mobil keşif: ana sayfa, kategori, sonsuz kaydırmalı arama, ilan ayrıntısı, favoriler, yakındakiler        | Tamam |
| 9d   | Mobil hızlı ilan: kamera/galeri, HEIC→JPEG, kategori ve başlık önerisi (adapter), fiyat, yayın            | Tamam |
| 9e   | Mobil mesaj ve bildirim: sohbet, Expo push adapter'ı, cihaz kaydı, derin bağlantılar                      | Tamam |
| 9f   | Mobil sipariş ve hesap: uygulama içi tarayıcıda Güvenli Öde, siparişler, teslim onayı, yaptırım bandı     | Tamam |
| 9g   | Performans: CDN ve önbellek başlıkları, görsel yükleme, indeks ve sorgu analizi, k6 yük testi             | Tamam |
| 9h   | Güvenlik: bağımlılık taraması, OWASP ZAP, güvenlik başlıkları, WAF/DDoS yapılandırma belgesi              | Tamam |
| 9i   | Yedekleme ve felaket kurtarma: şifreli günlük yedek, geri yükleme tatbikatı, runbook                      | Tamam |
| 9j   | Mağaza hazırlığı (`eas.json`, üç dilde metinler, gizlilik beyanları) ve Faz 9 kapanışı                    | Tamam |

| Alt adım | Kapsam                                                                                               | Durum |
| -------- | ---------------------------------------------------------------------------------------------------- | ----- |
| 9a-1     | Veri modeli, taslak metinler ve tohum, herkese açık ve yönetim API'si, yeniden onay                  | Tamam |
| 9a-2     | Web yasal sayfaları ve yeniden onay bandı, yönetim paneli ekranı, E2E                                | Tamam |
| 9c-1     | Mobil ana sayfa, kategori, arama ve temel süzgeçler, ilan ayrıntısı, favoriler                       | Tamam |
| 9c-2     | Özellik süzgeçleri, yakındakiler (konum), Maestro keşif akışı                                        | Tamam |
| 9d-1     | API: fotoğraftan kategori ve başlık önerisi (adapter, geliştirme stub'ı, günlük sınır)               | Tamam |
| 9d-2     | Mobil hızlı ilan: fotoğraf, öneri ve ayrıntılar, fiyat, konum, önizleme ve yayın                     | Tamam |
| 9e-1     | API: Expo push adapter'ı, push'ta uygulama hedefi; web'de uygulama bağlantısı dosyaları              | Tamam |
| 9e-2     | Mobil mesajlaşma: gelen kutusu, gerçek zamanlı sohbet, teklif, fotoğraf, ilandan mesaj               | Tamam |
| 9e-3     | Mobil push kaydı, bildirim listesi ve tercihleri, derin bağlantılar                                  | Tamam |
| 9f-1     | Mobil siparişler: liste, ayrıntı, ödeme, onay, iptal, kargo, elden teslim (PIN + QR), yaptırım bandı | Tamam |
| 9f-2     | Mobil Güvenli Öde: teslim şekli, adres, ücret dökümü, sipariş, kuruluşun ödeme sayfası               | Tamam |
| 9g-1     | Önbellek başlıkları, görsel yükleme, CDN belgesi, sorgu analizi aracı, `/metrics` ve izleme profili  | Tamam |
| 9g-2     | Sentetik veri, k6 senaryoları, yerel 1.000 VU yük testi, darboğaz düzeltmeleri ve indeksler          | Tamam |
| 9h-1     | Bağımlılık yamaları; CI'da audit, gitleaks, CodeQL, Trivy; Dependabot                                | Tamam |
| 9h-2     | Güvenlik başlıkları (nonce CSP, HSTS), CI'da ZAP pasif tarama, bir kez yerel aktif tarama            | Tamam |
| 9h-3     | WAF/DDoS runbook'u (Cloudflare), gerçek IP zinciri                                                   | Tamam |
| 9i-1     | pgBackRest: sürekli WAL arşivi, şifreli tam/fark yedeği, CI'da geri yükleme tatbikatı                | Tamam |
| 9i-2     | Kilitli kasa kovasına günlük şifreli döküm, zamanlayıcılar, felaket kurtarma runbook'u               | Tamam |

### Faz 9 kabul kriterleri

- [ ] Uygulamalar mağazalarda test kanalında. Derleme, gönderim, metinler, gizlilik beyanları ve uygulama içi hesap silme hazır (9j). Hesaplar proje sonunda açılır; adımlar `docs/runbook/magaza-yayini.md`.
- [ ] Yük testi hedefleri karşılandı. Yerel 1.000 VU koşusunda uygulama senaryosu p95 465 ms, hata %0 (9g-2). Web kapasitesi ve kesin ölçüm VPS'te, yayından önce.
- [x] Kritik güvenlik bulgusu yok: bağımlılık, gizli anahtar, kod ve imaj taraması CI'da; ZAP pasif (her PR) ve yerel aktif taramada yüksek bulgu yok (9h).

Açık iki kriter proje sahibinin kararıyla (23.12.2026) aşağıdaki bağlama listesine taşındı.

### Proje sonu bağlama listesi

Proje sahibinin kararı (23.12.2026): gerçek hesap ve sağlayıcı bağlantılarının hepsi proje sonunda birlikte yapılır. Kod ve runbook'lar hazır; bağlama günü değerler doldurulur. Üretimde `dev` sağlayıcısı API açılışını durdurur (`ALLOW_DEV_PROVIDERS`). Bu yüzden B bölümünün tamamı yayından önce zorunludur.

**A. Altyapı**

- [ ] VPS kurulumu, compose üretim dosyaları, gizli anahtarlar (`.env.example` listesi).
- [ ] Cloudflare: alan adları, Tunnel, SSL, WAF ve hız kuralı (`docs/runbook/cloudflare-waf-ddos.md`). `CLIENT_IP_HEADER=cf-connecting-ip`.
- [ ] CDN ve API önbellek anahtarı kuralı (`docs/runbook/cdn-ve-onbellek.md`).
- [ ] R2 kovaları:
  - medya (yaşam döngüsü kuralı gerekmez; yetim yüklemeleri bakım işi siler, ADR-0086);
  - pgBackRest deposu;
  - kilitli kasa (30 gün kilit);
  - kovaya özel anahtarlar.

  Runbook: `docs/runbook/yedekleme-ve-felaket-kurtarma.md`.

- [ ] Yedek zamanlayıcıları (systemd), izleme sinyali `BACKUP_HEARTBEAT_URL`, kasa açık anahtarı `BACKUP_VAULT_RECIPIENT`, yedek şifresi `BACKUP_CIPHER_PASS`.
- [ ] E-posta: `SMTP_*`, `MAIL_FROM`; SPF, DKIM, DMARC kayıtları.
- [ ] İzleme: `SENTRY_DSN` (API, web, panel), `METRICS_TOKEN`, Prometheus + Grafana profili.

**B. Sağlayıcılar (`apps/api/src/config/env.ts`)**

- [ ] SMS: `SMS_PROVIDER` (TR ve +359).
- [ ] Kimlik doğrulama:
  - `IDENTITY_PROVIDER_TR`: NVİ / e-Devlet;
  - `IDENTITY_PROVIDER_BG`: ödeme sağlayıcısının KYC'si.
- [ ] IBAN doğrulama: `IBAN_VERIFIER`.
- [ ] Ödeme:
  - `PAYMENT_PROVIDER_TR`: PayTR veya iyzico pazaryeri;
  - `PAYMENT_PROVIDER_BG`: Stripe Connect veya Mangopay;
  - sepet için tek tahsilat (`chargeBasket`, ADR-0100); kalem başına iade ve aktarım sözleşmede doğrulanır;
  - web'de `PAYMENT_ORIGINS` (CSP);
  - kuruluş günlük raporu ile mutabakat.
- [ ] Kargo:
  - `CARGO_PROVIDER_TR`: Yurtiçi, Aras, MNG, PTT, Sürat;
  - `CARGO_PROVIDER_BG`: Econt, Speedy, BOX NOW;
  - kapıda ödeme kurye aktarım raporu;
  - ofis/dolap harita seçici.
- [ ] Push: `PUSH_PROVIDER=expo`, `EXPO_ACCESS_TOKEN`.
- [ ] Fotoğraftan öneri: `IMAGE_SUGGESTER` (görsel modeli).
- [ ] Dolandırıcılık sinyalleri: `IP_REPUTATION_PROVIDER`, `DOMAIN_RESOLVER` (`dns` hazır), `CERT_LOG_PROVIDER` (`crtsh` hazır).
- [ ] Canlı destek: `LIVE_CHAT_PROVIDER` (Crisp, Intercom veya `none`).
- [ ] Kurumsal satıcı incelemesi: `BUSINESS_REVIEW_MODE` (üretimde `auto` olamaz).
- [ ] E-fatura / e-arşiv: market ayarı `finance.invoicing.provider` (şimdilik `dev`).
- [ ] Reklam: `AD_NETWORK`, `ADSENSE_*`; AEA için sertifikalı CMP (IAB TCF).
- [ ] Google ve Apple ile giriş: `SOCIAL_PROVIDER` için gerçek adaptör (ADR-0121).
  - Google Cloud ve Apple Developer kaydı; dönüş adresi `socialCallback` (üç dil);
  - CSP `form-action`, Apple `form_post` dönüşü, hesap silinince Apple anahtarının iptali;
  - mobil uygulama düğmeleri.
- [ ] Bülten: İYS kaydı ve izinlerin eşitlenmesi, gönderen alan adı (SPF, DKIM, DMARC), ticari ileti metni (ADR-0122).
- [ ] Araç marka/model lisanslı veri seti.
- [ ] E-pin tedarikçileri (proje sahibinin notu, 23.12.2026). Platform resmi yayıncı veya distribütörlerle anlaşıp kod satın alacak, ör. PUBG Mobile UC.
  - Kodlar kod deposunda (6a) tutulur ve alıcıya otomatik teslim edilir.
  - Şimdilik CSV ile yükleniyor.
  - Bağlamada yapılacaklar:
    - tedarikçi API adapter'ı (anlık kod alma veya otomatik stok yenileme);
    - düşük stok uyarısı;
    - ürün ve tutar eşlemesi (UC miktarları, market bazlı TRY/EUR fiyat);
    - tedarikçi mutabakatı.

**C. Mobil mağaza (`docs/runbook/magaza-yayini.md`)**

- [ ] Apple Developer (kurum, D-U-N-S), Google Play Console (kurum), Expo hesabı.
- [ ] EAS ortam değişkenleri: `EAS_PROJECT_ID`, `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SITE_URL_TR`, `EXPO_PUBLIC_SITE_URL_BG`.
- [ ] APNs anahtarı ve FCM V1 hizmet hesabı EAS'ta.
- [ ] Web'de `APPLE_TEAM_ID` ve `ANDROID_CERT_FINGERPRINTS` (Play uygulama imzalama parmak izi).
- [ ] `store.config.json`'a destek, pazarlama ve gizlilik adresleri.
- [ ] Ekran görüntüleri (iPhone, iPad, Play; üç dil), demo hesaplar, inceleme notu.
- [ ] Apple AB tacir beyanı (DSA), yaş derecelendirmesi 18+, gizlilik formları.
- [ ] TestFlight dahili test ve Play dahili test kanalında derleme (Faz 9 kabul kriteri).

**D. Yayın öncesi doğrulamalar**

- [ ] VPS'te k6 1.000 VU yük testi (`infra/k6/README.md`); web süreç sayısı ve yük dengeleyici bu koşuyla belirlenir (Faz 9 kabul kriteri).
- [ ] Girişli ZAP aktif taraması (ZAP kimlik doğrulama bağlamıyla, 9h-2 teknik borcu).
- [ ] R2 ile ilk gerçek pgBackRest yedeği, kasa dökümü ve geri yükleme tatbikatı.
- [ ] Gerçek cihazda push; alan adı bağlantıları (`/.well-known/…` 200).
- [ ] Ödeme ve kargo sağlayıcılarının sandbox'ında uçtan uca sipariş (TR kart, BG kart ve SEPA aktarımı, BG kapıda ödeme).

**E. Hukuk ve kayıtlar (avukatla)**

- [ ] Yasal metin taslaklarının onayı (9a); gizlilik metnine yedeklerde 30 günlük saklama cümlesi.
- [ ] KVKK m. 9: TR verisinin yurt dışındaki R2'de tutulması (medya ve yedek).
- [ ] 5651: Cloudflare kaynak portunu iletmiyor; CGNAT arkasındaki kullanıcı için port gerekliliği.
- [ ] Ödeme kuruluşu sözleşmeleri (bloke süresi, iade, chargeback sorumluluğu); ePay.bg pazaryeri desteği.
- [ ] Dijital ürünlerin mağaza ödeme kurallarına uygunluğu (ADR-0084 riski) ve oyun şirketlerinin kullanım koşulları.
- [ ] ETİBS, VERBİS, DAC7 raporlama ve BG KDV kaydı.
- [ ] Sosyal medya hizmetleri (takipçi, beğeni, abone), rastgele hesaplar, reklam satışı ve özel (PvP) oyun sunucusu kategorileri: platform kurallarına ve yasalara uygunluk. Proje sahibi bu kategorileri istiyor (24.12.2026). Kategoriler market bazında kapatılabilir kalmalı.
- [ ] Kozmetik ve gıda satışı (giydirme d4): bildirim ve kayıt yükümlülükleri, etiket ve son kullanma tarihi bilgisi (TR ve BG). Netleşmeden bu iki kategori üretimde kapalı kalmalı.
- [ ] Bilinçli olarak eklenmeyen mağaza kategorileri: takviye ve sporcu besini, bebek maması, cinsel sağlık. Hukukçu görüşünden sonra karar verilir.

### 9j — kararlar (23.12.2026)

- Plan onaylandı: `eas.json`, üç dilde mağaza metinleri, gizlilik beyanları, uygulama içi hesap silme, izin metinleri, Faz 9 kapanışı ve proje sonu bağlama listesi.
- Yaş sınırı 18+.
- Gerçek hesap ve sağlayıcı bağlantıları proje sonunda proje sahibiyle birlikte yapılır.

### 9j — yapılanlar (ADR-0084)

- `apps/mobile/eas.json`:
  - profiller `development`, `preview` ve `production`;
  - ortam değerleri EAS ortamlarında;
  - sürüm numarası sunucuda, görünen sürüm 1.0.0;
  - gönderim: Android dahili kanala taslak, iOS metinleri EAS Metadata'dan.
- Mağaza metinleri `apps/mobile/store/`:
  - App Store `store.config.json` (tr, en-US; App Store Bulgarca sayfa desteklemiyor);
  - Google Play `play/{tr-TR,bg,en-US}`;
  - uzunluk sınırı testi.
- iOS gizlilik bildirimi (`ios.privacyManifests`):
  - izleme yok;
  - toplanan veri türleri;
  - gerekçeli API'ler.

  Ayrıca `usesNonExemptEncryption: false`. App Privacy ve Data safety yanıtları runbook'ta.

- Uygulama içi hesap silme (`/delete-account`):
  - şifre, 2FA kodu ve onay kutusu;
  - başarıda cihazdaki oturum silinir ve silinme tarihi bildirilir.

  Hesabım'da bekleyen silme bandı ve "Silmeyi iptal et" var. Metinler üç dilde (`mobile.deleteAccount`).

- Kamera izin metni üç dilde teslim QR'ını da anlatır.
- Runbook `docs/runbook/magaza-yayini.md`:
  - hesaplar, EAS, imza ve push;
  - test derlemesi, mağaza kayıtları, zorunlu adresler;
  - gizlilik formları, yaş ve inceleme;
  - ekran görüntüleri, kontrol listesi.

### 9j — doğrulama (23.12.2026)

- Ekran testleri:
  - silme isteği onaysız gitmez;
  - şifreyle silme oturumu kapatır ve tarihi bildirir;
  - 2FA'da kod gönderilir ve API hatası gösterilir;
  - Hesabım'dan bağlantı açılır;
  - bekleyen silme gösterilir ve iptal edilir.
- Mağaza metni testleri: App Store ve Play sınırları, dil listeleri, yaş anketi.
- Mobil: 244 test geçti; kapsam satır %95,1, dal %87,3. `expo export` Android başarılı.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### 9j — teknik borç

- Dijital ürün satın almada mağaza itirazına karşı platform bazlı kapatma bayrağı yok (ADR-0084 riski); inceleme sonucuna göre.
- Apple'ın yeni 18+ yaş seçeneği EAS Metadata şemasında yok; formda elle seçilir.
- Kablosuz güncelleme (`expo-updates`) yok.

### 9d — kararlar (19.12.2026)

- Plan onaylandı: 9d-1 API önerisi, 9d-2 mobil akış.
- Mobilde dijital ve iş dışındaki türler (ürün, araç, emlak, hizmet). Dijital ürün ve iş ilanında taslak açılır, "Sitede devam et".
- Geliştirme stub'ı markette en çok ilanı olan kategorileri önerir, başlık önermez.

### 9g — kararlar (20.12.2026)

- Plan onaylandı: 9g-1 önbellek, görsel, sorgu analizi aracı ve metrik; 9g-2 sentetik veri ve k6 yük testi.
- Yük testi yerelde (Colima açılır, k6 Homebrew ile kurulur; iş bitince compose ve Colima kapatılır). Kesin ölçüm hazırlık ortamında tekrarlanır.
- `/metrics` ve compose'da isteğe bağlı `observability` profili (Prometheus + Grafana).

### 9g-1 — yapılanlar (ADR-0077)

- API: varsayılan `Cache-Control: no-store` (hatalar ve koruyucu yanıtları dahil). Herkese açık okumalarda `@CachePublic` profilleri ve `Vary` başlığı: katalog, yerler, ilan/satıcı/mağaza/yorum, arama, yasal metinler, site haritası.
- Web: yer listeleri için süreç içi önbellek (katalog API'nin kendi belleğinde, panel değişikliğinde hemen yenilenir); fotoğraf kökenine `preconnect`; kalan görsellere boyut, `lazy` ve `async`.
- Mobil: ilan galerisi ekrana uygun boyutu indirir (320/800/1600).
- CDN kuralları: `docs/runbook/cdn-ve-onbellek.md`.
- Veritabanı: `DATABASE_POOL_MAX`, yavaş sorgu logu (`DATABASE_SLOW_QUERY_MS`, parametresiz). Compose Postgres'i `pg_stat_statements` ile. `cli db-stats-reset` ve `cli db-report` (en pahalı sorgular, genel plan, sıralı tarama, kullanılmayan indeks).
- Metrik: `/metrics` (süreç, HTTP süresi yol şablonuyla, kuyruk iş sayıları); `METRICS_TOKEN`, üretimde anahtarsız kapalı. `docker compose --profile observability up -d` ile Prometheus ve hazır "Argus API" panolu Grafana.

### 9g-1 — doğrulama (20.12.2026)

- API testleri: önbellek başlıkları (işaretli GET, profil önceliği, hata/POST/işaretsiz `no-store`, ucun kendi başlığı, bilinmeyen yol), `/health` `no-store`, metrikler (yol şablonu, `unmatched`, kuyruk sayıları, anahtar, üretim/geliştirme), `db-report` (plan tarama, eklenti yok, plan hatası, sıfırlama), CLI komutları.
- Web: süreç içi önbellek (market/dil ayrımı, süre, hata tutulmaz). Mobil: fotoğraf kaynak boyutları.
- `docker compose config` (varsayılan ve `observability` profili) geçerli.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.
- CI uçtan uca testi ilk denemede web katalog önbelleğinin panel değişikliğini geciktirdiğini yakaladı; katalog web önbelleğinden çıkarıldı, API katalog süresi 60 sn'ye indi.

### 9g-1 — teknik borç

- ~~İndeks ekleme kararları boş veritabanında verilmedi~~ 9g-2'de ölçüldü: yeni indeks gerekmedi.
- ~~Prometheus ve Grafana imaj etiketleri doğrulanacak~~ 9g-2'de çekildi ve çalıştı.
- Veritabanı havuzu metriği yok (sürücü bağdaştırıcısı havuzu açmıyor); `pg_stat_activity` ile izlenir.
- CDN sağlayıcısı ve API önbellek anahtarı kuralı yayına almada (9j).

### 9h — kararlar (20.12.2026)

- Plan onaylandı: 9h-1 bağımlılık ve kod taraması, 9h-2 güvenlik başlıkları ve ZAP, 9h-3 WAF/DDoS belgesi.
- Sızma testi: CI'da her PR'da ZAP pasif tarama; 9h-2 sonunda bir kez yerelde girişli aktif tarama (Colima açılır, iş bitince kapanır).
- Önde Cloudflare proxy: WAF, hız kuralları ve DDoS Cloudflare'da; VPS yalnızca Cloudflare üzerinden erişilir.

### 9h-1 — yapılanlar (ADR-0079)

- `pnpm audit` 15 bulgu verdi (2 yüksek).
  - `overrides` ile `effect`, `ws`, `minimatch` ve `glob` yamalı sürüme çıktı.
  - Kalan 4 orta bulgu gerekçeyle kabul edildi (`auditConfig.ignoreGhsas`): jest-expo'daki `glob` 7 ve `react-native-svg` içindeki `css-what` 6. Uygulama güvenilmeyen SVG/CSS işlemez.
- CI `security.yml`: `pnpm audit --audit-level=moderate` ve gitleaks (git geçmişinin tamamı, `.gitleaks.toml`). PR'da, `main`'e itmede ve haftalık çalışır.
- CI `codeql.yml`: TypeScript/JavaScript ve iş akışları, `security-extended` sorgu seti.
- Compose duman testi işinde Trivy:
  - `argus-api`, `argus-web` ve `argus-admin` imajlarını tarar;
  - düzeltmesi olan kritik veya yüksek bulgu CI'ı kırar;
  - araç imajları özetle (digest) sabitlenir.
- Dependabot: npm, Actions ve Docker için haftalık, gruplu. Ana sürümler elle yükseltilir.
- turbo: web ve panelde `typecheck` artık `build`'den sonra çalışır. `next typegen` ile `next build` aynı `.next` klasörünü yazıyordu; paralel çalışınca ara sıra kırılıyordu.

### 9h-1 — doğrulama (20.12.2026)

- `pnpm audit --audit-level=moderate` temiz (4 kabul edilen istisna).
- gitleaks: ilk tarama git geçmişinde 56 eşleşme buldu; hepsi test parolası veya herkese açık geliştirme anahtarıydı. İzin listesinden sonra 0.
- Mobil testler `glob`/`minimatch` yükseltmesinden sonra 231 testle geçti; kapsam aynı.
- `actionlint`: yeni iş akışları temiz.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.

### 9h-1 — teknik borç

- `ci.yml`'deki eski adımlarda shellcheck uyarıları var (SC2337). `pipefail` altında `curl … | grep -q` SIGPIPE yüzünden ara sıra kırılabilir.
- ~~GitHub depo ayarlarında gizli anahtar taraması, push koruması ve Dependabot güvenlik güncellemeleri kapalı.~~ Proje sahibinin onayıyla üçü de açıldı (20.12.2026).

### 9i — kararlar (23.12.2026)

- Plan onaylandı: PostgreSQL için pgBackRest (sürekli WAL arşivi), CI'da her PR'da geri yükleme tatbikatı, runbook.
- Yedek yeri Cloudflare R2, ayrı kova. pgBackRest deposu dizin dosyalarını güncellediği için kilitlenemez; silinemez kopya günlük şifreli dökümle ayrı, kilitli bir kasa kovasında (9i-2).
- Saklama 30 gün. KVKK: silinen kullanıcı yedekte en geç 30 gün kalır.
- Redis ve Elasticsearch yedeklenmez: sipariş süreleri ve zamanlanmış işler veritabanından yeniden kurulur, arama dizini `search-reindex` ile.

### 9i-2 — yapılanlar (ADR-0083)

- Kasa dökümü `infra/backup/vault.sh`: her market veritabanı `pg_dump` → age (açık anahtar) → kilitli kasa kovası. Sunucuda gizli anahtar yok.
- `backup.sh vault` komutu ve iş başına izleme sinyali (`BACKUP_HEARTBEAT_URL`, başarı ve `/fail`).
- systemd zamanlayıcıları: haftalık tam, günlük fark, günlük kasa (`infra/backup/systemd`).
- Tatbikat genişledi: API durdurulur; kasa dökümü geçici anahtarla yazılır, geri okunup boş veritabanına açılır ve karşılaştırılır.
- Runbook `docs/runbook/yedekleme-ve-felaket-kurtarma.md`: hedefler, anahtar envanteri, kurulum, izleme, beş senaryo, aylık tatbikat, KVKK notları. Medya kovasında `uploads/suggestions/` için 1 günlük yaşam döngüsü kuralı (9d teknik borcu) runbook'ta (T2-1'de yerini bakım işi aldı, ADR-0086).

### 9i-2 — doğrulama (23.12.2026)

- Yerel tatbikat (macOS bash 3.2 ile): 2 veritabanı, 193 tablo, 2 kasa dökümü aynı; WAL ile geri yükleme ve defter dengesi doğrulandı.
- systemd zaman ifadeleri `systemd-analyze calendar` ile doğrulandı (İstanbul saati).
- 9i sırasında 10 yeni bağımlılık uyarısı yayımlandı (4 yüksek). `mysql2`, `plist` ve `parse5` `overrides` ile yamalandı; `domutils` uyarıları `css-what` ile aynı gerekçeyle kabul listesinde (react-native-svg yolu, ADR-0079).
- Yerel Redis AOF dosyası 9h-2'deki disk dolmasında bozulmuştu; `redis-check-aof --fix` ile onarıldı ve runbook'a eklendi.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.

### 9i — teknik borç

- R2 kovaları, kilit kuralı, zamanlayıcılar ve izleme yayına almada (9j) runbook'la kurulur. R2 ile pgBackRest ilk gerçek koşuda doğrulanır.
- KVKK m. 9: TR verisinin yurt dışındaki R2'de tutulması (medya ve yedek) avukatla netleştirilecek.
- Gizlilik metnine yedeklerde 30 günlük saklama cümlesi eklenecek (yasal metinler, 9a; avukat onayıyla).

### 9i-1 — yapılanlar (ADR-0082)

- Compose'da PostgreSQL imajına pgBackRest eklendi (`infra/postgres`).
  - WAL segmentleri sürekli arşivlenir (`archive_command`). Depo bölümü yoksa ilk arşivde oluşturulur.
  - Yedekler zstd ile sıkıştırılır, AES-256 ile şifrelenir; 30 günlük zaman kuralıyla eskiler silinir.
  - Yerelde depo bir birimde; üretimde R2 (`infra/backup/compose.r2.yaml`). Arşiv aralığı üretimde 60 sn (`PG_ARCHIVE_TIMEOUT`).
- `infra/backup/backup.sh full|diff|check|info`: sunucudaki zamanlayıcının çağıracağı komut.
- `infra/backup/drill.sh`: tam yedek, yedekten sonra işaret kaydı, veri dizinini silme, son ana geri yükleme. İki veritabanında her tablonun satır sayısı ve defter toplamı karşılaştırılır; işaret kaydı WAL'den gelmeli, her para biriminde defter toplamı sıfır olmalı.
- CI compose duman testinde uçtan uca testlerden sonra tatbikat adımı.

### 9i-1 — doğrulama (23.12.2026)

- Yerel tatbikat: 2 veritabanı, 193 tablo aynı; yedekten sonraki kayıt geri geldi; defter dengeli.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.

### 9h-3 — kararlar (20.12.2026)

- Plan onaylandı: Cloudflare Tunnel, runbook, gerçek IP zinciri.
- Cloudflare planı **Free**. Pro'ya geçiş notları runbook'ta.
- Panelin önüne Cloudflare Access konmadı (şifre + 2FA + hız sınırı yeterli).
- Turnstile sonraya bırakıldı; bot saldırısı görülürse eklenir.

### 9h-3 — yapılanlar (ADR-0081)

- Runbook `docs/runbook/cloudflare-waf-ddos.md`: alan adları, tünel, SSL, gerçek IP doğrulaması, WAF özel kuralları, hız kuralı ifadesi, bot ve DDoS ayarları, saldırı anı adımları, yayın öncesi kontrol listesi.
- `infra/cloudflare/compose.yaml`: `cloudflared` servisi (imaj özetle sabit) ve web, panel, API'de `CLIENT_IP_HEADER=cf-connecting-ip`.
- Yeni ayar `CLIENT_IP_HEADER` (API, web, panel): istemci IP'si kenar vekilin tek değerli başlığından; yoksa veya geçersizse eski `X-Forwarded-For` kuralı.
- API üretimde IP ayarı yoksa açılışta uyarı loglar.

### 9h-3 — doğrulama (20.12.2026)

- Birim testleri: `clientIp` (IPv4, IPv6, geçersiz değer, ayarsız başlık) ve API ara katmanı `edgeClientIp`.
- `docker compose -f compose.yaml -f infra/cloudflare/compose.yaml config` geçerli.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.
- Cloudflare hesabı yok: kurallar ve tünel yayına alma (9j) sırasında runbook'la kurulur ve doğrulanır.

### 9h-3 — teknik borç

- 5651: Cloudflare kaynak portunu iletmez. CGNAT arkasındaki kullanıcı için port gerekip gerekmediği avukatla netleştirilecek.
- Free planda OWASP kural seti ve ikinci hız kuralı yok.

### 9h-2 — yapılanlar (ADR-0080)

- Web ve panelde istek başına nonce'lu CSP (`'strict-dynamic'`). Politikayı `@argus/bff` üretir; kaynaklar ortam değişkenlerinden: medya CDN'i, depolama, gerçek zamanlı kanal, harita, reklam ağı, ödeme sayfaları.
  - Yeni ortam değişkenleri: `STORAGE_PUBLIC_URL`, `PAYMENT_ORIGINS`, `CSP_REPORT_ONLY`, `CSP_REPORT_URI`.
  - Zod 4'ün JIT yoklaması her sayfada CSP ihlali üretiyordu; istemcide `jitless` açıldı (`instrumentation-client.ts`).
- HSTS yalnızca HTTPS'te. COOP `same-origin`; CORP web `same-site`, panel `same-origin`.
- Panele `robots.txt` (tümü kapalı).
- E2E `security-headers.spec.ts`: satıcı ve ziyaretçi ilan sayfası, arama, ana sayfa ve panel girişi CSP ihlali üretmez; başlıklar yerinde, nonce her istekte yeni.
- OWASP ZAP: `infra/zap/zap.sh baseline|full`, `check.mjs` ve gerekçeli kabul listesi `accepted.tsv`. CI'da compose duman testinde pasif tarama; rapor yapıt olarak yüklenir.

### 9h-2 — doğrulama (20.12.2026)

- ZAP pasif tarama (web TR/BG, panel, API): yüksek bulgu yok. 3 orta bulgu gerekçeyle kabul edildi (CSRF jetonu, `style-src 'unsafe-inline'`, panelde nokta içeren yolların 404 sayfası).
- ZAP aktif tarama, yerelde bir kez, girişsiz (web TR, panel, API; hedef başına 5 dk): yüksek bulgu yok. Enjeksiyon, XSS, yol geçişi, SSTI ve XXE kuralları geçti. Tek yeni orta bulgu (20012, panel giriş formu CSRF) 10202 gerekçesiyle kabul edildi.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.

### 9h-2 — teknik borç

- Girişli aktif tarama yapılamadı; yayından önce yapılmalı. Sabit `Cookie` başlığıyla verilen oturum ilk istekte geçersiz sayıldı; site çerezleri silip aynı adrese yönlendirdi ve ZAP döngüye girdi. Girişli tarama ZAP'ın kimlik doğrulama bağlamıyla (giriş betiği, oturum yenileme) yapılmalı.
- Sınırsız aktif tarama web'de 40 dakikada Docker diskini doldurdu (ZAP her isteği kendi veritabanına yazar). `zap.sh full` artık hedef başına süre sınırlı (`ZAP_SCAN_MINUTES`).
- Düşük bulgular açık: `NEXT_LOCALE` çerezi `httpOnly` değil, COEP yok.

### 9g-2 — kararlar (20.12.2026)

- Proje sahibi: üretim güçlü bir VPS'te, depolama Cloudflare'da (R2 + CDN). Yerel makinenin kapasite rakamları üretimi göstermez. Yerel koşu yalnızca kod darboğazlarını bulmak içindir. Kapasite yayından önce VPS'te aynı araçlarla ölçülür.

### 9g-2 — yapılanlar (ADR-0078)

- Sentetik veri aracı `bench/load-seed.ts`. Yalnızca adında `bench` geçen veritabanına yazar.
  - Market başına 20.000 kullanıcı ve 100.000 ilan.
  - İlk 2.000 kullanıcıya sohbet, ileti, bildirim, favori ve tamamlanmış sipariş.
  - Tekrar çalıştırılabilir.
- k6 senaryosu `infra/k6/load.js`: %60 anonim web, %40 girişli uygulama; 1.000 VU rampası. Eşikler: p95 < 500 ms, hata < %1. Çalıştırma: `infra/k6/README.md`.
- Bench ortamı `infra/k6/bench.env`: ayrı veritabanları ve arama dizini, yükseltilmiş hız sınırları. `compose.yaml` veritabanı adı, dizin öneki, havuz ve erişim anahtarı süresini ortamdan alır.
- Gelen kutusu N+1 düzeltmesi:
  - ilan, kart ve okunmamış sayıları market başına tek sorgu;
  - karşı taraf için tam profil yerine hafif `UsersService.summaries` (ad ve avatar). Engel listesi de bunu kullanır.
- `db-report`: sıfırlama hatası (`void` dönüş) düzeltildi; satır sayısı `reltuples`'tan; raporun kendi sorguları çıkarıldı.

### 9g-2 — doğrulama (20.12.2026)

- Yerel koşu: Colima 6 vCPU / 10 GB; API ve web birer süreç.
  - Düzeltmeden önce uygulama senaryosu p50/p95 86/703 ms. Sonra 23/465 ms, hata %0.
  - Web p95 ~38 sn: tek Next.js süreci saniyede ~60–70 sayfa üretiyor, senaryo ~300 sayfa/sn istiyor (kapasite sorunu).
- `db-report`:
  - en pahalı sorguların ortalaması ≤ 0,4 ms;
  - büyük tablolarda sıralı tarama yok;
  - yeni indeks gerekmedi.
- Prometheus v3.16.0 ve Grafana 13.3.0 imajları çekildi ve çalıştı; rota bazlı p95 okundu.
- Birim testleri: üreteç satır/belge eşliği, bench veritabanı koruması, sohbet ilişkileri, profil özetleri, gelen kutusu.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.
- Colima ve compose kapatıldı.

### 9g-2 — teknik borç

- VPS'te yük testi (9j, yayından önce): web süreç sayısı ve yük dengeleyici bu koşuyla belirlenir.
- Web SSR sayfası ~230 KB HTML. Sayfa başına katalog, reklam ve vitrin çağrıları var. Gerekirse VPS ölçümünden sonra küçültülür.
- Kategori bağlantısı (`/kategori/<slug>`) kanonik yola yönlendiriyor; her ziyaret bir istek daha demek.
- Colima profili yük testi için 6 vCPU / 10 GB'ye çıkarıldı (önce 4 / 6).

### 9f — kararlar (20.12.2026)

- Plan onaylandı: 9f-1 siparişler ve yaptırım bandı, 9f-2 uygulamada Güvenli Öde.
- Güvenli Öde uygulamada: teslim şekli, adres ve ücret dökümü uygulamada; kart ve 3D Secure ödeme kuruluşunun sayfasında (uygulama içi tarayıcı).
- Elden teslimde PIN + QR (satıcı gösterir, alıcı okutur veya yazar).

### 9f-2 — yapılanlar (ADR-0076)

- İlan ayrıntısında "Güvenli Öde ile satın al" (kapora kategorisinde "Kapora öde"). Web ile aynı kurallar: Güvenli Öde açık, ilan yayında, aynı market, kendi ilanı değil, teslim seçeneği var, hesap satın almaya kapalı değil. Oturum yoksa giriş istenir.
- Sohbette kabul edilen teklifin "Güvenli Öde" düğmesi uygulamadaki ödeme ekranını teklifle açar.
- Ödeme ekranı (`/checkout`):
  - teslim şekli (kargo, elden, kapıda ödeme), her seçimde tutar yeniden alınır;
  - adrese teslim (il/ilçe seçici) veya ofis/dolap (kapıda ödemede yalnızca kapıda ödeme firmaları);
  - tutar dökümü ve notlar; satıcı hazır değil uyarısı; telefon doğrulaması eksikse doğrulama ekranı.
- Sipariş tek `Idempotency-Key` ile açılır; kartla ödemede kuruluşun sayfası uygulama içi tarayıcıda, ardından sipariş ekranı. Kapıda ödemede doğrudan sipariş ekranı.
- Dijital teslim ve kapora: ödeme ekranı sitenin satın alma sayfasını (teklifle) açar.
- Metinler üç dilde (`mobile.orders.app`). Maestro: `.maestro/checkout.yaml`.

### 9f-2 — doğrulama (20.12.2026)

- Birim testleri: `canSafePay`, teslim seçenekleri (TR, BG kapıda ödeme, dijital, kapora), ofis firmaları, adres gövdesi, site adresi, ekran parametreleri.
- Ekran testleri: ilan düğmesi (giriş, ödeme ekranı, kendi ilanı, askıdaki hesap, teslim yok, kapora), kargo (adres, alan hatası, aynı anahtarla tekrar, ödeme sayfası, sipariş ekranı), elden teslim ve teklif, BG kapıda ödeme ofise, telefon doğrulaması, satıcı hazır değil, dijital ilan sitede, kapalı ilan, geçersiz parametre.
- Mobil: 230 test geçti; kapsam satır %95,1, dal %87,3.
- `expo export` Android ve iOS başarılı.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.

### 9f-2 — teknik borç

- ~~`canSafePay` ve teslim seçenekleri web ve mobilde iki kopya (sipariş kurallarıyla birlikte paylaşılan pakete).~~ T1-1'de ortak pakete taşındı (ADR-0085).
- Kayıtlı adres defteri yok; ofis/dolap kodu elle yazılıyor (harita seçici kargo sözleşmeleriyle).
- Dijital teslim ve kapora sitede.

### 9f-1 — yapılanlar (ADR-0075)

- Siparişler sekmesi: Alışlarım ve Satışlarım, sayfalı liste, "Sıra sizde" işareti, yenileme.
- Sipariş ayrıntısı (`/order/[id]`): durum, ilerleme, süre, tutar dökümü, kargo takibi, teslim bilgileri, geçmiş.
- Uygulamada yapılan işlemler: ödeme (kuruluşun sayfası, dönüşte yenileme), teslim onayı ve iptal (onay penceresiyle), kargoya verme (gönderi kodu veya takip numarası; kapıda ödemede yalnızca kod), elden teslim (satıcı QR + PIN ve yeni kod; alıcı PIN veya kamerayla QR).
- Sorun bildirme, dijital teslim, hesap devri, kapora ve yorum için "Sitede devam et".
- `APP_LINK_PAGES`'e `order` eklendi: sipariş bildirimi ve sitedeki sipariş adresi uygulamada açılır.
- Yaptırım bandı (Hesap, Siparişler, İlan ver, sipariş ayrıntısı); yaptırımda İlan ver ve ilandan ilk mesaj kapalı.
- Metinler üç dilde (`mobile.orders`, `mobile.standing`). Maestro: `.maestro/orders.yaml`.

### 9f-1 — doğrulama (20.12.2026)

- Birim ve ekran testleri: adımlar, süreler, işlem ayrımı, kod biçimi, yönlendirme adresi, yaptırım; liste (sayfalama, sekme, boş, hata, giriş), ayrıntı (ödeme, onay ve hata, kargo ve geçersiz numara, kapıda ödeme, satıcı kodu ve yenileme, alıcı PIN ve QR, bulunamadı, tekrar dene), bant ve kapalı ilan verme.
- Mobil: 210 test geçti; kapsam satır %94,8, dal %86,9.
- `expo export` Android ve iOS başarılı; `expo-camera` eklentisi mikrofonsuz.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.

### 9f-1 — teknik borç

- ~~Sipariş kuralları web ve mobilde iki kopya; paylaşılan pakete taşınmalı.~~ T1-1'de ortak pakete taşındı (ADR-0085).
- Ödemeden sonra uygulamaya otomatik dönüş yok (kullanıcı tarayıcıyı kapatır); kuruluş sözleşmesiyle değerlendirilecek.
- Teslim bilgilerinde il/ilçe adı gösterilmiyor.
- Maestro akışları cihazda elle çalıştırılmalı.

### 9e — kararlar (19.12.2026)

- Plan onaylandı: 9e-1 API ve web, 9e-2 mobil mesajlaşma, 9e-3 push, bildirim ve derin bağlantılar.
- Push Expo Push Service ile (FCM ve APNs anahtarları Expo hesabında).
- Mobil sohbet: metin, teklif (ver, kabul, ret, geri çek), fotoğraf, şikâyet ve engelleme.
- Derin bağlantılar: alan adı bağlantıları ve `argus://`.
- Push izni anlamlı anda (ilk ileti, ilk ilan, ayarlar), önce kısa açıklama; bildirimlere ana sayfa zili ve Hesap sekmesinden girilir.

### 9e-3 — yapılanlar (ADR-0074)

- `PushProvider`:
  - izin durumu (`granted`, `undetermined`, `denied`, `unavailable`);
  - oturum açılınca Expo tokenı ile `POST /v1/devices`; çıkışta cihaz kaydı silinir (`Session.onLogout`);
  - Android bildirim kanalı, uygulama simgesinde okunmamış bildirim sayısı;
  - açık sohbetin push'u önplanda gösterilmez.
- İzin önerisi: ilk iletiden, ilandan ilk mesajdan ve ilk ilan yayınından sonra açıklama kartı (cihazda bir kez); "Şimdi değil" sistem penceresini açmaz.
- Push'a dokunma: `data.page` ve `params` uygulama ekranına (ilan, sohbet, mesajlar, bildirimler); diğer sayfalar sitede. Kapalı uygulamadan açılış da karşılanır.
- Bildirimler ekranı: sayfalı liste, dokununca okundu + hedef, tümünü okundu yap, canlı yeni bildirim. Ana sayfada rozetli zil; Hesap'ta "Bildirimler" ve "Bildirim ayarları".
- Bildirim ayarları: push kartı (aç, telefon ayarları, kullanılamıyor notu) ve kategori × kanal anahtarları (kilitli ve doğrulanmamış kanal kapalı; hata olursa geri alınır).
- Derin bağlantı: `app.config.ts` (https site adreslerinden `associatedDomains` ve `intentFilters`, `EAS_PROJECT_ID`, `expo-notifications` eklentisi); `+native-intent` site yolunu ekrana çevirir.
- Metinler üç dilde (`mobile.push`; bildirim metinleri web ile ortak `notifications` ad alanından). Maestro: `.maestro/notifications.yaml`.

### 9e-3 — doğrulama (20.12.2026)

- Birim ve ekran testleri: hedef eşleme (üç dilde yol, push verisi, alan adı süzgeci), izin durumları, kayıt ve çıkışta silme, öneri bir kez, ret sonrası ayarlar, önplan süzgeci, bildirim listesi (metin ve tutar, okundu, site hedefi, sayfalama, tümünü okundu, canlı olay ve zil rozeti), ayarlar (kayıt, geri alma, kilit), dokunma (bir kez).
- Mobil: 195 test geçti; kapsam satır %94,5, dal %86,7.
- `npx expo config`: https adreslerle 2 alan adı, 24 yol kalıbı; yerel http adreslerle bağlantı ayarı yok.
- `expo export` Android ve iOS başarılı.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.

### 9e-3 — teknik borç

- Gerçek push için EAS projesi, FCM ve APNs anahtarları (9j). O zamana kadar ayarlarda "kullanılamıyor" notu.
- ~~Diğer marketin alan adından gelen ilan bağlantısı seçili markette aranıyor ("bulunamadı"); bağlantıdan market seçimi yok.~~ T5-3'te çözüldü (misafirde market değişir, oturumluda sitede açılır).
- Sipariş ve destek bildirimleri sitede açılıyor (sipariş ekranları 9f).
- Maestro akışları cihazda elle çalıştırılmalı (CI'da emülatör yok).
- Aydınlatma metnine Expo, Apple ve Google push altyapısı eklenmeli.

### 9e-2 — yapılanlar (ADR-0073)

- `RealtimeProvider`: oturum açık ve uygulama ön plandayken biletle Socket.IO bağlantısı (yalnızca websocket); her yeniden bağlanmada yeni bilet; arka planda ve çıkışta kapanır; 10 denemeden sonra "kapalı" uyarısı.
- Mesajlar sekmesi: gelen kutusu (imleçli sayfalama, çekerek yenileme, sekmeye dönüşte ve yeni iletide sessiz yenileme), okunmamış rozeti.
- Sohbet ekranı (`/conversation/[id]`):
  - metin, hızlı yanıtlar, fotoğraf (kamera veya galeri, imzalı yükleme);
  - teklif ver, kabul, ret, karşı teklif, geri çek; kabul edilen teklifte sitede "Güvenli Öde";
  - okundu, "yazıyor", çevrimiçi; eski iletileri yükleme; yeniden bağlanınca kaçan iletiler;
  - engelle ve engeli kaldır, şikâyet (neden + not); diğer market notu; platform dışı ödeme uyarı bandı.
- İlan ayrıntısı: "Satıcıya yaz" (oturum yoksa giriş, telefon doğrulanmamışsa doğrulama, hızlı yanıtlı ilk ileti, sonra sohbet). Kendi ilanında yok.
- Metinler üç dilde (`mobile.messages`; uyarılar `messaging`, ödeme metinleri `payment` ad alanından).
- Maestro: `.maestro/messaging.yaml`.

### 9e-2 — doğrulama (19.12.2026)

- Birim ve ekran testleri: gelen kutusu (liste, boş, hata, sayfalama), sohbet (gönderim, gerçek zamanlı ileti ve okundu, teklif akışı, fotoğraf, engelleme, şikâyet, kapalı kanal), ilandan ilk ileti (giriş, telefon doğrulama, API hatası, kendi ilanı).
- Mobil: 172 test geçti; kapsam satır %93,9, dal %86,6.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz; `expo export --platform android` başarılı.

### 9e-2 — teknik borç

- ~~Sohbet mantığı (birleştirme, son teklif, okundu) web'deki `lib/messaging.ts` ile yinelenmiş; paylaşılan pakete taşınmalı.~~ T1-1'de ortak pakete taşındı (ADR-0085).
- ~~İletilerdeki bağlantılar tıklanamıyor~~ T5-3'te dokunulabilir (platform dışı uyarıyla). Güvenli bağlantı önizlemesi yok.
- Ödeme 9f'ye kadar sitede (uygulama içi tarayıcı); 9f-2'de uygulamaya taşındı.
- İleti bazında şikâyet yok. ~~Tam ekran görsel görüntüleyici yok.~~ T5-3'te eklendi.
- Arka planda ileti yalnızca push ile ulaşır (9e-3).

### 9e-1 — yapılanlar (ADR-0072)

- `ExpoPushProvider` (`PUSH_PROVIDER=expo`, `EXPO_ACCESS_TOKEN`):
  - tek ileti, 10 sn zaman aşımı;
  - `DeviceNotRegistered` ve Expo dışı token kaydı siler, web platformu gönderilmez;
  - geçici ve bilinmeyen hatalar kuyrukta yeniden denenir.
- Push iletisi uygulama içi hedefi taşır (`data: {url, page, params}`). Hiçbir cihaza gitmeyen push "atlandı".
- `@argus/config`: `APP_LINK_PAGES`, `appLinkPatterns`, `matchLocalizedPath` (yol → dil, sayfa, parametre).
- Web: `/.well-known/apple-app-site-association` ve `/.well-known/assetlinks.json` (`MOBILE_APP_ID`, `APPLE_TEAM_ID`, `ANDROID_CERT_FINGERPRINTS`; boşsa 404). `.env.example` ve `compose.yaml` güncel.

### 9e-1 — doğrulama (19.12.2026)

- Birim testler: Expo sağlayıcısı (gövde, yetki başlığı, kayıtsız cihaz, web, hız sınırı, bilinmeyen hata), teslim (hedef, desteklenmeyen platform), ortam kuralı, yol eşleştirici (bütün sayfalar üç dilde gidiş-dönüş), uygulama bağlantısı dosyaları.
- Compose üzerinde canlı: ayarsız iki dosya 404; `APPLE_TEAM_ID` ve parmak iziyle 200 JSON, `Cache-Control: public, max-age=3600`.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.
- `docker compose up --build`: 8 servis sağlıklı.

### 9e-1 — teknik borç

- Expo teslim makbuzları sorgulanmıyor; toplu gönderim yok.
- Expo, FCM/APNs anahtarları, Apple ekip kimliği ve Android parmak izi mağaza hesaplarıyla (9j).
- Aydınlatma metnine push altyapısı (Expo, Apple, Google) eklenmeli; yurt dışı aktarım hukukçuyla.

### 9d-2 — yapılanlar (ADR-0071)

- Ekle sekmesi: oturum yoksa giriş, telefon doğrulanmamışsa doğrulama; doğrulanmışsa kamera veya galeri.
- `/sell` akışı: fotoğraf → ayrıntılar → fiyat → konum → ön izleme ve yayın.
  - Fotoğraf: kamera veya çoklu galeri seçimi, HEIC→JPEG (2048 px), kapak seçimi, kaldırma, yükleme durumu.
  - Ayrıntılar: fotoğraftan öneri (başlık ve kategori çipleri), kategori arama ve ağaç, kategori alanları (seçim, çoklu seçim, evet/hayır, sayı, metin, tarih; bağımlı seçenekler), açıklama.
  - Fiyat: pazarlık, takas, teslimat, kargo paketi ve ödeyen, Güvenli Öde ve satıcıya kalacak tutar, kapora.
  - Konum: il → ilçe, mahalle.
  - Yayın: yüklemeler ve sıra tamamlanır, fotoğrafların işlenmesi beklenir, API alan hataları ilgili adıma döner; "yayında" veya "incelemede".
- Taslak ayrıntılardan sonra sunucuda açılır, her adımda güncellenir; fotoğraflar arka planda sırayla yüklenir.
- Dijital ürün ve iş kategorisinde "Sitede devam et": taslak açılır, web'deki düzenleme sayfası uygulama içi tarayıcıda.
- İzinler: iOS kamera ve fotoğraf metinleri üç dilde; Android'de `CAMERA`, mikrofon ve harici depolama engelli.
- İl/ilçe seçici keşifle ortak bileşene (`PlacePicker`) taşındı.
- Maestro akışı `.maestro/quick-listing.yaml`; README güncel.

### 9d-2 — doğrulama (19.12.2026)

- Birim testler: alan formu, hızlı ilan kuralları ve gövdeleri, fotoğraf seçimi/küçültme/yükleme/öneri (`src/lib` satır kapsamı %94).
- Ekran testleri (`sell.test.tsx`): Ekle sekmesi kapıları; fotoğraftan yayına uçtan uca (öneri, alan, fiyat ve kazanç, konum, işlenme beklemesi, sıralama, yayın); istemci denetimi; yayında API alan hatasının adıma dönmesi; dijital kategoride sitede devam; kapatma onayı.
- İstek gövdeleri API şemasıyla (`listings.schemas.ts`) karşılaştırıldı; API'de değişiklik yok.
- `expo config`: iOS izin metinleri ve Android izinleri doğrulandı. `expo export --platform android` başarılı.
- `pnpm lint typecheck test build i18n:check` yeşil (39/39); `pnpm format:check` temiz.

### 9d-2 — teknik borç

- ~~Alan formu mantığı web'deki `listing-wizard.ts` ile yinelenmiş; ortak pakete taşınmalı.~~ T1-2'de ortak pakete taşındı (ADR-0085).
- ~~Taslak cihazda saklanmıyor; mobilde "İlanlarım" (taslağa devam, düzenleme) yok.~~ T5-2'de eklendi (yayındaki ilanın düzenlenmesi sitede).
- Fotoğraf sırası yalnızca kapak seçimiyle; sürükleyerek sıralama yok.
- Tarih alanı serbest metin (YYYY-AA-GG); tarih seçici yok.
- Maestro akışı cihazda koşulmadı (emülatör yok); galeri seçicisine dokunuş cihaza göre ayar isteyebilir.

### 9d-1 — yapılanlar (ADR-0070)

- `ImageSuggester` adapter'ı ve `dev` stub'ı (`IMAGE_SUGGESTER`; üretimde `ALLOW_DEV_PROVIDERS` olmadan açılmaz).
- `POST /v1/listing-suggestions/upload-url`: en çok 1 MB JPEG/PNG/WebP, kullanıcıya özel anahtar.
- `POST /v1/listing-suggestions`:
  - yalnızca markette görünen yaprak kategoriler (en çok 3; ad, üst kategoriler, tür) ve başlık;
  - dosya her durumda silinir;
  - kullanıcı başına günlük sınır (`LISTING_SUGGESTIONS_PER_DAY`, varsayılan 30): aşılınca 429.
- Hata metni üç dilde (`listing.errors.suggestionLimit`). `.env.example` güncel.

### 9d-1 — doğrulama (19.12.2026)

- Birim testler: servis (önek, tür ve boyut, yaprak süzme, silme, sınır, Redis yok, silme hatası) ve stub; ortam kuralı.
- Entegrasyon testi (`listing-suggestions.int-spec.ts`):
  - popüler yapraklar yoluyla;
  - dosya silinir, ikinci deneme 422;
  - günlük sınır 429;
  - oturumsuz 401;
  - başkasının dosyası 422;
  - büyük dosya ve HEIC 400.
- Compose üzerinde canlı: kayıt → giriş → yükleme adresi → RustFS'e imzalı PUT 200 → öneri 200 (3 yaprak kategori) → aynı anahtar 422 → oturumsuz 401.
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.
- `docker compose up --build`: 8 servis sağlıklı.

### 9d-1 — teknik borç

- ~~Yüklenip öneri istenmeyen dosyalar kalıyor. Üretim deposunda `uploads/suggestions/` için 1 günlük yaşam döngüsü kuralı gerekli (9i runbook'u).~~ T2-1'de bakım işi temizler (ADR-0086).
- Gerçek yapay zekâ sağlayıcısı yok; sözleşmede fotoğrafı saklamama ve eğitimde kullanmama şartı aranacak.

### 9c-2 — kararlar (19.12.2026)

- Konum izni yalnızca dokununca; izin yoksa il/ilçe seçici.
- Cihaz konumu ~1 km'ye yuvarlanır, saklanmaz.

### 9c-2 — yapılanlar (ADR-0069)

- Süzgeç sayfasında kategori alanları:
  - seçimli alanlarda çoklu seçim ve sayılar, 8'den fazlası "Tümünü göster";
  - sayı alanlarında en az / en çok;
  - evet/hayır alanlarında "Fark etmez / Evet / Hayır";
  - bağımlı alan (model) üst alan seçilince görünür, üst alan boşalınca temizlenir.
- Taslak değiştikçe önizleme: "N ilanı göster" ve güncel seçenek sayımları (300 ms bekleme, tek kartlık istek).
- Konum:
  - "Konumumu kullan", yarıçap (5/10/25/50/100 km), "En yakın" sıralaması;
  - izin yoksa nedeni ve il → ilçe seçici; kalıcı retteyse "Ayarları aç";
  - Keşfet'te "Yakınımdakiler".
- `expo-location`:
  - Android'de yalnızca kaba konum (ince ve arka plan izinleri manifestten çıkarıldı);
  - iOS'ta yalnızca "kullanımdayken" izin metni, üç dilde.
- Maestro: `discovery.yaml` (giriş → arama → süzgeç → ilan → favori → Favorilerim) ve `nearby.yaml`.

### 9c-2 — doğrulama (19.12.2026)

- Mobil testler 131/131 (yeni 22). `src/lib` kapsamı: satır %98,8, dal %94,9.
  - Kitaplık: alan süzgeçlerinin rota ve sorgu parametreleri, bağımlı alan temizliği, görünür alanlar, konum yuvarlama ve doğrulama, sıralama kuralları; konum isteği (izin, son bilinen konum, hizmet kapalı, hata); il/ilçe önbelleği.
  - Ekranlar: alan süzgeçleri ve önizleme; konumla yarıçap ve en yakın sıralaması; izin reddi ve il/ilçe seçimi; Keşfet'ten "Yakınımdakiler"; konum gelmeden istek gitmemesi; izin reddinde il/ilçe önerisi.
- Çalışan API'ye karşı elle denendi:
  - Otomobil alanları (markaya bağlı model, sayı aralığı);
  - 81 il ve İstanbul'un 39 ilçesi;
  - `near` + `radiusKm` + `nearest`;
  - konumsuz `nearest` 400.
- `expo export` Android paketi derlendi. `expo config` çıktısında ince ve arka plan konum izinleri kaldırılmış.
- `pnpm lint typecheck test build i18n:check`: 39/39 yeşil; `pnpm format:check` temiz.
- `docker compose up --build`: 8 servis sağlıklı.
- Maestro akışları yazıldı, koşulmadı (emülatör yok).

### 9c-2 — teknik borç

- Kartta uzaklık gösterilmiyor (API kartta uzaklık döndürmüyor); haritadan konum seçimi yok.
- Süzgeç önizlemesi her taslak değişiminde bir arama isteği daha gönderiyor; yükü 9g'de ölçülecek.
- iOS yapılandırmasında `expo-location`'ın tam doğruluk izni metni duruyor; uygulama bu izni hiç istemiyor.

### 9c — kararlar (18.12.2026)

- Süzgeçler: temel süzgeçler ve kategori seçiliyken özellik süzgeçleri (9c-2).
- 9e ve 9f'ye kadar ilan ayrıntısında "Sitede aç": mesaj ve satın alma uygulama içi tarayıcıda sitede.

### 9c-1 — yapılanlar (ADR-0068)

- Keşfet: arama girişi, kök kategoriler, vitrin, "Yeni ilanlar" (sonsuz kaydırma); aşağı çekince yenileme.
- Kategori ekranı: alt kategoriler; alt kategorisi olmayan kategoriye dokununca arama; "Tüm ilanlar". Ağaç market ve dil başına önbellekte.
- Arama:
  - kelime ve öneriler (kategori önerisi üst kategorileriyle);
  - toplam sonuç;
  - sıralama;
  - süzgeç sayfası: alt kategori, fiyat aralığı, Güvenli Öde, fotoğraflı, kurumsal;
  - öne çıkarılmış ilanlar üstte;
  - sonsuz kaydırma; boş, hata ve tekrar dene durumları.
- İlan ayrıntısı:
  - galeri;
  - fiyat ve düşüş rozeti;
  - özellikler, açıklama, konum adı;
  - satıcı kartı;
  - benzer ilanlar;
  - kalp, paylaş, "Sitede aç".
- Favoriler: kart ve ayrıntıda kalp (iyimser; oturum yoksa giriş), görünen kartların durumu 50'lik gruplarla; Hesabım > Favorilerim.
- Görseller expo-image ile. Fiyat, sayı, tarih ve puan `Intl` ile biçimleniyor.

### 9c-1 — doğrulama (18.12.2026)

- Mobil testler 109/109 (yeni 36). `src/lib` kapsamı: satır %98, dal %93.
  - Saf modüller: süzgeç ve sorgu, reducer, katalog, biçim.
  - Favori sağlayıcısı.
  - Keşfet, kategori, arama, ayrıntı ve Favorilerim ekranları.
  - Router ile Keşfet'ten ilana gidiş ve Favorilerim koruması.
- Yanıt biçimleri çalışan API'ye karşı elle doğrulandı: kategori ağacı, arama ve ikinci sayfa (imleç), vitrin, öneri, ilan, benzer ilanlar; favori ekle, durum sorgusu, liste, sil.
- Bulunan hata: favori durumu, oturum bilgisi sonradan gelince sıfırlanıyordu. Sıfırlama yalnızca giriş/çıkış değişimine bağlandı.
- `pnpm lint typecheck test build i18n:check`: 39/39 yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.

### 9c-1 — teknik borç

- ~~Son gezilen ilanlar ve kayıtlı aramalar mobilde yok.~~ T5-1'de eklendi.
- ~~Satıcı profili ve mağaza sayfası mobilde yok; satıcı kartı bağlantısız.~~ T5-1'de eklendi.
- API birim testi `store-delegation-endpoints.spec` tam kapı koşusunda bir kez 5 sn zaman aşımına düştü; tek başına 3/3 geçti. Yük altında aralıklı. Test süresi sınırı gözden geçirilmeli.

### 9b — yapılanlar (ADR-0067)

- Gezinme: expo-router, beş sekme (Keşfet, İlan ver, Mesajlar, Siparişler, Hesabım; ilk dördü 9c–9f için yer tutucu). Erişim kök düzende `Stack.Protected` ile: market seçilmeden karşılama ekranı, oturum kapalıyken kimlik ekranları, oturum açıkken telefon doğrulama.
- API istemcisi: `X-Argus-Market`, `X-Argus-Locale`, `X-Argus-Device` başlıkları; tokenlar SecureStore'da (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`); 401'de tek uçuşlu yenileme; geçersiz yenilemede oturum kapanır, API yoksa korunur. Adres `EXPO_PUBLIC_API_URL`.
- Ekranlar:
  - giriş;
  - 2FA (TOTP veya yedek kod);
  - kayıt: sözleşme, aydınlatma ve ticari ileti metinleri uygulama içi tarayıcıda;
  - e-posta doğrulama bekleniyor (tekrar gönder);
  - şifremi unuttum;
  - telefon SMS OTP (gönder, doğrula, tekrar gönder);
  - Hesabım: hesap özeti, yeniden onay kartı, ülke, dil, biyometrik kilit, yasal metinler, çıkış.
- Market ve dil: ilk açılışta market seçici (cihaz bölgesine göre öneri). Oturumda market hesabınkidir. Dil değişikliği hesaba da yazılır. Ayarlar `@argus/config`'ten.
- Biyometrik kilit: isteğe bağlı. Saklı oturumla açılışta ve arka plandan dönüşte Face ID veya parmak izi istenir; doğrulanamazsa şifreyle girişe dönülür.
- Tema: web ile aynı renk belirteçleri (testle eşitlik), açık/koyu, 44 pt dokunma hedefi.
- Metinler: yeni `mobile` ad alanı (tr/bg/en); Face ID izin metni üç dilde.
- Test altyapısı:
  - jest-expo ve Testing Library 14 (`pnpm test` içinde, `src/lib` %80 eşik);
  - Maestro akışları (`.maestro/`: market ve dil, kayıt, giriş/çıkış);
  - `apps/mobile/README.md` (çalıştırma, emülatör adresi, Maestro).

### 9b — doğrulama (18.12.2026)

- Mobil testler 73/73:
  - API istemcisi (yenileme, eşzamanlılık, hata biçimleri);
  - depolama, tercihler, oturum;
  - ekranlar;
  - `expo-router/testing-library` ile kök gezinme korumaları.
- `src/lib` kapsamı: satır %98, dal %87.
- Tasarım belirteçlerinin web CSS'iyle eşitliği test edildi.
- Çalışan API'ye karşı elle doğrulandı. Kimlik akışı uç uca çalıştı: kayıt, doğrulanmamış girişte `403`, e-posta doğrulama, giriş, yenileme, `/v1/me`, telefon kodu, dil güncelleme, çıkış. Eski yenileme tokenının tekrarı reddedildi.
- `pnpm lint typecheck test build i18n:check`: 39/39 yeşil. `expo export` Android paketi derlendi. `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.
- Maestro akışları koşturulmadı: bu makinede emülatör yok (proje sahibinin kararı).

### 9b — teknik borç

- Maestro akışları emülatör veya cihaz kurulunca koşturulmalı.
- Mobil paket tüm çeviri ad alanlarını içeriyor (Android paketi 4,4 MB). Ad alanı bazlı paketleme 9g'de.
- Uygulama değiştiricide ekran görüntüsü gizlenmiyor.
- E-posta doğrulama ve şifre sıfırlama bağlantıları sitede açılıyor. Uygulamada açılması derin bağlantılarla (9e) gelecek.
- 2FA kurulumu ve oturum listesi mobilde yok; web'deki güvenlik ayarlarından yapılıyor.

### 9a-2 — yapılanlar (ADR-0066)

- Ortak güvenli Markdown işleyici (`@argus/ui` `Markdown`): başlık, paragraf, liste, alıntı, kalın, bağlantı. Ham HTML işlenmez; bağlantı yalnızca site içi yol veya `https`.
- Web:
  - `/yasal` (BG `/pravna-informatsiya`, EN `/legal`) dizini ve `/yasal/[tür]` metin sayfası: sürüm, yürürlük tarihi, değişiklik özeti, sürüm geçmişi, eski sürümde uyarı (dizine girmez), dil yedeği notu, `hreflang`;
  - site haritasına `pages.xml` (güvenli alışveriş, yasal dizin, yayımlanmış metinler);
  - bağlantılar: alt bilgi (sözleşme, aydınlatma, çerez, yasaklı ürünler, tümü), kayıt formundaki onay kutuları (yeni sekmede), çerez bandı, Hesabım > Gizlilik;
  - yeniden onay bandı: kapatılamaz, metne bağlantı ve "Kabul ediyorum".
- Yönetim paneli "Yasal metinler" (`ADMIN`): tür × dil tablosu; türün sayfasında güncel metinle dolu yeni sürüm formu (dil başına başlık, Markdown, değişiklik özeti; varsayılan dil zorunlu, diğer diller seçmeli), önizleme, sözleşmede yeniden onay kutusu, sürüm geçmişi.
- API düzeltmesi: aynı milisaniyedeki rıza kayıtlarında son karar kimlik sırasıyla belirlenir (yeniden onay ve Gizlilik sayfası).
- ESLint `no-literal-string` kuralı next-intl `t.rich` çağrılarını tanır.
- E2E:
  - `legal.spec`: alt bilgiden metne, dizin, dil yedeği, BG Bulgarca metin, bilinmeyen tür 404, kayıt formu ve çerez bandı bağlantıları;
  - `legal-reconsent.spec`: yönetici güncel metni özetle ve yeniden onayla yayımlar; eski kullanıcı bandı görür, kabul edince kalkar. Yeniden onay o ana kadar kayıt olan herkesi beklettiği için ayrı Playwright projesinde, diğer tüm testlerden sonra koşar;
  - `finance.spec`: inceleme kuyruğu sayfalı; önceki koşulardan kalan talepler varken talep sayfalar gezilerek bulunur.

### 9a-2 — doğrulama (18.12.2026)

- Birim: Markdown (ayrıştırma, HTML kaçırma, bağlantı güvenliği), site haritası `pages.xml`, `?version=` ve açıklama, panel yayım gövdesi ve alan eşlemesi, menü.
- E2E: tüm paket 45/45 (yeniden onay en sonda).
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.

### 9a-2 — teknik borç

- Yeniden onay E2E'si her koşuda yeni bir sözleşme sürümü ekler (metin aynı); dev veritabanında sürüm geçmişi büyür.
- Metin adres parçası dilden bağımsız (`/yasal/terms`); Türkçe/Bulgarca adres parçası istenirse `LEGAL_SLUGS` dile göre genişletilmeli.

### 9a-1 — yapılanlar (ADR-0066)

- Veri: `LegalDocumentType` +3 tür (çerez politikası, mesafeli satış, yasaklı ürünler); `LegalDocument` başlık, Markdown metin, değişiklik özeti, yeniden onay ve yayımlayan alanlarını aldı. Tür listesi ve adres parçaları `@argus/types` (`LEGAL_DOCUMENT_TYPES`, `LEGAL_SLUGS`).
- Taslak metinler: `apps/api/prisma/data/legal/{tr,bg}/` altında 30 Markdown dosyası (TR: tr+en, BG: bg+tr+en; 6 tür). Her birinde avukat onayı notu; şirket bilgisi yapılandırmadan. `seed-legal` komutu (`seed` içinde) yayımlanmış türe dokunmaz, rıza için açılmış eski satırları doldurur.
- API: herkese açık dizin ve metin (dil yedeği, sürüm geçmişi, `?version=`); `ADMIN` yayımı (varsayılan dil zorunlu, günlük sürüm adı, denetim kaydı); rıza güncel metne bağlanır.
- Yeniden onay: `/v1/me` `pendingConsents`; `POST /v1/me/legal/accept`; `@RequireCurrentTerms()` ilan yayını/yenileme/etkinleştirme ve sipariş oluşturmada `403`.

### 9a-1 — doğrulama (18.12.2026)

- Birim: yayım ve sürüm adları, dil yedeği, doğrulamalar, yönetim özeti, yeniden onay ve kabul, rıza satırı, guard, tohum (yer tutucu, eski satırı doldurma, ikinci koşu), paketle gelen 30 metnin bütünlüğü. API birim testleri 1228.
- Entegrasyon `legal.int-spec`: tohum metinler ve dil yedeği, kayıt rızasının metne bağlanması, yönetimden yayım, yetki, yeniden onayla yayın engeli ve kabul.
- Tüm entegrasyon testleri: 35 dosya, 177 test geçti.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı; tohum TR'ye 12, BG'ye 18 metin yükledi, Faz 1'den kalan rıza satırları dolduruldu.

### 9a-1 — teknik borç

- Siparişe özel doldurulmuş mesafeli satış sözleşmesi ve e-postayla gönderimi yok.
- Şirket unvanı, adresi ve vergi numarası yer tutucu; tescille metinler yeniden yayımlanmalı.

## Faz 8 — Yönetim paneli, gelir modelleri ve raporlama — tamamlandı (18.12.2026)

Proje sahibinin kararları (11.12.2026):

- Roller: yeni `FINANCE` rolü eklenir. `ADMIN` süper admindir: rol verir ve ayarları yönetir.
  Ayrı bir `SUPER_ADMIN` rolü yoktur.
- Doping, vitrin ve abonelik ödemesi: kart (mevcut ödeme sağlayıcı adapter'ı üzerinden, escrow
  değil doğrudan tahsilat) veya satıcının cüzdandaki kazanç bakiyesi.
- Canlı destek: platformun kendi talep (ticket) sistemi ve dış canlı destek aracı için adapter
  (Crisp, Intercom vb.), geliştirmede stub.
- Ek kapsam: puan ve yorumlar; komisyon faturası PDF'i ve e-fatura adapter'ı; market
  ayarlarının panelden düzenlenmesi; araç ve emlak kaporası.

Kabul kriterleri: moderatör ilan onaylayıp reddedebiliyor; finans kullanıcısı dönemsel komisyon
raporunu Excel olarak indirebiliyor.

| Adım | Kapsam                                                                                                                                         | Durum |
| ---- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 8a   | Personel ve kullanıcı yönetimi: `FINANCE` rolü, rol verme ekranı, kullanıcı arama/detay, kurumsal KYC belge onayı, denetim kaydı görüntüleyici | Tamam |
| 8b   | Market bazlı finans panosu, çekim talebi onay kuyruğu, mutabakat farkları, başarısız ödeme komutları                                           | Tamam |
| 8c   | Raporlar: dönemsel komisyon raporu (.xlsx), sağlayıcı raporu dışa aktarımı, BG DAC7 dışa aktarımı                                              | Tamam |
| 8d   | Komisyon faturası PDF'i (Kiril destekli) ve e-fatura adapter'ı                                                                                 | Tamam |
| 8e   | Doping ve vitrin paketleri (kart + cüzdan; ledger gelir hesapları, KDV)                                                                        | Tamam |
| 8f   | Kurumsal mağaza abonelikleri (galeri, emlak ofisi, e-pin bayisi)                                                                               | Tamam |
| 8g   | Reklam alanları                                                                                                                                | Tamam |
| 8h   | Araç ve emlak kaporası                                                                                                                         | Tamam |
| 8i   | Puan ve yorumlar                                                                                                                               | Tamam |
| 8j   | Destek talepleri ve canlı destek adapter'ı                                                                                                     | Tamam |
| 8k   | Analitik panosu (günlük aktif kullanıcı, yeni ilan, dönüşüm hunisi, kategori bazlı GMV)                                                        | Tamam |
| 8l   | Market ayarlarının veritabanında tutulup panelden düzenlenmesi                                                                                 | Tamam |
| 8m   | DSA şeffaflık raporu, DSA bildiriminin cezaya bağlanması, E2E, kabul kontrolü ve kapanış                                                       | Tamam |

### 8m — kararlar ve bölümleme (ADR-0065)

Proje sahibinin kararları (18.12.2026):

- Şeffaflık raporu yönetim panelinde sayfa ve Excel indirme olarak; sitede herkese açık yayın hukukçu onayından sonra.
- DSA bildirimi "içerik kaldırıldı" kararında isteğe bağlı olarak satıcıya yaptırımla aynı formda bağlanır.
- Gizlenen yorumun yazarına uygulama içi bildirim ve e-postayla gerekçe gider.

| Alt adım | Kapsam                                                                                                | Durum |
| -------- | ----------------------------------------------------------------------------------------------------- | ----- |
| 8m-1     | Şeffaflık raporu ve xlsx (API), DSA kararında yaptırım, yorum gizleme gerekçesi ve bildirimi, testler | Tamam |
| 8m-2     | Yönetim paneli rapor sayfası ve DSA karar formunda yaptırım, E2E, Faz 8 kabul kontrolü ve kapanış     | Tamam |

### 8m-1 — yapılanlar (ADR-0065)

- Şeffaflık raporu (`MODERATOR`/`ADMIN`, market başına):
  - `GET /v1/admin/:market/transparency?from&to`; dönem verilmezse içinde bulunulan yarıyıl;
  - aylık etkin alıcı ortalaması, DSA bildirimleri (gerekçe × karar, karar süresi ortancası, yaptırıma bağlananlar), ilan/mesaj/yorum şikâyetleri (gerekçe × sonuç), ilan reddi (ret kodu), otomatik ilan işaretleri (doğru/yanlış çıktı), tarayıcının tuttuğu ve gizlenen yorumlar, yaptırımlar (seviye × kaynak, gerekçe, kaldırılan), itirazlar (sonuç, süre ortancası);
  - `POST .../transparency/export`: beş sayfalı xlsx, istenen dilde, denetim kaydı `transparency.exported`.
- DSA kararı: `resolve` gövdesine isteğe bağlı `penalty`; yalnızca içerik kaldırmada. Yaptırım bildirimin kapanmasıyla aynı işlemde `dsaNoticeId` ve ilanla kaydedilir; verilemiyorsa ilan reddedilmez. `PenaltiesService.apply` `precheck`, `issueIn`, `afterIssue` olarak bölündü. Bildirim ayrıntısı bağlı yaptırımı döner.
- Yorum gizleme: not zorunlu (en az 10 karakter); yazara `reviewHidden` bildirimi ve e-postası (üç dilde, gerekçe ve itiraz yolu). Yönetim panelinde "Gizle" gerekçe alanlı form; `ReasonAction` paylaşılan bileşen oldu.

### 8m-1 — doğrulama (18.12.2026)

- Birim testleri: rapor (dönem kuralı, saat dilimi sınırı, sayımlar, boş dönem, xlsx dili, her dilde çevrilmiş etiketler, denetim kaydı), DSA kararında yaptırım (bağ, satıcı durumu, bildirim, verilemeyen yaptırımda ilan ve bildirime dokunulmaması, şema), yorum gizleme (not zorunlu, yazara bildirim), bildirim metinleri üç dilde. API birim testleri 1214+.
- Entegrasyon: `penalties.int-spec` (DSA kararında yaptırım; şeffaflık raporu gerçek veritabanında, xlsx, yetki) ve `reviews.int-spec` (gerekçesiz gizleme 400, yazara bildirim ve e-posta). Tüm entegrasyon testleri: 34 dosya, 174 test geçti.
- E2E: `reviews.spec` gerekçe alanıyla güncellendi (koşu başına benzersiz yorum); `reviews`, `market-settings`, `admin-moderation`, `staff-admin` 7/7 geçti.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.

### 8m-1 — teknik borç

- Moderasyon kuralının `BLOCK` sonucu ve mesajlardaki otomatik uyarılar raporda sayılmıyor (kayıt bırakmıyor).
- Resmî makam emirleri (md. 9–10) için akış ve rapor bölümü yok; AB şeffaflık veritabanına gönderim hukukçu onayına kaldı.

### 8m-2 — yapılanlar (ADR-0065)

Proje sahibinin kararı (18.12.2026): rapor sayfası grafik değil, kartlar ve tablolar.

- Yönetim paneli "Şeffaflık raporu" menüsü (`MODERATOR`):
  - dönem seçimi: bu yarıyıl, geçen yarıyıl, bu yıl, geçen yıl kısayolları ve tarih aralığı formu; günler marketin saat diliminde;
  - özet kartları (aylık etkin alıcı ortalaması, DSA bildirimi, şikâyet, yaptırım, itiraz) ve bölüm tabloları: bildirim gerekçesi × karar, şikâyetler, ilan reddi, otomatik işaretler, yorumlar, yaptırım seviyesi × kaynak, yaptırım gerekçesi, itirazlar;
  - "Excel indir" düğmesi API'nin xlsx'ini panelin dilinde indirir; sayfada herkese açık yayının hukukçu onayına kaldığı notu.
- DSA bildirim ayrıntısı: "İçerik kaldırıldı" seçilince "Satıcıya yaptırım uygula" kutusu açılır; seviye, gerekçe, süre ve gerekçe metni alanları yaptırım formuyla aynı kurallarla doğrulanır (süre üst sınırı market ayarından, önerilen seviye satıcının geçmişinden). Kapalı bildirimde bağlı yaptırım ve kaldırıldıysa bu bilgi gösterilir.
- E2E `penalties.spec`: girişsiz DSA bildirimi cezalı kararla kapanır; bağlı yaptırım bildirimde ve satıcının "Yaptırımlar" sayfasında görünür; rapordaki sayılar birer artar; Excel dosya adı doğrulanır; dönem kısayolu çalışır.
- E2E `admin-moderation.spec`: ikinci işaretli ilan "yasak ürün" koduyla reddedilir; ret artık uçtan uca kapsanıyor (kabul kriteri).
- E2E `ads.spec`: aynı gün önceki koşulardan kalan etkin test kampanyaları başta arşivlenir (dönüşümlü gösterim sayımı bozuyordu).

### 8m-2 — doğrulama (18.12.2026)

- Yönetim paneli birim testleri: dönem kısayolları, sorgu, yerel gün, toplam; DSA kararında yaptırım alanlarının ayrıştırılması; menü.
- E2E: tüm paket 42/42 geçti (`ads.spec` aynı gün art arda iki kez).
- `pnpm lint typecheck test build i18n:check` yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.

### 8m-2 — teknik borç

- Raporun herkese açık sayfası ve AB şeffaflık veritabanına gönderim hukukçu onayına kaldı.
- Raporda dönemler arası karşılaştırma (önceki dönemle fark) yok.

### Faz 8 kabul kriterleri (18.12.2026)

| Kriter                                                                   | Kanıt                                                                                                                                                                                                   |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Moderatör ilan onaylayıp reddedebiliyor                                  | E2E `admin-moderation.spec`: kurala takılan iki ilandan birini moderatör onaylar ("Diğer" kodunda not zorunlu), diğerini "yasak ürün" koduyla reddeder. `penalties.spec`: DSA kararında ilan kaldırılır |
| Finans kullanıcısı dönemsel komisyon raporunu Excel olarak indirebiliyor | E2E `finance.spec`: `FINANCE` rolü komisyon raporunu dönemle oluşturur ve `argus-tr-commission-*.xlsx` dosyasını indirir                                                                                |

Faz 8 tamamlandı. Faz 9'a kalanlar: mobil uygulama, performans, yük testi ve yayına alma; herkese açık şeffaflık raporu hukukçu onayından sonra.

### 8l — kararlar ve bölümleme (ADR-0064)

Proje sahibinin kararları (17.12.2026):

- Düzenleyici: form şemadan üretilir; karmaşık iç içe alanlar JSON alanı olarak düzenlenir; değişen alanlar işaretlenir ve kaydetmeden önce fark gösterilir.
- Onay: tek `ADMIN` yeterli; her değişiklik gerekçeyle kaydedilir, geçmişte görünür ve tek tıkla geri alınır.
- Alan adları (18.12.2026): üç dilde çevrilmiş ad, altında teknik anahtar; açıklama yok.
- Dosyadaki değerler varsayılan, veritabanında yalnızca fark. Kimlik alanları (para birimi, diller, saat dilimi, telefon/IBAN/kimlik türleri, yasal metinler, yaş sınırı) kodda kalır. Sağlayıcı ve firma listeleri, ücret kuralları, fatura numarası biçimi ve destek konuları kilitli.

| Alt adım | Kapsam                                                                                                     | Durum |
| -------- | ---------------------------------------------------------------------------------------------------------- | ----- |
| 8l-1     | Ayar kaydı ve doğrulama (config), veri modeli, yükleme ve Redis ile yayılma, yönetim ve herkese açık uçlar | Tamam |
| 8l-2     | Yönetim paneli ayar ekranı (şemadan form, fark önizleme, geçmiş, geri alma), web ve panel tüketimi, E2E    | Tamam |

### 8l-2 — yapılanlar (ADR-0064)

- Yönetim paneli "Market ayarları" menüsü (`ADMIN`):
  - genel bakış: bölümler, rozetler (dosya değeri, panelden değiştirildi, geçersiz kayıt, siteye verilmez), son değişiklikler;
  - bölüm sayfası: JSON şemasından form (grup, sayı, açma/kapama, seçenek, metin; kayıt/dizi/birleşik tipler JSON olarak), kilitli, varsayılandan farklı ve kaydedilmemiş alan işaretleri, birim ipuçları;
  - kaydetmeden önce değişiklik tablosu ve zorunlu gerekçe; API alan hataları alanın altında;
  - dosya değerlerine döndürme ve geçmişten geri alma (gerekçeli).
- Çeviriler: `settings` ad alanında 24 bölüm ve 226 alan adı, `admin.settings` ekran metinleri; üç dilde.
- `@argus/config`: kayıt süreç genelinde (`globalThis`; Next.js paket kopyaları aynı kaydı okur), `marketOverrides`, `createMarketSettingsSync`. API alan hatası kodu artık zod kodunu taşır (ör. `too_small`).
- Web ve yönetim paneli: `instrumentation.ts` eşitlemesi (`MARKET_SETTINGS_REFRESH_SECONDS`, varsayılan 60 sn, compose'da 5 sn); web istemci kaydı kök düzenden eşitlenir.

### 8l-2 — doğrulama (18.12.2026)

- Birim testleri: config (eşitleme, süreç geneli kayıt, uygulanan farklar) ve yönetim paneli (şemadan alanlar, her şema alanının üç dilde adı, kilit, değer okuma/yazma, fark, birim, etiket yolu, menü).
- `e2e/market-settings.spec.ts` (BG; TR'deki puan testleriyle çakışmasın diye): yönetici puan eşiğini 7 yapar, işaretler ve fark tablosu görünür, gerekçesiz kayıt reddedilir, sınır dışı değer alan hatası verir, site satıcı profilinde yeni eşiği gösterir, ödeme sağlayıcısı kilitli, geçmişten geri alınca site eski eşiğe döner. Önceki yarım koşudan kalan değişikliği başta sıfırlar.
- Tüm E2E paketi: 42 testten 41'i geçti. `digital.spec` aracılı devir testi paralel koşuda gerçek zamanlı sohbet iletisini 10 sn içinde göremedi; tek başına 3/3 geçti. Ayarla ilgisi yok; gözlem olarak not edildi.
- Ekran görüntüleriyle gözden geçirildi; sıfırlanacak değişiklik yokken sıfırlama kartındaki gerekçe kutusu gizlendi.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.

### 8l-2 — teknik borç

- Mobil uygulama panel farklarını okumuyor (dosya varsayılanları).
- Seçenek alanlarında kod değeri gösteriliyor (ör. `auto`), çevrilmiş ad yok; alanlarda açıklama metni yok.
- Tutar alanları alt birim tam sayı olarak giriliyor (biçimli para girişi yok).
- Zamanlanmış değişiklik ve ikinci onay yok (karar gereği).
- `digital.spec` aracılı devir testi tam paralel koşuda bazen sohbet iletisini geç görüyor (gerçek zamanlı kanal).

### 8l-1 — yapılanlar (ADR-0064)

- `@argus/config`:
  - `getMarketConfig` eşzamanlı kaldı; kayıt `applyMarketOverrides` ile değişir, `marketDefaults` dosya değerlerini verir;
  - şemaya göre birleştirme ve fark (nesne alanları tek tek, kayıt/dizi/sayıl bütün);
  - `SETTING_SECTIONS`, `LOCKED_PATHS`, `PRIVATE_SETTING_SECTIONS`; bilinmeyen alan, kilitli yol ve tam şema (çapraz kurallar dahil) denetimi;
  - bölüm başına JSON şeması (`sectionJsonSchema`).
- Veri modeli: `MarketSetting` (bölüm farkı, sürüm), `MarketSettingChange` (önce/sonra, gerekçe, geri alınan değişiklik). Göç `20270224090000_faz8l_market_settings` (CHECK kısıtları).
- API `MarketSettingsService`:
  - açılışta yükler; kaydeden örnek hemen uygular ve Redis `argus:market-settings` kanalında yayınlar; diğer örnekler yayını alınca, kaçarsa 30 saniyelik yoklamayla yükler;
  - geçersiz kayıtlı bölüm atlanır ve işaretlenir, uygulama durmaz;
  - iyimser sürüm (409), alan yollu doğrulama hatası (422), değişiklik yoksa 422.
- Uçlar (`ADMIN`): görünüm, kaydet, sıfırla, geçmiş, geri al. Herkese açık `GET /v1/markets/:market/settings` (dolandırıcılık, yaptırım, oltalama, mesajlaşma ve güven ağırlıkları verilmez).
- Denetim kaydı: `settings.saved`, `settings.reset`, `settings.reverted`. Hata metinleri üç dilde (`settings` ad alanı).

### 8l-1 — doğrulama (17.12.2026)

- Birim testleri: config (birleştirme, fark, kilit, bilinmeyen alan, çapraz kural, JSON şeması, kaydın anında değişmesi) ve API (kaydet, çakışma, değişiklik yok, geçersiz ve kilitli alan, sıfırla, geri al, geçmiş, geçersiz kayıtlı bölüm, veritabanı veya Redis yokken, yoklama, uçlar).
- `market-settings.int-spec` (gerçek veritabanı ve Redis, iki API örneği): kayıt ikinci örneğe Redis yayınıyla yansır; çakışma, kilitli alan, geçmiş, geri alma, sıfırlama, herkese açık farklar, denetim kaydı, yetki (FINANCE ve başka marketin ADMIN'i 403).
- Tüm entegrasyon testleri: 34 dosya, 173 test geçti. Test düzeneği artık analitik özet tablolarını da temizliyor (önceki günden kalan satır `analytics.int-spec`'i gün dönümünde bozuyordu).
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz. API birim testleri 1203 (dal kapsamı %82).
- `docker compose up --build` sağlıklı; göç `20270224090000_faz8l_market_settings` uygulandı; `GET /v1/markets/tr/settings` boş fark döndü, yönetim ucu girişsiz 401.

### 8l-1 — teknik borç

- Zamanlanmış (ileri tarihli) değişiklik ve ikinci onay yok (karar gereği).
- Web ve yönetim paneli farkları henüz okumuyor (8l-2'de yapıldı).

### 8k — kararlar ve bölümleme (ADR-0063)

Proje sahibinin kararları (17.12.2026):

- Ölçüm çerezsiz ve onaysız: aktif kullanıcı yalnızca giriş yapmış kullanıcılardan (HyperLogLog, kimlik saklanmaz); ilan görüntüleme toplam sayı, anonim ziyaretçi tekilleştirilmez. Çerez bandına analitik kategorisi eklenmez (8g notu bu kararla kapandı).
- Panoyu `FINANCE` ve `ADMIN` görür; yeni rol yok.

| Alt adım | Kapsam                                                                                                                                  | Durum |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 8k-1     | Yapılandırma, aktif kullanıcı ve görüntüleme sayımı (Redis), saatlik özet tabloları ve işi, yönetim analitik ucu                        | Tamam |
| 8k-2     | Yönetim paneli analitik sayfası (SVG grafikler, tablo görünümü, dönem ve kategori süzgeci), web ilan sayfası görüntüleme bildirimi, E2E | Tamam |

### 8k-2 — yapılanlar (ADR-0063)

- Yönetim paneli "Analitik" menüsü (`FINANCE`, `ADMIN`):
  - süzgeç satırı (son 7/30/90 gün, özel dönem, kategori yolu);
  - ölçü kartları ve önceki döneme göre değişim; aylık aktif kullanıcı;
  - günlük aktif kullanıcı (çizgi) ve günlük yeni ilan (sütun) grafikleri; SVG, ipucu fareyle ve klavyeyle;
  - dönüşüm hunisi; GMV'ye göre sıralı kategori kırılımı (alt kategoriye inilir, hareketsiz kategori gizlenir); günlük tablo.
- Yeni tasarım belirteci `--color-chart` (açık `#257de0`, koyu `#5b8cff`; palet denetiminden geçti).
- Web: ilan sayfası görünür olunca bir kez `/api/analytics/view` bildirir (aynı site; ilan sahibine yok).
- Çeviriler üç dilde (`admin.analytics`, `nav.analytics`).

### 8k-2 — doğrulama (17.12.2026)

- Birim testleri: yönetim paneli (sorgu, kısayol dönemi, adres, değişim, eksen üst sınırı, huni ve kırılım çubukları, menü yetkisi) ve web (bildirim gövdesi).
- `e2e/analytics.spec.ts` (compose yığını): ziyaretçi ve alıcı görüntülemesi ile sohbet panoya yansır; grafik ipucu (fare ve klavye); 7 günlük kısayol ve tablo; kategoriye inme ve geri dönme.
- Tüm E2E paketi: 41 test geçti.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.
- Pano ekran görüntüsüyle gözden geçirildi; bunun sonucunda hareketsiz kategori satırları gizlendi ve huni açıklamasına not eklendi.

### 8k-2 — teknik borç

- Panonun dışa aktarımı (Excel) yok.
- Yönetim panelinde koyu tema yok (grafik belirtecinin koyu değeri hazır).
- Grafiklerde yalnızca iki seri (aktif kullanıcı, yeni ilan); diğer günlük sayılar tabloda.
- `pnpm lint typecheck test build` aynı anda koşunca web `typecheck` bazen `.next/types` yarışına takılıyor; tekrar koşuda geçiyor.

### 8k-1 — yapılanlar (ADR-0063)

- Yapılandırma: market başına `analytics` (açık, en uzun dönem 90 gün, varsayılan 30 gün, özet saklama 730 gün).
- Aktif kullanıcı: global `ActivityInterceptor`, giriş yapmış her istekte kullanıcıyı günün HyperLogLog'una ekler (süreç içinde günde bir kez). Aylık tekil aktif kullanıcı son 30 günün birleşimi.
- İlan görüntüleme: `POST /v1/analytics/listing-views` (giriş gerektirmez, genel hız sınırı); yalnızca yayındaki ilan, yaprak kategorisine sayılır.
- Özet: `AnalyticsActiveDay`, `AnalyticsViewDay`; saatlik `analytics` kuyruğu dünü ve bugünü yazar (kayıtlı değerle büyüğü), saklama süresi dışını siler. Göç `20270217090000_faz8k_analytics` (CHECK kısıtları ve pano indeksleri).
- Pano ucu `GET /v1/admin/:market/analytics?from&to&category` (`FINANCE`, `ADMIN`):
  - toplamlar ve önceki eşit döneme göre değişim; aylık tekil aktif kullanıcı;
  - huni (görüntüleme → sohbet → ödenen sipariş, baz puan oranlar);
  - günlük seri; kategori kırılımı (kökler ya da seçilen kategorinin çocukları, isteğin dilinde ad).
- GMV: çevrim içi ödenen sipariş ödeme gününde, kapıda ödeme tamamlandığı gün; ürün bedeli, brüt; kapora hariç.

### 8k-1 — doğrulama (17.12.2026)

- Birim testleri: dönem kuralları, oran ve değişim, anahtarlar, sayım (tekilleştirme, aylık birleşim, Redis yokken), özet işi, kuyruk, pano hesapları (canlı ve tablo değerleri, kategori süzgeci ve kırılım, Redis boşaldığında), uçlar, interceptor.
- `analytics.int-spec` (gerçek veritabanı ve Redis): aktif kullanıcı, görüntüleme (taslak ve geçersiz kimlik sayılmaz), sohbet, ödenen sipariş, kategori süzgeci, özet işi, Redis boşaldıktan sonra tablodan okuma, yetki (kullanıcı, SUPPORT ve başka marketin FINANCE'ı 403), 90 günlük dönem sınırı.
- Tüm entegrasyon testleri: 33 dosya, 171 test geçti.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz. API birim testleri 1190 (dal kapsamı %82).
- `docker compose up --build` sağlıklı; göç `20270217090000_faz8k_analytics` uygulandı.

### 8k-1 — teknik borç

- Anonim ziyaretçinin tekil sayısı yok (karar gereği).
- Görüntüleme ucu doğrudan çağrılarak şişirilebilir; yalnızca genel hız sınırı var.
- Redis gün ortasında boşalırsa o günün kaybolan sayıları geri gelmez.
- Panonun dışa aktarımı (Excel) yok.

### 8j — kararlar ve bölümleme (ADR-0062)

Proje sahibinin kararları (17.12.2026):

- Yalnızca giriş yapmış kullanıcı talep açar (giriş yapamayan için DSA bildirimi ve yasal iletişim adresi var).
- Canlı destek penceresi tıklayınca yüklenir: önceden dış betik yok, çerez onayı gerekmez; yalnızca giriş yapmış kullanıcıya ve çalışma saatinde.
- Görevli yanıtından sonra kullanıcı 7 gün yazmazsa talep kapanır; kapanan talep bir kez 1–5 puanlanır.

| Alt adım | Kapsam                                                                                                                                                           | Durum |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 8j-1     | Yapılandırma, veri modeli, talep/ileti/ek, görevli masası (üstlenme, iç not, öncelik, kapatma), SLA, otomatik kapanma, bildirimler, canlı destek adapter'ı, KVKK | Tamam |
| 8j-2     | Web: Destek sayfaları (liste, yeni talep, yazışma, puan), sipariş sayfasından talep, canlı destek düğmesi; yönetim paneli destek masası; E2E                     | Tamam |

### 8j-1 — yapılanlar (ADR-0062)

- Yapılandırma: market başına `support`:
  - konular, kullanıcı başına 5 açık talep, 24 saat yanıt hedefi (SLA), 7 gün otomatik kapanma;
  - metin sınırları; ek sınırları (iletide 5 dosya, görsel ve PDF 10 MB);
  - canlı destek çalışma saatleri (hafta içi 09:00–18:00, market saat dilimi).
- Veri modeli: `SupportTicket` (market içinde artan numara, gösterim `D-000123`), `SupportMessage` (kullanıcı, görevli, sistem; görevli iç notu), `SupportAttachment`. Göç `20270210090000_faz8j_support` (CHECK kısıtları).
- Kullanıcı uçları (`/v1/support`, askıdaki ve kısıtlı hesaba da açık):
  - `POST uploads` (imzalı yükleme), `GET/POST tickets`, `GET tickets/:id`;
  - `POST tickets/:id/messages`, `POST tickets/:id/close`, `POST tickets/:id/rating`;
  - `GET live-chat` (pencere ayarı ve kimlik imzası ya da kapalı/saat dışı).
- Görevli masası (`/v1/admin/:market/support`, SUPPORT):
  - kuyruk (`unassigned`, `mine`, `open`, `closed`; konu süzgeci; süresi geçen sayısı);
  - ayrıntı (kullanıcı, bağlı sipariş ve ilan, iç notlar dahil iletiler);
  - üstlen / bırak, yanıt ve iç not, öncelik ve konu, kapatma (isteğe bağlı son yanıt).
  - Sahipsiz talebi yanıtlayan üstlenir; başkasının talebine yalnızca ADMIN yanıt verir.
  - Üstlenme, bırakma, güncelleme ve kapatma denetim kaydına yazılır.
- Ekler: görsel yeniden kodlanır (meta veri temizliği, WebP), PDF baş baytlarından doğrulanır ve indirme olarak verilir; kalıcı yer gizli.
- Saatlik iş (`support` kuyruğu): görevli yanıtından 7 gün sonra kullanıcı yazmadıysa talep kapanır.
- Bildirimler (üç dil, yeni `support` kategorisi; uygulama içi kapatılamaz): `supportReplied`, `supportClosed` (e-posta şablonlarıyla).
- Canlı destek: `LiveChatProvider` adapter'ı (`LIVE_CHAT_PROVIDER=dev|none`); HMAC-SHA256 kimlik imzası (`LIVE_CHAT_IDENTITY_SECRET`); geliştirme taklidi dış betik yüklemez.
- KVKK: dışa aktarımda talepler ve iletiler (iç notlar hariç); anonimleştirmede talepler ve ek dosyaları silinir.
- Yeni çeviri ad alanı `support` (hatalar, konular, durumlar, öncelikler, sistem iletileri); yeni yollar `accountSupport`, `accountSupportNew`, `accountSupportTicket`.

### 8j-1 — doğrulama (17.12.2026)

- Birim testleri: kurallar (dosya türü, PDF imzası, SLA, otomatik kapanma, çalışma saati iki saat diliminde), ek doğrulama ve taşıma, kullanıcı akışı, görevli masası, otomatik kapanma, canlı destek durumu ve imza, KVKK dışa aktarma ve silme.
- `support.int-spec` (gerçek veritabanı):
  - Ekli talep; sahte PDF ve yabancı anahtar reddi; başka kullanıcıya 404, kullanıcıya masa 403.
  - Kuyruk, üstlenme, iç not (kullanıcı görmez), öncelik, yanıt ve bildirim; kullanıcı yanıtı; kapatma; puan; denetim kaydı.
  - Açık talep sınırı; sahipsiz talebi yanıtlayan üstlenir; 7 gün sonra otomatik kapanma ve bildirim; canlı destek durumu.
- Tüm entegrasyon testleri: 32 dosya, 169 test geçti.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz. API birim testleri 1166 (dal kapsamı %82).
- `docker compose up --build` sağlıklı; göç `20270210090000_faz8j_support` uygulandı.

### 8j-1 — teknik borç

- Gerçek canlı destek aracı (Crisp, Intercom) sözleşmeyle eklenecek; şimdilik `dev` ve `none`.
- PDF eklerinde virüs taraması yok (dosya yalnızca indirilir, tarayıcıda açılmaz).
- Görevli ekleri yok (görevli yalnızca metin yazar).
- SLA saat bazlı; çalışma saatlerine göre işlemiyor.
- KVKK dışa aktarımında görevli iç notları yok; hukuki değerlendirme gerekiyor.
- Görevliye yeni talep bildirimi yok (kuyruk sayaçlarıyla izleniyor).

### 8j-2 — yapılanlar (ADR-0062)

- Proje sahibinin kararı (17.12.2026): canlı destek düğmesi her sayfada sağ altta yüzer; yalnızca giriş yapmış kullanıcıya çizilir ve tıklayınca yüklenir.
- Web, Hesabım > Destek (`/hesabim/destek`, `/profil/poddrazhka`, `/account/support`):
  - liste (açık / kapalı, sayfalı);
  - yeni talep (konu, başlık, açıklama, en çok 5 görsel veya PDF; dosyalar seçilince imzalı adrese yüklenir);
  - yazışma (görevli "Argus Destek" olarak görünür, ekler, otomatik kapanma tarihi, yanıt, kapatma, 1–5 puan ve yorum).
- Sipariş sayfasında "Destek talebi aç" (sipariş bağlı, konu `ORDER`); hesap menüsü ve alt bilgide Destek bağlantısı.
- Canlı destek düğmesi: düğmeye basılınca durum sorulur; açıksa pencere (geliştirmede taklit panel), saat dışıysa çalışma saatleri ve talep bağlantısı. Escape ile kapanır.
- Bildirim bağlantısı `supportReplied` / `supportClosed` talep sayfasına gider.
- Yönetim paneli "Destek" menüsü (SUPPORT, ADMIN):
  - kuyruk (atanmamış, benim, açık, kapalı; konu süzgeci; sayaçlar; süresi geçen rozeti);
  - talep ekranı (iç notlar ayrı renkte, kullanıcı ve bağlı sipariş/ilan, üstlen/bırak, yanıt veya iç not, öncelik ve konu, kapatma).
  - Düğmeler API'nin `actions` listesine göre çizilir.
- Çeviriler üç dilde (`web.support`, `admin.support`, menü ve alt bilgi anahtarları).

### 8j-2 — doğrulama (17.12.2026)

- Birim testleri: web (ek doğrulama, liste ve sayfa parametreleri, sistem iletisi, çalışma günü aralığı, bildirim hedefi) ve yönetim paneli (kuyruk parametreleri, öncelik rozeti, menü yetkisi).
- `e2e/support.spec.ts` (compose yığını): canlı destek düğmesi açılır ve talep sayfasına götürür; ekli talep; görevli kuyrukta görür, üstlenir, iç not ve yanıt yazar; kullanıcı iç notu görmez, otomatik kapanma tarihini görür, yanıtlar, kapatır; yıldızsız puan reddedilir, 5 yıldız ve yorum; görevli puanı görür.
- Tüm E2E paketi (yerel, 40 test): 38 geçti. `admin-moderation` tek başına geçti (sıra bağımlı kararsızlık). `ads` yerel yığında aynı gün tekrar koşulunca kalıyor: önceki koşuların kampanyaları yayında kalır, gösterim eski kampanyaya düşer. Destek değişikliğiyle ilgisiz; CI temiz yığında tüm paketi koşar.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz.
- `docker compose up --build` sağlıklı.

### 8j-2 — teknik borç

- Mobil destek ekranları ve canlı destek düğmesi Faz 9'da.
- Kullanıcının talep listesinde ve görevli kuyruğunda metin araması yok.
- ~~`e2e/ads.spec.ts` aynı veritabanında aynı gün tekrar koşulamıyor~~ 8m-2'de giderildi, T4'te doğrulandı.
- Yönetim panelinde ek dosyaları yeni sekmede açılır; önizleme yok.

### 8i — kararlar ve bölümleme (ADR-0061)

Proje sahibinin kararları (17.12.2026):

- Yalnızca alıcı satıcıyı puanlar; yorum hemen görünür, satıcı bir kez yanıtlar.
- Hak: tamamlanan sipariş ve ödemeden sonra iadeyle kapanan sipariş (satıcı kaynaklı iade; alıcının kendi vazgeçmesi ve kaporadan vazgeçme hariç).
- Biçim: tek 1–5 yıldız ve isteğe bağlı yorum.

| Alt adım | Kapsam                                                                                                                                       | Durum |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 8i-1     | Yapılandırma, veri modeli, yorum hakkı, yazma/düzenleme/yanıt/şikâyet, tarama, moderasyon API'si, istatistik, güven puanı, bildirimler, KVKK | Tamam |
| 8i-2     | Web: sipariş sayfasında yorum kartı, profil ve mağaza sayfasında puan ve yorumlar; yönetim paneli yorum kuyruğu; E2E                         | Tamam |

### 8i-2 — yapılanlar (ADR-0061)

Proje sahibinin kararı (17.12.2026): satıcı yanıtını yalnızca sipariş sayfasından verir.

- Sipariş sayfası: "Değerlendirme" kartı.
  - Alıcı yıldız ve yorum yazar, süresinde düzenler.
  - Bekleyen ve gizlenen yorum uyarıları.
  - Satıcı yorumu görür ve bir kez yanıtlar.
- Profil ve mağaza sayfası:
  - Başlıkta yıldız, ortalama ve sayı.
  - Değerlendirmeler bölümü: dağılım, yıldız süzgeci, maskeli ad, satıcı yanıtı, sayfalama.
  - Oturum açmış ziyaretçi için şikâyet formu.
- İlan sayfasındaki satıcı kartında yıldız ve yorum sayısı.
- Yönetim paneli: MODERATOR menüsünde "Yorumlar" kuyruğu; satır içinde Yayınla / Gizle / Yanıtı kaldır.
- Yeni metinler üç dilde: `web.reviews`, `admin.reviews`, menü; istemci çevirilerine `review` ad alanı.

### 8i-2 — doğrulama (17.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz.
- Web ve admin birim testleri: yıldız süzgeci, dağılım yüzdesi, yıldız yuvarlama, sorgu ve imleç; admin karar listesi.
- E2E 39/39. Yeni `reviews.spec`:
  - Elden teslimle tamamlanan siparişte alıcının yıldızsız gönderimi ve telefon numaralı yorumu reddedilir.
  - Alıcı 4 yıldız yazar, 5'e düzenler; satıcı yanıtlar; alıcı artık düzenleyemez.
  - Profilde maskeli ad, yanıt, dağılım ve boş süzgeç görünür; kendi profilinde şikâyet yok.
  - Başka kullanıcı şikâyet eder; moderatör kuyrukta görür ve gizler; yorum profilden kalkar.
- `docker compose up --build` sağlıklı.

### 8i-2 — teknik borç

- Mağaza sayfasının yorum bölümü E2E'de yok (aynı bileşen profilde sınanıyor).
- Arama sonucu kartlarında satıcı puanı gösterilmiyor.
- Mobil ekranlar Faz 9'da.

### 8i-1 — yapılanlar (ADR-0061)

- Yapılandırma: market başına `reviews` (30 gün süre, 48 saat düzenleme, en az 3 yorumla ortalama, metin sınırları, önbellek) ve güven puanında `ratingPenaltyMax` (20).
- Veri modeli: `Review` (sipariş başına bir; 1–5 CHECK; `PUBLISHED`/`PENDING`/`HIDDEN`; tek yanıt) ve `ReviewReport` (başka marketten şikâyet). Göç `20270203090000_faz8i_reviews`.
- Yorum hakkı (`reviewDeadline`): tamamlanan (kaporadan vazgeçme hariç) ve satıcı kaynaklı iadeyle kapanan siparişler; kapanıştan 30 gün.
- Uç noktalar:
  - `GET/POST/PATCH /v1/orders/:id/review` (kart, yazma, düzenleme; askıda ve kısıtlı hesap yazamaz).
  - `POST /v1/reviews/:id/reply`, `POST /v1/reviews/:id/report`.
  - `GET /v1/users/:id/reviews` (liste, yıldız süzgeci, dağılım; yazar adı maskeli).
  - `GET/POST /v1/admin/:market/reviews` (MODERATOR kuyruğu; yayınla, gizle, yanıtı kaldır; denetim kaydı).
- Tarama: iletişim bilgisi ve BLOCK kuralı reddedilir; REVIEW kuralı yorumu onaya bırakır; satıcı yanıtında şüpheli ifade de reddedilir.
- Profil: `stats.rating` ve `stats.reviewCount` dolu; düşük ortalama (4 altı) güven puanını düşürür.
- Bildirimler (üç dil): `reviewRequest` (alıcının onayı dışında tamamlanan sipariş), `reviewReceived`, `reviewReply`.
- KVKK: dışa aktarımda yorumlar ve şikâyetler; anonimleştirmede yorum metni ve yanıtlar silinir, yıldız kalır, şikâyetler her markette silinir.
- Yeni çeviri ad alanı `review` (hatalar, şikâyet nedenleri).

### 8i-1 — doğrulama (17.12.2026)

- Birim testleri: yorum hakkı, düzenleme süresi, istatistik, ceza, ad maskeleme, güven puanı cezası, değerlendirme çağrısı, KVKK dışa aktarma ve silme.
- `reviews.int-spec` (gerçek veritabanı):
  - Yazma, tarama retleri, düzenleme, satıcı yanıtı ve sonrası kilit, liste ve dağılım, profil ortalaması.
  - Hak: satıcı kaynaklı iade evet; elden teslimde alıcı iptali, kaporadan vazgeçme ve süresi dolan hayır.
  - Şüpheli metin onaya düşer; şikâyet kuralları; moderatör kuyruğu, yayınla ve gizle; ortalamadan çıkma; denetim kaydı.
- Tüm entegrasyon testleri: 31 dosya, 166 test geçti.
- `pnpm lint typecheck test build i18n:check`: 38/38 yeşil; `pnpm format:check` temiz. API birim testleri 1123 (dal kapsamı %81,8).
- `docker compose up --build` sağlıklı; göç `20270203090000_faz8i_reviews` uygulandı.

### 8i-1 — teknik borç

- Mağaza çalışanı satıcı adına yanıt veremez (uç temsile kapalı).
- Gizlenen yorumun yazarına gerekçe bildirimi yok (8m-1'de yapıldı, ADR-0065).
- Arama sonuçlarında satıcı puanına göre sıralama veya süzgeç yok.

### 8h — kararlar ve bölümleme (ADR-0060)

Proje sahibinin kararları (12.12.2026):

- Tutar: satıcı ilanda belirler; sınırlar market ayarında (fiyatın %1–%10'u; TR 1.000–250.000 ₺, BG 50–12.500 €).
- Serbest bırakma: satıcı noter/tapu randevusunu girer; randevudan sonra alıcı onaylar veya 72 saat dolunca kapora satıcıya geçer.
- Vazgeçme: alıcı vazgeçerse kapora satıcıya; satıcı vazgeçerse veya 14 günde randevu girmezse alıcıya iade.
- Ücret: alıcıdan sabit hizmet bedeli (TR 250 ₺, BG 15 €); satıcıdan komisyon yok.
- Araç ve emlak kategorilerinde tam tutarlı güvenli ödeme kapanır, yerine kapora gelir. Alıcı KYC 2 ister.

| Alt adım | Kapsam                                                                                                                                | Durum |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 8h-1     | Yapılandırma, veri modeli, ilan kaporası, kapora siparişi, randevu, durum makinesi, zamanlayıcılar, bildirimler, uyuşmazlık sebepleri | Tamam |
| 8h-2     | Web: ilan sihirbazında kapora, "Kapora öde" ve ödeme sayfası, sipariş sayfasında randevu/onay/vazgeçme; yönetim paneli; E2E           | Tamam |

### 8h-2 — yapılanlar (ADR-0060)

- Sihirbaz: kapora kategorisinde "Kapora ile satış" kutusu, tutar alanı ve fiyata göre aralık ipucu; aralık dışı ve çok düşük fiyat uyarısı; Güvenli Öde kapanınca kapora gönderilmez.
- İlan sayfası: "<tutar> kapora öde" düğmesi ve kalan tutar notu; teslim seçenekleri kategoriye göre (`checkoutFulfillments`).
- Ödeme sayfası: "Kapora öde" başlığı, adres yok, kurallar kutusu, kapora + hizmet bedeli dökümü; KYC 2 eksikse Doğrulama sayfasına bağlantı.
- Sipariş sayfası:
  - Randevu kartı (tür, tarih-saat, yer notu, kurallar).
  - Satıcıya randevu formu; market saat diliminde, sınırlı tarih aralığı, kalan değişiklik hakkı.
  - Alıcıya "Satış gerçekleşti, onayla" ve onaylı "Satıştan vazgeç".
  - Kapora ilerleme adımları ve süre satırları; geçmişte randevu olayları.
- Uyuşmazlık formunda kapora sebepleri ("satış olmadı" kanıtsız); finans raporunda "Kapora" etiketi.
- Yeni metinler üç dilde (`web.wizard.delivery.deposit`, `web.listingPage.depositPay`, `web.orders.appointment`, `web.orders.checkout.deposit` vb.).

### 8h-2 — doğrulama (17.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil; `pnpm format:check` temiz.
- Web birim testleri: saat dilimi dönüşümü (İstanbul, Sofya kış/yaz, geçersiz tarih), kalan değişiklik, kapora teslim seçenekleri, kapora süre satırları, kapora uyuşmazlık sebepleri.
- `docker compose up --build` sağlıklı.
- E2E 38/38. Yeni `deposits.spec`:
  - Satıcı Clio ilanında kapora girer; aralık altı tutar uyarılır.
  - Alıcı düğmede 20.000 ₺ görür; KYC 1 iken ödeme sayfası doğrulama bağlantısı verir; kimlik + IBAN sonrası 20.250 ₺ öder.
  - Satıcı noter randevusunu girer; alıcı randevuyu görür ve onaylı vazgeçer; sipariş tamamlanır, ilan yeniden yayında.

### 8h-2 — teknik borç

- Kapora alıcısı için KYC 2 IBAN da istiyor (seviye modeli); yalnızca kimlik isteyen ayrı bir koşul gerekirse ayar eklenmeli.
- Randevu saati ve onay süresi için zaman ilerletmeli E2E yok (API entegrasyon testi kapsıyor).
- Mobil uygulamada kapora akışı yok.

### 8h-1 — yapılanlar (ADR-0060)

- Yapılandırma (`packages/config`): market başına `deposit` (kategoriler, oran ve mutlak sınırlar, hizmet bedeli, alıcı KYC seviyesi, randevu süreleri, onay süresi, değişiklik sınırı); `isDepositCategory`, `depositBounds`, `quoteDeposit`. `safePaymentAllowed` emlağı da kapsar.
- Veri modeli (`20270127090000_faz8h_deposits`): `Fulfillment.DEPOSIT`, `DisputeReason.DEAL_NOT_COMPLETED`, `AppointmentKind`; `Listing.depositMinor` (CHECK > 0); `Order.appointmentAt/Kind/Note/Changes/ReminderAt` (CHECK ≥ 0) ve `(status, appointmentAt)` dizini.
- İlan: `depositMinor` alanı; tam doğrulamada kapora kuralları (`depositIssues`); Güvenli Öde kapanınca kapora silinir; görünümde `deposit`.
- Sipariş: kapora kategorisinde yalnızca `DEPOSIT` (`payment.errors.depositOnly`); teklif kabul edilmez; alıcı KYC 2; kapora dökümü; ilan rezerve.
- Durum makinesi: `paid` kaporada randevu süresini başlatır; `appointmentPassed` (PAID → DELIVERED, onay süresi 72 saat); `depositForfeited` (alıcı, PAID/DELIVERED → COMPLETED, kapora satıcıya, ilan yeniden yayında); `cancelledByBuyer` kaporada kapalı; kapora uyuşmazlık açılabilen teslim şekillerinde.
- Uçlar: `PUT /v1/orders/:id/appointment` (satıcı; iyimser kilit; `appointmentSet`/`appointmentChanged` olayı; değişiklik sınırı `payment.errors.rescheduleLimit`), `POST /v1/orders/:id/deposit/forfeit` (alıcı). Sipariş görünümünde `appointment` ve `appointment` / `depositForfeited` işlemleri.
- Zamanlayıcılar: randevusu geçen siparişler ve randevu hatırlatması (iki tarafa bir kez).
- Bildirimler üç dilde (uygulama içi, e-posta; `depositPaid` SMS de): `depositPaid`, `depositAppointment`, `depositAppointmentSoon`, `depositDue`, `depositForfeited`.
- Uyuşmazlık: kaporada sebepler "satış olmadı" (kanıt isteğe bağlı) ve "ilandan farklı"; iade kargosu yok.

### 8h-1 — doğrulama (12.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil; `pnpm format:check` temiz.
- Birim testleri: config (kategori eşleşmesi, sınırlar, döküm, şema), ilan kapora kuralları, API 1080/1080.
- API entegrasyon testleri 163/163. Yeni `deposits.int-spec`:
  - Kapora kategorisinde elden teslim 409; KYC 1 alıcı 403; KYC 2 ile döküm (20.000 ₺ + 250 ₺).
  - Ödeme → satıcıya `depositPaid`; alıcı iptal edemez, yalnızca vazgeçer.
  - Randevu: alıcı giremez; geçmiş ve 30 günden sonraki tarih 400; iki değişiklikten sonra 409; otomatik iade kalkar.
  - Hatırlatma bir kez iki tarafa; randevu geçince DELIVERED, 72 saat onay; alıcı onayı → ilan satıldı, satıcıya 20.000 ₺, komisyon hesabına 250 ₺, defter dengede.
  - Alıcı vazgeçer → kapora satıcıya, ilan yeniden yayında; satıcı vazgeçemez.
  - Randevu girilmezse 14 gün sonra hizmet bedeliyle iade.
  - "Satış olmadı" kanıtsız açılır, iade kargosu istenmez, satıcı kabulüyle iade.
- Mevcut araç ilanı testleri kapora alanıyla güncellendi.

### 8h-1 — teknik borç

- Güvenli Öde'li eski araç ilanları kapora girilene kadar satın alınamaz (veri taşıması yok; geliştirme verisi).
- Randevu resmî kayıtla (noter, TKGM) doğrulanmıyor; bildirimlerde randevu tarihi yok.
- Randevu geçtikten sonra satıcının vazgeçme yolu yok; alıcı sorun bildirir.
- Mobil uygulamada kapora akışı yok.
- Hukuki: cayma parası niteliği (TBK md. 178) ve noter güvenli ödeme sistemiyle ilişki hukukçuyla netleştirilmeli (ADR-0060).

### 8g — kararlar ve bölümleme (ADR-0059)

Proje sahibinin kararları (12.12.2026):

- Kaynak: ikisi birden. Doğrudan satılan kampanyalar ve reklam ağı (Google).
- Yerler: ana sayfa bandı, kategori sayfası üstü, ilan sayfası yan alanı. E-pin/oyun bölümünde üst banner, sol/sağ banner, pop-up, vitrin üstü ve altı kare alanlar. Genel sitede ilk açılış pop-up'ı.
- Ödeme sözleşme ve faturayla; sistemde para yok, yalnızca gösterim/tıklama raporu.
- Hedefleme yalnızca bağlamsal (sayfa, kategori, dil).
- Ayrı yerler: her yer yapılandırmada ya ağa ya doğrudan satışa aittir. Doğrudan kampanya ağın yerine verilemez; ağın boş yeri doldurulmaz. Pop-up her zaman doğrudan satıştır (AdSense pop-up'a izin vermez).
- Varsayılan atama: `LISTING_SIDE`, `DIGITAL_LEFT`, `DIGITAL_RIGHT` reklam ağına; diğerleri doğrudan satışa.
- Kampanyaları `ADMIN` yönetir, raporu `FINANCE` alır. Pop-up mobilde küçük ve 3 saniye gecikmeli. Çerez onay bandı Faz 9'dan bu adıma alındı.

| Alt adım | Kapsam                                                                                                           | Durum    |
| -------- | ---------------------------------------------------------------------------------------------------------------- | -------- |
| 8g-1     | Yapılandırma, veri modeli, sunum/gösterim/tıklama uçları, yönetim API'si ve paneli, finans raporu                | Tamam    |
| 8g-2     | Web yerleri, pop-up'lar, dijital bölüm bannerları ve kareleri, DSA kutusu, çerez onayı, ağ adapter'ı (stub), E2E | Bekliyor |

### 8g-2 — yapılanlar (ADR-0059)

Karar (12.12.2026): çerez bandında iki kategori, zorunlu ve reklam. Analitik kategorisi 8k'da eklenecekti; 8k'da ölçüm çerezsiz yapıldığı için eklenmedi (ADR-0063).

- API: `GET /v1/search/showcase?category=` (kategori ağacına göre bölüm vitrini); sunulan reklam görselinde biçimin CSS boyutu.
- Web:
  - `AdArea`: yer kaynağı yapılandırmadan; doğrudan yerde API reklamı, ağ yerinde yalnızca ağ bileşeni, boş yer çizilmez.
  - Ana sayfa `HOME_TOP`; kategori `CATEGORY_TOP`; ilan yan sütunu `LISTING_SIDE`.
  - Dijital bölüm: `DIGITAL_TOP`, 1536 px üstünde sol/sağ dikey banner, ilk sayfada bölüm vitrini ve üstünde/altında kareler.
  - "Reklam" etiketi ve "Neden bu reklamı görüyorum?" kutusu (reklamveren, ödeyen, neden, profil yok).
  - Gösterim: yarısı 1 sn görünürse; `sendBeacon` ile `/api/ad/impressions` (yalnızca aynı site). Tıklama: `/api/ad/<jeton>` → API → 302, `rel="sponsored"`.
  - Pop-up: `SITE_POPUP` / `DIGITAL_POPUP`, yerel `<dialog>`, 24 saatte bir, mobilde mobil görselle 3 sn sonra; çerez tercihi verilmeden açılmaz; yalnızca gezinme sayfalarında.
  - Reklam ağı: `AD_NETWORK` (`off | stub | adsense`), `ADSENSE_CLIENT`, `ADSENSE_UNITS`; compose'da `stub`. Yalnızca reklam çerezine onayla çizilir.
  - Çerez bandı: zorunlu + reklam (varsayılan kapalı), kabul/ret eşit, ayarlar; `argus_consent` çerezi (sürümlü, 180 gün); alt bilgide "Çerez tercihleri".
- Yönetim paneli: görsel dosyası alanı ayrı etiket ve açıklamayla (erişilebilirlik).
- E2E: varsayılan tarayıcı durumu "reklam çerezleri reddedildi" (`e2e/consent-rejected.json`); bant kendi testinde boş durumla açılır.

### 8g-2 — doğrulama (12.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil; `pnpm format:check` temiz.
- Birim testleri: API 1077/1077, web 132/132 (yeni: sayfa yerleri, dijital anahtar, yer kaynağı, çerez değeri, ağ ayarı ve varsayılanlar, pop-up sıklığı, jeton ve hedef denetimi), yönetim paneli 65/65.
- API entegrasyon testleri 159/159.
- `docker compose up --build` sağlıklı.
- E2E 37/37. Yeni `ads.spec`:
  - Yönetici abonelik kategorisine hedefli kampanya açar; ağın yeri formda yok, ayrı kutuda.
  - Üç biçimde görsel; eksik biçim uyarısı kalkar; yayın.
  - Sitede pop-up açılır ve kapanır, yeniden yüklemede açılmaz; üst banner ve kare görünür; "Neden" kutusunda reklamveren, ödeyen ve kategori nedeni.
  - Tıklama 302 ile reklamverene; dikey ağ yeri onaysız yok, reklam çerezine onayla gri kutu.
  - Yönetimde günlük tabloda gösterim.
  - Çerez bandı ilk ziyarette açık; ret çerezde saklanır; alt bilgiden ayarlar açılır.

### 8g-2 — teknik borç

- AEA'da Google reklamı için sertifikalı CMP (IAB TCF) gerekiyor; kendi bandımız TCF sinyali üretmiyor. Seçim ve sözleşme açık.
- Sitede CSP yok; AdSense açılınca izin listesi (googlesyndication, doubleclick) ile CSP eklenmeli.
- Çerez tercihi yalnızca tarayıcıda; giriş yapmış kullanıcının tercihi rıza kaydına (Consent) yazılmıyor.
- Mobil uygulamada reklam ve onay ekranı yok.
- Bot süzme ve tıklama anomali tespiti yok (8g-1'den).

### 8g-1 — yapılanlar (ADR-0059)

- Yapılandırma (`packages/config`): on yer (`AD_SLOTS`), IAB biçimleri ve yer başına masaüstü/mobil biçim. Market başına `ads`: yer → kaynak (`DIRECT`/`NETWORK`; pop-up ağa verilemez), dijital kök, pop-up sıklığı 24 saat, mobil gecikme 3 sn, kare sayısı 3, tekilleştirme 60 dk, önbellek 60 sn.
- Veri modeli (`20270120090000_faz8g_ads`): `AdCampaign`, `AdCreative`, `AdDailyStat`; ağırlık, dönem, sınır ve sayaç CHECK kısıtları; `ReportKind.ADS`. Yeni ortam değişkeni `AD_TOKEN_SECRET`.
- API (`ads` modülü):
  - `GET /v1/ads`: yalnızca doğrudan yerler; yer, dönem, sınır, dil ve kategori (alt kategoriler dahil) süzgeci; ağırlıklı seçim, sayfada kampanya tekrarı yok; imzalı jeton (HMAC, 24 saat) ve DSA bilgisi (reklamveren, ödeyen, neden).
  - `POST /v1/ads/impressions` ve `/clicks`: jeton doğrulanır; cihaz veya IP + tarayıcı özetiyle tekilleştirme; Redis yoksa sayılmaz; hedef adres veritabanından.
  - Yönetim (`ADMIN`): seçenekler, kampanya listesi/ayrıntısı/oluşturma/güncelleme, durum (eksik biçimde yayına alınamaz, arşiv salt okunur), görsel yükleme (JPEG/PNG/WebP, 2 MB, boyut biçimin 1× veya 2×'i, WebP'ye çevrilip `public/ads/` altına), hedef adres yalnızca https ve sahte site listesinde değil, günlük istatistik. Denetim kaydı beş yeni eylemle.
- Finans raporu `ADS`: kampanya özeti (reklamveren, ödeyen, sözleşme, gösterim, tıklama, tıklama oranı) ve yer bazında günlük sayfa.
- Yönetim paneli: "Reklam alanları" (yalnızca `ADMIN`): durum sekmeleri, kampanya listesi, ağın yerleri kutusu, yeni kampanya formu; kampanya ekranında durum düğmeleri, eksik biçim uyarısı, görsel önizleme/ekleme/kaldırma, düzenleme formu ve günlük tablo. Finans raporu formunda "Reklam" türü. Server Action gövde sınırı 3 MB.
- Ayrıca: Redis yokken `MessagingGateway` kapanışındaki sahipsiz "Connection is closed" reddi giderildi (adaptörün beklemediği komut sözlerine boş yakalayıcı).

### 8g-1 — doğrulama (12.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- Birim testleri: API 1077/1077 (yeni: jeton, seçim, sunum ve sayım, yönetim servisi gerçek sharp görselleriyle, uçlar, rapor), işlenmemiş ret yok. Yönetim paneli form ayrıştırıcıları ve menü testi.
- API entegrasyon testleri 159/159. Yeni `ads.int-spec`:
  - Ağın yerine kampanya 422; görselsiz yayına alma 409; yanlış boyut 422.
  - BILLBOARD ve 2× LEADERBOARD görselleriyle yayın; WebP herkese açık adres; denetim kaydı.
  - Kategorisiz sayfada kategori hedefli kampanya yok; e-pin sayfasında yalnızca `HOME_TOP` döner (`LISTING_SIDE` ağın).
  - Aynı cihazda tek gösterim, başka cihazda ikinci; tıklama hedefi; bozuk jeton ve başka market 404.
  - Günlük istatistik; finans `ADS` raporu Excel'de kampanya ve sözleşme; finans görevlisine yönetim uçları 403.
  - Durdurulan kampanya seçilmez.

### 8g-1 — teknik borç

- Web gösterimi, pop-up'lar, çerez onayı ve ağ adapter'ı 8g-2'de tamamlandı.
- Tıklama sahtekârlığına karşı yalnızca tekilleştirme var; bot süzme ve anomali tespiti yok.
- AEA'da Google reklamı için sertifikalı CMP (IAB TCF) gerekiyor; seçim ve sözleşme açık.
- Kampanya ekranında ön izleme yalnızca görsel; yer içinde canlı ön izleme yok.

### 8f — kararlar ve bölümleme (ADR-0057)

Proje sahibinin kararları (12.12.2026):

- Kota yalnızca vasıta ve emlakta; planı olmayan satıcı her birinde en çok 3 aktif ilan. Diğer kategoriler sınırsız.
- Peşin dönem (1/3/12 ay), kart veya cüzdan; satıcı isterse cüzdandan otomatik yenileme.
- Faydalar: mağaza sayfası ve rozet, yüksek kota, aylık doping kredisi, çalışan hesapları.
- Çalışan: ilan ve mesaj; sipariş, para ve abonelik yalnızca sahipte.
- Kota aşımında fazladaki ilanlar süresi dolana kadar kalır; sınırın altına inene kadar yeni yayın ve yenileme yok.
- E-pin bayisi API'si ayrı adıma bırakıldı.

| Alt adım | Kapsam                                                                                        | Durum |
| -------- | --------------------------------------------------------------------------------------------- | ----- |
| 8f-1     | Vitrin, abonelik alımı (kart + cüzdan), otomatik yenileme işi, kota, arama, fatura, yönetim   | Tamam |
| 8f-2     | Aylık dahil doping kredisi, çalışan hesapları                                                 | Tamam |
| 8f-3     | Web: Mağazam, mağaza sayfası, kartta mağaza adı, "sadece mağazalar" süzgeci, kota hatası; E2E | Tamam |

### 8f-1 — yapılanlar

- Yapılandırma: market başına `stores` (ücretsiz kota, planlar ve dönem fiyatları, hatırlatma 7 gün, yenileme 1 gün önce). Planlar `gallery`, `realEstateOffice`, `epinDealer`; fiyatlar yer tutucu. Yeni sayfa yolları `accountStore` ve `store`.
- Veri modeli (`20270106090000_faz8f_stores`): `Store`, `StoreSubscription`, `StorePurchase`, `SUBSCRIPTION_REVENUE`, `InvoiceLineKind.SUBSCRIPTION`; vitrin ve abonelik değişiminde satıcıyı arama outbox'ına yazan tetikleyici.
- API (`stores` modülü):
  - `GET/PUT /v1/me/store`, logo ve kapak yükleme; `POST /v1/me/store/subscriptions` (`Idempotency-Key`), `PATCH /v1/me/store/subscriptions/:plan` (otomatik yenileme). Yazma uçları KYC 3 ve kısıtlı hesapta kapalı.
  - `GET /v1/stores/:slug`: yalnızca etkin abonelikte.
  - Kart: `chargeDirect` ve bildirimle tamamlama (webhook önce doping, sonra abonelik alımına bakar). Cüzdan: ortak `reserveWalletBalance` (doping de buna taşındı).
  - Saatlik iş: otomatik yenileme, bitiş hatırlatması, bitiş bildirimi (`storeExpiring`, `storeRenewed`, `storeRenewalFailed`, `storeExpired`; uygulama içi ve e-posta, üç dilde).
  - Finans (`FINANCE`): abonelik listesi, satışlar, gerekçeli uzatma ve iptal (denetim kaydı).
- Kota: yayına gönderme, yeniden etkinleştirme ve yenilemede; satıcı satırı kilitli, yayında, incelemede ve siparişteki ilanlar sayılır. Hata `listing.errors.quotaExceeded`.
- Arama: eşleme sürümü 3 (`storeSlug`, `storeName`, `storeUntil`), `store=true` süzgeci, kartta `store`.
- Fatura: abonelik satırı ("Mağaza aboneliği: Galeri (3 ay)"), "Abonelik alımı" referansı ve iade notu. Finans panosunda abonelik geliri serisi; mutabakatta kartla ödenen abonelikler.
- Gizlilik: anonimleştirmede vitrin, görseller ve abonelik durumu silinir; alımlar kalır.
- Yönetim paneli: Mağaza abonelikleri sayfası (etkin, biten, satışlar; uzatma ve iptal formları).

### 8f-1 — doğrulama (12.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil.
- Birim testleri: API 1029/1029, dal kapsamı %81,81 (yeni: plan ve süre hesabı, kota, vitrin, kart ve cüzdan alımı, webhook, yenileme işi, finans eylemleri, uçlar, arama kaynağı, fatura satırı ve PDF, bildirim metinleri). Yönetim paneli 61/61.
- API entegrasyon testleri 157/157. Yeni `stores.int-spec`:
  - Bireysel satıcı vitrin açamaz; vitrinsiz abonelik 409.
  - Ücretsiz kotada dördüncü ilan etkinleştirilemez; abonelikten sonra etkinleşir.
  - Tetikleyici satıcının ilanlarını yeniden dizinletir; `store=true` süzgeci ve kartta mağaza adı.
  - Mağaza sayfası; kartla ikinci plan (geliştirme ödeme sayfası `purpose: 'store'`); defter dengesi.
  - Otomatik yenileme ve bildirim; aylık faturada iki abonelik satırı.
  - Finans listesi, satışlar, uzatma ve iptal; moderatör 403. İptalden sonra sayfa 404 ve kota 3'e döner.
- `docker compose up --build` sağlıklı; dizin sürüm 3 ile iki markette sorunsuz kuruldu.
- E2E 34/34 (kota mevcut akışları bozmadı).

### 8f-1 — teknik borç ve açık sorular

- Web ekranları 8f-3'te tamamlandı; geliştirme ödeme sayfası abonelik ödemesinden sonra Mağazam'a dönüyor.
- Mağaza adı ve tanıtımı otomatik moderasyondan geçmiyor; adres değişince eski adres yönlendirilmiyor.
- ~~Ödenmeyen `PENDING` kart alımları için zaman aşımı işi yok (doping ile ortak).~~ T2-1'de bakım işi temizler (ADR-0086).
- Fiyatlar yer tutucu; iade edilmezlik hukukçuyla netleşmeli.

### 8f-3 — yapılanlar (ADR-0057, ADR-0058)

- Mağazam (`/hesabim/magaza`):
  - Mağaza bilgileri; adres addan önerilir (resmî Bulgarca transliterasyonla). Logo ve kapak yükleme.
  - Paket alımı: plan ve süre seçimi, kart veya cüzdan. Kartta geliştirme ödeme sayfası Mağazam'a döner (`purpose: 'store'`).
  - Paketler ve otomatik yenileme, kota kullanımı, aylık doping kredisi, paket ödemeleri.
  - Ekip: koltuk, çalışanlar, tek seferlik gösterilen davet kodu, bekleyen davetler, çıkarma. Etkinlik kaydı sayfalı; ilan ve sohbet bağlantılı.
  - Çalıştığım mağazalar: kodla katılma, ayrılma, "mağaza adına çalış".
- Mağaza adına çalışma:
  - Seçim httpOnly çerezde tutulur (`__Host-argus_act_as`, 30 gün; çıkışta silinir).
  - BFF `X-Act-As` başlığını yalnızca temsil edilebilen API yollarına ekler (API listesinin aynası). Sitenin geri kalanı çalışanın kendi hesabıdır.
  - Her sayfanın üstünde bant: mağaza adı ve "Kendi hesabıma dön". Üyelik geçersizse uyarı.
  - İlanlarım'da doping ve stok bağlantıları gizlenir (sahibin işi).
- Herkese açık mağaza sayfası (`/magaza/[slug]`): SSR, hreflang ve canonical; kapak, logo, rozet, kategoriler, tanıtım, satıcının ilanları.
- Arama: "Yalnızca mağazalar" süzgeci (`store=1`); ilan kartında mağaza adı rozeti (arama, ana sayfa, son bakılanlar).
- Doping ekranında "Mağaza kredisinden öde" seçeneği; kredi yetmezse kapalı.
- Kota aşımı: yayınlama ve yeniden etkinleştirme hatasında "Mağaza paketlerini gör" bağlantısı.
- Hesap menüsüne "Mağazam".

### 8f-3 — doğrulama (12.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. Web birim testleri 125/125 (yeni: temsil edilebilen yollar, çerez, adres önerisi, plan seçimi, etkinlik hedefi, kota hatası, arama süzgeci, kredi yöntemi, geliştirme ödeme amacı).
- `docker compose up --build` sağlıklı.
- Yeni E2E `stores.spec`:
  - kurumsal başvuru ve risk onayı,
  - mağaza bilgileri ve kartla e-pin bayisi paketi,
  - herkese açık mağaza sayfası,
  - "yalnızca mağazalar" aramasında mağaza adı,
  - e-pin ilanında krediyle doping (kredi 250 → 171 TL),
  - davet kodu, katılım, mağaza adına İlanlarım (doping ve stok bağlantısı yok), sahibin ekip ekranı, kendi hesabına dönüş.
- Tam E2E 34/35 + 35/35 kapsam: iki tam koşuda üç farklı test birer kez kırıldı (dijital hesap devri sohbeti ve BG bildirim rozeti, API testleriyle eşzamanlı koşuda; yönetim moderasyon kural testi). Üçü de tek başına yeniden koşulunca geçti; `stores.spec` her koşuda geçti.

### 8f-3 — teknik borç

- İletide "mağaza çalışanı" gösterimi yok (API `actorId` tutuyor, arayüze verilmiyor).
- Mağaza sayfaları site haritasında değil; kayıtlı aramalar "yalnızca mağazalar" süzgecini saklamıyor.
- Mobilde mağaza ekranları ve mağaza adına çalışma yok.
- API birim testlerinde (`app.e2e-spec`) Redis bağlantısı hazır olmadan uygulama kapanırsa socket.io adapter'ının bekleyen abonelik komutları reddediliyor ("Connection is closed", işlenmemiş ret). Yalnızca Redis kapalıyken veya makine yüklüyken görülür; testler geçer, CI'da çıkmaz. 4c'den beri var. 8g-1'de giderildi.

### 8f-2 — yapılanlar (ADR-0058)

Kararlar (12.12.2026):

- Kredi para cinsinden, aylık; harcanmayan kısım devretmez.
- Çalışan davet koduyla katılır.
- Koltuk ve kredi yapılandırmadan gelir (yer tutucu):

  | Plan         | Koltuk | Aylık kredi TR | Aylık kredi BG |
  | ------------ | ------ | -------------- | -------------- |
  | Galeri       | 5      | 500 TL         | 20 €           |
  | Emlak ofisi  | 5      | 500 TL         | 20 €           |
  | E-pin bayisi | 3      | 250 TL         | 10 €           |

Yapılanlar:

- Yapılandırma: plan başına `monthlyCreditMinor` ve `seats`; market başına `stores.inviteDays` (7).
- Veri modeli (`20270113090000_faz8f2_store_members`): `StoreCreditGrant`, `StoreMember`, `StoreInvite`, `StoreActivity`; `PromotionMethod.CREDIT`, `PromotionPurchase.creditGrantId`, `Message.actorId`.
- Aylık doping kredisi:
  - Kredi ayı abonelik başlangıcından itibaren takvim ayıdır. Kredi planın kategorilerinde harcanır; önce biten önce harcanır; alımın tamamını karşılamalıdır.
  - Harcamada kredi satırı kilitlenir. Krediyle alım deftere, faturaya ve mutabakata girmez; finans ekranında listelenir ama gelir toplamına girmez.
  - Doping ekranı kullanılabilir krediyi gösterir. Mağazam özeti plan kredisini, koltuğu ve bu ayın kalanını gösterir.
- Çalışanlar:
  - Sahip:
    - ekip ekranı,
    - tek kullanımlık davet kodu (özeti saklanır; bekleyen davet de koltuk sayar),
    - daveti geri alma ve çalışanı çıkarma,
    - etkinlik kaydı.
  - Çalışan: kodla katılma (KYC 1, sıkı hız sınırı), üyelik listesi, ayrılma.
  - `X-Act-As` başlığıyla mağaza adına işlem:
    - `StoreDelegationGuard` üyeliği, koltuğu, hesap durumlarını ve etkin aboneliği denetler.
    - Geçerse istek sahibin kimliğiyle sürer; `actorId` çalışandır.
    - Yalnızca `@Delegable()` işaretli uçlar açılır: ilan, mesaj ve gerçek zamanlı bilet. Diğer her uç 403 döner.
  - Çalışan yalnızca satıcı tarafı sohbetleri görür. İleti, ilan olayı ve risk kaydı çalışanı yazar. `StoreActivityInterceptor` yazma işlemlerini etkinlik kaydına ekler.
  - Gerçek zamanlı: çalışan soketi ayrı odadadır ve yalnızca satıcı tarafı sohbet olaylarını alır. Çalışan çıkarılınca bağlantıları kesilir.
- Gizlilik: anonimleştirmede kredi, üyelik, davet ve sahibin etkinlik kaydı silinir.

### 8f-2 — doğrulama (12.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil.
- Birim testleri: API 1052/1052, dal kapsamı %82,06. Yeni testler:
  - Kredi ayı ve harcama.
  - Davet kodu, ekip servisi, temsil guard'ı ve etkinlik interceptor'ı.
  - Temsil edilebilir uçların tam listesi (bütün controller'lar taranır).
  - Satıcı tarafı mesajlaşma; soket odaları, bilet ve yayıncı.
  - İlan olayında çalışan; krediyle doping; faturada kredinin dışlanması; Mağazam kredisi.
- API entegrasyon testleri 158/158. Yeni `stores.int-spec` senaryosu:
  - Davet ve katılım.
  - Mağaza adına taslak, etkinleştirme ve mesaj (ilan sahibin, kayıt çalışanın).
  - Mağaza, ekip, sipariş, doping ve yeni sohbet uçlarında 403.
  - Etkinlik kaydı; krediyle doping (gelir değişmez).
  - Çıkarılan çalışan 403 alır.
- `docker compose up --build` sağlıklı; migration uygulandı. E2E 34/34.

### 8f-2 — teknik borç

- Web ekranları 8f-3'te tamamlandı; iletide çalışan gösterimi açık (8f-3 teknik borcu).
- Mobilde mağaza adına geçiş yok.
- Abonelik bitince çalışanın açık soketi yeniden bağlanana kadar satıcı sohbet olaylarını almaya devam eder; HTTP istekleri hemen reddedilir.
- Satıcı tarafında "yazıyor" bilgisi çalışanlara gitmiyor; sohbet bazında atama yok.
- Kredi ile kısmi ödeme yok. Kredi ve koltuk değerleri yer tutucu.

### 8e — yapılanlar (ADR-0056)

Proje sahibinin kararları (12.12.2026): paket yok, tekil ürün + süre; aramada ayrı öne çıkanlar bandı, organik sıralama değişmez; doping geliri aylık hizmet faturasına satır olarak girer; doping ücreti iade edilmez.

- Yapılandırma: market başına `promotions` (ürün başına süre/fiyat seçenekleri, `maxDaysAhead` 90, bant 4, vitrin 8, dönüş 10 dakika). Ürünler: vitrin, üst sıra, acil, kalın başlık, renkli çerçeve. Fiyatlar KDV dahil, yer tutucu.
- Veri modeli (`20270105090000_faz8e_promotions`): `PromotionPurchase`, `ListingPromotion`, `InvoiceLine.kind` + `purchaseId`, `PROMOTION_REVENUE` defter hesabı; `ListingPromotion` eklemesi arama outbox'ına yazan tetikleyici.
- API (`promotions` modülü):
  - `GET/POST /v1/me/listings/:id/promotions`: seçenekler, etkin süreler, cüzdan bakiyesi, son alımlar; alım (`Idempotency-Key`, yalnızca `ACTIVE` ilan, kısıtlı hesapta kapalı).
  - Kart: `PaymentProvider.chargeDirect` (escrow dışı tahsilat), webhook ile tamamlama ve tutar kontrolü; başarısız ödeme alımı `FAILED` yapar.
  - Cüzdan: çekilebilir bakiyeden, para çekmeyle aynı kilitle, tek işlemde.
  - Süre: süren doping varsa onun bitişinden uzatılır; ilan satırı kilitli.
  - Finans (`FINANCE`): `GET /v1/admin/:market/promotions` (ay ve durum süzgeci, toplam).
  - Finans panosunda doping geliri serisi; mutabakatta ödenmiş kart alımları tahsilat sayılır; aylık faturada doping satırları.
- Arama: eşleme sürümü 2 (bitiş tarihi alanları); ilk sayfada öne çıkanlar bandı (aynı süzgeçler, 10 dakikalık tohumla `random_score`); `GET /v1/search/showcase`; kartlarda `highlights` (acil, kalın, çerçeve), veritabanı kartlarında da.
- Web: İlanlarım'da "Öne çıkar" bağlantısı; öne çıkarma sayfası (ürün ve süre, canlı toplam, kart/cüzdan, iade yok notu, son alımlar); arama bandı ve ana sayfa vitrini ("ücretli olarak öne çıkarılmıştır" açıklamasıyla); kart vurguları; geliştirme ödeme sayfası doping alımına geri döner.
- Yönetim paneli: Doping sayfası ve finans panosunda yeni seri.
- Metinler üç dilde. Fatura bildirimi ve e-postası "hizmet faturası" oldu.
- Ek düzeltme: `RedisService.ready()` bağlantı sürerken gelen eşzamanlı çağrıyı beklemiyordu; açılışta TR dizin yeniden kurulumu "Stream isn't writeable" ile düşüyordu. Artık aynı bağlantı denemesini bekliyor (birim testiyle).

### 8e — doğrulama (12.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. İlk çalıştırmada yönetim paneli typecheck'i eşzamanlı build yarışı yüzünden (`.next/types`) bir kez düştü; tekrarında geçti.
- Birim testleri: API 996/996, dal kapsamı %81,58 (yeni: süre ve fiyat planı, servis akışları, uçlar, bant ve vitrin sorguları, fatura satırları, Redis eşzamanlı bağlantı). Web 112/112, yönetim paneli 58/58.
- API entegrasyon testleri 155/155. Yeni `promotions.int-spec`: kartla alım ve webhook, arama bandı ve kart vurguları; cüzdanla alım, vitrin, yetersiz bakiye, pasif ilan, aylık fatura satırı, finans listesi.
- `docker compose up --build` sağlıklı; dizin sürüm 2 ile yeniden kuruldu (TR 250, BG 243 ilan).
- E2E 34/34. Yeni test: TR'de kartla üst sıra + acil alımı, geliştirme ödeme sayfası, arama bandında acil etiketli ilan, yönetim panelinde doping listesi.

### 8e — teknik borç ve açık sorular

- Cüzdan ödemesinde sağlayıcı tarafında gerçek transfer komutu yok; yalnızca defter kaydı.
- ~~Tamamlanmayan `PENDING` kart alımları için zaman aşımı işi yok.~~ T2-1'de bakım işi temizler (ADR-0086).
- Kategori sayfası vitrini yok; doping başlangıç/bitiş bildirimi yok.
- Fiyatlar yer tutucu; iade edilmezlik koşulu kullanıcı sözleşmesine ve mesafeli satış kurallarına göre hukukçuyla netleşmeli.

### 8d — yapılanlar (ADR-0055)

Proje sahibinin kararları (11.12.2026): işlem başına fatura yok, satıcı başına aylık toplu komisyon faturası; alıcıya hizmet bedeli faturası şimdilik yok; belge dili marketin dili; iade faturası / кредитно известие sonraya.

- Yapılandırma: `finance.invoicing` (sağlayıcı adı, kime kesileceği, numara kuralı, düzenleyen şirket bilgileri). TR numarası `ARG2027000000001` (e-Arşiv biçimi), BG 10 haneli. Şirket bilgileri yer tutucu.
- Veri modeli (`20270104090000_faz8d_invoices`): `Invoice` (satıcı + dönem tekil, şifreli alıcı bilgileri, kullanıcıya yabancı anahtar yok), `InvoiceLine`, `InvoiceSequence`.
- API (`invoices` modülü):
  - Aylık dönem işi (her ayın 1'i 04:00, market saatinde): satırlar defterden, satıcı payı = komisyon − alıcı hizmet bedeli (satıcı komisyonuyla sınırlı), KDV ayrımı; numara aynı işlemde kesintisiz.
  - Kesim işi: PDF (pdfkit, gömülü Noto Sans; Kiril ve Türkçe), `EInvoiceProvider` (geliştirme stub'ı), özel depo, `invoiceIssued` bildirimi (üç dilde). 5 deneme, sonra `FAILED`.
  - Satıcı: `GET /v1/me/invoices`, indirme (5 dakikalık bağlantı).
  - Finans (`FINANCE`): liste ve süzgeç, dönemi elle çalıştırma, yeniden deneme, gerekçeli iptal, indirme; hepsi denetim kaydında.
- Web: cüzdan sayfasında "Komisyon faturaları" bölümü ve PDF indirme.
- Yönetim paneli: Faturalar sayfası (dönem çalıştırma, durum süzgeci, yeniden dene, iptal, indir; bekleyen varken kendini yeniler).
- Metinler (PDF dahil) üç dilde.

### 8d — doğrulama (11.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. İlk çalıştırmada web typecheck, eşzamanlı build'in `.next/types` klasörünü silmesiyle bir kez düştü; tekrarında geçti.
- Birim testleri:
  - API 975/975, dal kapsamı %81,57. Yeni testler: numara biçimi ve sayaç, dönem ve saat dilimi, satır hesabı, PDF içeriği ve çok sayfalı çıktı, e-fatura sağlayıcısı, fatura servisi, uçlar ve kuyruk.
  - Yönetim paneli 57/57 (`lib/invoices.test.ts`, menü). Web 110/110.
- PDF'ler göz kontrolünden geçti: TR tek sayfa, BG 120 satırlık 7 sayfa; Kiril karakterler, sütun başlığı tekrarı ve sayfa numaraları doğru. API imajında yazı tipleri var ve PDF üretiliyor.
- API entegrasyon testleri 153/153. Yeni `invoices.int-spec`:
  - Kapanmamış ay 422; dönem işi iki satıcıya ardışık numara verir; tekrar çalıştırma yeni fatura üretmez.
  - Kesim PDF'i depoya yazar ve bildirim gider; satıcı kendi faturasını görür ve indirir, başkasınınkini indiremez (404).
  - Finans listesi alıcı adını çözer; iptal gerekçesi doğrulanır, iptal sonrası fatura satıcıda kalır; denetim kaydı. Moderatör ve diğer market 403.
  - BG: 10 haneli numara, avro, Bulgarca belge.
- `docker compose up --build` sağlıklı.
- E2E (yeniden deneme kapalı) 33 testten 32'si ilk çalıştırmada geçti. Yeni test: finans görevlisi Faturalar sayfasında önceki ayı çalıştırır, durum süzgeci çalışır; cüzdanda fatura bölümü görünür. `digital.spec` aracılı hesap devri testi paralel yükte bir kez düştü (sohbet mesajı gecikti), tek başına geçti.

### 8d — teknik borç ve açık sorular

- Gerçek e-fatura entegratörü (TR GİB) yok; `dev` sağlayıcısı. Düzenleyen şirket bilgileri yer tutucu.
- Bireysel satıcıya fatura gerekip gerekmediği ve alıcı hizmet bedelinin belgelenmesi mali müşavirle netleşmeli (`recipients: 'BUSINESS'` seçeneği hazır).
- İade faturası / кредитно известие yok; dönem sonrası komisyon iadesi belgelenmiyor. İptal edilen faturanın yerine yeni fatura otomatik kesilmez.
- Fatura saklama süresi (TR 5 yıl, BG 10 yıl) ile KVKK/GDPR silme talebinin ilişkisi hukukçuyla netleşmeli.
- E2E'de kesilmiş fatura akışı yok: defter değiştirilemez olduğu için geçmiş aya satış yazılamıyor. Akış entegrasyon testinde doğrulanıyor.
- ~~`digital.spec` aracılı hesap devri E2E testi paralel yükte kararsız.~~ T4'te kök neden giderildi (ilk bağlanışta kaçan ileti).

### 8c — yapılanlar (ADR-0054)

Proje sahibinin kararları (11.12.2026): komisyon oranları KDV dahil, raporda net ve KDV ayrı; DAC7 verileri vergi bilgisi formuyla eşiğe yaklaşınca toplanır, form eksikse para çekilemez; DAC7 çıktısı şimdilik .xlsx çalışma dosyası; raporlar arka plan işinde üretilir.

- Yapılandırma: market başına `finance` bölümü (`vatRateBps`, `reportRetentionDays`, `dac7` eşikleri). TR'de `dac7: null`, BG'de 30 satış / €2.000 raporlama ve 25 satış / €1.500 bilgi toplama eşiği. `EU_COUNTRIES` listesi.
- Veri modeli (`20270103090000_faz8c_reports`):
  - `ReportExport` (tür, durum, dönem, dil, dosya anahtarı, satır sayısı, saklama sonu).
  - `SellerTaxInfo` (şifreli doğum tarihi ve adres).
  - `Order(sellerId, completedAt)` indeksi.
- API (`finance-reports` modülü, `FINANCE` rolü, `/v1/admin/:market/finance-reports`):
  - İstek (aynı dönem için bekleyen istek tekrar oluşturulmaz), liste, 5 dakikalık indirme bağlantısı. İstek ve indirme denetlenir.
  - BullMQ `finance-reports` kuyruğu: dosya üretimi ve 6 saatte bir süresi dolan dosyaları silme (30 gün).
  - Komisyon raporu: defterden sipariş ve gün bazında; kategori × satıcı türü özeti ve ayrıntı; net/KDV ayrımı.
  - Kuruluş raporu (en fazla 31 gün): yerel kayıtlar ile kuruluş raporunun karşılaştırması; farklar başta.
  - DAC7 (yalnızca BG): satıcı başına çeyreklik bedel, ücret ve işlem sayısı; kimlik, vergi numarası, doğum tarihi, adres, IBAN (çözülmüş); raporlanabilirlik ve eksik alanlar.
  - Kendi xlsx yazıcısı (`fflate`): `exceljs` güvenlik uyarıları nedeniyle reddedildi.
  - Vergi bilgisi (`GET|PUT /v1/me/tax-info`): EGN'den çıkarılabiliyorsa doğum tarihi sorulmaz. Eşiği geçen ve formu doldurmamış satıcının para çekme talebi `payment.errors.taxInfoRequired` ile reddedilir.
- Yönetim paneli: Raporlar sayfası (tür seçimi, DAC7 için yıl, diğerleri için tarih aralığı; bekleyen rapor varken liste kendini yeniler; indirme düğmesi). Menüde `FINANCE` ve `ADMIN` görür.
- Web: Doğrulama sayfasında vergi bilgisi bölümü (BG, kimliği doğrulanmış satıcı); cüzdan sayfasında form eksikken çekim formu yerine uyarı ve bağlantı.
- Metinler üç dilde; rapor dosyası istek dilinde üretilir.

### 8c — doğrulama (11.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil.
- Birim testleri:
  - API 949/949, dal kapsamı %81,51. Yeni testler: xlsx yazıcısı, dönem ve KDV ayrımı, komisyon, kuruluş ve DAC7 raporları, rapor servisi, uçlar ve kuyruk, vergi bilgisi servisi.
  - Yönetim paneli 55/55. Yeni testler: `lib/finance-reports.test.ts` ve menü.
  - Web 109/109.
- API entegrasyon testleri 151/151. Yeni `finance-reports.int-spec`:
  - Komisyon raporu gerçek defterden; tekrar istek aynı kaydı döner; hazır olmadan indirme 409; xlsx içinde net/KDV; denetim kaydı. Moderatör ve diğer market 403; TR'de DAC7 422.
  - BG satıcı eşiği geçince para çekemez; vergi formu (adres şifreli) sonrası çekebilir; DAC7 dosyasında çözülmüş EGN, IBAN, doğum tarihi ve adres.
  - `orders.int-spec` BG SEPA çekim akışına vergi formu adımı eklendi (€2.500 satış eşiği aşar).
- Bulunan hata: finans rapor uçları ilk sürümde moderasyonun `/v1/admin/:market/reports` adresiyle çakışıyordu; adres `finance-reports` oldu.
- `docker compose up --build` sağlıklı.
- E2E (yeniden deneme kapalı) 32/32. Yeni test: finans görevlisi komisyon raporu ister, durum "Hazır" olur ve xlsx indirilir; TR'de DAC7 seçeneği yok. `listing-page` BG testi paralel çalıştırmada bir kez zaman aşımına düştü, tek başına geçti (kararsız).

### 8c — teknik borç ve açık sorular

- Resmî DAC7 XML biçimi (НАП şeması) ve elektronik gönderim yok.
- KVKK/GDPR silme talebi ile DAC7'nin 10 yıllık saklama yükümlülüğü çakışıyor; hukukçuyla netleştirilmeli.
- Mobil uygulamada vergi bilgisi formu yok; çekim hata mesajıyla reddedilir.
- DAC7 tutarları yaklaşık (ücret = komisyon hareketleri − alıcı hizmet bedeli; kargo hariç); muhasebeciyle doğrulanmalı.
- Büyük dönemlerde rapor sorguları tek seferde belleğe alınır; hacim büyüyünce akışlı yazma gerekir.
- ~~`listing-page` BG E2E testi paralel yükte kararsız.~~ T4'te kök neden giderildi (hidrasyon öncesi gönderim).

### 8b — yapılanlar (ADR-0053)

Proje sahibinin kararları (11.12.2026): finans ekranları ve eylemleri `FINANCE` rolüne açık; başarısız kuruluş komutu için "yeniden dene" ve "elle çözüldü" eylemleri.

- Veri modeli (`20270102090000_faz8b_finance`):
  - `PaymentCommand` ve `ReconciliationIssue` tablolarına `resolvedById` ve `resolutionNote` eklendi. `PaymentCommand` tablosuna ayrıca `resolvedAt` eklendi.
  - `JournalEntry(createdAt)` ve `OrderEvent(to, createdAt)` indeksleri eklendi.
- API (`finance` modülü, `FINANCE` rolü):
  - Faz 5'teki `FinanceAdminController` buraya taşındı. Adresler aynı, gerekli rol `ADMIN` yerine `FINANCE`.
  - Pano (`GET finance/overview?from&to`): defterden dönem toplamları ve günlük seriler (tahsilat, satıcıya ödeme, komisyon, iade, kapıda ödeme), anlık bakiyeler, iade oranı (tutar ve sipariş) ve bekleyen işler. Günler marketin saat diliminde. Varsayılan son 30 gün, en fazla 366 gün.
  - Para çekme kuyruğu: maskeli IBAN, satıcı adı, durum, KYC seviyesi ve hesap yaşıyla. Onay ve gerekçeli ret denetim kaydına yazılır.
  - Başarısız kuruluş komutları: yeniden dene (koşullu `FAILED` → `PENDING`, aynı tekrar anahtarıyla kuyruğa) ve notla elle çözüldü (`DONE`, defter değişmez).
  - Mutabakat farkı notla çözüldü işaretlenir.
  - Yeni denetim kaydı eylemleri: `finance.withdrawal_approved`, `finance.withdrawal_rejected`, `finance.command_retried`, `finance.command_resolved`, `finance.reconciliation_resolved`.
- Yönetim paneli: Finans (pano, günlük sütun grafiği ve tablo), Para çekme, Kuruluş komutları ve Mutabakat sayfaları. Menüde yalnızca `FINANCE` ve `ADMIN` görür. Metinler üç dilde.

### 8b — doğrulama (11.12.2026)

- `pnpm lint typecheck test build i18n:check`: altyapı açıkken 38/38 görev yeşil.
- Birim testleri:
  - API 924/924, dal kapsamı %81,36. Yeni testler: dönem kuralları, pano eşlemesi, finans servisi ve uçları.
  - Yönetim paneli 52/52. Yeni testler: `lib/finance.test.ts` ve finans menüsü.
  - Web 109/109.
- API entegrasyon testleri 148/148. Yeni `finance.int-spec`:
  - Gerçek veritabanında pano: günlük seri, toplamlar ve anlık bakiyeler.
  - Çekim reddi (bakiye geri döner) ve onayı, denetim kaydı. Diğer roller ve diğer market için 403.
  - Başarısız komutu yeniden deneme (kuruluşa gider, `DONE`) ve notla elle çözme.
  - Mutabakat farkını çözme; ikinci işaret 409.
- `docker compose up --build` sağlıklı.
- E2E (yeniden deneme kapalı) 31/31. Yeni `finance.spec`: elden teslimli satıştan sonra satıcı para çekme ister. Finans görevlisi panoda bekleyen işi görür, talebi gerekçeyle reddeder (tutar bakiyeye döner), yeni talebi onaylar. Kuruluş komutları ve mutabakat sayfaları açılır.

### 8b — teknik borç ve açık sorular

- Pano her istekte defter satırlarını toplar. Hacim büyüyünce günlük özet tablosu veya materyalleştirilmiş görünüm gerekir.
- Başarısız para çekme (`FAILED`) panelde yalnızca izlenir. Bu talepler için elle yeniden gönderme eylemi yok; tutar zaten satıcının bakiyesine dönüyor.
- Pano grafikleri tek serilidir (tahsilat ve komisyon). Diğer seriler tabloda.

### 8a — yapılanlar (ADR-0052)

- Veri modeli (`20270101090000_faz8a_staff_admin`):
  - `StaffRole` listesine `FINANCE` eklendi.
  - `BusinessProfile.reviewedById` alanı ve `(status, submittedAt)` indeksi eklendi.
  - `AuditLog(targetId, createdAt)` indeksi eklendi.
- API (`staff-admin` modülü):
  - `RequireStaff` birden çok rol alır; sayılan rollerden biri yeter.
  - Kullanıcı arama ve ayrıntı (`GET /v1/admin/:market/users[/:id]`): kimlik, tam e-posta, tam telefon veya görünen adla arama. E-posta ve telefon maskeli. Ayrıntı denetlenir. Katalog yöneticisi hariç tüm personel rollerine açık.
  - Personel rolleri (`PUT users/:id/roles`, ADMIN): kendi rolü değiştirilemez; rol yalnızca etkin, 2FA'lı hesaba verilir; yalnızca yöneticinin yönettiği marketler değişir; denetim kaydında öncekiyle birlikte yazılır.
  - Kurumsal belge incelemesi (`business-reviews`, RISK): kuyruk, ayrıntı (vergi numarası açık, belgeler imzalı bağlantıyla), onay (KYC seviyesi yeniden hesaplanır) ve gerekçeli ret. Yalnızca bekleyen başvuruya karar verilir; görevli kendi başvurusuna karar veremez.
  - Kullanıcıya `businessReviewed` bildirimi gider (uygulama içi ve e-posta, üç dilde).
  - Denetim kaydı görüntüleyici (`audit-log`, ADMIN): eylem veya alan, işlemi yapan, hedef, gün aralığı; sayfalı.
  - Komut satırı aracı rol listesini API'den (`STAFF_ROLES`) okur.
- Yönetim paneli:
  - Yeni sayfalar: Kullanıcılar (arama ve ayrıntı), Kurumsal başvurular (kuyruk ve ayrıntı), Denetim kaydı.
  - Rol verme formu kullanıcı ayrıntısında, yalnızca ADMIN'e görünür.
  - Menü öğeleri rol listesi alabilir. Rol adları üç dilde tamamlandı (`ARBITER`, `RISK`, `FINANCE` eksikti).
- `compose.yaml` ve `.env.example`: `BUSINESS_REVIEW_MODE=manual` (inceleme artık panelde). CI duman testi kurumsal gönderimden sonra `PENDING` bekler.
- E2E yardımcıları: `adminLogin` (`adminSession`'dan ayrıldı) ve `randomVkn`.

### 8a — doğrulama (11.12.2026)

- `pnpm lint typecheck test build i18n:check`: altyapı açıkken 38/38 görev yeşil.
- Birim testleri:
  - API 909/909, dal kapsamı %81,06. Yeni testler: maskeleme, kullanıcı servisi, kurumsal inceleme, denetim kaydı, uçlar, çok rollü personel koruması.
  - Yönetim paneli 48/48. Yeni testler: `lib/users.test.ts`, menü ve çok rollü yetki.
  - Web 109/109.
- API entegrasyon testleri 146/146. Yeni `staff-admin.int-spec`: arama türleri ve maskeli ayrıntı, rol kuralları ve denetim kaydı, ret, yeniden gönderim ve onayla seviye 3.
- `docker compose up --build` sağlıklı.
- E2E (yeniden deneme kapalı) 30/30. Yeni `staff-admin.spec`:
  - Yönetici kullanıcıyı e-postayla bulur. 2FA kapalıyken rol verilemez; açıldıktan sonra `FINANCE` verilir. Finans görevlisi panele girer, yalnızca kendi menüsünü görür, denetim kaydına erişemez. Yönetici değişikliği denetim kaydında görür.
  - Kurumsal başvuru: risk görevlisi gerekçeyle reddeder, kullanıcı gerekçeyi Doğrulama sayfasında görür. Yeniden gönderim onaylanır; hesap seviye 3 ve kurumsal olur.
  - İlk tam çalıştırmada `digital.spec` aracılı devir testi bir kez düştü. Tek başına ve ikinci tam çalıştırmada geçti. Bu adımla ilgisi görülmedi; kararsız test olarak izleniyor.

### 8a — teknik borç ve açık sorular

- Kısmi e-posta veya telefonla arama yok (şifreli alan, bilinçli tercih).
- Görünen ad araması `ILIKE` ile tam tarama yapar. Kullanıcı sayısı büyüyünce trigram indeksi gerekir.
- Belge bağlantıları 10 dakika geçerli; görevli sayfayı yenileyerek yenisini alır.
- ~~`digital.spec` aracılı devir E2E testi kararsız; nedeni araştırılmalı.~~ T4'te giderildi.

## Faz 7 — İade, uyuşmazlık ve dolandırıcılık önleme — tamamlandı (11.12.2026)

Proje sahibinin kararları (10.12.2026):

- Satıcı 48 saatte yanıt vermezse talep kabul edilmiş sayılır. Fiziksel üründe iade adresi
  olmadığı için tam iade hemen yapılır; ürün alıcıda kalır.
- İade kargosunu haksız çıkan öder: satıcı kabul ederse veya hakem alıcıyı haklı bulursa
  satıcı; hakem satıcıyı haklı bulursa ücret alıcının iadesinden düşülür.
- Kısmi iadede komisyon satıcıda kalan tutara oranla alınır.
- Yüksek dolandırıcılık skorunda ödeme alınır, satıcıya aktarım personel onayına kadar bekler;
  yüksek skorlu ilan moderasyon kuyruğuna düşer.
- "Ürün gelmedi"de kanıt isteğe bağlı; diğer sebeplerde en az bir fotoğraf veya video zorunlu.

Varsayılanlar (itiraz gelmedi):

- "Ürün gelmedi": kargo teslim bildirmezse kargolamadan 7 gün sonra.
- Uyuşmazlık açıkken otomatik onay ve kazanç aktarımı durur.
- Hakem kararına bir kez itiraz; itirazı başka hakem inceler.
- Hesap geri alma bildirimi (6d) uyuşmazlık akışına girer.

| Adım | Kapsam                                                                                       | Durum |
| ---- | -------------------------------------------------------------------------------------------- | ----- |
| 7a   | Uyuşmazlık açma: sebep, kanıt (görsel/video doğrulama, meta veri temizliği), satıcı yanıtı   | Tamam |
| 7b   | İade kargosu: platform kodu, satıcının teslim alıp kontrolü, kargo ücreti                    | Tamam |
| 7c   | Hakem: `ARBITER` rolü, kuyruk, kanıtlar yan yana, tam/kısmi iade/satıcı lehine karar, itiraz | Tamam |
| 7d   | Dolandırıcılık skoru: sinyaller, market ayarlı ağırlıklar, ek onay kuyruğu                   | Tamam |
| 7e   | Ceza sistemi (uyarı → kalıcı kapatma), itiraz, DSA gerekçe bildirimi, girişsiz DSA bildirimi | Tamam |
| 7f   | Oltalama koruması: bilgilendirme bantları, sahte alan adı izleme                             | Tamam |
| 7g   | Uyuşmazlık ekranları, "kazanç incelemede" gösterimi, uyuşmazlık E2E'si                       | Tamam |
| 7h   | Yaptırım/itiraz sayfası, askıdaki hesap deneyimi, girişsiz DSA formu, Faz 7 kapanışı         | Tamam |

### Faz 7 kabul kriterleri (11.12.2026)

| Kriter                                                                            | Kanıt                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Uyuşmazlık açma → kanıt → hakem kararı → otomatik para hareketi akışı test edildi | E2E `disputes.spec`: alıcı kanıtla bildirir, satıcı kanıtla itiraz eder, hakem karar verir, itirazdaki kesin karar parayı hemen hareket ettirir. `disputes.int-spec`: itiraz süresi dolunca kararı zamanlayıcı uygular; iade kargosu, kısmi iade, satıcı lehine karar ve yeniden gönderim |
| Kararlar ledger'a doğru yansıyor                                                  | E2E `disputes.spec`: siparişin defter kayıtları (bloke 0, tam iade, gidiş kargosu satıcıdan, toplam 0). `disputes.int-spec`: her karar türünde hesap bakiyeleri ve deneme dengesi 0                                                                                                       |

Faz 7 tamamlandı. Faz 8'e kalanlar:

- puan ve yorumlar
- teslim kanıtı videosu
- 10 MB üstü kanıt videosunun web'den yüklenmesi
- DSA bildiriminin cezaya bağlanması
- DSA şeffaflık raporu

7h kararları (11.12.2026):

- "Yaptırımlar" menü bağlantısı her zaman görünür; yaptırım yoksa sayfa bunu söyler.
- Oturum açıksa DSA formunda ad ve e-posta hesaptan dolar, değiştirilebilir; e-posta doğrulaması yine yapılır.

### 7h — yapılanlar (ADR-0051)

- API:
  - `GET /v1/me` `statusUntil` döner (kısıtlama veya askı bitişi).
  - DSA e-postalarında alt bilgi `email.footerNotice` (hesap değil bildirim); şablon tablosunda `noAccount` bayrağı.
- Web:
  - Yaptırımlar sayfası (`/tr/hesabim/yaptirimlar`): durum, gerekçe, etki, itiraz formu ve sonucu. Hesap menüsünde her zaman var.
  - Hesap durumu bandı her sayfada (kısıtlı, askıda, kapatıldı; süreli veya süresiz); yaptırımlar sayfasına bağlanır.
  - Kapalı işlemler (`lib/standing.ts`, API kuralıyla aynı):
    - Başlıkta "İlan ver" kapalı.
    - Yeni ilan sayfası ve önizlemedeki yayın paneli yerine açıklama.
    - İlanlarım'da yayın, yenileme ve etkinleştirme gizli (askıda tüm işlemler).
    - İlan sayfasında Güvenli Öde ve "Satıcıya yaz" yerine açıklama; favori ve şikâyet gizli.
    - Sohbette yazma alanı yerine açıklama.
    - Aramada kayıtlı arama ve favori gizli.
  - DSA formu (`/tr/yasa-disi-icerik-bildir`): ilan sayfasındaki bağlantıyla ilan seçili; alt bilgideki bağlantıyla adres yapıştırılır. Doğrulama sayfası (`/onay#token=`).
- Yönetim paneli: kullanıcının yaptırım geçmişinden itirazın ayrıntısına bağlantı.
- Çeviriler üç dilde: `web.standing`, `web.penalties`, `web.dsa`, menü, ilan sayfası ve alt bilgi bağlantıları, `email.footerNotice`.

### 7h — doğrulama (11.12.2026)

- `pnpm lint typecheck test build i18n:check`: altyapı kapalıyken 38 görevin 37'si yeşil. API testi Redis kapalıyken bilinen 3 işlenmemiş hatayı veriyor; altyapı açıkken yeşil.
- Birim testleri:
  - API 878/878, dal kapsamı %80,6. Yeni testler: `statusUntil`, DSA e-posta alt bilgisi.
  - Web 109/109. Yeni testler: `lib/standing.test.ts`, `lib/dsa.test.ts`.
  - Yönetim paneli 43/43.
- API entegrasyon testleri 143/143.
- `docker compose up --build` sağlıklı. BG ve EN DSA sayfaları 200 döndü.
- E2E (yeniden deneme kapalı) 28/28. Yeni `penalties.spec`:
  - Moderatör kısıtlar. Bant görünür, "İlan ver" kapanır, sihirbaz açılmaz. Kullanıcı itiraz eder; başka moderatör yaptırımı kaldırır; bant kalkar.
  - Girişsiz ziyaretçi ilan sayfasından bildirir. E-postada bildirim alt bilgisi var; bağlantı bildirimi doğrular; bildirim moderatör kuyruğunda görünür. Alt bilgiden yapıştırılan geçersiz adres reddedilir.

### 7h — teknik borç ve açık sorular

- Kapalı işlem kuralı web'de API'den ayrı bir kopya. Kural değişirse ikisi birlikte güncellenmeli.
- Mobil uygulamada bant, kapalı düğmeler ve DSA formu Faz 9'da.
- DSA bildirimi cezaya otomatik bağlanmıyor; şeffaflık raporu Faz 8'de.

7g kararları (11.12.2026):

- Faz 7'nin son adımı ikiye bölündü. 7g: uyuşmazlık ekranları, "kazanç incelemede", uyuşmazlık E2E'si. 7h: yaptırım ve itiraz sayfası, askıdaki hesabın deneyimi (her sayfada bant, kapalı düğmeler ve kısa açıklama), girişsiz DSA formu (ilan sayfasından ilan seçili, alt bilgiden ilan adresi yapıştırılarak), DSA doğrulama sayfası, DSA bildirenler için e-posta alt bilgisi, Faz 7 kabul kontrolü ve kapanış.
- Uyuşmazlık, siparişe bağlı ayrı bir sayfada gösterilir.

### 7g — yapılanlar (ADR-0050)

- API: sipariş ayrıntısı `dispute: { status, outcome } | null` alanını döner (sipariş sayfasındaki bağlantı için).
- Yeni yol `orderDispute`: `/tr/hesabim/siparisler/[id]/sorun`, `/bg/profil/porachki/[id]/problem`, `/en/account/orders/[id]/dispute`.
- Uyuşmazlık sayfası (`app/[locale]/account/orders/[id]/dispute`):
  - Alıcı sorun bildirir: teslim şekline göre sebepler, açıklama, kanıt (sebebe göre zorunlu).
  - Satıcı kabul eder (ürün geri gelecekse iade adresiyle) veya kanıtla itiraz eder.
  - Alıcı talebini geri çeker veya iade için platform gönderi kodu alır.
  - Satıcı iadeyi onaylar veya kanıtla iadeye itiraz eder.
  - Taraflar hakem kararına bir kez itiraz eder.
  - Durumun rol bazlı açıklaması, o anki süre, hakem kararı ve gerekçesi, iade ve yeniden gönderim kodları, tutarlar, iki tarafın açıklama ve kanıtları (görsel ve video), geçmiş.
- Kanıtlar seçilince tarayıcıda denetlenir ve tek tek yüklenir (Server Action başına bir dosya, en çok 10 MB).
- Sipariş sayfası: "Sorun bildir" / "Uyuşmazlığı gör" bağlantısı; satıcıya "kazanç incelemede" bandı (`payoutReview`).
- Adres alanları ödeme sayfasından ortak bileşene alındı (`components/orders/address-fields.tsx`).
- Çeviriler üç dilde: `web.disputes`, `web.orders.detail.viewDispute` ve `payoutReview`; `dispute` ad alanı istemci bileşenlerine açıldı.
- E2E yardımcıları `e2e/support.ts` içine taşındı (`orderSeller`, `orderBuyer`, `advanceShipment`, `payOnProviderPage`, `adminSession`, `ledgerByType`).

### 7g — doğrulama (11.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38 görevin 37'si altyapı kapalıyken yeşil. API testi Redis kapalıyken `app.e2e-spec` kapanışında 3 işlenmemiş hata veriyor (7e'den beri bilinen). Altyapı açıkken API testi yeşil.
- Birim testleri: API 876/876 (dal kapsamı %80,6), web 99/99 (yeni `lib/disputes.test.ts`), yönetim paneli 43/43.
- API entegrasyon testleri 143/143; `disputes.int-spec` sipariş ayrıntısındaki `dispute` alanını da denetliyor.
- `docker compose up --build` sağlıklı.
- E2E (yeniden deneme kapalı) 26/26. Yeni `disputes.spec` Faz 7 kabul kriterini sınar:
  - Alıcı kanıtla sorun bildirir → satıcı kanıtla itiraz eder → birinci hakem satıcı lehine karar verir (bloke yerinde) → alıcı itiraz eder → ikinci hakem tam iade verir (kesin, hemen uygulanır).
  - Sipariş iade edildi; satıcıya gidiş kargosu gösterilir.
  - Defter: bloke 0, iade 1.370,40, satıcı bakiyesi −119,90 (gidiş kargosu), sipariş kayıtlarının toplamı 0.

### 7g — teknik borç ve açık sorular

- Web'den 10 MB üstü video yüklenemiyor (Server Action gövde sınırı). Tarayıcıdan imzalı adrese doğrudan yükleme (depoda CORS) veya mobil uygulama (Faz 9) değerlendirilmeli.
- ~~Sebep listesi ve kanıt zorunluluğu web'de de kopyalı (`lib/disputes.ts`); API kuralları değişirse birlikte güncellenmeli.~~ T1-2'de ortak pakete taşındı (ADR-0085).
- İlk hakem kararının itiraz süresi sonunda uygulanması E2E'de değil, entegrasyon testlerinde sınanıyor (48 saat beklenemez).
- Sipariş listesinde uyuşmazlık durumu ayrıca gösterilmiyor; satır "İnceleniyor" durumunu gösteriyor.

7f kararları (11.12.2026):

- Sahte alan adlarının dört kaynağı var: taklit adayı üretimi ve DNS sorgusu, sertifika şeffaflık kayıtları, kullanıcı bildirimi ve personel girişi.
- Doğrulanmış sahte alan adını içeren mesaj gönderilmez ve ihlal sayılır.
- Kuyruğu `RISK` rolü inceler.
- Uyarı bantları her zaman görünür ve kısadır; kapatılamaz. Bantlar ilan, sohbet, ödeme ve sipariş sayfalarında yer alır ve resmî alan adları sayfasına bağlanır.

### 7f — yapılanlar (ADR-0049)

- Veri (göç `20261231090000_faz7f_phishing`):
  - `PhishingDomain` ve `PhishingReport` tabloları.
  - `MessagingStrike.messageId` boş olabilir.
  - Ortam değişkenleri: `OFFICIAL_DOMAINS`, `DOMAIN_RESOLVER`, `CERT_LOG_PROVIDER`, `DEV_PHISHING_DOMAINS`.
  - Market ayarı `phishing`:
    - tarama aralığı 24 saat
    - en çok 600 aday
    - anahtar sözcükler ve uzantılar (TR ve BG ayrı)
    - IP başına günde 10 bildirim
- Alan adı ve benzerlik kuralları (`src/phishing`, saf fonksiyonlar):
  - kayıtlı alan adı çıkarılır; iki etiketli uzantılar ve ücretsiz barındırma alan adları tanınır
  - taklit adayları üretilir: uzantı değişimi, anahtar sözcük, yazım hatası, Kiril IDN
  - iskelet karşılaştırması yapılır
  - aynı marka iki resmî alan adında varsa uzantısı tutan seçilir
- Tarama (`PhishingScanService`, BullMQ, market başına):
  - DNS ve sertifika kaydı adaptörleri kullanılır.
  - Geliştirme taklitleri ağa çıkmaz.
  - Kararı verilmiş kayıtta yalnızca görülme bilgisi güncellenir.
- Uçlar:
  - Girişsiz (`/v1/safety`):
    - `GET official-domains`
    - `GET link-check`
    - `POST phishing-reports`
  - Görevli (`RISK`, `/v1/admin/:market/phishing-domains`):
    - kuyruk
    - ekleme (istenirse hemen doğrulama)
    - ayrıntı
    - karar
    - kaldırma takibi
  - Her işlem denetim kaydına yazılır.
- Engel (`PhishingBlocklist`):
  - İki marketin doğrulanmış kayıtları birleşir; liste 60 saniye önbellekte kalır.
  - Sahte alan adı içeren metin iletisi ve OCR'lı fotoğraf gönderilmez. Yanıt 422 olur, olay ihlal sayılır.
  - Yeni sohbetin ilk iletisinde sohbet açılmaz.
- Yönetim paneli:
  - "Sahte alan adları" menüsü (`RISK`)
  - sekmeli kuyruk ve ekleme formu
  - ayrıntı sayfası, karar ve kaldırma formları
- Web:
  - `PhishingNotice` bandı: ilan, sohbet, teklif ödeme, Güvenli Öde ve sipariş sayfalarında.
  - "Güvenli alışveriş" sayfası (`/tr/guvenli-alisveris`): resmî alan adları, kurallar ve bildirim formu.
  - Dış bağlantı sayfası doğrulanmış sahte siteyi açmaz.
  - Alt bilgi bu sayfaya bağlanır.
- Çeviriler üç dilde:
  - yeni `safety` ad alanı
  - `messaging.errors.phishingLink`
  - `admin.phishing`
- Düzeltme: entegrasyon testlerindeki `reset` artık `DsaNotice` tablosunu da boşaltıyor. Önceden aynı gün tekrarlanan koşularda DSA e-posta sınırı doluyordu (7e'den kalan).

### 7f — doğrulama (11.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (38 görev).
  - Redis kapalıyken `app.e2e-spec` kapanışta 3 işlenmemiş hata veriyor. Bu sorun 7e'de de vardı; altyapı açıkken koşu yeşil.
- Birim testleri:
  - API 876/876, dal kapsamı %80,61. Yeni testler:
    - alan adı ve benzerlik kuralları
    - `PhishingService`: bildirim, sınırlar, görevli girişi, karar, kaldırma, bağlantı denetimi
    - tarama: DNS, CT, karar koruma, sağlayıcı hatası
    - crt.sh yanıtı
    - mesaj ve OCR engeli
  - Yönetim paneli 43/43.
- API entegrasyon testleri 143/143. Yeni `phishing.int-spec` (2 test):
  - BG'den bildirim → `RISK` doğrular → TR sohbetinde ileti 422 ve ihlal → bağlantı denetimi `phishing` → kaldırma takibi.
  - Görevli girişi, resmî alan adları ve zamanlanmış tarama (geliştirme taklitleriyle).
- `docker compose up --build` sağlıklı; göç uygulandı. Tarama işi açılışta iki market için çalıştı.
- E2E (yeniden deneme kapalı) 25/25. Yeni `safety.spec`:
  - Güvenli alışveriş sayfası açılır; resmî adres bildirilemez.
  - Risk görevlisi alan adını ekleyip doğrular.
  - Dış bağlantı sayfası o adresi açmaz.

### 7f — teknik borç ve açık sorular

- Gerçek ortamda `DOMAIN_RESOLVER=dns` ve `CERT_LOG_PROVIDER=crtsh` açılmalı. crt.sh yavaş ve hız sınırlı olabilir; hacim artarsa ücretli CT veya marka koruma hizmeti değerlendirilmeli.
- Uzantı listesi kamu sonek listesinin tamamı değil. Gerekirse PSL kütüphanesine geçilmeli.
- Kaldırma başvurusu elle yapılıyor; kayıt firmalarına otomatik başvuru yok.
- Tarama yalnızca alan adının kayıtlı olup olmadığına bakıyor; sitenin içeriğini incelemiyor.
- Mobil uygulamada uyarı bandı ve dış bağlantı denetimi Faz 9'da.
- Resmî alan adları gerçek marka alan adı belirlenince `OFFICIAL_DOMAINS` ile güncellenmeli. Şu an varsayılan `argus.com.tr` ve `argus.bg`.

7e kararları (10.12.2026):

- Cezanın seviyesini ve sebebini görevli seçer; sistem geçmişe göre sonraki seviyeyi önerir. Ağır
  ihlalde basamak atlanabilir.
- Kısıtlama: yeni ilan yayını ve yeni sohbet yok; mevcut ilan, sohbet ve siparişler sürer.
  Mesajlaşma kısıtlaması bu modele taşındı.
- Askıya alma ve kalıcı kapatma: ilanlar kalkar, ödenmemiş siparişler iptal, ödenmişler escrow
  ile tamamlanır. Giriş yalnızca siparişler, itiraz ve bakiye çekimi için.
- DSA bildirimi e-posta bağlantısıyla doğrulanınca kuyruğa girer; alındı ve karar aynı adrese.

### 7e — yapılanlar (ADR-0048)

- Veri (göç `20261230090000_faz7e_penalties`):
  - `Penalty`, `PenaltyAppeal`, `DsaNotice`; `UserStatus.BANNED`.
  - Mevcut `RESTRICTED` kullanıcılar için `AUTOMATED` kısıtlama kaydı (veri göçü).
  - Market ayarı `penalties`: varsayılan süreler (kısıtlama 7, askıya alma 30 gün), en çok 365
    gün, geçmiş 365 gün, ağır sebepler, itiraz 180 gün, DSA doğrulama 24 saat ve e-posta başına
    günde 5 bildirim.
- Hesap durumu (`src/penalties`): etkin cezalardan hesaplanır (`BAN > SUSPENSION >
RESTRICTION`). `recompute` kullanıcı satırını kilitler; süresi dolan ceza istek anında ve
  sipariş zamanlayıcısı taramasında kalkar. Silme iptali durumu yeniden hesaplar.
- Genel koruyucu `AccountStandingGuard`: `@Restrictable()` (ilan yayını, yenileme,
  etkinleştirme) ve `@AllowSuspended()` (giriş, profil okuma, sipariş, uyuşmazlık, cüzdan, banka,
  KYC, 2FA, gizlilik, bildirim, gerçek zamanlı, cezalar). Sipariş açma, teklif ve ödeme askıda
  kapalı.
- Ceza uçları:
  - Kullanıcı: `GET /v1/me/penalties`, `POST /v1/me/penalties/:id/appeal`.
  - Görevli (`MODERATOR`): kullanıcı geçmişi ve öneri, ceza verme, geri alma, itiraz kuyruğu,
    ayrıntı ve karar. Cezayı veren itirazı karara bağlayamaz.
  - Askıya alma ve kapatmada ilanlar kalkar; ödenmemiş siparişler yeni `penaltyCancelled`
    olayıyla iptal.
- Mesajlaşma: otomatik ihlal kısıtlaması ve moderatör kısıtlaması `Penalty` kaydı oluşturur.
  Kısıtlı kullanıcı mevcut sohbette yazar, yeni sohbet açamaz.
- Bildirim: yeni `account` kategorisi (kapatılamaz), `penaltyApplied` (gerekçe bildirimi) ve
  `appealDecided`; askıdaki ve kapatılan hesaplara da bildirim gider.
- DSA (`src/dsa`): girişsiz `POST /v1/dsa/notices` ve `POST /v1/dsa/notices/confirm`; e-posta
  özeti ve şifreli değer saklanır; moderatör kuyruğu, ayrıntı (aynı ilana gelen diğer
  bildirimler, e-posta yok) ve karar (`CONTENT_REMOVED` ilanı ret koduyla kaldırır, `NO_ACTION`).
  Doğrulama, alındı ve karar e-postaları.
- Yönetim paneli: kullanıcı ceza sayfası, "Ceza itirazları" ve "DSA bildirimleri" menüleri,
  kuyruk ve ayrıntı sayfaları; moderasyon ekranından satıcının cezalarına bağlantı.
- Web yolları tanımlandı (`accountPenalties`, `dsaNotice`, `dsaConfirm`); sayfalar 7h'de.
- Çeviriler üç dilde: yeni `penalties` ve `dsa` ad alanları, bildirim ve e-posta şablonları,
  `admin.penalties`, `admin.appeals`, `admin.dsa`.

### 7e — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (38 görev); API dal kapsamı %80,56.
- Birim testleri:
  - API 851/851. Yeni: ceza kuralları (durum, öneri, süre, itiraz süresi), koruyucu,
    `PenaltiesService` (öneri, kendine ceza, süre sınırı, sipariş iptali, geri alma, itiraz ve
    karar), `DsaService` (doğrulama, günlük sınır, karar, kaldırılmış ilan). Mesajlaşma
    kısıtlama testleri yeni modele göre yeniden yazıldı.
  - Yönetim paneli 40/40.
- API entegrasyon testleri 141/141. Yeni `penalties.int-spec` (4 test, gerçek DB):
  - Askıya alma: ilan gizlenir, yalnızca izinli uçlar açık; başka görevli itirazla cezayı
    kaldırır.
  - Kısıtlı hesap yayın yapamaz ama diğer uçları kullanır; süre bitince kısıtlama kalkar.
  - Girdi doğrulaması ve yetki.
  - DSA: e-posta onayıyla kuyruğa girer; içerik kaldırılır, bildirene karar gider.
- `docker compose up --build` sağlıklı; göç uygulandı.
- E2E (yeniden deneme kapalı) 24/24.

### 7e — teknik borç ve açık sorular

- Web'de DSA formu, doğrulama sayfası, ceza ve itiraz sayfası, askıdaki kullanıcı deneyimi ve
  E2E 7h'de.
- E-posta alt bilgisi "hesabınızla ilgili" diyor; hesabı olmayan DSA bildirenler için uygun değil.
- DSA bildirimi cezaya otomatik bağlanmıyor (`Penalty.dsaNoticeId` arayüzden dolmuyor). 8m-1'de karar formunda isteğe bağlı bağ eklendi (ADR-0065).
- DSA için IP başına ayrı sınır yok; kimlik doğrulama hız sınırı kullanılıyor.
- `messagingRestrictionLifted` denetim sabiti artık kullanılmıyor (eski kayıtlar için duruyor).
- Süre taraması 200'lük partilerle; çok sayıda eşzamanlı bitişte birkaç tur sürer.
- AB şeffaflık veritabanına gerekçe gönderimi ve şeffaflık raporu (Faz 8) hukukçuyla netleşmeli.

7d kararları (10.12.2026):

- Cihaz rastgele birinci taraf kimlikle tanınır (web çerezi, mobil kurulum kimliği); tarayıcı
  parmak izi yok.
- Bekletilen kazancı yeni `RISK` rolü inceler.
- Ret alıcıya tam iadedir; ilan kaldırılır, satıcı kaynaklı başarısızlık sayılır.
- İncelenmeyen bekletme süresiz bekler; otomatik bırakma yok, süreyi aşan kuyrukta işaretli.

### 7d — yapılanlar (ADR-0047)

- Veri (göç `20261229090000_faz7d_fraud_score`):
  - `RiskAssessment` (değiştirilmez skor kaydı: konu, kullanıcı, skor, sinyaller, inceleme).
  - `Order`: `riskScore`, `riskHoldAt`, `riskReviewedAt`, `riskReviewedBy*`, `riskOutcome`,
    `riskNote`.
  - `Session.deviceHash` (HMAC); IP ve cihaz özetine dizin.
  - `StaffRole.RISK`, `ListingFlagSource.FRAUD`, `ListingRejectCode.FRAUD`.
  - Market ayarı `fraud`: eşik 60, inceleme süresi 72 saat, yeni hesap 7 gün, yüksek tutar
    (TR 10.000 TL, BG 500 €), pencereler, 11 sinyalin ağırlıkları.
- Skor (`src/risk`): saf hesap (`risk-signals.ts`) ve veri toplama (`RiskService`).
  - Sinyaller: yeni hesap + yüksek tutar (alıcı, satıcı), paylaşılan IP, paylaşılan cihaz,
    alıcı-satıcı aynı IP/cihaz, VPN/vekil/Tor, satıştan önce fiyat düşüşü, kopya fotoğraf, hızlı
    sipariş, hızlı yayın, platform dışı ödeme ihlali.
  - Yerel ağ ve geri döngü adresi IP sinyali vermez.
  - `IpReputationProvider` adaptörü; geliştirme taklidi yalnızca 203.0.113.0/24'ü anonim sayar.
- Sipariş: skor sipariş açılırken (kapıda ödeme hariç) siparişle aynı işlemde kaydedilir.
  Eşikte ödeme alınır. Kazancı bırakan her geçişte defter kaydı ve onay komutu yerine bekletme
  (`payoutReleaseAt`) olur ve satıcıya `riskHeld` gider. Bırakma taraması inceleme bitmeden
  çalışmaz. Satıcı görünümünde `payoutReview`.
- Yeni sipariş olayı `riskRejected` (görevli): alıcıya tam iade; tamamlanmış siparişte yalnızca
  kazanç dağıtılmamışsa.
- Risk uçları (`/v1/admin/:market/risk`, `RISK`, 2FA):
  - Kuyruk: bekleyenler (süresi geçenler işaretli) ve incelenenler.
  - Ayrıntı: sinyaller ve tarafların hesap yaşı, doğrulama seviyesi ve geçmişi; kişisel veri yok.
  - Onay: tamamlanmışsa kazanç hemen bırakılır, `riskCleared`.
  - Ret: iade, ilan `FRAUD` koduyla kaldırılır, iki tarafa `riskRejected`. Uyuşmazlık açıkken
    ret yok.
  - İnceleme ve kararlar denetim kaydında.
- İlan: yayına gönderilirken skor; eşikte `FRAUD` işaretiyle moderasyon kuyruğuna. Moderatörün
  onayladığı ilanda yeniden açılmaz.
- Web: `__Host-argus_device` çerezi (ilk ziyarette, httpOnly, 2 yıl), BFF'den `X-Argus-Device`
  başlığı.
- Yönetim paneli:
  - "Risk" menüsü, kuyruk ve ayrıntı sayfası, onay ve ret formları.
  - Moderasyon ekranında dolandırıcılık işaretinin sinyalleri çevrilmiş görünür.
- Çeviriler üç dilde: yeni `risk` ad alanı (hatalar, sinyaller), bildirim ve e-posta
  (`riskHeld`, `riskCleared`, `riskRejected`), `admin.risk`, ret kodu ve işaret kaynağı.

### 7d — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (38 görev).
- Birim testleri:
  - API 820/820. Yeni: skor hesabı (eşikler, sınır, ağırlık 0), `RiskService` (bellek DB:
    paylaşılan IP/cihaz, aynı taraf, fiyat düşüşü, kopya fotoğraf, ihlal, hız, sağlayıcı hatası),
    `RiskReviewService` (kuyruk, onay öncesi/sonrası, ret, uyuşmazlık), durum makinesi
    (`riskRejected`), sipariş akışında bekletme.
  - Yönetim paneli 33/33.
  - Web: cihaz çerezi.
- API entegrasyon testleri 137/137. Yeni `risk.int-spec` (4 test, gerçek DB):
  - Aynı cihaz + VPN: skor 60. Ödeme alınır, tamamlanınca kazanç ve onay komutu yok, satıcıya
    bildirim. Moderatör kuyruğu göremez. Ayrıntıda kişisel veri yok. Onay kazancı bırakır, onay
    komutu açılır, ikinci karar 409.
  - Ret: iade komutu, defter dengede, ilan `FRAUD`, iki tarafa bildirim. Uyuşmazlık açıkken
    ret 409.
  - Yerel ağdan sipariş: skor 0.
  - Yeni satıcı + VPN + paylaşılan cihaz: ilan `PENDING_REVIEW`, `FRAUD` işareti (skor 75).
- `docker compose up --build` sağlıklı; göç uygulandı.
- E2E (yeniden deneme kapalı):
  - İlk koşu 23/24. Aracılı hesap devri testi düştü; tek başına geçti. Bu, 7a'dan beri bilinen
    ara sıra düşen test.
  - İkinci koşu 24/24. E2E siparişlerinin hepsinin skoru 0, bekletme yok.

### 7d — teknik borç ve açık sorular

- Gerçek IP itibarı sağlayıcısı seçilmedi (üretimde taklit kullanılamaz).
- Cihaz çerezi aydınlatma metnine ve çerez politikasına eklenmeli (hukukçu, Faz 9 çerez bannerı).
- Kısmi iade (`SETTLE`) bekletmeyi atlar; hakem kararı personel kararıdır.
- Skor yalnızca sipariş açılırken hesaplanır; sonradan gelen sinyaller (ör. sonradan açılan kopya
  fotoğraf işareti) bekletme açmaz.
- Web'de satıcıya "kazanç incelemede" gösterimi ve E2E 7g'de.
- Ağırlıklar ve eşikler gerçek veriyle ayarlanmalı (yanlış pozitif oranı izlenmeli).

7c kararları (10.12.2026):

- Kargo kayıtlarında 3 gün hareket görmeyen iade hakeme düşer.
- Tam iadede gidiş kargosu haksız çıkan satıcıdan alınır (7a ve 7b'deki tam iadeler dahil).
- İade satıcıya ulaşmışsa ürünün alıcıya geri gönderilip gönderilmeyeceğini hakem seçer.
- Hakem kararına 48 saat içinde bir kez itiraz; itirazı başka hakem inceler. Para hareketi
  itiraz süresi bitince (veya itiraz kararında hemen) yapılır.
- Alıcının ödemesi gereken kargo bedeli varsa hakem satıcı lehine değil kısmi iadeyle karar
  verir; bedel alıcının iadesinden düşülür.
- Kısmi iadede önce kargo, sonra komisyon ve hizmet bedeli kalan tutara oranla; kalanı satıcıya.

### 7c — yapılanlar (ADR-0046)

- Veri (göç `20261228090000_faz7c_arbitration`):
  - `StaffRole.ARBITER`, `DisputeStatus.DECIDED`, `ShipmentKind.REDELIVERY`,
    `DisputeReason.ACCOUNT_RECOVERED`, yeni `DisputeEscalation` (hakeme düşme sebebi).
  - `Dispute`: hakem (`arbiterId`, `arbiterMarket`, `arbiterClaimedAt`), karar (`decision*`,
    `decidedAt`, `decidedBy*`, `appealDeadline`), itiraz (`appealedAt`, `appealedBy`,
    `appealStatement`, `firstArbiter*`), kargo (`returnShippingParty`, `outboundShippingMinor`,
    `returnMovedAt`). Eski `IN_ARBITRATION` kayıtları `SELLER_CONTESTED` ile dolduruldu.
  - Market ayarı `disputes`: `returnLostDays` 3, `appealHours` 48.
- Durum makinesi: `disputeSettled` ve `recoverySettled` (kısmi iade, `SETTLE` komutu),
  `disputeRejected` (satıcı lehine), `recoveryRefunded` (hesap geri alma, tam iade; satıcı
  kaynaklı başarısızlık sayılır). `splitSettlement` bölüşümü hesaplar; geçersiz tutar 422.
- Ödeme: `approveItem` artık tutar alır; kısmi iade aynı ödemede iade ve onay komutunu birlikte
  açar.
- Hakem uçları (`/v1/admin/:market/disputes`, `ARBITER`, 2FA): kuyruk (`open`, `mine`,
  `decided`), ayrıntı (kanıt, ilan ve sipariş sohbeti, kargo hareketleri, sınırlar), üstlen,
  bırak, karar. İnceleme, üstlenme, bırakma ve karar denetim kaydında.
- Taraf ucu `POST /v1/orders/:id/dispute/appeal`: kararı gören taraf 48 saat içinde bir kez
  açıklamayla itiraz eder; karşı tarafa bildirim. Görünüme karar, itiraz, yeniden gönderim ve
  kargo payları eklendi.
- Hesap geri alma bildirimi (6d) uyuşmazlık kaydı açar ve doğrudan hakeme düşer.
- Zamanlayıcı: `returnsLost` (yolda takılan iade hakeme), `decisionsApplied` (süresi dolan
  karar uygulanır).
- Yeniden gönderim: hakem seçerse `REDELIVERY` gönderisi açılır; satıcı platform koduyla
  kargolar, alıcının adresini görmez.
- Yönetim paneli: "Uyuşmazlıklar" menüsü, kuyruk sekmeleri, ayrıntı sayfası (iki tarafın
  açıklaması ve kanıtı yan yana, sohbetler, kargo, tutarlar), üstlen/bırak ve karar formu.
- Bildirimler üç dilde: `disputeDecided`, `disputeAppealed`, `disputeSettled`,
  `disputeRejected`.

### 7c — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (38 görev).
- Birim testleri: API 797/797 (bölüşüm formülü, kısmi iade defteri, satıcı lehine karar,
  hesap geri alma bekletmesi), yönetim paneli 30/30 (karar formu ayrıştırma).
- API entegrasyon testleri 133/133. `disputes.int-spec` 11 test, 3'ü yeni:
  - Satıcı lehine karar, alıcının itirazı, ilk hakem itirazı üstlenemez, ikinci hakem tam iade
    verir; para hemen, gidiş kargosu satıcıdan, defter dengede.
  - İade satıcıdayken kısmi iade ve geri gönderim; satıcı lehine seçilemez (kargo bedeli var).
    Süre dolunca tarama uygular: alıcıya iade − kargo, komisyon orantılı, yeniden gönderim kodu.
  - Yolda 3 gün hareketsiz iade hakeme düşer (süre son hareketten sayılır, bir an önce düşmez).
- `docker compose up --build` sağlıklı; göç uygulandı.
- E2E (yeniden deneme kapalı) 24/24.

### 7c — teknik borç

- Tam iadede ürün alıcıda kalır; hakem "iade kargosuyla tam iade" seçemez (kısmi iade ve geri
  gönderim kullanılır).
- Yeniden gönderim kodu açılamazsa günlüğe yazılır, yeniden denenmez.
- Kullanılmayan iade kodu kargo firmasında iptal edilmiyor (7b'den).
- Hesap geri alma kararlarının entegrasyon testi yok (durum makinesi ve birim akışı test edildi).
- API alan hatası `refundMinor`, panel form alanı `refund`; alan altında değil formun üstünde
  görünür.
- Taraf ekranları (karar, itiraz, yeniden gönderim) 7g'de.

7b kararları (10.12.2026):

- Alıcı iadeyi 5 gün içinde kargoya vermezse uyuşmazlık satıcı lehine kapanır; süre dolmadan
  hatırlatma gider.
- İade satıcıya teslim edildikten sonra satıcı 48 saat içinde kontrol etmezse tam iade.
- İade yalnızca platform kargo koduyla; alıcı satıcının adresini görmez.

### 7b — yapılanlar (ADR-0045)

- Veri (göç `20261227090000_faz7b_return_shipping`):
  - `Shipment.kind` (`OUTBOUND`, `RETURN`); siparişte her türden bir gönderi
    (`@@unique([orderId, kind])`). Gönderi sorguları bileşik anahtara geçti.
  - `Dispute`: `returnDeadline`, `returnReminderAt`, `returnDeliveredAt`, `inspectDeadline`,
    `returnShippingMinor`. Yeni durumlar `RETURN_IN_TRANSIT`, `AWAITING_INSPECTION`.
  - Market ayarı `disputes`: `returnShipDays` 5, `returnReminderHours` 24, `inspectHours` 48.
- Uç noktalar (`/v1/orders/:id/dispute`):
  - `POST return`: alıcı iade kargo kodu alır (tekrar güvenli). Gönderi satıcının şifreli
    adresine açılır; alıcıya yalnızca kod ve takip numarası döner.
  - `POST return/received`: satıcı onaylar, tam iade.
  - `POST return/rejected`: satıcı açıklama ve kanıtla itiraz eder, hakeme geçer. Satıcı bu
    aşamada kanıt yükleyebilir.
- İade takibi: `ShippingService.applyUpdate` iade gönderisinde uyuşmazlığı ilerletir, siparişe
  dokunmaz. Teslim alındı: yolda. Teslim edildi: kontrol süresi başlar, satıcıya bildirim.
  Alıcıya geri döndü: hakem.
- Yeni sipariş olayı `returnExpired` (sistem): onayla aynı defter kaydı ve komut; ilan satıldı.
- Zamanlayıcı (sipariş taraması): iade hatırlatması (bir kez), kargolama süresi (önce kargo
  firmasına sorulur; teslim alınmışsa iade yolda sayılır), kontrol süresi (tam iade).
  Tarama sonucunda `returnsExpired`, `inspectionsExpired`, `returnReminders`.
- İade kargosu ücreti: iadeyle biten uyuşmazlıkta satıcı bakiyesinden kargo hesabına
  (paket boyutu tarifesi, anahtar `dispute:<id>:returnShipping`). Tutar yalnızca satıcıya
  gösterilir.
- Görünüm: iade adresi yalnızca satıcıya; iki tarafa iade gönderisi ve süreler; role göre
  `shipReturn`, `returnReceived`, `returnRejected`.
- Bildirimler üç dilde: `disputeAccepted` metni güncellendi; yeni `disputeReturnSoon`,
  `disputeReturnDelivered`, `disputeReturnExpired`.

### 7b — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (38 görev).
- Birim testleri: API 792/792. Yeni: `returnExpired` yalnızca sistem uygular, kazanç satıcıya.
- API entegrasyon testleri 130/130. `disputes.int-spec` 8 test, 5'i yeni:
  - Kod alma (satıcı alamaz, markette olmayan firma reddi, tekrar güvenli), alıcı adresi görmez.
    Kargo teslim alınca yolda, sipariş durumu değişmez. Teslimde kontrol süresi ve tek bildirim
    (tekrar gelen teslim yeniden başlatmaz). Satıcı onaylar: tam iade, satıcı bakiyesi −ücret,
    kargo hesabı +ücret, defter dengede, ilan yeniden yayında.
  - Hatırlatma bir kez. Kod alınmış ama kargoya verilmemiş iade süre sonunda satıcı lehine
    kapanır; kazanç satıcıya, ilan satıldı; geç gelen kargo hareketi kapanmış uyuşmazlığı açmaz.
  - Süre dolduğunda kargo teslim almışsa iade yolda sayılır, kapanmaz.
  - Satıcı kanıtsız itiraz edemez; kanıtla itiraz edince sipariş `DISPUTED`, para emanette.
  - Kontrol süresi dolunca tam iade ve ücret; iade alıcıya geri dönerse hakem.
- `docker compose up --build` sağlıklı; göç uygulandı.
- E2E (yeniden deneme kapalı) 24/24.

### 7b — teknik borç ve açık sorular

- Kod alınıp kullanılmayan iade gönderisi kargo firmasında iptal edilmiyor; gerçek sağlayıcı
  entegrasyonunda iptal çağrısı gerekli.
- ~~Yolda kaybolan iade için süre yok~~: 7c'de 3 gün sonra hakeme düşüyor.
- Kargo firması sorgusu sürekli hata verirse süresi dolan iade her taramada yeniden denenir
  (günlüğe yazılır), kapanmaz.
- ~~Tam iadede gidiş kargosu kimseden alınmıyor~~: 7c'de satıcıdan alınıyor.

### 7a — yapılanlar (ADR-0044)

- Veri: `Dispute`, `DisputeEvidence`, `Order.notArrivedAt` (göç
  `20261226090000_faz7a_disputes`). Market ayarı `disputes`: yanıt 48 saat, gelmedi 7 gün,
  kanıt sınırları.
- Durum makinesi:
  - `issueReported` artık kargoda (yalnızca "gelmedi") ve teslimden sonra açılır; yalnızca
    kargolu ve dijital siparişte.
  - Yeni olaylar: `disputeEscalated`; `disputeRefunded` (tam iade, defter ve iade komutu);
    `disputeWithdrawn` (onay).
  - `TransitionContext.within`: uyuşmazlık kaydı geçişle aynı işlemde yazılır.
- `DisputesService` ve uç noktalar (`/v1/orders/:id/dispute`): kanıt yükleme, açma,
  görüntüleme, kabul (iade adresiyle veya doğrudan iade), itiraz (kanıt zorunlu), geri çekme.
- Kanıt:
  - Görsel yeniden kodlanır: meta veri ve konum temizlenir, WebP.
  - Video baş baytlarından doğrulanır.
  - Geçerli dosya kalıcı gizli öneke taşınır; başarısız işlemde silinir.
  - Depoya `peek` (baş baytlar) ve `copy` eklendi.
- Zamanlayıcı: yanıt süresi dolan uyuşmazlık tam iadeyle kapanır (sipariş taramasında
  `disputesAccepted`).
- Bildirimler üç dilde: `orderIssueReported` metni güncellendi; yeni `disputeAccepted`,
  `disputeEscalated`, `disputeRefunded`.
- Yeni çeviri ad alanı `dispute` (hatalar, sebepler).
- Mağaza başarı oranı: `disputeRefunded` satıcı kaynaklı başarısızlık sayılır.
- Eski kanıtsız `POST /v1/orders/:id/report` ve web'deki "Sorun bildir" düğmesi kaldırıldı;
  kanıtlı form 7g'de.
- Arama sayfalama hatası düzeltildi (CI'da ara sıra kırılan test):
  - "Önerilen" sıralamada yenilik puanı `now` çapasıyla hesaplanıyordu.
  - İki sayfa isteği arasında saat ilerleyince puan biraz düşüyordu (0.70974994 → 0.7097499).
    Sayfa sınırındaki ilan ikinci sayfada tekrar geliyordu; üretimde ilan tekrarlanır veya
    atlanırdı.
  - Çapa artık imleçte taşınıyor; sonraki sayfa ilk sayfanın çapasıyla puanlanıyor. Çapasız
    eski imleç "şimdi"yi kullanır.

### 7a — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- Birim testleri:
  - API 791/791.
  - Durum makinesi: "gelmedi" 7 gün kuralı, itirazı yalnızca satıcı taşır, tam iadede defter
    (emanet 0, iade = ödenen), geri çekmede kazanç satıcıya, kapıda ödemede açılmaz.
  - Kanıt: tür listesi, videonun baş baytlarından doğrulanması (sahte uzantı reddi), sebep ve
    teslim şekli tutarlılığı.
- API entegrasyon testleri 125/125. Yeni `disputes.int-spec` (3 test, gerçek DB):
  - Hasarlı ürün: kanıtsız ret, tutarsız sebep, başka siparişin anahtarı, satıcının açması
    reddedilir. Görsel WebP'ye çevrilip taşınır. Satıcı iade adresiyle kabul eder, para
    emanette kalır. Alıcı geri çeker, kazanç satıcıya, defter dengede.
  - Video: uzantısı değiştirilmiş dosya reddedilir ve silinir. Satıcı kanıtsız itiraz edemez;
    kanıtla itiraz edince sipariş `DISPUTED`.
  - Ürün gelmedi: süreden önce ret, kanıtsız açılır. Yanıt süresi dolunca tam iade (tarama bir
    kez), iade komutu, ilan yeniden yayında, iki tarafa bildirim.
- `docker compose up --build` sağlıklı.
- E2E (yeniden deneme kapalı) dört tam koşu: 22/24, 23/24, 24/24, 24/24. Düşen testler her
  koşuda farklıydı (`admin-moderation`, aracılı hesap devri, otomobil ilanı) ve tek başına
  geçti. 7a'nın dokunduğu akışlarla ilgisiz görünüyor; izlenecek.

### 7a — teknik borç

- ~~Video meta verisi (konum dahil) temizlenmiyor; yalnızca taraflar ve görevliler görür.~~ T3-1'de meta veri kutuları siliniyor (ADR-0088).
- ~~Uyuşmazlık verisi KVKK veri dışa aktarmasında yok~~ (T3-1, ADR-0088); saklama süresi ve
  silme politikası hukukçuyla belirlenmeli.
- ~~Görevlinin kanıtlara erişimi~~: 7c hakem panelinde.
- Tam E2E koşusunda ara sıra ilgisiz bir test düşüyor (her seferinde farklı); kök neden
  incelenmeli.

## Faz 6 — Dijital ürün, e-pin ve oyun ticareti — tamamlandı

Proje sahibinin kararları (09.12.2026):

- Bir siparişte 1–10 adet (market ayarı). Kodlar adet kadar ayrılır, ilan stok bitene kadar
  yayında kalır.
- Teslim edilen kod alıcıya her zaman gösterilir; her gösterim zaman, IP ve cihazla loglanır.
- Satıcının elle teslimi 1 saat. Süre aşılırsa alıcı iptal edebilir; 24 saat sonra otomatik
  iade. Teslimden sonra alıcının onay süresi 24 saat.
- Oyun hesabı satışı açık. Aracılık seçilebilir: aracısız %6, aracılı %10 komisyon. Aracılı
  devirde destek görevlisi (yeni `SUPPORT` rolü) alıcı ve satıcıyla platform içi üçlü sipariş
  sohbetinde devri yönetir. Hukuki risk proje sahibinde; market bazında oyun yasak listesi.
- Komisyon oranları yönetim panelinden de değiştirilebilir: market, kategori ve aracılık modu
  bazında; yapılandırma dosyası varsayılan.
- Kur çevirisi yok: satıcı fiyatı kendi marketinin para biriminde girer. Kurumsal bayi API'si
  Faz 8'de, teslim kanıtı videosu Faz 7'de.

| Adım | Kapsam                                                                                     | Durum |
| ---- | ------------------------------------------------------------------------------------------ | ----- |
| 6a   | Kod deposu: şifreli kodlar, kör dizinle tekillik, CSV yükleme, stok                        | Tamam |
| 6b   | Anında teslim: siparişte adet, ödemede kod atama (< 5 sn), kod gösterimi ve logu           | Tamam |
| 6c   | Elle teslim: 1 saat süre, teslim kanıtı, 24 saat onay, zamanlayıcılar                      | Tamam |
| 6d   | Hesap satışı: aracılı/aracısız, şifreli hesap bilgisi, kontrol listesi, oyun yasak listesi | Tamam |
| 6e   | Canlı destek: `SUPPORT` rolü, destek kuyruğu, üçlü sipariş sohbeti                         | Tamam |
| 6f   | Yönetim panelinde komisyon oranları (market + kategori + aracılık), denetim kaydı          | Tamam |
| 6g   | Web ekranları: dijital satın alma, teslim, hesap devri, sipariş sohbeti, kod ve stok; E2E  | Tamam |
| 6h   | Satıcı mağaza sayfası (istatistikler, çevrimiçi durumu), Faz 6 kabul kontrolü ve kapanış   | Tamam |

### Faz 6 kabul kriterleri (10.12.2026)

| Kriter                                                    | Kanıt                                                                                                                                                  |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E-pin satın alınınca kod 5 sn içinde alıcıya gösteriliyor | `digital.int-spec` (ödemede anında teslim, gerçek DB); E2E `digital.spec` (ödemeden sonra 5 sn içinde "teslim edildi", kodlar alıcıda)                 |
| Aynı kod ikinci kez satılamıyor                           | `digital.int-spec`: iki alıcının eşzamanlı ayırmasında biri alır, diğeri 409; kör dizinle markette tekillik; E2E'de tekrar eden satır bir kez yüklenir |
| Elle teslimde süre aşımı otomatik iadeyi tetikliyor       | `orders-flow.spec`: 1 saat sonra alıcı iptali, 24 saatte zamanlayıcıyla otomatik iade, stok geri döner                                                 |

Faz 6 tamamlandı. Faz 7'ye kalanlar: uyuşmazlıkta iadeyle kapanan siparişlerin başarı oranına
katılması, puan ve yorumlar, teslim kanıtı videosu.

### 6h — yapılanlar (ADR-0043)

Proje sahibinin kararları (10.12.2026):

- Başarı oranı = tamamlanan / (tamamlanan + satıcı kaynaklı başarısızlık). Satıcı kaynaklı:
  satıcı iptali, teslim veya kargolama süresi aşımıyla otomatik iade, süre geçtikten sonra
  alıcı iptali. Alıcının vazgeçmesi ve ödenmeyen siparişler sayılmaz.
- Çevrimiçi durumunu gizleme her yerde geçerli: mağaza sayfası ve mesajlaşma.
- "Boost ve Hizmet" kategorisi ve `rank` alanı 6h'de.

Yapılanlar:

- API:
  - `StoreStatsService`: son 90 günde tamamlanan satış, başarı oranı, dijital teslim ve
    kargolama ortalaması; tek SQL sorgusu, 15 dakika Redis önbelleği.
  - Market ayarı `storeStats: { windowDays, minOrders, cacheMinutes }`.
  - Eşiğin altında oran ve süreler `null`.
  - `GET /v1/users/:id` artık `stats` (puan ve yorum Faz 7'de `null`) ve `presence` döndürüyor.
  - `Profile.showOnlineStatus` (göç `20261225090000_faz6h_store_page`); `PATCH /v1/me/profile`.
  - `PresenceService`: gizleyen kullanıcı çevrimdışı ve son görülmesiz; bağlanma duyurusu yok;
    ayar değişince izleyenlere hemen duyuru.
- `messaging` E2E testindeki kararsız çevrimiçi durumunun iki kök nedeni düzeltildi:
  - Gerçek zamanlı bilet ucu, giriş denemeleri için olan sıkı IP sınırındaydı (üretimde
    dakikada 10). Sınır dolunca soket bağlanmıyordu. Artık yalnızca genel sınır geçerli.
  - Sayfa geçişinde soket kapanıp yeniden açılırken kapanış işleyicisi yeni bağlantıdan sonra
    çevrimiçi anahtarını siliyordu.
- Katalog: "Boost ve Hizmet" kategorisi (`digital.boosting`; elle teslim, oyun, sunucu, hizmet
  türü, mevcut ve hedef rank) ve oyun hesabına `rank` alanı.
- Web:
  - Mağaza sayfası: çevrimiçi / son görülme satırı, istatistik kartı (tamamlanan satış, başarı
    oranı, dijital teslim, kargolama), "yeterli veri yok" ve eşik açıklaması.
  - Profil formunda "Çevrimiçi durumumu göster" seçeneği.
  - Süre biçimi: 120 dakikaya kadar dakika, 48 saate kadar saat, sonra gün.
- Çeviriler üç dilde (`web.user.stats.*`, `web.user.online/offline/lastSeen`,
  `web.profile.showOnlineStatus*`).

### 6h — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- Birim testleri:
  - API 784/784: istatistik eşikleri ve önbellek (Redis yokken her istekte hesap), gizli
    çevrimiçi durumu, ayar değişince duyuru, kapanış sırasında yeniden bağlanan kullanıcı
    (düzeltmeden önce kırılan test), açık profil ve profil güncellemesi.
  - Web 84/84: süre biçimi.
- API entegrasyon testleri 122/122. Yeni `store-stats.int-spec` gerçek SQL'i doğruluyor:
  - satıcı kaynaklı başarısızlık (satıcı iptali, süre sonrası alıcı iptali) sayılır;
  - elden teslimde alıcı iptali, ödenmeyen sipariş, 90 gün öncesi ve başka satıcı sayılmaz;
  - oran 0,75, dijital teslim 2 dk, kargolama eşik altında boş; önbellek;
  - çevrimiçi durumunu gizleme ve açma.
- `docker compose up --build` sağlıklı.
- E2E 24/24, yeniden deneme kapalı iki tam koşuda. `account.spec`: mağaza istatistikleri ve
  çevrimiçi durumunu gizleme / açma.
- Kararsız `messaging` testi: paralel tekrarda (4 kopya) dördü de düşüyordu. API kaydında bilet
  ucunun 429 döndüğü görüldü. İki düzeltmeden sonra paralel 4/4 ve 8/8 geçti (ADR-0043).

### 6h — teknik borç

- İstatistik önbelleği 15 dakika: yeni satış mağaza sayfasında gecikmeli görünür.
- Birden çok API örneğinde çevrimiçi yarışı farklı örneklerdeki bağlantılar için dar bir pencerede
  kalabilir; 30 sn'lik anahtar yenilemesi durumu düzeltir.
- Uyuşmazlık iadeleri (Faz 7) başarı oranına henüz katılmıyor.

### 6g — yapılanlar

Proje sahibinin kararları (10.12.2026):

- Mağaza sayfasında çevrimiçi durumu görünür; satıcı gizleyebilir.
- İstatistikler son 90 günden, en az 5 siparişle gösterilir.
- Teslim süresi: dijitalde ödeme → teslim, fizikselde ödeme → kargolama; ayrı gösterilir.
- İki PR: 6g web ekranları ve E2E; 6h mağaza sayfası ve Faz 6 kapanışı.

Yapılanlar:

- Ödeme sayfası (dijital ilan):
  - Adres yok. Teslim türüne göre açıklama ve stok bilgisi.
  - Adet seçimi (stok ve market sınırına kadar); her değişiklikte tutar API'den.
  - Elle teslimde zorunlu teslim bilgisi (karakter adı, sunucu; yalnızca satıcı görür).
  - Aracılı hesap devrinde adet yok, aracılık açıklaması.
  - İlan sayfasında dijital ilanlara "Güvenli Öde" düğmesi açıldı.
- Sipariş sayfası:
  - Dijital ilerleme adımları (ödeme, ödendi, teslim, tamam).
  - Süre satırı: dijital teslim süresi; aracılı devirde bilgiler iletildikten sonra destek
    doğrulama süresi.
  - Anında teslim: "Kodları göster" düğmesi (gösterim API'de kaydediliyor), tek tek ve toplu
    kopyalama.
  - Elle teslim: alıcının teslim bilgisi, satıcının notu ve kanıt görselleri. Satıcının teslim
    formunda görseller seçilince tek tek yükleniyor (gövde sınırı görsel başına).
  - Hesap devri:
    - Satıcının hesap bilgisi formu; aracılı devirde doğrulanana kadar düzeltilebilir.
    - Alıcının "Hesap bilgilerini göster" düğmesi ve 5 maddelik güvenlik kontrol listesi.
      Liste tamamlanınca onay düğmesi açılıyor.
    - Bekleme süresinde "hesap geri alındı" bildirimi (onay ister).
    - Satıcıya kazanç durumu (bekliyor, aktarıldı, tutuldu).
  - Aracılı devrin üçlü sohbeti: gerçek zamanlı (`order:message`), yeniden bağlanınca son sayfa,
    önceki mesajlar, sistem iletileri, dolandırıcılık uyarı bandı.
- Satıcı:
  - İlanlarım'da dijital ilanlara "Kodları yönet" / "Stok" bağlantısı.
  - Yeni sayfa `/hesabim/ilanlar/[id]/stok` (`/profil/obyavi/[id]/nalichnost`,
    `/account/listings/[id]/stock`):
    - Anında teslim: stok özeti, yapıştırma veya CSV/TXT ile kod yükleme, durum süzgeçli kod
      listesi (yalnızca son 4 karakter), satılmamış kodu silme.
    - Elle teslim: stok adedi.
- API: İlanlarım listesi ve ilan sahibinin görünümü `digital: { delivery, stock }` döndürüyor.
- Çeviriler üç dilde (`web.digital.*`, `web.orders.checkout.digital.*`,
  `web.orders.digital.*`).

Yeni ADR gerekmedi: ekranlar ADR-0037–0042'deki API'leri kullanıyor.

### 6g — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- Birim testleri:
  - API 775/775: İlanlarım ve ilan sahibinin görünümünde dijital teslim türü ve stok (yeni test).
  - Web 83/83: sohbet birleştirme, adet ve stok girdisi, kod durumu; dijital adımlar, süre
    satırı (teslim / destek doğrulaması), dikkat gerektiren işlemler.
- API entegrasyon testleri 119/119.
- `docker compose up --build` sağlıklı.
- E2E (yeni `digital.spec.ts`, 3/3):
  - E-pin: kod yükleme (tekrar eden satır bir kez), 2 adet satın alma, ödemeden sonra durum
    5 sn içinde "teslim edildi", kodlar alıcıda, satıcı deposunda 2 satıldı / 1 satışta.
  - Elle teslim: stok, alıcının teslim bilgisi satıcıda, not ve ekran görüntüsüyle teslim, alıcı
    onayı.
  - Aracılı hesap devri: satıcı bilgileri doğrulamaya gönderir, sohbet iletisi alıcıya canlı;
    destek görevlisi (2FA'lı personel) admin panelinde üstlenir, bilgileri görür, yazar
    (iletisi alıcı ve satıcıya canlı), doğrular; alıcı kontrol listesini tamamlar ve onaylar.
- Değişen E2E beklentileri: dijital ilanda Güvenli Öde düğmesi artık var (`listing-page`);
  kodsuz e-pin ilanında satın alma sayfası "stok yok" gösteriyor (`messaging`).
- Tam koşu 23/24: `messaging` testinde çevrimiçi durumu satırı düştü. Tek başına iki koşuda yine
  düştü, üçüncüde geçti. Bilinen kararsız test (Faz 4–5 notları); bu adımda mesajlaşma ve
  çevrimiçi koduna dokunulmadı.

### 6g — teknik borç

- ~~`messaging` E2E testindeki çevrimiçi durumu kontrolü kararsız~~: 6h'de kök neden bulundu ve
  düzeltildi (ADR-0043).
- Sipariş sohbetinde "yazıyor" ve okundu bilgisi yok (sohbet ekranındaki gibi).
- Admin panelindeki destek sohbeti hâlâ gerçek zamanlı değil (6e'den).
- Yerel veritabanında `digital.gameAccount` kategorisi eski tohumdan kapalı kalmıştı; E2E için
  yerelde SQL ile açıldı. Mevcut ortamlarda yönetim panelinden açılmalı.
- ~~CI'da arama sayfalama testi ara sıra kırılıyor~~: 7a'da kök neden bulundu ve düzeltildi
  (aşağıda).

### 6f — yapılanlar (ADR-0042)

Proje sahibinin kararları (10.12.2026):

- Oranları yalnızca ADMIN değiştirir.
- Bütün ücret alanları değiştirilebilir: komisyon yüzdesi, alt ve üst sınır, alıcı hizmet bedeli
  yüzdesi ve sabit hizmet bedeli.
- Kapsam: market genel kuralı, kategori ve kategorinin aracılı istisnası.
- Yeni oran hemen ve yalnızca yeni siparişlere uygulanır.

Yapılanlar:

- Her market veritabanında `FeeOverride` tablosu (kategori, aracılık, kısmi kural JSON, yazan kişi).
- Tablo birleştirme `applyFeeOverrides` / `withFeeTable` (`@argus/config`): panel istisnası
  yapılandırmanın üzerine yazılır, hesap sırası değişmez.
- `FeesService`:
  - Market başına 30 saniye önbellek; yazan örnek önbelleği hemen temizler.
  - Sipariş önizlemesi ve açılışı panel oranlarıyla hesaplanır.
- Uçlar:
  - Herkese açık `GET /v1/fees`.
  - Yalnızca ADMIN: `GET/PUT/DELETE /v1/admin/:market/fees`.
- Doğrulama:
  - Şema `strict`; boş kural 400; genel kuralda aracılık 400.
  - Bilinmeyen kategori 422.
  - Komisyonun alt sınırı üst sınırını aşarsa 422.
- Denetim kaydı (`fees.override_saved` / `fees.override_deleted`): önceki ve yeni kural saklanır.
- Web: ilan sihirbazının kazanç önizlemesi API'deki tabloyu ve ilandaki aracılık seçimini
  kullanıyor; tablo okunamazsa yapılandırmadaki tabloyu.
- Admin paneli "Komisyonlar" sayfası:
  - Genel kural, kategori satırları (kaynak rozeti), düzenleme ve kaldırma.
  - Yeni istisna formu ve değişiklik geçmişi.
  - Oranlar yüzde, tutarlar ana birim olarak giriliyor.

### 6f — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- Birim testleri:
  - Tablo birleştirme (2 test).
  - `FeesService` (4 test): panel oranıyla hesap; aynı anahtarda değiştirme ve geçmiş;
    doğrulamalar; önbellek süresi.
  - Admin form çevirisi ve kategori satırları (4 test).
- API entegrasyon testleri 119/119. Yeni test:
  - Destek görevlisine 403, bilinmeyen kategoriye 422.
  - Aracılı oran %12 olunca yeni sipariş 12.000; önceki sipariş 10.000 olarak dondurulmuş.
  - Herkese açık tablo panel oranını gösteriyor; kaldırma ve ikinci kaldırmaya 404.
- `docker compose up --build` sağlıklı.
- E2E:
  - Yeni test "yönetici komisyonu değiştirir, geçmişte görür, geri alır" geçti.
  - Tam koşuda 20/21: otomobil ilanı aramasında "1 ilan" beklenirken önceki koşulardan kalan
    Kadıköy Clio ilanları yüzünden "2 ilan" çıktı (yerel veritabanında biriken veri).

### 6f — teknik borç

- E2E testleri yerel veritabanında biriken veriden etkileniyor (arama sayısı). Test kendi
  ilanını benzersiz terimle aramalı veya koşu öncesi test verisi temizlenmeli.
- Paneldeki oran değişikliği diğer API örneklerine en geç 30 saniyede yansır (önbellek).

### 6e — yapılanlar (ADR-0041)

Proje sahibinin kararları (10.12.2026):

- Aracılı devirde bilgileri önce destek görevlisi doğrular, sonra alıcıya açılır.
- Destek doğrulaması için ayrı süre (24 saat); dolarsa otomatik iade.
- Üçlü sohbet yalnızca aracılı siparişlerde.
- Destek kuyruğu ve sohbet ekranları admin panelinde 6e'de; alıcı ve satıcı ekranları 6g'de.

Yapılanlar:

- Yeni personel rolü `SUPPORT`. CLI `grant-role` ve admin menüsü bu rolü tanıyor.
- Durum makinesi:
  - `accountSubmitted` (satıcı): sipariş PAID kalır, alıcı iptal edemez, otomatik iade
    şimdi + `digital.mediationVerifyHours`.
  - `mediationVerified` (görevli): DELIVERED, bilgiler alıcıya açılır.
  - `mediationRejected` (görevli): iade.
  - `accountDelivered` artık yalnızca aracısız devirde.
- Satıcı doğrulamaya kadar bilgileri düzeltebilir; süre uzamaz.
- Destek uçları (`/v1/admin/:market/mediation`):
  - Kuyruk (bekleyenler, üstlendiklerim) ve sipariş ayrıntısı.
  - Üstlen (aynı anda tek görevli) ve bırak (üstlenen veya ADMIN).
  - Bilgi görüntüleme: erişim kaydı ve denetim kaydı.
  - Doğrula, gerekçeli reddet, sohbet.
- Sipariş sohbeti:
  - Yeni tablo `OrderMessage`; alıcı ve satıcı için `/v1/orders/:id/chat`.
  - Dolandırıcılık uyarıları iletiyle saklanır.
  - Gerçek zamanlı olay `order:message`.
  - Görevlinin iletisi taraflara `orderChatMessage` bildirimi üretir.
  - Sistem iletileri üç dilde.
- Bildirimler: aracısız devir ve doğrulama alıcıya `orderDelivered`, ret iki tarafa
  `orderCancelled`.
- KVKK: hesap silinince sipariş sohbeti iletileri içeriksizleşir.
- Admin paneli:
  - "Aracılı devir" kuyruğu (iki sekme).
  - Sipariş sayfası: sohbet, ileti formu, hesap bilgisi gösterimi, işlemler.

### 6e — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- Birim testleri (4 yeni, sipariş akışı):
  - Satıcı iletir; sipariş PAID kalır, alıcı göremez ve iptal edemez.
  - Düzeltme süreyi uzatmaz; 24 saatte otomatik iade, sohbet kapanır.
  - Üstlenme tekil; bilgi görüntüleme kayıtlı ve alıcının görüntüleme zamanını değiştirmez.
  - IBAN uyarısı; görevli iletisi bildirimi; doğrulama sonrası 48 saat onay ve 14 gün bekletme.
  - Ret: gerekçe sohbette, iade, ilan yayında.
  - Aracısız siparişte sohbet yok, personel göremez.
- Admin birim testleri: menü ve sohbet yardımcıları.
- KVKK testi: sohbet iletileri içeriksizleşiyor.
- API entegrasyon testleri yeşil. 6d testi aracılı akışa genişletildi:
  - Moderatöre ve başka markete 403.
  - Üstlenmeden bilgi yok; ikinci üstlenme 409.
  - Bilgi `no-store`; üçlü sohbet; doğrulama; denetim kayıtları.
- `docker compose up --build` sağlıklı.
- E2E: 20 testin her biri yerelde geçti, ama hepsi aynı koşuda değil. Aynı yerel veritabanında
  art arda tam koşularda 1–2 test düştü (ilan araması sayısı, çevrimiçi durumu, bildirim); her biri
  tek başına tekrar koşunca geçti.

### 6e — teknik borç

- Admin panelinde gerçek zamanlı sohbet yok (sayfa işlemden sonra yenileniyor); görevliye yeni
  iş bildirimi yok.
- Admin ekranlarının E2E testi 6g'de web ekranlarıyla birlikte.
- Görevlinin bilgi görüntüleme kayıtlarının saklama süresi KVKK politikasıyla belirlenecek.

### 6d — yapılanlar (ADR-0040)

Proje sahibinin kararları (10.12.2026):

- Aracılığı satıcı ilanda seçer, komisyonu satıcı öder: aracısız %6, aracılı %10.
- Onay süresi 48 saat.
- Kazanç 14 gün bekler.
- Yasak liste boş başlar.

Yapılanlar:

- Hesap kategorisi (`digital.gameAccount`) açıldı.
  - `deliveryType` alanı tek seçenekle ezildi: `account`. Yeni alan `mediation`
    (`direct`/`mediated`).
  - Mevcut veritabanlarında kategori yönetim panelinden açılır.
- Komisyon:
  - Yeni market ayarı `mediatedCategoryFees`.
  - Varsayılanlar: hesap satışı %6, aracılı %10.
  - Aracılık sipariş anında `Order.mediated` alanına yazılır.
- Yasak liste: market ayarı `digital.accountBannedGames`. Listedeki oyunun ilanı yayına çıkmaz
  ve sipariş açılamaz.
- Sipariş: hesap tek adettir; ilan rezerve edilir, teslimde satıldı olur.
- Devir:
  - Uç `POST /v1/orders/:id/account` (yeni olay `accountDelivered`). Bilgiler `DigitalCrypto`
    ile `account:<sipariş>` bağlamında şifrelenir.
  - Uç `GET /v1/orders/:id/account`: yalnızca alıcıya açık, her gösterim kaydedilir, yanıtta
    kontrol listesi maddeleri.
  - Uç `POST .../account/checklist`: liste onaylanmadan alıcı onayı yok. 48 saatte otomatik onay
    yine çalışır.
- Kazanç bekletme:
  - Tamamlanmada defter kaydı ve kuruluş onayı yapılmaz, `payoutReleaseAt` (+14 gün) yazılır.
  - Zamanlayıcı süresi dolanı bırakır (`releasePayout`: defter, `APPROVE`, olay).
  - `POST .../account/recovery` kazancı bloke eder ve satıcıya bildirim gönderir.
  - Cüzdanda bekleyen kazanç blokede görünür.
- `MachineContext` üzerinden `payoutHoldUntil`. Komut üretimi `OrderTransitions.command`
  yardımcısına taşındı.

### 6d — doğrulama (10.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- Yeni birim testleri:
  - Komisyon aracısız ve aracılı (`fees.test.ts`).
  - Hesap satışı akışı 5 test: komisyon ve adet; rezervasyon, şifreli devir, 48 saat, kontrol
    listesi; 14 gün bekletme ve bırakma; geri alma bildirimi; liste onayı olmadan otomatik onay.
  - Teslim türü ve yasak liste.
- Katalog testleri kapalı kategoriyi test içinde kendisi kapatıyor; tohumda kapalı kategori
  kalmadı.
- API entegrasyon testleri yeşil. Yeni test şunları kapsıyor:
  - Aracılı %10 komisyon.
  - Şifreli devir, satıcıya 404, kontrol listesi olmadan 409.
  - Cüzdanda blokede 900 ₺, çekilebilir 0.
  - Zamanlayıcıyla bırakma, tek `APPROVE`, defter dengede.
- `docker compose up --build` sağlıklı, E2E yeşil.

### 6d — teknik borç

- Geri alma bildiriminin incelenmesi ve iadesi Faz 7'de.
- Yasak listesi hukuki incelemeyle doldurulacak.
- Aracılı devirde destek görevlisi ve üçlü sohbet 6e'de; web ekranları 6g'de.

### 6c — yapılanlar (ADR-0039)

Proje sahibinin kararları (09.12.2026):

- Alıcının teslim bilgisi (karakter adı, sunucu) siparişte zorunlu bir metindir.
- Satıcının teslim notu zorunludur, ekran görüntüsü isteğe bağlıdır.
- Stoku satıcı girer; stok sipariş açılınca düşer.

Yapılanlar:

- Yeni alanlar `Listing.stock`, `Order.buyerNoteEnc`, `Order.deliveryNoteEnc` ve
  `Order.deliveryProofKeys` (`20261221090000_faz6c_manual_digital`).
- Stok:
  - Uç `PUT /v1/me/listings/:id/stock` (en çok 100.000).
  - Sipariş açılınca stok koşullu düşer; iptal ve iadede geri döner.
  - Son adetler teslim edilince ve bekleyen sipariş yoksa ilan satıldı olur.
  - Satılan ilan yeni stokla yeniden yayına girer.
- Elle teslimli siparişte `buyerNote` zorunludur; şifreli saklanır.
- Teslim:
  - Uçlar `POST /v1/orders/:id/delivery/proofs` (imzalı yükleme) ve `POST /v1/orders/:id/delivery`
    (not zorunlu, 0–5 görsel).
  - Yeni olay `manualDelivered`; satıcı işlemi `deliver`.
- `GET /v1/orders/:id/delivery`: iki tarafa teslim bilgisi, not ve görsellerin süreli adresleri.
- Süre aşımı mevcut zamanlayıcılarla çalışır: alıcı 1 saat sonra iptal edebilir, 24 saatte
  otomatik iade. Faz 6 kabul kriteri sağlandı.
- Stok kancası (`Rule.stock`) teslim türüne göre kodları veya sayacı yönetir.
  `TransitionContext.data` ile teslim alanları geçişle aynı işlemde yazılır.

### 6c — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
- API birim testleri 759/759. Yeni elle teslim testleri 5 tane:
  - Stok yetkisi ve sınırı, yeniden yayın.
  - Teslim bilgisi ve stok düşmesi.
  - Kanıtlı teslim ve iki tarafın görünümü.
  - Son adetlerle ilanın satıldı olması.
  - 1 saat iptal ve 24 saat iade ile stokun geri dönmesi.
- API entegrasyon testleri 117/117. Yeni test şu akışı uçtan uca koşuyor:
  - Satıcı stoku girer; stoku başkası değiştiremez.
  - Teslim bilgisi olmadan sipariş 400 alır.
  - Ödeme, imzalı kanıt yüklemesi, teslim.
  - İki taraf teslim bilgisini görür; veritabanında düz metin yoktur.
  - İlan satıldı olur, alıcı onaylar, defter dengededir.
- `docker compose up --build` sağlıklı, E2E 20/20.

### 6c — teknik borç

- ~~Bağlanmayan kanıt yüklemeleri için depolama yaşam döngüsü kuralı yok.~~ T2-1'de bakım işi temizler (ADR-0086).
- Kanıt görselinde içerikten tür doğrulaması ve EXIF temizliği Faz 7'de.
- Stok alanı ve teslim ekranları web'de 6g'de.

### 6b — yapılanlar (ADR-0038)

- `Order` tablosuna `quantity`, `digitalDelivery` ve `codesViewedAt` eklendi. Yeni tablo
  `DigitalCodeView` (`20261220090000_faz6b_instant_digital`).
- Açık sipariş tekilliği dijital siparişleri kapsamaz. Kodlu ilan yayında kalır ve aynı anda
  birçok sipariş alabilir.
- Sipariş ve ön izleme:
  - `fulfillment: DIGITAL` ve `quantity` (1–10, market ayarı) kabul edilir.
  - Tutar adet × fiyattır; kargo ve adres yoktur.
  - Ön izleme stok ve en çok alınabilecek adedi döner.
- Kod ayırma:
  - Kodlar sipariş işleminde ayrılır.
  - Eşzamanlı çakışmada 3 kez yeniden denenir. Stok yetmezse 409 `digital.errors.outOfStock`.
- Durum makinesi:
  - Yeni olay `digitalDelivered`. `paid` kaydedilince zincirle hemen uygulanır.
  - Tarama, 1 dakikadan uzun süredir teslim bekleyen siparişi yeniden dener.
  - Kodlar teslimde `SOLD` olur. Ödeme süresi dolunca, iptalde ve iadede stoka döner.
  - Dijitalde teslim süresi 1 saat (`digital.deliveryMinutes`), otomatik iade 24 saat
    (`digital.autoRefundHours`).
- İlan durumu:
  - Son kod satılınca ilan "satıldı" olur.
  - Yeni kod yüklenince ilan yeniden yayına girer. Yayın süresi geçmişse süresi dolmuş olur.
- Kod gösterimi:
  - Uç `GET /v1/orders/:id/codes`: yalnızca alıcı, yalnızca teslimden sonra, `no-store`.
  - Her gösterim IP ve cihazla kaydedilir. İlk gösterim zamanı siparişte iki tarafa da görünür.
- Bildirimler:
  - Yeni türler `digitalCodesReady` (alıcı) ve `digitalSold` (satıcı), üç dilde ve adetli.
  - Anında teslimde satıcıya `orderPaid` gitmez.

### 6b — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil.
  - API birim testleri 755/755. Yeni testler:
    - Dijital sipariş akışı 7 test: teklif ve sınırlar, elle teslim reddi, ayırma, anında
      teslim, stok bitince satıldı, ödeme süresi dolunca stoka dönüş, tarama yeniden denemesi
      ve alıcı iptali.
    - Kod deposu 3 test: yeniden yayın, gösterim ve kaydı, yetki.
  - Tam koşuda yük altında iki ilgisiz test zaman aşımına uğradı; API testi tek başına
    yeniden koşunca yeşil.
- API entegrasyon testleri 116/116. Gerçek veritabanında şunlar doğrulandı:
  - İki alıcının eşzamanlı ayırması: biri alır, diğeri yeniden denedikten sonra 409.
  - Aynı ilanda ikinci açık sipariş.
  - Ödemede 5 saniyenin altında teslim.
  - Kod gösterimi, satıcıya 404, gösterim kaydı.
  - Son kodla ilanın satıldı olması; defter dengede.
- `docker compose up --build` sağlıklı, E2E 20/20.

### 6b — teknik borç

- Web ekranları 6g'de: adet seçici, kodları göster, satıcı stok ekranı.
- Gösterim kayıtlarının saklama ve imha süresi KVKK politikasıyla belirlenecek.
- ~~Colima kapalıyken birim testlerde `app.e2e-spec` kapanışında 3 işlenmemiş Redis hatası
  çıkıyor (`MessagingGateway.onApplicationShutdown`).~~ 8g-1'de giderildi, T4'te doğrulandı.

### 6a — yapılanlar (ADR-0037)

- Tablolar `DigitalCode`, `DigitalCodeUpload` (`20261219090000_faz6a_digital_codes`).
- `DigitalCrypto`: AES-256-GCM, market başına ayrı anahtar `DIGITAL_ENC_KEY_TR/BG`, bağlam ek
  doğrulanmış veri (`code:<ilan>`, `account:<sipariş>`), anahtar kimliği ve `_PREVIOUS` ile
  döndürme.
- Kör dizinle markette tekillik (aynı kod başka ilana da yüklenemez).
- Uçlar `GET/POST /v1/me/listings/:id/codes`, `DELETE /v1/me/listings/:id/codes/:codeId`:
  satır başına kod veya CSV, en çok 1000 satır, düz metin asla dönmez, stok özeti.
- Satılmamış kodlar taslak silinince ve hesap anonimleştirilince silinir.
- Market ayarı `digital` (`maxCodesPerUpload`, `maxQuantityPerOrder`); yeni çeviri ad alanı
  `digital` üç dilde.

### 6a — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (38/38). API birim 745 (yeni: ayrıştırıcı 4,
  şifreleme 3, kod deposu 4).
- API entegrasyon 115/115 (yeni `digital.int-spec.ts`: CSV yükleme, veritabanında düz metin yok,
  iki satıcı arasında tekillik, yetki, telefonsuz kullanıcıya 403, elle teslimli ilana 409).
- `docker compose up --build` sağlıklı (yeni anahtarlarla), E2E 20/20.

### 6a — teknik borç

- ~~Anahtar döndürme sonrası yeniden şifreleme işi yok (`isStale` hazır).~~ T2-2'de bakım işi yeniden şifreler (ADR-0087).
- Kod yükleme ve stok ekranı web'de 6g'de.

## Faz 5 — Güvenli ödeme (escrow) ve sipariş yönetimi — tamamlandı (09.12.2026)

Proje sahibinin kararları (09.12.2026):

- Komisyon: satıcıdan %5 (en az 5 ₺ / 0,50 €), alıcıdan ek ücret yok. Kategori bazında market
  ayarından değiştirilebilir.
- Ödemeye hem kabul edilen tekliften hem ilandaki "Hemen Al" düğmesinden geçilir.
- Tamamlanan siparişin parası satıcı cüzdanına geçer; satıcı çekme talebiyle IBAN'ına alır.
- Kargo ücretini satıcı ilanda seçer (alıcıdan / benden); varsayılan alıcı.
- Süreler: 2 iş günü + 24 saat içinde kargolama; aşılırsa alıcı iptal edebilir, 2 gün sonra
  otomatik iade. Teslimden sonra otomatik onay: fiziksel 72 saat, dijital 24 saat.
- Kapsam: kargolu escrow, elden teslim (QR/PIN), BG kapıda ödeme (Econt/Speedy). Araç ve emlak
  kaporası Faz 8'de.
- Ödeme ve kargo sağlayıcıları şimdilik taklit; gerçek sözleşmeler şirket üzerinden sonra.

| Adım | Kapsam                                                                                     | Durum |
| ---- | ------------------------------------------------------------------------------------------ | ----- |
| 5a   | Para çekirdeği: ücret hesabı, sipariş durum makinesi, çift kayıtlı defter, tekrar koruması | Tamam |
| 5b   | `PaymentProvider` adapter'ı (TR iyzico/PayTR, BG Stripe Connect), taklit, webhook, alt üye | Tamam |
| 5c   | Sipariş akışı: Hemen Al / teklif, rezerve, kargo adapter'ı, takip, onay, zamanlayıcılar    | Tamam |
| 5d   | Elden teslim QR/PIN; BG kapıda ödeme (Econt/Speedy, `COD_COURIER`)                         | Tamam |
| 5e   | Satıcı cüzdanı, para çekme, "elinize geçecek tutar", günlük mutabakat                      | Tamam |
| 5f   | Web: satın alma ve ödeme sayfası, siparişlerim, elden teslim QR, satıcı hesabı, E2E        | Tamam |
| 5g   | Web: cüzdan ve para çekme; sipariş bildirimleri, kargolama uyarısı; Faz 5 kapanışı         | Tamam |

### Faz 5 kabul kriterleri

| Kriter                                                             | Kanıt                                                                                                                                                                                                                                                                          |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Ödeme → bloke → kargo → teslim → onay → satıcıya aktarım uçtan uca | E2E `orders.spec.ts` TR kargolu akış (ödeme taklidi, kargo kodu, imzalı takip bildirimi, alıcı onayı, cüzdan 1.187,97 ₺, çekim talebi); entegrasyon `orders.int-spec.ts` (personel onayı, kuruluşa çekim, mutabakatta fark yok). Gerçek kuruluşun sandbox'ı sözleşmeden sonra. |
| Otomatik onay zamanlayıcısı doğru tetikleniyor                     | Birim `orders-flow.spec.ts` (süreden 1 ms önce 0, sürede 1), `ledger.int-spec.ts` (otomatik onay sonrası bakiye); hatırlatmalar 24 saat önce bir kez.                                                                                                                          |
| Ledger her senaryoda dengede                                       | Veritabanı tetikleyicisi (COMMIT'te dengesiz kayıt reddi); her akış testinde `trialBalance = 0` (kargolu, elden teslim, kapıda ödeme, çekim, çekim reddi ve başarısızlığı, BG EUR).                                                                                            |
| Aynı webhook iki kez gelince çift işlem yok                        | `ledger.int-spec.ts` eş zamanlı iki ödeme bildirimi tek kayıt; kargo bildirimi tekrarı `{ duplicate: true }`; tekrar olay yeniden bildirim üretmez; çekim tekrar çalışması `SKIPPED`.                                                                                          |
| Bölüm 6: BG'de EUR escrow ve SEPA aktarım                          | Entegrasyon "BG güvenli ödeme (EUR)": EUR sipariş, elden teslim, BG IBAN'ına çekim, BG yetkilisi onayı (TR yetkilisi 403), defter dengede.                                                                                                                                     |
| Bölüm 6: Econt kapıda ödemeli gönderi oluşturulup takip ediliyor   | E2E BG: Econt ofisine kapıda ödeme, platform gönderi kodu, takip bildirimi, tahsilat, cüzdanda 62,53 € komisyon borcu.                                                                                                                                                         |

### 5g — yapılanlar (ADR-0036)

Proje sahibinin kararları (09.12.2026): hatırlatma kargolama ve onay süresinden 24 saat önce;
SMS yalnızca kritik sipariş olaylarında.

- Bildirim kategorisi `orders` (uygulama içi ve e-posta kilitli, push varsayılan açık, SMS
  isteğe bağlı) ve 11 tür: ödeme, kapıda ödemeli sipariş, kargoda, teslim, tamamlandı, iptal,
  sorun bildirimi, kargolama ve onay hatırlatması, çekim gönderildi, çekim iade edildi.
- `OrderNotifier`: durum geçişi kaydedildikten sonra, işlem dışında; tekrar olayda bildirim yok,
  bildirim hatası geçişi bozmaz. Kapıda ödemeli sipariş açılınca satıcıya; çekim sonucu
  satıcıya.
- Hatırlatma: `Order.shipReminderAt`, `Order.approveReminderAt`
  (`20261218090000_faz5g_order_reminders`), market ayarı `payments.timers.reminderHours`.
  Zamanlayıcı taraması bir kez, koşullu işaretle gönderir.
- E-posta şablonları ve bildirim metinleri üç dilde; zil tutarı sipariş ve çekimde de gösterir.
  Bildirim bağlantıları sipariş ayrıntısına ve cüzdana gider.
- Web: Cüzdanım sayfası (`/hesabim/cuzdan`): çekilebilir, onay bekleyen, gönderiliyor, kapıda
  ödeme borcu; para çekme formu (yerel tutar yazımı, `Idempotency-Key`); çekim geçmişi;
  hareketler (defter türü etiketleri, sayfalama). Hesap menüsünde "Cüzdanım".
- E2E yardımcısı `publishFashion` BG için de (Sofya, Bulgarca form); `messageWithSubject`.

### 5g — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil (38/38). API birim 734 (yeni: bildirim
  görünümü 4, hatırlatma 3, akış ve çekim bildirimleri), web birim 75 (yeni `lib/wallet`).
- API entegrasyon 113/113 (yeni BG EUR escrow → SEPA çekim, satıcıya üç bildirim, zil
  görünümünde EUR tutar ve cüzdan hedefi).
- E2E 20/20 (`docker compose up --build`): TR kargolu akışta satıcının zili ve "Ürününüz
  satıldı" e-postası (Mailpit), cüzdan 1.187,97 ₺, ilk çekim incelemede; yeni BG kapıda ödeme
  akışı (Econt ofisi, gönderi kodu, tahsilat, komisyon borcu).

### 5g — teknik borç

- Hatırlatma, işaret konduktan sonra çökme olursa kaybolur (tekrar gönderim yok).
- Dekont ve fatura PDF'i Faz 8'de (e-fatura/e-arşiv).
- Gerçek ödeme kuruluşu ve kargo firması sandbox testleri sözleşmelerden sonra.
- Cüzdan sayfasında BG satıcı hesabı (Stripe Connect/Mangopay KYC) akışı yalnızca taklitle.

### 5a — yapılanlar (ADR-0030)

- Market ayarı `payments`: sağlayıcı seçimi, ücret kuralı, kategori istisnaları, süreler.
- `quoteOrder` (`@argus/config`): ürün, kargo, kargoyu ödeyen, kategori yolundan tutar dökümü;
  API ve web aynı hesabı kullanır. Satıcıya kalan sıfırsa güvenli ödeme yok.
- Tablolar (`20261213090000_faz5a_orders_ledger`): `Order`, `OrderEvent`, `LedgerAccount`,
  `JournalEntry`, `Posting`, `IdempotencyKey`; `Listing.shippingPayer`.
- Defter bütünlüğü veritabanında: kayıt toplamı sıfır (ertelenmiş kısıt tetikleyicisi), tek para
  birimi, kayıtlar değiştirilemez ve silinemez.
- Durum makinesi (`ORDER_RULES`): 11 olay; rol, kaynak durum, teslim şekli, zaman koşulu,
  iyimser kilit, defter ve olay (denetim) kaydı tek işlemde. Aynı olay tekrar gelirse değişiklik
  yok.
- İş günü hesabı market saatine göre (hafta sonu atlanır).
- `idempotent()`: istek ve webhook tekrar koruması.
- Hata metinleri `payment.errors` üç dilde.

### 5a — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. Yeni birim testleri: ücret 4, sipariş ve
  defter 15.
- API entegrasyon 106/106 (yeni `ledger.int-spec.ts`): dengesiz kayıt COMMIT'te reddedilir,
  güncelleme ve silme yasak, para birimi uyuşmazlığı; eş zamanlı iki ödeme bildirimi tek kayıt;
  ödeme → kargo → teslim → otomatik onay sonrası satıcı bakiyesi ve deneme dengesi sıfır.

### 5a — teknik borç

- ~~İş günü hesabında resmî tatiller yok (market ayarına tatil takvimi).~~ T2-2'de market ayarında tatil listesi (ADR-0087).
- `IdempotencyKey` temizliği 5c'de.
- ~~`Listing.shippingPayer` ilan formunda henüz yok~~ (5e'de eklendi).

### 5f — yapılanlar (ADR-0035)

Proje sahibinin kararları (09.12.2026): güvenli ödeme TR ve BG'de açık; elden teslimde kamerayla
QR, desteklenmezse PIN; sipariş bildirimlerinde uygulama içi ve e-posta kilitli (5g); 5f ve 5g
ayrı adımlar.

- Satın alma sayfası `/satin-al/[ilan]` (teklifle `?offer=`). Teslim şekli, adres (il/ilçe,
  област/град) veya BG ofis/dolap kodu. Tutar dökümü API'den, istemcide hesap yok.
  `Idempotency-Key` sayfa çizilirken üretilir. Ödeme kuruluşuna yönlendirme yalnızca http(s).
- Geliştirme ödeme sayfası `/dev-payment/[oturum]`: "TEST" bandı, başarılı/ret düğmeleri, kart
  alanı yok; sonuç imzalı bildirimle işlenir, sipariş sayfasına dönülür.
- Siparişlerim (aldıklarım / sattıklarım, "Sıra sizde") ve sipariş ayrıntısı: ilerleme, süre,
  işlemler, tutar dökümü, kargo ve takip, teslim adresi, geçmiş. İşlemler API'nin `actions`
  listesinden.
- Kargoya verme formu: platform gönderi kodu veya elle takip numarası (kapıda ödemede yalnızca
  platform kodu).
- Elden teslim: satıcıda sunucuda üretilen QR (`qrcode`, data URL), PIN, kalan deneme ve yeni
  kod; alıcıda kamera (`BarcodeDetector`) ve PIN.
- Doğrulama sayfasında "Güvenli ödemeyle satış" bölümü: satıcı hesabını açma ve güncelleme.
- `payments.enabled: true` (TR, BG). Yeni yollar `buy`, `devPayment`; hesap menüsünde
  "Siparişlerim". Yeni metinler `web.orders` ve `web.verification.seller` üç dilde.
- E2E `orders.spec.ts`: kargolu akış ve elden teslim. Teklif → ödeme E2E'si yeni sayfaya
  güncellendi.

### 5f — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. API birim 727, web birim 72 (yeni
  `lib/orders`).
- API entegrasyon 112/112 (geliştirme ödeme oturumu sipariş kimliğini döner).
- E2E 19/19 (`docker compose up --build`): TR kargolu akış (satıcı kimlik + IBAN + satıcı
  hesabı, ilan formunda "Elinize geçecek" 1.187,97 ₺, Hemen Al, tutar 1.370,40 ₺, test ödemesi,
  ilan rezerve, kargo kodu, imzalı takip bildirimi, alıcı onayı); TR elden teslim (QR + PIN,
  yanlış kod reddi, boşluklu PIN kabulü).

### 5f — teknik borç

- ~~Sipariş bildirimleri, kargolama uyarısı, cüzdan sayfası, Faz 5 kapanışı~~ (5g'de yapıldı).
- BG ofis/dolap seçici (harita) Faz 9; kayıtlı adres defteri yok.
- `BarcodeDetector` Firefox'ta yok (yalnızca PIN).
- Web `payments.enabled` market ayarını okuyor; API'deki `PAYMENTS_ENABLED_*` geçersiz kılması
  web'e yansımıyor (düğme görünür, API reddeder). Teklif ödeme görünümü de market ayarını
  okuyor.

### 5e — yapılanlar (ADR-0034)

Proje sahibinin kararları (09.12.2026): en az çekim 100 ₺ / 10 €, ücretsiz; onay otomatik, büyük
tutar (25.000 ₺ / 1.000 € üstü) ve ilk çekim personel incelemesinde; tamamlanan siparişin tutarı
hemen çekilebilir.

- Cüzdan: `GET /v1/me/wallet` (çekilebilir, borç, emanette, beklemede) ve hareketler. Bakiye
  defterden hesaplanır; kapıda ödeme borcu sonraki satışlarla kapanır.
- Para çekme: `POST /v1/me/withdrawals` (KYC 2, `Idempotency-Key`). Tek açık talep, satır
  kilidiyle bakiye denetimi. `REVIEW` / `PENDING` / `PAID` / `REJECTED` / `FAILED`; her aşama
  defterde (`seller_payouts`, `payouts_sent`). Aktarım `payment-commands` kuyruğunda `payout`
  işi; tarama kaybolanları yeniden kuyruğa koyar.
- Personel uçları (`ADMIN`): inceleme kuyruğu, onay, ret (not zorunlu), mutabakat farkları.
- Günlük mutabakat: `PaymentProvider.settlementReport` ile platform kayıtları market saatinde
  04:00'te karşılaştırılır. Farklar `ReconciliationIssue` tablosunda, log ve Sentry'de.
- İlan formu: kargoda paket boyutu (S/M/L, tarife fiyatıyla) ve kargo ücretini ödeyen; Güvenli
  Öde açıkken "Elinize geçecek" önizlemesi (`quoteOrder`, ödeme sayfasıyla aynı hesap).
- Ayarlar `payments.payouts` ve `payments.reconciliationHour` (market bazlı).
- Migration `20261217090000_faz5e_wallet_payouts`. Yeni metinler üç dilde.

### 5e — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. API birim testleri 727 (yeni cüzdan, çekim
  ve mutabakat 16).
- API entegrasyon 112/112: elden teslim sonrası cüzdan, ilk çekim incelemeye düşer, satıcı
  onaylayamaz (403), yönetici onayı, aktarım ödendi, cüzdan ve deneme dengesi sıfır, günlük
  mutabakat farksız.
- `docker compose up --build`: bütün servisler sağlıklı; `GET /v1/me/wallet` oturumsuz 401.

### 5e — teknik borç

- Gerçek kuruluş günlük raporu ve Econt/Speedy kurye aktarım raporu sözleşmeyle gelecek.
- İnceleme ve mutabakat ekranları, farkı "çözüldü" işaretleme Faz 8.
- Cüzdan ve para çekme web sayfası 5f'de.
- ~~Redis yokken birim testlerde `MessagingGateway` kapanışında "Connection is closed" işlenmemiş
  hatası görünüyor~~ 8g-1'de giderildi, T4'te doğrulandı.

### 5d — yapılanlar (ADR-0033)

Proje sahibinin kararları (09.12.2026): elden teslimde 7 gün sonra otomatik iade; kapıda ödeme
komisyonu satıcı cüzdanından mahsup; teslim alınmayan gönderinin dönüş kargosu satıcıda; alıcı
başına 3 açık kapıda ödemeli sipariş, 90 günde 2 ret sınırı.

- Elden teslim kodu: 6 haneli PIN ve QR (`ARGUS-HO:<sipariş>:<PIN>`). Kod saklanmaz, sipariş ve
  kod sürümünden HMAC ile türetilir. Yanlış deneme sınırı 5, sonra kilit; satıcı yeni kod üretir.
  Doğru kod teslimi tamamlar (defter, APPROVE komutu, ilan satıldı). Ödemeden 7 gün sonra
  otomatik iade.
- Kapıda ödeme (BG, Econt/Speedy): `CASH_ON_DELIVERY` teslim şekli, `AWAITING_SHIPMENT` durumu,
  yalnızca platform gönderi kodu (tutar kuryeye gider). Teslim = tahsilat (`codCollected`), ret
  = iptal (`codRefused`), satıcı/alıcı iptali ve süre dolunca otomatik iptal.
- Defter `COD_COURIER`: nakit platformdan geçmez; komisyon satıcı cüzdanından (eksiye
  düşebilir).
- Kötüye kullanım sınırları ve satıcı borç sınırı market ayarında (`cashOnDelivery`).
- Açık sipariş tekilliği indeksi kapalı durumlar üzerinden yeniden yazıldı.
- Migration `20261216090000_faz5d_pickup_cod`. Yeni hata metinleri üç dilde (ICU çoğul).

### 5d — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. API birim testleri 711.
- API entegrasyon 112/112: elden teslimde QR ile tamamlanma, yanlış kod 422; BG'de Econt
  ofisine kapıda ödemeli sipariş, ikinci alıcı 409, tahsilat sonrası satıcı cüzdanı −komisyon ve
  deneme dengesi sıfır (gerçek defter tetikleyicileri).
- `docker compose up --build` sağlıklı, migration uygulandı.

### 5d — teknik borç

- Gerçek Econt/Speedy kapıda ödeme uyarlaması ve kurye aktarım raporu mutabakatı (5e).
- Cüzdanda borç gösterimi ve çekimde mahsup (5e).
- QR gösterimi ve okuyucu arayüzü (5f, mobil).

### 5c — yapılanlar (ADR-0032)

Proje sahibinin kararları (09.12.2026): kargo ücreti boyut sınıfı tarifesinden (S/M/L, market
ayarı); satıcı platform gönderi kodu veya elle takip numarası kullanır; ilan sipariş açılınca
rezerve olur.

- Sipariş uçları: `POST /v1/orders/quote`, `POST /v1/orders` (`Idempotency-Key` zorunlu, KYC 1),
  liste, ayrıntı, `pay`, `shipment`, `approve`, `cancel`, `report`. "Hemen Al" ve kabul edilen
  teklif; teslim şekli kargo veya elden teslim.
- İlan durumu `RESERVED`: sipariş açılınca koşullu güncelleme, açık sipariş için kısmi tekil
  indeks. Tamamlanınca `SOLD`, düşünce veya iade edilince yeniden yayına (süresi geçtiyse
  `EXPIRED`); sipariş geçişiyle aynı işlemde.
- Teslim adresi: TR/BG `Place` modeli veya teslim noktası (BG); posta kodu kuralı market
  ayarında; telefon E.164; adres şifreli.
- Kargo: `CarrierProvider` sözleşmesi ve geliştirme taklidi (bütün firmalar), imzalı takip
  bildirimi, gelen kutusu, tekrar ve eş zamanlı kopya koruması, takip hareketleri kaydı, elle takip
  numarası sorgusu. Firmalar ve tarife market ayarında (`shipping`).
- Zamanlayıcılar: BullMQ `order-timers` taraması (ödeme süresi, otomatik iade, otomatik onay,
  takip sorgusu, `IdempotencyKey` temizliği).
- `PAYMENTS_ENABLED_*`: web 5f'de açılana kadar API'de güvenli ödemeyi geliştirme/test ortamında
  açar.
- Ödeme ve kargo taklitleri ortak imza yardımcısı kullanıyor.
- Migration `20261215090000_faz5c_orders_shipping`: `Shipment`, `ShipmentEvent`,
  `ShippingWebhookEvent`, `Listing.parcelSize`, `Order.parcelSize`, `Order.deliveryAddressEnc`.
- Yeni hata metinleri `payment.errors` ve `listing.status.RESERVED` üç dilde; `accountOrders` ve
  `order` sayfa yolları (sayfalar 5f'de).

### 5c — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. API birim testleri 705 (yeni sipariş akışı
  17).
- API entegrasyon 110/110 (yeni `orders.int-spec.ts`): eş zamanlı iki alıcıdan biri 201 diğeri
  409, aynı anahtarla tekrar aynı sipariş, ödeme → kargo kodu → kargo bildirimleri → onay, ilan
  satıldı, satıcı bakiyesi ve deneme dengesi; ödeme süresi dolunca ilan yayına döner.
- `docker compose up --build` sağlıklı, migration uygulandı.

### 5c — teknik borç

- Gerçek kargo uyarlamaları ve anlaşmalı tarife yok (fiyatlar yer tutucu).
- Sipariş bildirimleri, kargolama süresi uyarısı 5f'ye kaydı (hedef sayfa ve bildirim türleri
  orada).
- İlan formunda paket boyutu ve kargo ödeyen seçimi 5e'de.
- Ödeme süresi dolan teklifli siparişte teklif yeniden kullanılamaz.
- ~~Kargo bildirimi gelen kutusu için saklama süresi yok.~~ T2-1'de bakım işi temizler (ADR-0086).

### 5b — yapılanlar (ADR-0031)

- `PaymentProvider` sözleşmesi ve market bazlı seçim (`PAYMENT_PROVIDER_TR/BG`).
- Geliştirme taklidi: ödeme oturumu, web'de taklit ödeme sayfasına yönlendirme (5f), HMAC-SHA256
  imzalı webhook (`PAYMENT_WEBHOOK_SECRET_TR/BG`), 1313 tutarı her zaman reddedilir. Üretimde
  `ALLOW_DEV_PROVIDERS` olmadan açılmaz.
- Webhook ucu `POST /v1/payments/webhooks/:market/:provider`: ham gövde üzerinden imza, gelen
  kutusu tablosu, tekrar gelen olay tek işlem, eş zamanlı kopyaya 409. Tutar uyuşmazlığı
  reddedilir. Geç veya çift ödeme otomatik iade edilir.
- Komut kuyruğu: onay ve iade kararı durum geçişiyle aynı işlemde `PaymentCommand` olarak
  yazılır; BullMQ işçisi sağlayıcıyı çağırır, süpürücü kaybolanları yeniden kuyruğa koyar.
- Satıcı alt üye işyeri: `GET/POST /v1/me/seller-account` (KYC 2, kimlik + IBAN).
- Tablolar (`20261214090000_faz5b_payments`): `Payment`, `SubMerchant`, `PaymentWebhookEvent`,
  `PaymentCommand`.
- Yeni hata metinleri `payment.errors` üç dilde.

### 5b — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. Yeni birim testleri: ödeme 12.
- API entegrasyon 108/108 (yeni `payments.int-spec.ts`): satıcı kaydı, ödeme başlatma, bozuk
  imza 400, eş zamanlı iki webhook [200, 409] ve tekrar `duplicate`, elden teslim sonrası APPROVE
  komutu işlenir, deneme dengesi sıfır.

### 5b — teknik borç

- Gerçek sağlayıcılar (iyzico/PayTR, Stripe Connect/Mangopay) ve kendi imza şemaları yok.
- `FAILED` ödeme komutları için yönetici ekranı ve uyarı yok (Faz 8).
- ~~Webhook gelen kutusu için saklama süresi ve temizlik işi yok.~~ T2-1'de bakım işi temizler (ADR-0086).

## Faz 4 — Mesajlaşma ve bildirimler — tamamlandı (09.12.2026)

Proje sahibinin kararları (08.12.2026):

- Pazarlar arası mesajlaşma var: sohbet ilanın marketinin veritabanında durur. Karşı taraf
  "market + kullanıcı kimliği" olarak tutulur. Diğer marketin ilanında Güvenli Öde yok.
- Makine çevirisi yok (ilan ve mesaj). TR ve BG ayrı pazar olarak düşünülür; CLAUDE.md 6.2 ve
  6.6 güncellendi.
- Web canlı bağlantısı: BFF'den alınan kısa ömürlü, tek kullanımlık biletle API'nin Socket.IO
  ucuna bağlanılır. Oturum tokenı tarayıcıya çıkmaz.
- Teklif kabul edilince alıcı ödeme sayfası iskeletine gider: kilitli tutar, ilan, komisyon
  önizlemesi. Güvenli Öde Faz 5'te açılır.

Proje sahibinin kararları (09.12.2026, mesaj moderasyonu ve KVKK):

- Moderatör kararı Reddet veya Kısıtla. Kısıtlama market ayarındaki süre kadar (72 saat); hesap
  askıya alma Faz 8'de.
- Hesap silinince içerik silinir, sohbet kalır: silinen kullanıcının metin ve fotoğrafları
  "Bu ileti silindi" olur, karşı taraf "Silinmiş kullanıcı" görünür. Silinen ilanların
  sohbetleri ilanla birlikte silinir.
- Dışa aktarmaya sohbetler girer: ilan başlığı, karşı tarafın görünen adı, iki tarafın metni ve
  teklifler. Fotoğraflar yalnızca dosya adıyla.

Proje sahibinin kararları (09.12.2026, bildirimler):

- Yeni mesaj e-postası: ileti 15 dakika okunmazsa, sohbet okunana kadar sohbet başına bir kez.
- SMS yalnızca teklif bildirimlerinde, varsayılan kapalı; günlük üst sınır (market ayarı).
- SMS ve push 22:00–08:00 arasında sabaha ertelenir; e-posta ve uygulama içi etkilenmez.

| Adım | Kapsam                                                                                         | Durum |
| ---- | ---------------------------------------------------------------------------------------------- | ----- |
| 4a   | API: sohbet, mesaj, teklif, engelleme, mesaj şikâyeti; pazarlar arası katılımcı                | Tamam |
| 4b   | Dolandırıcılık tespiti (IBAN, telefon, e-posta, WhatsApp/Telegram, ödeme linki), kısıtlama     | Tamam |
| 4c   | Gerçek zamanlı: Socket.IO + Redis, bilet, okundu, yazıyor, çevrimiçi                           | Tamam |
| 4d   | Web: gelen kutusu, sohbet, teklif kartı, hazır cevaplar, fotoğraf, uyarı bandı, ödeme iskeleti | Tamam |
| 4e   | Bildirim merkezi: uygulama içi, e-posta kuyruğu, SMS, push adapter'ı, kanal tercihleri         | Tamam |
| 4f   | Yönetim: mesaj şikâyeti kuyruğu; E2E (< 1 sn, IBAN uyarısı, teklif → ödeme), kapanış           | Tamam |

### 4a — yapılanlar (mesajlaşma API'si, ADR-0024)

- Tablolar: `Conversation`, `Message`, `Offer`, `UserBlock`, `MessageReport`
  (`20261209090000_faz4a_messaging`).
- Sohbet ilanın marketinde. Alıcı başka marketten olabilir; gelen kutusu bütün marketleri
  birleştirir.
- Gönderme şartları: etkin hesap, KYC 1 (telefon), engel yok. Saatte en çok 30 yeni sohbet
  (market ayarı).
- Teklif: bekleyen tek teklif (kısmi benzersiz dizin), karşı teklif, kabul, ret, geri çekme,
  48 saatte düşme. Kabul edilen teklif ödeme sayfası iskeletine gider
  (`GET /v1/offers/:id/checkout`). Pazarlar arası sohbette teklif yok.
- Engelleme (iki yönde), sohbet şikâyeti (taraf başına tek açık şikâyet).
- Market ayarı `messaging` (`minKycLevel`, `newConversationsPerHour`, `offerHours`); çeviri ad
  alanı `messaging` üç dilde.

### 4a — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil.
- API birim testleri 581 (mesajlaşma 20); kapsama %96. Bellek içi veritabanına mesajlaşma
  tabloları ve ilişki okuma eklendi.
- API entegrasyon 95/95 (yeni 4):
  - TR ve BG alıcı aynı TR ilanına yazar; gelen kutuları, okunmamış sayısı, okundu;
  - eş zamanlı iki teklif: biri 201, diğeri 409;
  - karşı teklif → kabul → ödeme sayfası (yalnızca alıcı);
  - engel iletiyi durdurur, kaldırılınca açılır; şikâyet bir kez.

### Faz 4 kabul kriterleri

- Gerçek zamanlı ileti < 1 sn: Playwright `messaging.spec.ts`, iki tarayıcı, 1 sn zaman aşımıyla.
- IBAN içeren iletide uyarı bandı: aynı test; birim ve entegrasyon testlerinde de.
- Teklif kabulünden ödeme sayfasına geçiş: aynı test (Güvenli Öde Faz 5'te açılacak).
- Bölüm 6: pazarlar arası sohbet, üç dilde dolandırıcılık tespiti (BG IBAN, +359), bildirim
  şablonları ve yönetim ekranları üç dilde.

### 4f — yapılanlar (mesaj moderasyonu ve KVKK, ADR-0029)

- API (MODERATOR, yalnızca yetkili market):
  - `GET /v1/admin/:market/message-reports` (açık şikâyetler, en eski önce);
  - `GET /v1/admin/:market/message-reports/:id` (taraflar, ilan, son 200 ileti);
  - `POST /v1/admin/:market/message-reports/:id/resolve` (`DISMISS` / `RESTRICT`).
- İnceleme ve karar denetim kaydına yazılır (`messaging.report_viewed`,
  `messaging.report_resolved`). Kapanmış şikâyete ikinci karar 409.
- Kısıtla: şikâyet edilen taraf kendi marketinde süreli kısıtlanır. Süresiz kısıtlama ve askı
  ezilmez.
- Yönetim paneli: "Mesaj şikâyetleri" menüsü, kuyruk ve inceleme sayfası (sohbet, şikâyet edilen
  ileti vurgulu, uyarılar, taraflar, ilan bağlantısı, iki karar düğmesi). "Şikâyetler" menüsü
  "İlan şikâyetleri" oldu.
- Hesap silme:
  - alıcı tarafı her markette: metin ve fotoğraf iletileri içeriksiz (`Message.redactedAt`,
    `20261212090000_faz4f_message_redaction`), fotoğraf dosyaları silinir, şikâyet notları
    silinir;
  - satıcı tarafı: ilan sohbetleri (iki tarafın iletileri, teklifler, şikâyetler) ve
    fotoğrafları silinir;
  - ihlal, engel, bildirim, gönderim, tercih ve push cihazı kayıtları silinir.
- Dışa aktarma: `conversations`, `notifications`, `notificationPreferences` bölümleri.
- Web: içeriksiz ileti "Bu ileti silindi" (sohbet ve gelen kutusu); karşı taraf adı yoksa
  "Silinmiş kullanıcı" (önceden boş ad gösterilebiliyordu).
- Admin sayfa başlığındaki eski `common.admin` anahtarı düzeltildi (derlemede MISSING_MESSAGE).

### 4f — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. API birim 661 (kapsama %95,6), web 63,
  admin 20 test.
- API entegrasyon 104/104 (yeni 2): moderatör kuyruğu, inceleme, kısıtlama, 403/400/409;
  BG alıcının hesabı silinince TR sohbetindeki iletisi içeriksiz, satıcı silinince sohbet
  silinir.
- Playwright 17/17 (yeni: BG satıcı sohbeti şikâyet eder → BG moderatör inceler ve kısıtlar).
- `docker compose up --build` bütün servisler sağlıklı.

### 4f — teknik borç

- Silinen hesabın görünen adı karşı tarafların bildirim kayıtlarında (`data.from`) 90 günlük
  saklama dolana kadar kalır.
- ~~Yüklenmiş ama iletiye bağlanmamış mesaj fotoğrafları hesap silmede silinmez; depolama yaşam
  döngüsü kuralı (Faz 9) gerekli.~~ T2-1'de bakım işi temizler (ADR-0086).
- Moderatör kısıtlaması şikâyet kapandıktan sonra ayrı işlemde uygulanır; arada hata olursa
  şikâyet `ACTIONED` görünür ama kısıtlama yoktur (denetim kaydında görülür).
- Mesaj şikâyetinde karar notu ve kullanıcıya karar bildirimi yok; uyuşmazlık ve DSA itiraz
  süreciyle Faz 7'de.

### 4e — yapılanlar (bildirim merkezi, ADR-0028)

- Tablolar: `Notification`, `NotificationDelivery` (outbox), `NotificationPreference`,
  `PushDevice` (`20261211090000_faz4e_notifications`). Bildirim alıcının marketinde tutulur.
- Kategoriler: mesajlar, teklifler, fiyat düşüşleri, kayıtlı aramalar, güvenlik. Kanallar,
  varsayılanlar, kilitli kanallar, gecikme, SMS sınırı, sessiz saatler ve 90 günlük saklama
  market ayarında (`notifications`).
- Gönderim: BullMQ `notifications` kuyruğu.
  - Yalnızca `PENDING` kayıt gönderilir; 6 deneme, sonra `FAILED`.
  - 5 dakikalık tarama kaybolan işleri yeniden kuyruğa koyar; günlük temizlik.
  - Sohbet okunduysa e-posta, SMS ve push atlanır.
- Mesaj ve teklif bildirimleri `publishMessage` içinden üretilir. Mesaj metni e-postaya ve push'a
  girmez.
- Fiyat düşüşü ve kayıtlı arama özetleri bildirim merkezine taşındı: uygulama içi kayıt ve
  tercihe göre e-posta veya push.
- Güvenlik: yeni cihazdan giriş ve şifre değişikliği zilde de görünür. E-postaları kapatılamaz.
- İşlem e-postaları artık BullMQ `mail` kuyruğundan, yeniden denemeyle gider (Faz 1 teknik borcu
  kapandı).
- Push: `PushProvider` adaptörü, `dev` taklidi, cihaz kaydı uçları. FCM/APNs Faz 9'da.
- API: `GET /v1/notifications`, `GET /v1/notifications/unread`,
  `POST /v1/notifications/:id/read`, `POST /v1/notifications/read-all`,
  `GET|PUT /v1/notifications/preferences`, `POST /v1/devices`, `DELETE /v1/devices/:id`.
- Web:
  - üst menüde zil ve canlı sayaç;
  - bildirim listesi (`/bildirimler`) ve tercih tablosu (`/hesabim/bildirimler`);
  - zil ve sohbet ekranı sekme başına tek soketi paylaşır.
- Metinler üç dilde: `notifications` ad alanı ve `email` şablonları.

### 4e — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. API birim 650, web 62 test.
- API entegrasyon (`notifications.int-spec.ts`):
  - BG alıcının mesajı TR satıcıya 15 dakika gecikmeli tek e-posta; okununca atlanır;
  - teklif zile düşer, okundu, tercih kaydı, kilitli kanal 400;
  - push cihazı kaydı ve silme.
- Özet testleri (`engagement`, `search-api`) bildirim gönderimi üzerinden geçiyor.
- Playwright `notifications.spec.ts`: alıcının teklifi satıcının zilinde yenilemeden görünür,
  bildirim sohbete götürür ve okunur, teklif e-postası kapatılır ve kalıcıdır, güvenlik
  e-postası kilitli. `messaging.spec.ts` paylaşılan soketle yine geçiyor.
- Compose yığınında worker teklif e-postalarını Mailpit'e gönderdi.

### 4e — teknik borç

- Gönderim "en az bir kez": worker gönderip durumu yazmadan çökerse tekrar gidebilir.
- Kuyruktaki işlem e-postası gönderilene kadar Redis'te düz metin.
- HTTP sunucusu olmayan süreçte (CLI) canlı yayın yok; `@socket.io/redis-emitter` ile çözülebilir.
- Üst menü kalabalık: dar ekranda arama kutusu çok küçülüyor; mobil menü Faz 9'da.
- `search.int-spec` bir kez compose yükü altında zaman aşımına uğradı; tek başına 9/9 geçti.

### 4d — yapılanlar (web mesajlaşma ve mesaj fotoğrafları, ADR-0027)

- Sayfalar: gelen kutusu `/mesajlar`, sohbet `/mesajlar/[id]`, ödeme iskeleti `/odeme/[offerId]`
  (bg `/saobshteniya`, `/plashtane`; en `/messages`, `/checkout`). Dış bağlantı ara sayfası
  yerelleştirildi (`/dis-baglanti`, `/vanshna-vrazka`, `/external-link`).
- Sohbet ekranı:
  - gerçek zamanlı iletiler, yeniden bağlanınca kaçanlar REST'ten alınır; eski iletiler sayfalı;
  - çevrimiçi / son görülme, yazıyor, "görüldü";
  - role göre hazır cevaplar; Enter ile gönderme;
  - teklif kartı (kabul, ret, karşı teklif, geri çekme); alıcı kabulde ödeme sayfasına gider;
  - dolandırıcılık uyarı bandı; bağlantılar ara sayfadan açılır;
  - engelleme ve şikâyet.
- Ödeme sayfası iskeleti: ilan, satıcı, kilitli tutar. Güvenli Öde düğmesi Faz 5'e kadar kapalı.
- Üst menüde okunmamış sayısı; ilan sayfasında "Satıcıya yaz".
- Mesaj fotoğrafı (API):
  - `POST /v1/conversations/:id/photos/uploads` ve `POST /v1/conversations/:id/photos`;
  - 320 ve 1600 px WebP, EXIF silinir, filigran yok; özel anahtar, 15 dakikalık imzalı adres;
  - OCR metni dolandırıcılık taramasından geçer.
- Metinler `web.messages.*` ve `messaging.*` altında üç dilde.

### 4d — doğrulama (09.12.2026)

- `pnpm lint typecheck test build i18n:check` yeşil. API birim 625, web 60 test.
- Playwright `messaging.spec.ts` (compose yığını, BG satıcı ve alıcı): satıcıya yaz → okunmamış
  rozeti → gelen kutusu → çevrimiçi → IBAN'lı ileti 1 sn içinde ve uyarı bandıyla → görüldü →
  10,00 € teklif → kabul → ödeme sayfasında `10,00 €` ve kapalı ödeme düğmesi.
- Ekran görüntüleri gözle denetlendi (gelen kutusu, sohbet, ödeme; Bulgarca).

### 4d — teknik borç

- Mesaj fotoğrafı işleme ve OCR istek içinde; yük artarsa BullMQ işine taşınmalı.
- Sohbet silinince fotoğraf dosyaları depoda kalır; KVKK silme ve dışa aktarma ile 4f'de
  (kapandı: ADR-0029).
- Engel durumu izleme başlangıcında okunur; izleme sırasında konan engel yeniden bağlanmaya
  kadar çevrimiçi durumunu göstermeye devam edebilir.

### 4c — yapılanlar (gerçek zamanlı kanal, ADR-0026)

- Socket.IO, API'nin HTTP sunucusunda çalışır.
  - Yol `/v1/realtime/socket`, yalnızca WebSocket.
  - Redis adaptörü olayları bütün API örneklerine dağıtır.
- Bilet: `POST /v1/realtime/tickets`.
  - 60 sn geçerli, tek kullanımlık (`GETDEL`). Redis'te yalnızca SHA-256 özeti tutulur.
  - Bağlanırken oturum iptali ve Origin (`CORS_ORIGINS`) denetlenir.
  - Çıkış yapılınca o oturumun bağlantısı hemen kesilir.
- Olaylar `@argus/types` içinde (`realtime.ts`):
  - `message:new`: iki tarafa, her tarafın kendi bakışıyla; teklif ve sistem iletileri dahil;
  - `conversation:read`, `typing` (2 sn sınırı), `presence`;
  - `conversation:watch`/`unwatch`: yalnızca sohbetin tarafları; engel varsa durum paylaşılmaz.
- Çevrimiçi durumu:
  - örnek başına sayaç ve 90 sn ömürlü Redis anahtarı;
  - son bağlantı kapanınca bütün örneklere sorulur;
  - son görülme 30 gün tutulur.
- Web: `realtimeTicketAction` (BFF) ve `REALTIME_PUBLIC_URL` ortam değişkeni.

### 4c — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. API birim 621, web 55 test.
- API entegrasyon 99/99. Yeni `realtime.int-spec.ts` testleri:
  - bilet tek kullanımlık;
  - TR satıcı ile BG alıcı arasında 20 ileti: medyan 4,3 ms, p95 5,1 ms (kabul kriteri < 1 sn);
  - yazıyor, okundu, teklif kartı ve çevrimdışı/son görülme olayları;
  - çıkışta bağlantı kesilir.

### 4b — yapılanlar (dolandırıcılık önleme, ADR-0025)

- Her metin iletisi taranır. Bulgu türleri: `iban`, `phone`, `email`, `social`, `messenger`
  (wa.me, t.me, "WhatsApp", "вайбър"), `paymentLink`.
- Ödeme bağlantısı sayılanlar:
  - ödeme görünümlü alan adı;
  - platform adını taşıyan yabancı alan adı;
  - ödeme sözcüğüyle (tr, en, bg) gelen bağlantı.
- Platform alan adları `MARKET_HOSTS` ile tanınır.
- İleti engellenmez. Uyarılar `Message.warnings` alanında saklanır ve iki tarafa da gösterilir.
- İhlal ve kısıtlama:
  - ihlal kaydı (`MessagingStrike`) gönderenin kendi marketinde tutulur;
  - 7 günde 5 farklı sohbette ihlal eden hesap 72 saat mesaj ve teklif gönderemez
    (`RESTRICTED` + `restrictedUntil`);
  - süre dolunca ilk denemede kalkar; kısıtlama ve kaldırma denetim kaydına yazılır;
  - telefon yalnızca uyarıdır, ihlal sayılmaz;
  - eşikler market ayarında (`messaging.fraud`).
- Web: dış bağlantı ara sayfası `/{locale}/external-link?url=` ve `lib/links.ts`
  (`outboundHref`, `isPlatformUrl`). Uyarı ve ara sayfa metinleri üç dilde.

### 4b — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. API birim 602, web 54 test.
- API entegrasyon 96 testten 95'i ilk koşuda geçti; yeni test:
  - BG alıcı wa.me, TR satıcı IBAN gönderir;
  - uyarılar iki tarafta görünür; ihlal kayıtları iki marketin veritabanında;
  - eşikte hesap kısıtlanır, sonraki ileti 403 `restrictedTemporary` alır.
- Kalan 1 test Faz 3'ten (`search-api`: metinli sorguda imleçle sayfalama). Bir kez düştü,
  üç tekrarda geçti. Teknik borç: puan sıralı `search_after` segment birleşmesinde kayabilir;
  çözümü point-in-time (PIT) ile sayfalama.

## Faz 3 — Arama, filtreleme ve keşif — 08.12.2026

Proje sahibinin kararları (08.12.2026):

- Kategori adresleri kökte: `/tr/vasita/otomobil/renault/clio?yil_min=2018`. Marka ve model
  adres parçası; eski `/tr/kategori/...` adresleri 308 ile yönlenir.
- 1 milyon ilan ölçümü yalnızca ayrı bir dizinde, sentetik belgelerle; veritabanına yazılmaz.
  Ölçüm sırasında heap 1,5 GB.
- Eş anlamlılar depoda dosya (`infra/elasticsearch/synonyms`); panel ekranı Faz 8'de.
- Son bakılanlar yalnızca tarayıcıda (localStorage); sunucuda iz tutulmaz.
- Kayıtlı arama "yeni ilan" bildirimi Faz 3'te e-posta özetiyle; uygulama içi ve push Faz 4'te.
- Bulgarca rakamlı yazım (`4` = ч, `6` = ш) yalnızca harfe bitişik rakamlara, ayrı alt alanda.

| Adım | Kapsam                                                                                            | Durum |
| ---- | ------------------------------------------------------------------------------------------------- | ----- |
| 3a   | ICU'lu Elasticsearch, market başına dizin, analizörler, outbox tetikleyicileri, yeniden dizinleme | Tamam |
| 3b   | Arama API'si: metin, filtreler, fasetler, konum, sıralama, öneri, doğal sorgu                     | Tamam |
| 3c   | Web: arama ve kategori sayfaları, SEO adresleri, filtre paneli, liste/galeri                      | Tamam |
| 3d   | Ana sayfa, son bakılanlar, site haritaları, kayıtlı arama e-postası                               | Tamam |
| 3e   | 1 milyon ilanla performans ölçümü, uçtan uca testler, kapanış                                     | Tamam |

### 3a — yapılanlar (arama dizini ve senkron, ADR-0019)

- **Elasticsearch imajı:** ICU eklentisi ve üç dilde eş anlamlılar (`infra/elasticsearch`).
  Compose ve CI bu imajı kurar.
- **Dizin:** market başına takma ad ve sürümlü asıl dizin; eşleme sürümü eskiyse işçi yeni
  dizini arka planda kurar.
- **Analizörler:**
  - Kiril harfler resmî Bulgarca transliterasyonla Latin'e çevrilir; Türkçe harfler ve aksanlar
    sadeleşir;
  - `2+1` tek terim kalır;
  - Türkçe, Bulgarca ve İngilizce için kök bulan alt alanlar;
  - rakamlı Bulgarca yazım alt alanı.
- **Belge:** başlık, açıklama, kategori ve yer adları (üç dil), seçenek etiketleri; kategori ve
  yer yolları, tipli alan değerleri, fiyat, teslimat, Güvenli Öde, kurumsal satıcı, fotoğraf
  sayısı, konum (yerin merkezi), yayın tarihi.
- **Senkron:**
  - `SearchOutbox` tablosu; ilan, fotoğraf, satıcı, kategori ve çeviri tetikleyicileri
    değişiklikle aynı işlemde yazar;
  - işçi `SKIP LOCKED` ile toplu işler; outbox sıra numarası sürüm olarak kullanılır;
  - Elasticsearch erişilemezse geri alıp artan bekleme süresiyle yeniden dener;
  - işlenmiş kayıtlar 24 saat saklanır.
- **Yeniden dizinleme:** `node dist/cli.js search-reindex [--market TR]`. Redis kilidi, kesintisiz
  takma ad taşıma, kurulum sırasındaki değişikliklerin yeniden oynatılması.
- **Yeni ortam değişkenleri:** `ELASTICSEARCH_API_KEY`, `SEARCH_INDEX_PREFIX`,
  `SEARCH_INDEX_REPLICAS`, `SEARCH_SYNC_INTERVAL_MS`, `SEARCH_SYNC_BATCH`,
  `SEARCH_OUTBOX_RETENTION_HOURS`.

### 3a — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. Prettier temiz.
- API birim testleri 507 (kapsam satır %97,2). Arama modülü için 24 yeni test.
- API entegrasyon 81/81. Yeni `search.int-spec.ts` (9 test, gerçek PostgreSQL tetikleyicileri ve
  Elasticsearch):
  - taslak dizine girmez; yayına çıkınca bütün alanlarıyla yazılır; fiyat değişince güncellenir;
    pasife alınınca silinir;
  - yalnızca moderasyon sayacı değişince outbox yazılmaz;
  - "telefon" = "телефон", "kadin" = "Kadın", "akilli telefon" eş anlamlısı aynı ilanı bulur;
  - "İstanbul Kadıköy 2+1 kiralık" yalnızca 2+1 ilanı bulur;
  - askıya alınan satıcının ilanları kalkar, hesap açılınca geri gelir; kurumsal hesap işareti;
  - kapatılan üst kategorinin ilanları kalkar; kategori adı değişikliği aranabilir metne yansır;
  - yeniden dizinleme takma adı taşır ve eski dizini siler; ikinci kurulum aynı anda başlamaz;
    saklama süresi dolan kayıtlar silinir.
- Compose: işçi açılışta iki dizini kurdu (TR 21, BG 16 ilan = veritabanındaki yayındaki ilan
  sayısı). Playwright 14/14 koşusundan sonra dizin ve veritabanı yine eşit (TR 25, BG 18),
  bekleyen outbox kaydı 0.

### 3b — yapılanlar (arama API'si, ADR-0020)

- **Uç noktalar:** `GET /v1/search` ve `GET /v1/search/suggest`, herkese açık.
- **Metin araması:**
  - kelimeler farklı alanlarda olabilir (başlık, kategori, seçenek etiketi, yer, açıklama);
  - dil alt alanlarıyla kök bulma;
  - yazım hatası toleransı ("renalt" → Renault).
- **Sorgu yorumu:** yer adları süzgece çevrilir ("İstanbul Kadıköy 2+1 kiralık" → Kadıköy + "2+1
  kiralık"). Kural temkinli: belirsiz veya tek başına alt birim adı metin olarak kalır. Yanıtta
  `interpreted`; `interpret=false` yorumu kapatır.
- **Süzgeçler:**
  - kategori ve yer (alt birimler dahil), konum ve yarıçap;
  - fiyat, Güvenli Öde, kurumsal/bireysel satıcı, fotoğraflı, yayın tarihi;
  - kategori alanları: seçim, evet/hayır, sayı aralığı (`a.brand=renault`, `a.km.max=100000`).
- **Sayımlar:** alt kategoriler, fiyat aralığı, alan değerleri (dile göre etiketli) ve sayı
  aralıkları. Her sayım kendi süzgeci dışındakilerle hesaplanır.
- **Sıralama:** önerilen (uygunluk × yenilik ve fotoğraf), en yeni, fiyat, yakınlık, sayı alanı.
- **Sayfalama:** sayfa numarası (en çok 200) ve imleç (`search_after`); toplam 10 000'e kadar
  kesin.
- **Öneriler:** kategori adları ve ilan başlıkları; Elasticsearch erişilemezse yalnızca
  kategoriler.
- **Yardımcılar:** `CatalogService.children` ve `facetSchema`, `PlacesService.list`.

### 3b — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. Prettier temiz.
- API birim testleri 538 (kapsam satır %97,3). Arama API'si için 31 yeni test: yer eşleyici,
  parametre şeması, sorgu kurucu, servis, katalog süzgeç şeması.
- API entegrasyon 89/89. Yeni `search-api.int-spec.ts` (8 test, gerçek Elasticsearch):
  - "İstanbul Kadıköy 2+1 kiralık" yalnızca Kadıköy'deki 2+1 ilanı bulur; yorum kapalıyken de
    aynı ilan; yalnızca "istanbul" ilin bütün ilanlarını verir;
  - "телефон", "TELEFON", yazım hatası ("renalt"), Türkçe harf ("clıo") ve çoğul ("kılıflar");
  - marka seçiliyken diğer markanın sayısı görünür; km, hasar kaydı, fiyat sayımları;
  - km aralığı, evet/hayır alanı, km'ye göre sıra;
  - üst kategori alt kategorileri kapsar; fiyat, il, Güvenli Öde, kurumsal/bireysel süzgeci;
  - yarıçap ve yakınlık sırası;
  - sayfa numarası ve imleç aynı sırayı verir; metinli sorguda imleç;
  - kategori ve başlık önerisi; 400 ve 404 hataları.

### 3c — yapılanlar (arama ve kategori sayfaları, ADR-0021)

- **Adresler:**
  - kategori sayfası kökte: `/tr/vasita/otomobil`;
  - tek seçilen marka ve model yolda: `/tr/vasita/otomobil/renault/clio`;
  - kategori alanı parametreleri dildeki adla: `?yil_min=2018`, `?godina_min=2018`;
  - eski `/tr/kategori/...` adresi 308 ile yönlenir;
  - sabit sayfa yolları (`arama`, `ilan` gibi) kategori adresi olamaz.
- **Arama sayfası:** `/tr/arama`, `/bg/tarsene`, `/en/search`. Başlıkta arama kutusu var.
- **Süzgeç paneli** JavaScript'siz GET formudur:
  - metin, il ve ilçe, fiyat;
  - kategori alanları sayılarıyla (model, marka seçilince görünür);
  - Güvenli Öde, fotoğraflı, satıcı tipi, ilan tarihi, sıralama.
- **Sonuçlar:** toplam, galeri/liste görünümü, sorgu yorumu notu ("kelime olarak ara"), sayfa
  numaraları.
- **SEO:**
  - kategori, marka ve model adresleri dizine girer; diğer süzgeçli adresler ve arama sayfası
    `noindex, follow`;
  - hreflang her dilin kategori yolundan üretilir.
- **Kayıtlı arama:** süzgeçler genişledi (metin, alanlar, anahtarlar). Açılış adresi arama
  sayfasıdır; oradan kategori sayfasına yönlenir.
- **API:**
  - kategori uç noktası dile göre kökten yolu verir (`paths`);
  - `GET /v1/places/:id/chain` eklendi;
  - Postgres liste uç noktası (`GET /v1/listings`) kaldırıldı.

### 3c — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. Prettier temiz.
- API birim testleri 539. Web birim testleri 37; adres kodlayıcısı için 8 yeni test
  (`lib/search-url.test.ts`).
- API entegrasyon 88/88. Postgres liste testi kaldırıldı; aynı davranış arama API'si
  testlerinde.
- Playwright 14/14, compose yığınına karşı:
  - otomobil ilanı kategori sayfasında; marka ve km süzgeci `/tr/vasita/otomobil/renault?kilometre_max=100000`
    adresine, model seçimi `/renault/clio` yoluna gider; sayfa başlığı "Renault Clio – Otomobil";
  - liste görünümü;
  - başlıktaki aramada "istanbul kadıköy clio" yer süzgecine çevrilir, tek ilan bulunur;
  - BG kayıtlı arama: sıralamayla kaydedilir, açılınca aynı kategori adresine döner.
- Elle: `/tr/kategori/otomobil` 308 ile `/tr/vasita/otomobil` adresine; boş parametreli arama
  adresi düzgün adrese yönlenir; bilinmeyen kök yol 404.

### 3d — yapılanlar (ana sayfa, site haritaları, kayıtlı arama özeti, ADR-0022)

- **Kayıtlı arama özeti:**
  - günde bir e-posta (`SAVED_SEARCH_DIGEST_CRON`, marketin saat diliminde);
  - her arama, son özetten sonra yayınlanan ilanlarla arama API'sinde yeniden çalışır;
  - yeni ilanı olan aramalar sayılarıyla listelenir; bağlantı arama sayfasına gider;
  - e-posta şablonu üç dilde; elle çalıştırma `cli.js saved-searches`;
  - arama API'sine iç kullanım için `publishedAfter` süzgeci eklendi.
- **Site haritaları:**
  - API: `GET /v1/sitemap/categories`, `GET /v1/sitemap/listings`,
    `GET /v1/sitemap/listings/:day/:page`. İlanlar arama dizininden, yayın gününe göre;
  - web: `/sitemap.xml` (dizin), `/sitemaps/{dil}/categories.xml`,
    `/sitemaps/{dil}/listings-{gün}-{sayfa}.xml`; her adreste hreflang ve `x-default`;
  - `/robots.txt`: sitemap adresi; giriş, hesap ve ilan verme yolları kapalı.
- **Ana sayfa:**
  - arama kutusu, son eklenen 8 ilan;
  - son gezilenler: yalnızca tarayıcıda, market başına en çok 12 ilan, "Listeyi temizle".
- Kart görünümü ortak bileşene ayrıldı (`ListingCardView`).

### 3d — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil.
- API birim testleri 553 (özet servisi, kuyruk, CLI, sitemap servisi, katalog sitemap). Web
  birim testleri 45 (sitemap XML, son gezilenler).
- API entegrasyon 91/91, gerçek Elasticsearch ile:
  - sitemap günleri İstanbul saatine göre (20:30 UTC aynı gün, 21:30 UTC ertesi gün);
  - özet yalnızca son özetten sonraki eşleşen ilanı sayar; bildirimi kapalı arama atlanır;
    ikinci tarama boş.
- Playwright 14/14, compose yığınına karşı. BG ilan akışına eklendi:
  - ana sayfada son gezilen ilan ve son eklenenler; arama kutusundan ilan bulunur; liste
    temizlenir;
  - `robots.txt`, `sitemap.xml` ve son gün dosyasında ilanın adresi.
- Elle: `/sitemaps/xx/categories.xml` 404; `cli.js saved-searches` compose içinde çalıştı.

### 3e — yapılanlar (performans ölçümü, ADR-0023)

- Ölçüm aracı `src/bench/search-bench.ts`:
  - 1 milyon sentetik ilanı ayrı dizine (`argus-bench-listings-tr`) yükler. Belgeler gerçek
    katalog ve adres verisinden, `buildDocument` ile kurulur;
  - 14 sorguyu arama servisiyle ölçer ve p50/p95/p99 tablosu yazar; hedef aşılırsa çıkış
    kodu 1;
  - `SEARCH_INDEX_PREFIX` `argus-bench` ile başlamazsa çalışmaz (canlı dizin korunur).
- Compose'da Elasticsearch heap'i `ES_JAVA_OPTS` ile değiştirilebilir (varsayılan 512 MB).

### 3e — doğrulama (08.12.2026)

- 1.000.000 belge (1,02 GiB), yükleme 71 sn. Heap 1,5 GB, Colima 4 CPU / 6 GiB.
- 4 eş zamanlı istek, sorgu başına 200 tekrar: genel p50 21,8 ms, **p95 67,4 ms**, p99
  100,6 ms. En yavaş sorgu (otomobil 20. sayfa) p95 104 ms. Tablo ADR-0023'te.
- 8 eş zamanlı istek: genel p95 103 ms, en yavaş sorgu p95 127 ms.
- "İstanbul Kadıköy 2+1 kiralık": 22 sonuç. Dizinde doğrudan sayımla eşleşen ilan sayısı da 22.
- Ölçüm dizini silindi; Colima kapatıldı.
- `pnpm lint typecheck test build i18n:check` yeşil; ölçüm yardımcılarına 8 birim testi.

### Faz 3 kabul kriterleri

- [x] 1 milyon test ilanında süzgeçli arama p95 < 300 ms (ölçülen: genel 67 ms, en yavaş
      sorgu 104 ms; ADR-0023).
- [x] "İstanbul Kadıköy 2+1 kiralık" gibi doğal sorgular doğru sonuç veriyor
      (`test/search-api.int-spec.ts`, 1 milyon ilanda 22/22).
- [x] Outbox ile olay tabanlı senkron; Türkçe ve Bulgarca analizör, eş anlamlılar, yazım hatası
      toleransı, öneri (ADR-0019, ADR-0020).
- [x] Kategoriye özel süzgeçler, fiyat, konum ve yakınlık, Güvenli Öde, kurumsal, fotoğraflı,
      ilan tarihi; sıralamalar; liste ve galeri; SEO adresleri, kanonik etiketler, site haritası
      (ADR-0021, ADR-0022).
- [x] Ana sayfa: arama, kategoriler, son eklenenler, son gezilenler (ADR-0022).
- [x] Bölüm 6: Bulgarca analizör, Latin↔Kiril eşleştirmesi ("telefon" = "телефон"), hreflang,
      dil bazlı site haritaları.

### Açık kalan işler (Faz 3)

- Ana sayfada kişiselleştirilmiş vitrin ve "yakınındaki ilanlar": konum izni ve kişisel
  sinyal gerektirir. Bildirim ve kullanıcı tercihleriyle Faz 4'te ele alınacak; vitrin
  (doping) Faz 8'de.
- Mobilde sonsuz kaydırma: API imleci hazır (`cursor`), uygulama Faz 9'da.
- Arama kutusunda yazarken öneri listesi (API hazır: `/v1/search/suggest`), anında güncellenen
  süzgeçler ve mobilde açılır süzgeç paneli.

### Teknik borç (Faz 3)

- **Kategori yapısındaki diğer değişiklikler dizini güncellemez** (yeni alan, alan/seçenek
  arşivi, adres verisi). Eski değerler dizinde kalır; gerekirse `search-reindex`.
- **Silinen belgenin izi 60 sn tutuluyor** (`index.gc_deletes`). Bu süreden uzun takılan bir
  işçinin eski yazması silinmiş belgeyi geri getirebilir; sonraki değişiklik düzeltir.
- **Yeniden dizinleme kilidi 1 saat.** Ölçüm sentetik yükleme yolunu ölçtü (1 milyon belge
  71 sn); veritabanından yeniden dizinleme Faz 9 yük testinde ölçülecek (ADR-0023).
- **Geniş sonuçlu sorgularda süzgeç sayımı en pahalı kısım** (p95 ~90–104 ms). Gerekirse
  sayım önbelleği (ADR-0023).
- **Alt birim adı tek başına süzgeç olmaz** ("Kadıköy" metin olarak aranır). Sonuç kaybolmaz;
  sayımlar süzgeç kadar keskin değildir (ADR-0020).
- **Alan sayımı en çok 100 değer.** Daha çok markalı kategoride az ilanlı markalar sayım
  listesinde görünmez; süzgeç yine çalışır.
- **Tarih tipli alanlarda süzgeç yok.**
- **Model listesi yalnızca sonuçlarda geçen değerlerden gelir.** Sonucu olmayan model
  seçilemez (ADR-0021).
- **Alan adı çevirisi değişirse adresteki parametre adı da değişir.** Eski adresteki o süzgeç
  yok sayılır.
- **Kayıtlı arama özetinde zaman e-postadan önce ilerler.** Gönderim başarısız olursa o günün
  bildirimi kaybolur (ADR-0022).
- **Özet taraması arama başına bir arama sorgusu yapar.** Çok sayıda kayıtlı aramada
  `msearch` ile toplu sorguya geçilmeli; Faz 4 bildirim altyapısında ele alınacak.

## Faz 2 — Kategori ağacı ve ilan motoru — 08.12.2026

Proje sahibinin kararları (07.12.2026):

- Katalog her marketin veritabanında aynı kimliklerle durur. Yönetimde "diğer markete kopyala"
  var (ADR-0010).
- En az personel rolü şimdi geliyor (2FA zorunlu). Tam yönetim paneli Faz 8'de.
- Adres verisi açık kaynaktan alınacak: TR il/ilçe/mahalle ve BG EKATTE, lisansları kontrol
  edilerek. Harita OpenStreetMap + MapLibre ile; üretimde karo sağlayıcısı (ör. MapTiler) ya da
  kendi sunucumuz.
- Araç marka/model verisi şimdilik küçük örnek + CSV içe aktarma. Lisanslı tam veri seti sözleşmeyle
  sonra gelecek.
- Kayıtlı her kullanıcı ilan verebilir; yayın için doğrulanmış telefon (KYC 1) yeter. Personel
  rolleri yalnızca katalog içindir.
- Fotoğraf: HEIC istemcide JPEG'e çevrilir; filigran sağ alt köşede (vitrin küçük resmi
  filigransız); elle incelemede yeni fotoğraf ilanı yeniden onaya düşürür; yayın için en az 1
  fotoğraf fiziksel ürün, araç ve emlakta.
- Adres: TR il/ilçe ve BG област/община/yerleşim yeri şimdi yüklenir; mahalle / квартал lisanslı
  veri gelene kadar serbest metin. İnceleme biçimi ayarla: yerelde otomatik, üretimde elle.
- Moderasyon (2d): OCR yerelde (tesseract.js), fotoğraf dışarı gönderilmez. İlan metnindeki veya
  fotoğraftaki iletişim bilgisi yayını engeller. İnceleme modu market ayarı; üretimde `auto`
  (temiz ilan doğrudan yayında, işaretli ilan moderatöre). Başlangıç yasaklı listesini Claude
  hazırladı; avukat incelemesinden sonra yayına alınacak.
- Web (2e, 08.12.2026): harita MapLibre + OpenFreeMap, sürükle-bırak `@dnd-kit`, HEIC istemcide
  ve yalnızca gerektiğinde yüklenen çözücüyle. Fiyat düşüş bildirimi Faz 4'e kadar e-postayla
  (günde en fazla bir özet). Kayıtlı aramada "yeni eşleşme" bildirimi Faz 3–4'te. Şikâyet 2e'de
  yalnızca giriş yapmış kullanıcıdan; girişsiz DSA bildirimi Faz 7'de. 2e iki PR: 2e-1 sihirbaz
  ve İlanlarım, 2e-2 detay sayfası, favoriler, kayıtlı aramalar, şikâyet.

| Adım | Kapsam                                                                                                    | Durum |
| ---- | --------------------------------------------------------------------------------------------------------- | ----- |
| 2a   | Personel rolleri, kategori ağacı, alan tanımları (miras), çeviri tablosu, market görünürlüğü, slug, tohum | Tamam |
| 2b   | İlan modeli ve durumları, JSONB doğrulama, TR/BG adres modeli, süre/yenileme/fiyat geçmişi                | Tamam |
| 2c   | Fotoğraflar: tarayıcıdan depoya doğrudan yükleme, en fazla 20, WebP, EXIF/GPS silme, filigran             | Tamam |
| 2d   | Moderasyon: üç dilde yasaklı kelime, IBAN/telefon tespiti, market bazlı yasaklı ürün, OCR, onay kuyruğu   | Tamam |
| 2e   | Web: şemadan ilan sihirbazı, SSR detay sayfası (schema.org, OG), favoriler, kayıtlı aramalar, şikâyet     | Tamam |
| 2f   | Yönetim paneli: kategori/alan düzenleyici, moderasyon kuyruğu; uçtan uca kabul testi                      | Tamam |

### 2a — yapılanlar

- **Veri modeli:** `Category` (materialized path + derinlik, ilan tipi, ikon, sıra, `enabled`,
  arşiv), `CategorySlug` (dil başına tekil), `AttributeDefinition`, `AttributeOption` (bağımlı
  seçim için `parentOptionId`), `Translation (entity, entityId, locale, field, value)`.
  `User.staffRoles` / `staffMarkets`, `Session.secondFactorAt`. Göç: `20261207200000_faz2a_catalog`.
- **Alan şeması (ADR-0011):** altı tip, zorunlu/filtrelenebilir, sınırlar, birim ve açıklama
  (üç dil), miras (alttaki aynı anahtar üsttekini ezer), bağımlı seçim (model → marka). Silme
  yok, arşiv var. Doğrulama `validateAttributes` ile tek yerde (2b'deki ilan kaydı bunu
  kullanacak).
- **Herkese açık uçlar:** `GET /v1/categories` (ağaç), `/slug/:slug` (breadcrumb, alt
  kategoriler, diğer dillerdeki adresler), `/:id/attributes` (form şeması),
  `/:id/attributes/:key/options?parent=` (bağımlı seçenekler). Dil sırası: istenen dil, market
  dili, Türkçe.
- **Yönetim uçları** (`/v1/admin/:market/catalog/...`, CATALOG_ADMIN veya ADMIN, 2FA'lı oturum,
  market yetkisi):
  - kategori: listeleme, ekleme, güncelleme, taşıma, arşivleme
  - alan: listeleme (miras işaretli), ekleme, güncelleme, arşivleme
  - seçenek: listeleme, ekleme, güncelleme, CSV içe aktarma (`value,parent,tr,bg,en`, en fazla
    2000 satır)
  - diğer markete kopyalama (aynı kimlikler, hedefteki görünürlük korunur)

  Her değişiklik denetim kaydına yazılır.

- **Slug:** `slugify` (`@argus/i18n`). Bulgarca resmî transliterasyonla (`avtomobili`), Türkçe
  İ/ı kuralıyla. Çakışmada önce üst kategorinin adresiyle, sonra sayıyla ayrıştırılır.
- **Başlangıç kataloğu:** 35 kategori, üç dilde.
  - Kökler: Vasıta, Emlak, İkinci El, Moda, Yedek Parça, İş Makineleri, Hizmetler, Hayvanlar,
    Özel Ders, İş İlanları, Dijital.
  - Markete özgü alanlar: BG'de vinyet, tescil, Akt 16; TR'de tapu durumu.
  - Örnek veri: 7 marka × 3 model; oyunlar ve platformlar.
  - Kimlikler addan türetilir (UUIDv5), iki markette aynıdır.
  - Komut: `node dist/cli.js seed-catalog`. Compose'da `api-seed` servisi her açılışta çalıştırır
    ve yalnızca eksikleri ekler.
- **Personel:** `StaffGuard` her istekte rolü, oturumun ikinci adımını ve marketi veritabanından
  denetler. Rol verme komutları: `node dist/cli.js grant-role --email … --role CATALOG_ADMIN
--markets TR,BG` ve `revoke-roles`.
- Çeviri ad alanları `catalog`, `staff` (üç dil). ADR-0010, ADR-0011.
- **Hata düzeltmeleri:**
  - Kategori taşımada `substring(path from $n)` parametresi metin olarak bağlanınca Postgres
    regex sürümüne düşüyordu; `::int` eklendi (entegrasyon testi yakaladı).
  - Arşivdeki alan farklı tiple canlanabiliyordu; artık reddediliyor.

### 2a — doğrulama (07.12.2026)

- Birim: API 299 test; kapsam satır %97, dal %94. Katalog servisleri bellek içi sahte
  veritabanıyla (`test/memory-db.ts`) test edildi.
- Entegrasyon (gerçek Postgres + Redis): 52/52, bunların 13'ü katalog.
  - tohum ve tekrarı
  - TR/BG ağaç, BG'de Türkçe arayüz
  - slug sayfası
  - şema ve bağımlı seçenekler
  - doğrulama
  - personel yetkisi: rol yok → 403; moderatör → 403; 2FA'sız oturum → 403; başka market → 403;
    yetki geri alınınca hemen 403
  - kod değişmeden yeni kategori ve alan formda görünür
  - alan kuralları
  - CSV içe aktarma (tek işlem)
  - taşıma ve döngü reddi
  - markete kopyalama
- Compose: `api-seed` TR'ye 35 kategori / 49 alan / 194 seçenek, BG'ye 35 / 51 / 190 ekledi;
  ikinci çalıştırma +0. CI duman testine katalog adımı eklendi (TR "Otomobil", BG "Автомобили",
  `/slug/avtomobili`, Renault modelleri). Web uçtan uca 6/6.

### 2b — yapılanlar

- **Veri modeli:** `Listing` (durum, başlık, açıklama, yazıldığı dil, JSONB alan değerleri,
  `priceMinor` + para birimi, pazarlık/takas, teslim yolları, Güvenli Öde isteği, konum + serbest
  mahalle, yayın/bitiş/satış tarihleri, yenileme sayısı, red gerekçesi), `ListingPriceChange`,
  `ListingEvent`, `Place`. Göç: `20261207210000_faz2b_listings`.
- **Durum makinesi (ADR-0012):** taslak → yayınla → (elle: inceleme → onay/red) → yayında ⇄
  pasif → satıldı; süre dolumu ve yenileme. Geçişler koşullu güncellemeyle ve olay kaydıyla.
  Yayınlama, yenileme ve yeniden yayına alma KYC 1 ister.
- **Doğrulama:** taslakta kısmi, incelemede/yayında tam. Kategori şeması (ADR-0011), ilan tipine
  göre teslim ve Güvenli Öde kuralları, fiyat (iş ilanı hariç) ve market üst sınırı, konum en az
  ilçe / община (dijital hariç). Metin normalleştirme (NFC, kontrol ve yön işaretleri).
- **İnceleme:** `LISTING_REVIEW_MODE` (`manual` varsayılan; `auto` üretimde yalnızca
  `ALLOW_DEV_PROVIDERS=true` ile). Elle modda yayındaki ilanın içerik değişikliği yeniden incelemeye
  düşer; fiyat değişikliği düşmez.
- **Market ayarı** (`markets.config.ts → listing`): süre 30 gün, yenileme penceresi 7 gün,
  süresi dolmuş ilanı yenileme 30 gün, fiyat düşüşü rozeti 14 gün, en fazla 20 taslak, fiyat üst
  sınırı (TR 10 milyar ₺, BG 1 milyar €).
- **Süre dolumu:** BullMQ zamanlanmış işi (`LISTING_SWEEP_INTERVAL_MINUTES`, varsayılan 15 dk),
  yalnızca worker süreçte.
- **Uçlar:**
  - herkese açık: `GET /v1/listings/:id` (yalnızca bulunulan marketin yayındaki ve satılmış
    ilanları; kategori yolu, dile göre alan etiketleri, fiyat ve önceki fiyat, yaklaşık konum,
    satıcı profili), `GET /v1/places?parent=` (adres seçici)
  - satıcı: `GET/POST /v1/me/listings`, `GET/PATCH/DELETE /v1/me/listings/:id`,
    `POST /v1/me/listings/:id/{publish,renew,activate,deactivate,sold}`
  - moderatör (MODERATOR, 2FA'lı oturum, market yetkisi): `GET /v1/admin/:market/listings/review`,
    `POST …/:id/approve`, `POST …/:id/reject` (gerekçe zorunlu, denetim kaydı)
- **Adres verisi:** TR 81 il + 973 ilçe; BG 28 област + 265 община + 5293 yerleşim yeri, hepsi
  koordinatlı. Kaynaklar Wikidata (CC0) ve NSI; üretici betik `scripts/places/build-places.mjs`
  kendini resmî sayılarla denetler. Bulgarcada Kiril, diğer dillerde Latin ad.
- **Komutlar:** `node dist/cli.js seed` (katalog + adres), `seed-places`. Compose `api-seed`
  artık `seed` çalıştırıyor; yerelde `LISTING_REVIEW_MODE=auto`.
- **Kişisel veri:** veri indirme dosyasına ilanlar eklendi; anonimleştirmede ilanlar siliniyor.
- Çeviri: `listing.errors.*` (üç dil). ADR-0012.
- **Hata düzeltmesi:** Wikidata'da Konya ve Uşak'ın plaka değeri yanlıştı (Rize ve Tunceli ile
  çakışıyordu). Plaka kodu artık betikteki resmî listeden alınıyor; birim testi paket verisinin
  tutarlılığını (tekil kod, üst birim, düzey, il/ilçe sayıları) denetliyor.

### 2b — doğrulama (07.12.2026)

- Birim: API 345 test; kapsam satır %97,6, dal %93,8. İlan servisi bellek içi veritabanıyla
  (durum makinesi, doğrulama, fiyat geçmişi, süre ve yenileme, sayfalama, çakışma).
- Entegrasyon (gerçek Postgres + Redis): 59/59, bunların 7'si ilan ve adres.
  - TR il/ilçe listesi ve Türkçe sıralama; BG'de Kiril / Latin ad
  - KYC 1 olmadan yayın 403
  - elle inceleme: kuyruk, onay, başka market moderatörü 403, herkese açık görünüm
  - fiyat düşüşü rozeti, içerik değişikliğinde yeniden inceleme, gerekçeli red ve yeniden onay
  - pasif, satıldı, süre dolumu taraması, yenileme kuralları
  - BG: EUR ile e-pin (konumsuz) ve ayakkabı ilanı; TR konumu BG ilanında reddedilir
  - tek yanıtta tüm hatalar; taslak silme
- Compose: `api-seed` TR'ye 1054, BG'ye 5586 adres birimi ekledi. Yerelde kayıt → telefon →
  ilan → yayın → herkese açık sayfa akışı denendi. CI duman testine adres ve ilan adımları
  eklendi; veri indirme dosyasında ilan denetleniyor.

### 2c — yapılanlar

- **Akış (ADR-0013):** süreli imzalı yükleme adresi (tür, boyut, adet denetimi) → tarayıcıdan
  depoya doğrudan yükleme → bildirim (anahtar, nesne, tür ve boyut denetimi; ilan satırı
  kilitlenir) → BullMQ kuyruğu → `PhotoProcessor` (sharp).
- **İşleme:** biçim baytlardan (JPEG, PNG, WebP), 50 MP sınırı, yön düzeltme, bütün meta veriler
  (EXIF, GPS, XMP, ICC) atılır, 320 / 800 / 1600 px WebP, 800 ve 1600'e yazı tipi gerektirmeyen
  vektör filigran, dHash, orijinal silinir. Okunamayan görsel `FAILED` (nedenli); depo hatası 3
  deneme sonra `FAILED`. Takılan fotoğraflar bakım taramasında yeniden kuyruğa alınır.
- **Sunum:** kova özel; yalnızca `public/` öneki herkese okunur (kova politikası, `s3-init`).
  Dosyalar `immutable` önbellekli. Adres tabanı `MEDIA_PUBLIC_URL` (üretimde CDN).
- **Veri modeli:** `ListingPhoto` (durum, sıra, yükleme ve herkese açık anahtar, boyutlar,
  dHash, hata nedeni). Göç: `20261207220000_faz2c_photos`.
- **Uçlar:** `POST /v1/me/listings/:id/photos/upload-url`, `POST …/photos`,
  `PUT …/photos/order`, `DELETE …/photos/:photoId`. İlan görünümünde `photos`, satıcı
  görünümünde durumlarıyla; listelerde `cover`.
- **Kurallar (market ayarı `listing.photos`):** en fazla 20, en büyük 15 MB, yayın için en az
  fotoğraf ilan tipine göre (yalnızca hazır olanlar sayılır). Yayındaki ilan en az fotoğrafın
  altına inemez. Elle incelemede yeni fotoğraf yeniden incelemeye düşürür.
- **Kişisel veri:** taslak silme ve hesap anonimleştirme fotoğraf dosyalarını da siliyor; veri
  indirme dosyasında ilan başına fotoğraf sayısı.
- Yeni ortam değişkenleri: `MEDIA_PUBLIC_URL`, `PHOTO_WORKER_CONCURRENCY` (`.env.example`).
  Çeviri: `listing.errors.photo*` (üç dil, ICU çoğul). ADR-0013.

### 2c — doğrulama (07.12.2026)

- Birim: API 369 test; kapsam satır %97,8, dal %93,9. Gerçek sharp ile: yön, meta veri
  temizliği (konumlu örnek JPEG), boyutlar, filigranın yalnızca büyük boyutlarda olması, dHash
  yakınlığı, bozuk / desteklenmeyen / 56 MP dosya reddi.
- Entegrasyon (gerçek Postgres + Redis, bellek içi depo): 61/61. Yeni senaryolar:
  - yükleme → işleme → herkese açık WebP (EXIF yok, orijinal silinmiş)
  - sıralama, vitrin, yayın, onay, herkese açık görünüm
  - silme; son fotoğraf silinemez (Türkçe ileti)
  - yeni fotoğrafla yeniden inceleme
  - BG'de HEIC ve 16 MB reddi (Bulgarca ileti), başkasının ilanı 404, metin dosyası `FAILED`
- Compose (RustFS + API işçisi): imzalı PUT → işleme → 1600 WebP herkese açık 200,
  `Cache-Control: immutable`; yükleme önekine anonim erişim 403. CI duman testi artık fotoğraf
  yükleyip işlenmesini bekliyor, yayından sonra WebP'de EXIF olmadığını denetliyor.

### 2d — yapılanlar

- **Tarayıcı (ADR-0014, `src/moderation`):** üç dilde katlama (Türkçe I/İ yalnızca `tr`,
  Kiril transliterasyon ve karışık yazımda görsel benzerler, rakam taklitleri, `s.i.l.a.h`,
  tekrarlı harf), kelime başı ve tam kelime eşleşmesi. İletişim bilgisi: TR/BG/uluslararası
  telefon, IBAN (mod-97), e-posta (`(at)`, `et`, `маймунка`), bağlantı, sosyal medya adı.
  Tarih, fiyat, kilometre, beden ve IMEI telefon sayılmıyor.
- **Kurallar:** `ModerationRule` market veritabanında (eylem `BLOCK`/`REVIEW`, neden, dil, tam
  kelime, etkin). Başlangıç listesi 160 kural, 9 neden, üç dil. CLI `seed` ve `seed-moderation`
  yalnızca eksikleri ekler. Yönetim (ADMIN): liste, ekle, düzenle, sil, metin üzerinde dene.
- **İlan akışı:** yayında ve yayındaki ilanın metin düzenlemesinde tarama. İletişim bilgisi ve
  `BLOCK` 400 döner: alan ve tür/neden söylenir, eşleşen ifade söylenmez. `REVIEW` →
  `ListingFlag` ve inceleme. Reddedilip yeniden gönderilen ilan her zaman incelemeye düşer.
  Onaylanan eşleşme yeniden açılmaz. `Listing.openFlags` kuyruk sırası için.
- **Fotoğraf:** yerel OCR (tesseract.js 7, tur/bul/eng verisi npm'den, internetsiz). Telefon,
  IBAN veya e-posta varsa fotoğraf `FAILED` (`contact_info`). Bağlantı, şüpheli yazı ve başka
  satıcının fotoğrafının kopyası (dHash, Hamming ≤ 4) işaret olur. Otomatik modda yayındaki ilan
  incelemeye düşer.
- **Kuyruk:** işaretli ilanlar önce, `flagged` süzgeci, işaret özetleri. Moderatör görünümü
  (bütün fotoğraflar, işaretler, geçmiş). Moderatör incelemedeki ilandan fotoğraf kaldırır
  (dosyalar silinir, denetim kaydı). Onay en az fotoğraf sınırını denetler. Ret hazır nedenle
  (`rejectCode`, 8 kod) ve notla; `OTHER` kodunda not zorunlu.
- **İnceleme modu:** market ayarı `listing.reviewMode` (iki markette `auto`).
  `LISTING_REVIEW_MODE` isteğe bağlı geçersiz kılma oldu, üretim yasağı kalktı.
- **Veri modeli:** `ModerationRule`, `ListingFlag` (kaynak, neden, alan, fotoğraf, kural, ilgili
  ilan, alıntı, karar), `Listing.rejectCode` ve `openFlags`. Göç:
  `20261208090000_faz2d_moderation` (eski retler `OTHER` koduna geçer).
- Yeni ortam değişkeni: `OCR_ENABLED`. Çeviri: `moderation` ad alanı (nedenler, iletişim
  türleri, işaret kaynakları, hatalar), `listing.errors.contactInfo/prohibited` (ICU select),
  `listing.rejectReasons`, `listing.photoFailReasons`. ADR-0014.

### 2d — doğrulama (07.12.2026)

- Birim: API 460 test; kapsam satır %98, dal %93,9. Tarayıcı için 60 vaka: telefon biçimleri ve
  telefon olmayan sayı dizileri, IBAN, e-posta yazımları, bağlantılar, Kiril ve karışık yazım.
  Gerçek tesseract ile OCR (fikstür görsel), bozuk görselde işçinin yenilenmesi.
- Entegrasyon (gerçek Postgres + Redis): 66/66. Yeni senaryolar:
  - market ayarıyla otomatik yayın
  - metinde telefon ve gizlenmiş yasaklı ifade engeli (Türkçe ve İngilizce ileti)
  - şüpheli ifade → kuyruk → moderatör görünümü → onay
  - gerçek OCR ile fotoğraftaki telefonun reddi ve şüpheli yazının işaretlenmesi
  - gerçek Hamming sorgusuyla kopya fotoğraf (yeniden sıkıştırılmış ve küçültülmüş);
    moderatörün fotoğrafı kaldırması, onayın reddi, hazır nedenle ret
  - kural yönetimi (yalnızca ADMIN), deneme ucu, kapatılan kuralın yayına etkisi
- Compose: `api-seed` iki markete 160'ar kural ekledi. Alpine imajında OCR çalışıyor:
  fotoğraftaki telefon 1 saniye içinde `contact_info` ile reddedildi. API 222 MB bellek.
  CI duman testine moderasyon adımı eklendi. Playwright 6/6.

### 2e-1 — yapılanlar (web ilan sihirbazı ve İlanlarım, ADR-0015)

- **Sihirbaz** (`/tr/ilan-ver`, `/bg/publikuvay-obyava`, `/en/post-listing`): kategori → bilgiler
  → fotoğraflar → fiyat → konum → teslimat ve Güvenli Öde → önizleme ve yayın. Taslak bilgiler
  adımında açılır; her adım taslağa kaydedilir, yarıda kalan ilan İlanlarım'da durur. Dijital
  üründe konum adımı yok. Yayındaki ilan aynı sihirbazla düzenlenir.
- **Kategori:** Türkçe harf, büyük/küçük harf ve Kiril/Latin yazımdan bağımsız arama
  (`avtomobili` = `Автомобили`) ve ağaçta gezinme. Kategori değişince kategoriye özel değerler
  silinir.
- **Alanlar şemadan:** altı tip, birim, ipucu, zorunlu işareti; bağımlı seçim (model ← marka).
  Yeni kategori ve alan kod değişmeden formda görünür.
- **Fotoğraflar:** istemcide HEIC dönüşümü, en uzun kenar 2560 px JPEG (EXIF/GPS silinir), aynı
  anda iki yükleme, işlenme durumunun yoklanması, işlenemeyen fotoğrafın nedeni, sürükle-bırak
  ve klavyeyle sıralama (üç dilde ekran okuyucu duyuruları), vitrin rozeti.
- **Fiyat:** dilin biçimiyle giriş (`1.250,50`, `1 250,50`), para birimi markete göre. Pazarlık
  ve takas (iş ilanında yok).
- **Konum:** kademeli il/ilçe (BG: област/община/населено място), mahalle serbest metin,
  MapLibre haritada 1,5 km'lik yaklaşık daire. Harita yalnızca bu adımda yüklenir.
- **Yayın:** önizleme; telefon doğrulanmadıysa doğrulama bağlantısı; engellenen yayında eksikler
  düzeltileceği adımın bağlantısıyla.
- **İlanlarım** (`/hesabim/ilanlar`): durum sekmeleri ve sayıları, kapak, fiyat, bitiş tarihi,
  ret nedeni; düzenle, yayınla, yenile, yayından kaldır, yeniden yayına al, satıldı, taslağı
  sil. Başlıkta "İlan ver" düğmesi.
- **API:** `GET /v1/me/listings/counts`; `GET /v1/places` birimin merkez koordinatını da
  döner. İlan kuralları (teslimat, Güvenli Öde, zorunluluklar, uzunluklar) `@argus/types`
  paketine taşındı; API ve web aynı kuralları kullanır.
- **Paylaşılan paketler:** `parseAmountInput`, `formatAmountInput`, `currencySymbol`
  (`@argus/i18n`); istemci için mesajsız `@argus/i18n/client` girişi.
- Üç dilde yaklaşık 150 yeni çeviri anahtarı; ilan durumları ve teslimat adları `listing`
  ad alanında.

### 2e-1 — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 33/33 görev yeşil.
- Web birim testleri 40 (kapsam satır %99,4, dal %97,1). Fiyat ayrıştırıcısı için ayrı testler.
- API birim 460, entegrasyon 66/66.
- Playwright 8/8 (compose yığınına karşı). Yeni iki senaryo:
  - TR: arama ile kategori, eksik alan uyarısı, şemadan alanlar, fotoğraf yükleme ve işlenme,
    `1.250,50` fiyat, İstanbul/Kadıköy, kargo ve Güvenli Öde, önizleme, yayın, yayından kaldırma
    ve yeniden yayına alma.
  - BG: ağaçta gezinerek e-pin, fotoğrafsız dijital ilan, `12,50 €`, telefon doğrulanmadan yayın
    engeli, doğrulamadan sonra İlanlarım'dan yayın.
- Harita başsız Chromium'da çiziliyor. İlk denemede MapLibre işçisi yüklenmedi; işçi ayrı statik
  dosya olarak verildi (ADR-0015).

### 2e-2 — yapılanlar (ilan sayfası, favoriler, kayıtlı aramalar, şikâyet, ADR-0016)

- **İlan sayfası** (`/tr/ilan/<slug>-<id>`, `/bg/obyava/…`, `/en/listing/…`), SSR:
  - galeri (ok tuşlarıyla gezinme), bilgiler, satıcı kartı, yaklaşık konum haritası, benzer
    ilanlar;
  - favori, paylaş (cihaz menüsü veya panoya kopyalama), şikâyet penceresi;
  - satılan ilanda uyarı; satıcıya "İlanı düzenle" bağlantısı.
- **SEO:**
  - canonical ve hreflang (`tr`, `bg`, `en`, `x-default`), Open Graph;
  - schema.org Product/Offer; JSON-LD kaçışlı;
  - başlık değişince eski adres kanonik adrese 308 ile yönlenir.
- **Güvenli Öde ile Satın Al:** yalnızca satıcı istemişse, aynı markette ve `payments.enabled`
  açıkken. Şimdilik kapalı; yerine "çok yakında" notu gösteriliyor.
- **Kategori sayfası** (`/tr/kategori/<slug>`): alt kategoriler, il/oblast, fiyat aralığı
  (yerel biçimle), sıralama, sayfalama, "Aramayı kaydet". Ana sayfadaki kategori kartları
  veritabanındaki ağaçtan gelir ve bu sayfaya bağlanır.
- **Favoriler** (`/hesabim/favoriler`):
  - kalp düğmesi (hemen döner, hata olursa geri alınır; girişsiz kullanıcıyı girişe ve sonra
    sayfaya geri götürür);
  - listeler, listeye taşıma, ilan başına ve toplu fiyat düşüşü e-postası, yayından kalkan ilan
    uyarısı.
- **Fiyat düşüşü özeti:** her market kendi saat diliminde günde bir kez, kullanıcı başına tek
  e-posta, üç dilde şablon. `node dist/cli.js price-drops` elle çalıştırır.
- **Kayıtlı aramalar** (`/hesabim/aramalar`): özet (kategori, il, fiyat, sıralama), aramaya
  dön, bildirim tercihi, sil.
- **Şikâyet:**
  - yedi hazır neden; "Diğer"de açıklama zorunlu;
  - kullanıcı başına ilana tek açık şikâyet;
  - eşikte (TR/BG 3) `REPORT` işareti; ilan yayında kalır;
  - moderatör uç noktaları: kuyruk, ilan geçmişi, karar; ret açık şikâyetleri kapatır.
- **Profil sayfası:** satıcının yayındaki ilanları, sayfalı.
- **İlanlarım:** yayındaki ve satılan ilanın başlığı ilan sayfasına bağlanır.
- **Market ayarları:** `listing.reportThreshold`, `maxFavoriteLists`, `maxSavedSearches`,
  `payments.enabled`. Web'e `APP_BASE_URL_TR/BG` eklendi (canonical, paylaşım).
- **KVKK/GDPR:** favoriler, listeler, kayıtlı aramalar ve şikâyetler veri dışa aktarma
  dosyasında. Anonimleştirmede silinirler.
- Üç dilde yaklaşık 120 yeni çeviri anahtarı.

### 2e-2 — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 33/33 görev yeşil.
- API birim 481 (kapsam satır %97,1; yeni modüller %90 üzeri), entegrasyon 72/72. Yeni
  entegrasyon dosyası (`engagement.int-spec.ts`) şunları sınar:
  - liste filtreleri ve market ayrımı;
  - benzer ilanlar ve satıcı ilanları (askıya alınan satıcı gizlenir);
  - favori akışı;
  - fiyat özeti (tek e-posta, tekrar yok, yükselip düşünce);
  - kayıtlı arama doğrulaması;
  - şikâyet eşiği, moderatör kararı, retle kapanma.
- Web birim 47 (kapsam satır %99,6). SEO, filtre ve Güvenli Öde görünürlük kuralları ayrıca
  sınanıyor.
- Playwright 9/9. Yeni BG senaryosu:
  - e-pin yayını → İlanlarım'dan ilan sayfası;
  - canonical, hreflang, OG ve JSON-LD;
  - slugsız adresin yönlenmesi;
  - girişsiz kalbin girişe götürmesi;
  - alıcının favorisi, açıklamasız "Diğer" şikâyetinin reddi ve açıklamayla gönderimi;
  - favorilerde bildirimi kapatma ve çıkarma;
  - kategori sayfasında sıralama ve aramayı kaydetme, kayıtlı aramadan geri dönüş.

### 2f-1 — yapılanlar (yönetim paneli oturumu ve katalog ekranları, ADR-0017)

- **Ortak BFF paketi `@argus/bff`:** oturum çerezleri, token yenileme, istemci IP'si, form
  durumu. Web bu pakete taşındı; davranış değişmedi.
- **`/v1/me`** artık `staffRoles` ve `staffMarkets` döndürüyor. Etkin olmayan hesapta ikisi boş
  dizi.
- **Panel girişi:**
  - e-posta ve şifre, sonra TOTP veya yedek kod;
  - 2FA kapalı hesabın oturumu hemen kapatılır, sitedeki Güvenlik sayfasının bağlantısı
    gösterilir;
  - personel olmayan hesaba çerez yazılmaz;
  - ayrı çerezler (`argus_admin_*`, `SameSite=Strict`), oturum yenileme proxy'de.
- **Panel iskeleti:**
  - adres `/<dil>/<market>/<bölüm>`;
  - market seçici yalnızca yönetilen marketleri gösterir;
  - menü role göre çizilir;
  - "erişim yok" sayfası, dil seçici, çıkış.
- **Katalog (CATALOG_ADMIN):**
  - kategori ağacı ve yeni kategori formu;
  - kategori düzenleme: üç dilde ad ve adres parçası, taşıma, ilan tipi, görünürlük;
  - alanlar (üst kategoriden gelenler işaretli) ve yeni alan formu;
  - form önizlemesi; diğer markete kopyalama; arşivleme (onaylı);
  - alan sayfası: bilgiler, seçenek ekleme, düzenleme, arşivleme, üst seçeneğe göre süzme, CSV
    içe aktarma.
- **Compose:** admin servisi API'ye bağlandı (`API_INTERNAL_URL`, site adresleri). Yalnızca
  `127.0.0.1:3001`.
- **Çeviri:** yeni `admin` ad alanı, üç dilde yaklaşık 150 anahtar. Eski `common.admin`
  kaldırıldı.
- **Marka terimi birleştirildi:** BG "Сигурно плащане", EN "Safe Pay".

### 2f-1 — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil.
- Birim testleri:
  - API 482 (kapsam satır %97,1);
  - web 31 (%98,8; oturum testleri pakete taşındı);
  - panel 13 (%98,7);
  - `@argus/bff` 17 (%100).
- API entegrasyon 72/72. `/v1/me` personel alanları moderatör oturumuyla sınanıyor.
- Playwright 11/11. Yeni senaryolar:
  - 2FA kapalı hesap panele giremez, Güvenlik sayfası bağlantısı gösterilir;
  - siteden kayıt, telefon ve 2FA; komutla CATALOG_ADMIN rolü; panelde şifre ve TOTP;
  - yetkisiz market "erişim yok" gösterir;
  - yeni ana kategori (üç dilde ad);
  - zorunlu tekli seçim alanı: bir seçenek elle, bir seçenek CSV ile;
  - isteğe bağlı sayı alanı (aralık, birim); form önizlemesi;
  - aynı kullanıcı web sihirbazında yeni kategoriyi seçer: alanlar şemadan gelir, birim
    görünür; fotoğraf, fiyat, konum, teslimat; ilan yayında ve alan değeri ilan sayfasında.
- Yerel compose'ta genel istek sınırı 1200/dk'ya çıkarıldı. Bütün E2E istekleri tek IP'den
  geldiği için 120/dk aşılıyor, `/v1/me` 429 dönüyordu. Üretim varsayılanı değişmedi.

### 2f-2 — yapılanlar (inceleme, şikâyet ve kural ekranları, ADR-0018)

- **İnceleme kuyruğu (MODERATOR):**
  - süzgeç tümü / işaretli / işaretsiz, imleçle sayfalama;
  - satırda kapak, kategori, fiyat, durum, son değişiklik ve işaret rozetleri.
- **İlan ayrıntısı:**
  - fotoğraflar ve tek tek kaldırma;
  - açıklama, alanlar, işaretler (kaynak, kod, alıntı, aynı fotoğraflı ilan);
  - şikâyetler ve iki kapatma seçeneği ("ilan uygun", "işlem yapıldı");
  - onay ve hazır nedenli ret ("Diğer"de not zorunlu); yayındaki ilan da reddedilebilir;
  - durum geçmişi (satıcı / personel / sistem); yayındaki ilanın sitedeki bağlantısı.
- **Şikâyet kuyruğu (MODERATOR):** en çok açık şikâyeti olan önce; neden dağılımı; ayrıntıya
  bağlantı.
- **Moderasyon kuralları (ADMIN):** kaydedilmeyen metin denemesi; yeni kural; arama ve süzgeç
  (kelime, neden, işlem, durum); düzenleme, kapatma, silme.
- **Sayı alanları dile göre okunuyor** (`parseNumberInput`, `formatNumberInput`). Araç testi
  iki hata buldu: Türkçede `84.500` km 84,5 olarak kaydediliyordu ve yıl `2.019` görünüyordu.
  `formatNumber` artık beş basamaktan itibaren grupluyor.
- **Çeviri:** panelde `moderation`, `reports`, `rules` anahtarları üç dilde;
  `moderation.flagSources.REPORT` eklendi.

### 2f-2 — doğrulama (08.12.2026)

- `pnpm lint typecheck test build i18n:check`: 38/38 görev yeşil. Prettier temiz.
- Birim testleri:
  - web 31 (kapsam satır %98,8);
  - panel 20 (%99,0);
  - `@argus/i18n` 39 (%98,0);
  - API değişmedi (482).
- Playwright 14/14. Yeni senaryolar:
  - ADMIN: kural denemesi temiz → "incelemeye al" kuralı → deneme eşleşmeyi gösterir;
  - satıcı, açıklamasında kelime geçen TR e-pin ilanı verir → "incelemeye gönderildi";
  - moderatör işaretli kuyrukta ilanı ve kural alıntısını görür; "Diğer" notsuz reddedilemez;
    onaylanınca ilan yayında;
  - alıcı ilanı şikâyet eder → şikâyet kuyruğunda → "ilan uygun" ile kapanır, ilan yayında
    kalır; kural silinir;
  - MODERATOR menüsünde kurallar ve katalog yok, adresle açılınca "erişim yok";
  - TR otomobil: marka → model bağımlı seçim, yıl aralık denetimi, km binlik ayırıcıyla,
    fotoğraf, konum, elden teslim; ilan sayfasında `2019`, `84.500 km`.

### Faz 2 kabul kriterleri

- [x] Yönetim panelinden tanımlanan kategori ve alanlarla ilan formu kod değişmeden oluşuyor
      (`e2e/admin-catalog.spec.ts`).
- [x] Üç ilan tipi uçtan uca yayınlanıyor: araç (`listing-wizard.spec.ts`, TR otomobil), kıyafet
      (`listing-wizard.spec.ts`, TR), e-pin (`listing-page.spec.ts` BG, `admin-moderation.spec.ts`
      TR).
- [x] Otomatik moderasyon ve elle onay kuyruğu çalışıyor (`admin-moderation.spec.ts`).
- [x] Bölüm 6: TR ve BG için kategori çevirileri, market görünürlüğü, BG adres modeli,
      transliterasyonlu adresler.

### Açık kalan işler (Faz 2)

- **Yasaklı listenin hukuki incelemesi** (TR ve BG avukatı). Liste yönetimden değiştirilebilir.
- HEIC → JPEG dönüşümü mobilde Faz 9'da (web 2e-1'de tamam).
- `heic-to` (LGPL-3.0) için üçüncü taraf lisansları sayfası yayından önce eklenmeli.
- Mağaza sayfası Faz 8'de (kurumsal üyelik). Satıcının ilanları profilde (2e-2).
- Kayıtlı aramada "yeni ilan" bildirimi Faz 3/4'te (arama motoru ve bildirim altyapısı).
- Dil bazlı site haritaları Faz 3'te; ilan ve kategori adresleri hazır.
- Girişsiz DSA bildirimi ve şikâyet sonucunun bildirene iletilmesi Faz 7'de.
- `SOLD` geçişi şimdilik satıcının beyanı; Faz 5'te Güvenli Öde siparişinden de tetiklenecek.
- Oyun hesabı kategorisi (`digital.gameAccount`) kapalı geliyor. Oyun şirketlerinin kullanım
  koşulları hukukçuyla netleşince açılacak (CLAUDE.md Bölüm 4).

### Teknik borç (Faz 2)

- **Görünür ağaç önbelleği süreç içinde (60 sn).** Birden çok API örneğinde diğer örnekler
  gecikmeli yenilenir. Gerekirse Redis yayın/abone eklenecek.
- **Markete kopyalamada kaynak ve hedef ayrı veritabanları.** Kaynak okunduktan sonra değişirse
  hedef eski hâli alır. Yeniden kopyalamak düzeltir.
- **Seçenek listesi yönetimde en fazla 2000 kayıt döndürüyor** (sayfalama yok). Lisanslı araç
  verisi gelince sayfalama ve arama eklenecek.
- **Personelin rol ekranı yok;** roller komut satırından veriliyor (Faz 8).
- **BG yerleşim sayısı 5293, NSI'nin yayımladığı 5256.** Wikidata'da kaldırılmış bazı köyler
  etkin görünüyor. NSI'nin tam EKATTE dosyası alınınca yeniden karşılaştırılacak.
- **TR mahalle verisi yok** (lisanslı kaynak gerekir, ör. UAVT). Mahalle serbest metin.
- **Prisma göç farkı her yeni göçe `Category_path_idx` için DROP/CREATE ekliyor**
  (`text_pattern_ops` Prisma şemasında ifade edilemiyor). Zararsız; göç dosyası elle
  temizlenebilir.
- **Adres önbelleği süreç içinde ve süresiz.** Veri tohumla değişince API yeniden başlatılmalı.
- ~~**Yarım kalan yüklemeler** (adres alınmış, bildirilmemiş) `uploads/` önekinde kalıyor.
  Üretimde depoya 1 günlük yaşam döngüsü kuralı konulacak.~~ T2-1'de bakım işi temizler (ADR-0086).
- **İncelemedeki ve reddedilmiş ilanların fotoğrafları adresi bilenlere açık** (adresler tahmin
  edilemez ama gizli değil). Moderatör kurala aykırı fotoğrafı kaldırabiliyor (2d).
- **Kopya fotoğraf sorgusu bütün hazır fotoğrafları tarıyor** (Hamming uzaklığı dizinlenemez).
  Büyük hacimde özet parçalarına göre aday seçimi gerekir (Faz 3).
- **Moderasyon kural önbelleği süreç içinde (60 sn)**; çok örnekte değişiklik en geç 60 sn'de
  yayılır.
- **OCR yalnızca 800 px görseli okuyor**; çok küçük yazı kaçabilir. Rakamları yazıyla
  (sıfır beş üç iki…) yazılmış telefonlar yakalanmıyor.
- **Fotoğraflar web sunucusundan geçiyor** (BFF, ADR-0009). Trafik büyürse depoda CORS açılıp
  tarayıcıdan imzalı adrese doğrudan yüklemeye geçilebilir.
- **OpenFreeMap'in hizmet garantisi yok.** Üretimde kendi karo sunucusu veya ücretli sağlayıcı;
  değişiklik yalnızca `MAP_STYLE_URL`.
- **Turbopack MapLibre'nin kullanılmayan `dist` dosyalarını da çıkarıyor** (~5 MB statik dosya,
  indirilmiyor). MapLibre yükseltmesinde yeniden bakılmalı.
- **Kategori sayfası Postgres'ten listeleniyor** (yer filtresi alt birim kimliklerini `IN`
  listesiyle veriyor; TR'de il başına en fazla ~40 kimlik). Faz 3'te arama motoruna taşınacak.
- **Kart başına yer adı süreç içi adres önbelleğinden okunuyor**; sorgu yok ama kart sayısı
  kadar zincir yürüyüşü var. Sorun değil, Faz 3'te dizine yazılacak.
- **Fiyat özeti e-postası süreç içi gönderimle gidiyor** (MailService, Faz 4'te outbox).
  Bildirilen fiyat önce kaydedildiği için çökme anında o günkü e-posta kaybolabilir ama tekrar
  gitmez.
- **Panel form önizlemesi web sihirbazının bileşenini kullanmıyor** (ADR-0017). İki uygulama
  ayrı; kural değişirse (ör. yeni alan tipi) önizleme de güncellenmeli.
- ~~**`/v1/me` 429 veya 503 dönerse web ve panel kullanıcıyı giriş sayfasına gönderiyor**
  (`currentUser` her hatada `null`). Oturum geçerli olduğu hâlde çıkış yapılmış görünür. Hata
  sayfası ile oturumsuzluk ayrılmalı.~~ T3-2'de ayrıldı (ADR-0089).
- **Panelde bir alanın birimi veya açıklaması boşaltılamıyor** (API en az 1 karakter istiyor).
  Değiştirilebilir ama silinemez.
- **Benzer ilanlarda ve kategori sayfasında kullanıcının kendi ilanının kalbi görünüyor**
  (kart satıcı kimliği taşımıyor). Basınca API reddeder ve kalp geri döner.
- **Kural alıntısı katlanmış metinden geliyor** (küçük harf, aksansız, rakamlar harfe dönmüş,
  tekrar eden harf teke inmiş). Moderatör için asıl metinden alıntı daha okunur olur (ADR-0018).
- **Paneldeki katalog sayı alanları** (`numberField`) binlik ayırıcıyı tanımıyor; böyle bir
  giriş API'de alan hatası verir, yanlış değer kaydedilmez.
- ~~**İlanlarım'daki geçiş kuralları web'de tekrar yazıldı** (`lib/listing-actions.ts`: yenileme
  penceresi, hangi durumda hangi düğme).~~ T1-2'de ortak pakete taşındı; API ve web aynı
  `renewCheck`'i kullanır (ADR-0085).

## Faz 1 — Kullanıcı, kimlik ve güven sistemi — 07.12.2026

Proje sahibinin kararları (07.12.2026): market başına ayrı veritabanı (ADR-0005), kendi kimlik
modülümüz (ADR-0006), SMS sağlayıcısı hesap açılınca bağlanacak (şimdilik adaptör + geliştirme
taklidi), NVİ KPS ve BG KYC sözleşmeleri proje sahibinin şirketiyle yapılacak (şimdilik
taklit), Google/Apple girişi en sona, web yolları dile göre çevrilmiş (`/tr/kayit`,
`/bg/registratsiya`, `/en/register`). Telefon SMS ile girişten sonra doğrulanır (kayıtta
zorunlu değil); mesaj ve satın alma için KYC 1 şartı yeterli. Hesap silmede 30 gün bekleme
süresi; veri indirme bağlantısı e-postayla. Arayüz Argus'un kendi markasıyla: genel pazar açık
temada, dijital/e-pin bölümü koyu temada ve itemci düzenine yakın; tema her yerde değiştirilebilir.

| Adım | Kapsam                                                                                                | Durum |
| ---- | ----------------------------------------------------------------------------------------------------- | ----- |
| 1a   | Kayıt, e-posta doğrulama, giriş, JWT + dönen yenileme tokenı, oturumlar, şifre sıfırlama, kaba kuvvet | Tamam |
| 1b   | SMS OTP (+90 / +359), TOTP 2FA, şüpheli giriş e-postası                                               | Tamam |
| 1c   | KYC seviyeleri, NVİ KPS ve BG KYC adaptörleri, IBAN, kurumsal profil (VKN / EIK)                      | Tamam |
| 1d   | Profil, rozetler, güven puanı, KVKK/GDPR rızaları, veri dışa aktarma ve silme                         | Tamam |
| 1e   | Web ekranları (üç dil, çevrilmiş yollar), uçtan uca testler                                           | Tamam |

### 1a — yapılanlar

- **İki veritabanı:** `DATABASE_URL_TR` / `DATABASE_URL_BG`, `DatabaseRouter`, `/health/ready`
  her birini ayrı raporlar (`database_tr`, `database_bg`). `pnpm --filter @argus/api db:deploy`
  eksik veritabanını oluşturup migration'ları ikisine de uygular. Genel kimlikler `tr_<uuid>`.
- **Şema:** `User`, `Profile`, `Session`, `RefreshToken`, `OneTimeToken`, `LegalDocument`,
  `Consent`, `AuditLog` (UUIDv7).
- **Kişisel veri:** e-posta AES-256-GCM (market bağlı AAD), HMAC kör dizin; IP yalnızca özet.
  Anahtarlar market başına ayrı, ortam değişkeninden; aynı anahtarın tekrarı açılışta reddedilir.
- **Uç noktalar:** `POST /v1/auth/{register, verify-email, verify-email/resend, login, refresh,
logout, logout-all, password/forgot, password/reset}`, `GET /v1/auth/sessions`,
  `DELETE /v1/auth/sessions/:id`, `GET /v1/me`. Varsayılan olarak her uç korumalı (`@Public()`
  istisna).
- **Güvenlik:** argon2id; hesap varlığı sızmayan yanıtlar; yenileme tokenı yeniden kullanım
  tespiti; Redis'te anında oturum iptali; hesap (5) ve IP (30) başına giriş kilidi; kimlik
  uçlarına ayrı IP rate limit; denetim kaydı.
- **Rate limit Redis'te** (`RedisThrottlerStorage`, birden çok API örneğinde ortak).
- **Hata yanıtları isteğin dilinde:** `{ statusCode, code, message, fields? }`; doğrulama hatası
  değeri geri yansıtmaz.
- **E-postalar** üç dilde (`email` ad alanı), kullanıcının diliyle; bağlantılar çevrilmiş web
  yollarına (`@argus/config` → `LOCALIZED_PATHS`).
- Çeviri ad alanları: `auth`, `email` eklendi; `common.errors`.
- CI: `quality` işine Postgres + Redis servisleri ve `test:int`; `compose-smoke` işine Mailpit
  üzerinden kayıt → doğrulama → giriş → `/v1/me` kontrolü.
- ADR-0005, ADR-0006.

### 1a — doğrulama (07.12.2026)

- Birim: API 128 test, kapsam eşiği geçti. Turbo `lint typecheck test build i18n:check` 33/33.
- Entegrasyon (`test:int`, gerçek Postgres TR/BG + Redis): 12/12. Kayıt → doğrulama → giriş →
  profil; TR/BG veritabanı ayrımı ve marketler arası giriş; e-posta benzersizliği; yenileme
  tokenı yeniden kullanım tespiti; oturum kapatma; şifre sıfırlama; 5 hatalı denemede kilit
  (429 + Retry-After); kimlik uçlarında IP rate limit.
- `docker compose up --build`: tüm servisler `healthy`; `api-migrate` iki veritabanını oluşturup
  migration'ı uyguladı. Mailpit üzerinden BG kayıt → Bulgarca doğrulama e-postası → doğrulama →
  giriş → `/v1/me` çalıştı; kullanıcı yalnızca `argus_bg`'de.

### 1b — yapılanlar

- **Telefon doğrulama:** `POST /v1/me/phone` (kod gönder), `POST /v1/me/phone/verify`. Numara
  `libphonenumber-js` ile E.164'e çevrilir; yalnızca market yapılandırmasındaki ülkelerin
  (`phoneRegion`: TR, BG) cep numaraları. Doğrulanınca şifreli yazılır, KYC seviyesi en az 1.
  Numara tüm marketlerde benzersiz.
- **SMS:** `SmsProvider` adaptörü; `SMS_PROVIDER=dev` SMS'i Mailpit'e gönderir. Üç dilde SMS
  metni (`sms` ad alanı). Gerçek sağlayıcı hesap açılınca.
- **TOTP:** `POST /v1/me/2fa/totp/{setup, enable, disable}`, girişte `POST /v1/auth/login/mfa`;
  10 yedek kod (`RecoveryCode` tablosu, migration `faz1b_recovery_codes`).
- **Yeni cihaz e-postası** (`email.newSignIn`), `formatDateTime` (`@argus/i18n`).
- `GET /v1/me` artık `phone` ve `twoFactorEnabled` döner.
- E-posta, SMS ve denetim servisleri ortak altyapı modülüne taşındı.

### 1b — doğrulama (07.12.2026)

- Birim: API 161 test, kapsam satır %96 / dal %92.
- Entegrasyon: 20/20 (1a'nın 12'si + 1b'nin 8'i). SMS ile TR/BG numara doğrulama, Bulgarca SMS,
  yeniden gönderme beklemesi, başka hesaptaki numaranın reddi, 5 hatalı kod; TOTP açma, girişte
  ikinci adım, aynı kodun tekrar reddi, yedek kodun tek kullanımı, 5 hatalı denemede yeniden
  giriş, kapatma.

### 1c — yapılanlar

- **KYC seviyeleri** 0–3 (ADR-0007), `GET /v1/me/kyc` (seviye, kimlik durumu, eksik adımlar),
  `@RequireKycLevel(n)` + global `RequireKycGuard`.
- **Kimlik:** `POST /v1/me/kyc/identity` (seviye 1 gerekir). TR: T.C. kimlik no; BG: ЕГН (doğum
  tarihiyle tutarlılık). Sağlama toplamı, yaş sınırı (`minAge`), günlük deneme sınırı, tüm
  marketlerde tek hesap. `IdentityProvider` adaptörü market başına; `dev` taklidi soyadı
  "Reddet" olanı reddeder.
- **IBAN:** `GET/POST /v1/me/bank-accounts`, `DELETE /v1/me/bank-accounts/:id`. Ülke marketin
  IBAN ülkesi olmalı; sahip adı doğrulanmış adla veya onaylı şirket unvanıyla eşleşmeli
  (Kiril↔Latin dahil). Şifreli; listede `TR** **** 1326`. Silmede varsayılan hesap devredilir,
  seviye yeniden hesaplanır.
- **Kurumsal profil:** `GET/PUT /v1/me/business`, `POST /v1/me/business/documents/upload-url`,
  `POST /v1/me/business/submit`. TR: VKN veya şahıs şirketi için kendi T.C. kimlik no; BG: ЕИК.
  Belgeler imzalı adresle doğrudan S3'e. İnceleme `BUSINESS_REVIEW_MODE` (`manual` varsayılan,
  compose'da `auto`).
- **`@argus/i18n` metin araçları:** `transliterateBg` (resmî sistem), `foldForComparison`,
  `sameName`. `kyc` çeviri ad alanı üç dilde.
- **Yapılandırma:** market başına `nationalIdType`, `businessIdTypes`, `minAge`. Env:
  `IDENTITY_PROVIDER_TR/_BG`, `IBAN_VERIFIER`, `BUSINESS_REVIEW_MODE`,
  `KYC_MAX_IDENTITY_ATTEMPTS_PER_DAY`, `S3_PUBLIC_ENDPOINT`; `ALLOW_DEV_SMS` →
  `ALLOW_DEV_PROVIDERS` (tüm taklitleri kapsar).
- Migration `faz1c_kyc`: `IdentityVerification`, `BankAccount`, `BusinessProfile`, `User`
  kimlik alanları.
- CI duman testine KYC adımı: kimlik → IBAN → kurumsal bilgi → RustFS'e imzalı yükleme →
  gönderim → seviye 3.

### 1c — doğrulama (07.12.2026)

- Birim: API 211 test, kapsam satır %96 / dal %93. Turbo `lint typecheck test build
i18n:check` 33/33.
- Entegrasyon: 31/31 (1c'nin 11'i). Seviye 1 olmadan kimlik reddi; TR kimlik doğrulama,
  ikinci hesapta aynı kimliğin reddi; geçersiz no, reşit olmayan, sağlayıcı reddi, günlük sınır;
  BG ЕГН/doğum tarihi uyuşmazlığı (Bulgarca hata); IBAN ülke/sağlama/ad uyuşmazlığı, başka
  hesaptaki IBAN; Kiril ad + Latin IBAN sahibi; kurumsal akış ile seviye 3 ve kilit; şahıs
  şirketi T.C. no denetimi; vergi no benzersizliği; BG ЕИК.
- `docker compose up --build`: tüm servisler `healthy`; duman testi gerçek RustFS'e imzalı
  yüklemeyle seviye 3'e ulaştı; onaylı profilde yeni belge adresi 409.

### 1d — yapılanlar

- **Profil:** `PATCH /v1/me/profile` (görünen ad, biyografi, dil), profil fotoğrafı
  (`POST /v1/me/avatar/upload-url`, `PUT /v1/me/avatar`, `DELETE /v1/me/avatar`; JPEG/PNG/WebP,
  en fazla 5 MB, imzalı yükleme, eskisi silinir). Açık profil `GET /v1/users/:id` (kişisel veri
  yok; satış/puan/yanıt süresi alanları ilgili fazlara kadar `null`).
- **Rozetler** (telefon, kimlik, doğrulanmış satıcı, kurumsal mağaza, 2FA, yeni üye) ve **güven
  puanı** (0–100) kayıtlardan hesaplanır; ağırlıklar ve "yeni üye" süresi market
  yapılandırmasında. `/v1/me` artık `bio`, `avatarUrl`, `badges`, `trustScore`,
  `deletionScheduledFor` döner.
- **Rızalar:** kayıtta kullanım koşulları ve aydınlatma metni sürümüyle `Consent` tablosuna;
  isteğe bağlı `marketingOptIn`. `GET /v1/me/consents`, `PUT /v1/me/consents/marketing`
  (yalnızca ekleme). Yasal metin sürümleri `legalDocuments` (market yapılandırması).
- **Veri indirme:** `POST /v1/me/data-export` (günde bir), `GET /v1/me/data-requests`. BullMQ işi
  tüm verileri (şifreliler çözülmüş) JSON olarak S3'e yazar, 7 günlük indirme bağlantısını
  e-postayla gönderir; süresi dolan dosya taramada silinir.
- **Hesap silme:** `POST /v1/me/delete` (parola + 2FA açıksa kod), `POST /v1/me/delete/cancel`.
  Hesap hemen gizlenir (`PENDING_DELETION`), oturumlar kapanır, KYC gerektiren işlemler kapanır;
  30 gün sonra tarama anonimleştirir: kişisel veriler, oturumlar, IBAN, kurumsal profil, dosyalar
  silinir; e-posta/telefon/kimlik yeniden kullanılabilir. Rıza ve denetim kayıtları kalır.
- **Arka plan işleri:** ilk BullMQ kuyruğu (`privacy`), saatlik tarama (`upsertJobScheduler`),
  iş kimliği talepten (tekrar kuyruğa girmez). `JOBS_WORKER_ENABLED`,
  `PRIVACY_SWEEP_INTERVAL_MINUTES`.
- `profile` çeviri ad alanı ve dört yeni e-posta şablonu üç dilde. `StorageService` ortak altyapı
  modülüne taşındı (`put`, `delete`, `createDownload` eklendi).
- Migration `faz1d_profile_privacy`; ADR-0008.

### 1d — doğrulama (07.12.2026)

- Birim: API 253 test, kapsam satır %96 / dal %93. Turbo 33/33.
- Entegrasyon: 39/39 (1d'nin 8'i). Faz 1 kabul akışı (kayıt → SMS → giriş → profil düzenleme →
  açık profilde rozet ve puan), profil fotoğrafı, kayıttaki rıza kayıtları ve pazarlama izni,
  veri indirme işi ve dosyanın süre sonunda silinmesi, silme → oturumların kapanması → giriş →
  iptal, 30 gün sonra anonimleştirme ve e-postanın yeniden kullanımı, 2FA'lı hesapta kod şartı.
- `docker compose up --build`: duman testi profil düzenleme, gerçek BullMQ worker'ı ile veri
  indirme (e-postadaki bağlantıdan RustFS'ten indirildi), silme ve iptal adımlarıyla geçti.

### 1e — yapılanlar

- **Web BFF (ADR-0009):** tokenlar httpOnly çerezlerde, tarayıcı API'ye gitmez. Yenileme
  `proxy.ts`'te (sayfa gezinmesi) ve `server/api.ts`'te (Server Action'da 401 sonrası) tek
  noktada; aynı token için eşzamanlı yenilemeler paylaşılır. İstemci IP'si güvenilen vekil
  sayısına göre okunur (`TRUSTED_PROXY_HOPS`); API `TRUST_PROXY` ile yalnızca güvenilen
  vekillerin `X-Forwarded-For` başlığını kabul eder.
- **Tasarım sistemi (`@argus/ui`):** CSS değişkenli açık/koyu/sistem temaları (lacivert ana
  renk, yeşil güven rengi, turuncu vurgu, Inter + Kiril). Yeni bileşenler: `Input`, `Textarea`,
  `Select`, `Field`, `Alert`, `Badge`, `Avatar`, `LogoMark`. Tema çerezde (`argus_theme`).
- **Sayfalar (tr/bg/en, çevrilmiş yollar):** ana sayfa (Güvenli Öde anlatımı, kategoriler),
  kayıt, giriş + iki adımlı doğrulama adımı, e-posta doğrulama, şifremi unuttum, şifre sıfırlama,
  Hesabım (profil + fotoğraf, telefon, güvenlik: oturumlar / 2FA / şifre, doğrulama: kimlik /
  IBAN / kurumsal belge, gizlilik: rızalar / veri indirme / hesap silme), silme bekleme bandı ve
  iptal, açık profil. Başlıkta dil ve tema seçici, atlama bağlantısı.
- Form hataları alan bazında, isteğin dilinde (`web.validation`). Girişten sonra dönülecek
  adres yalnızca site içi. Tek kullanımlık tokenlar URL parçasından okunup adres çubuğundan
  silinir.
- Dosyalar sunucu tarafında yüklenir (Server Action → imzalı adres → RustFS). Compose'da depo
  `s3.localhost` adıyla hem tarayıcıdan hem konteynerden erişilir.
- Compose: web `API_INTERNAL_URL`, `COOKIE_SECURE=false`; API `TRUST_PROXY`,
  `AUTH_THROTTLE_LIMIT` (yerelde 100/dk). `web` çeviri ad alanı üç dilde. ADR-0009.
- Playwright uçtan uca testleri (`pnpm --filter @argus/web test:e2e`) compose yığınına karşı;
  CI'nin compose duman testi işine eklendi.

### 1e — doğrulama (07.12.2026)

- Birim: web 25 test (kapsam satır %98), ui 9, config 18; API 254. Entegrasyon 39/39.
- `lint`, `typecheck`, `i18n:check`, `test`, `build` yeşil (CI sırasıyla).
- Uçtan uca (Chromium, compose yığını), 6/6, art arda iki koşu:
  - **Faz 1 kabul akışı TR:** kayıt → e-postadaki bağlantı → giriş → SMS kodu (Mailpit) →
    profil düzenleme → profil fotoğrafı yükleme → açık profil (kişisel veri yok).
  - **Aynı akış BG'de Bulgarca:** +359 numara. Tema çerezde kalıyor; dil değişince aynı sayfanın
    Türkçe yoluna gidiliyor.
  - **Hesap silme:** silme → giriş sayfasında silme tarihi → giriş → bekleme bandından iptal.
  - **2FA:** 2FA açma (TOTP) → yedek kodlar → çıkış → girişte yedek kodla ikinci adım.
  - **Yönlendirme ve dil:** oturumsuz hesap sayfası girişe `next` ile yönlendiriyor; dil
    değiştirici çevrilmiş yola gidiyor.
- Kaba kuvvet koruması: kimlik uçlarındaki hız sınırı testlerde tetiklendi ("Çok fazla istek").
  Bu yüzden yerel sınır yapılandırılabilir yapıldı.

### Açık kalan işler (Faz 1)

- Google/Apple ile giriş (proje sahibinin kararıyla en sona).

### Teknik borç (Faz 1)

- **E-postalar süreç içinde arka planda gönderiliyor.** Çökmede kaybolabilir; Faz 4'te BullMQ +
  outbox.
- **Oturumun mutlak üst ömrü yok** (30 gün hareketsizlikte düşüyor). Gerekirse eklenecek.
- **Eşzamanlı yenileme paylaşımı tek web süreci içinde** (ADR-0009). Birden çok web örneğinde
  aynı anda yenileme oturumu kapatabilir; gerekirse yapışkan oturum veya Redis kilidi.
- **Yasal metin sayfaları yok** (kullanım koşulları, aydınlatma metni); kayıt formu metni
  sürümüyle kaydediyor ama bağlantı vermiyor. Faz 9'daki yasal sayfalarla gelecek.
- **E-posta doğrulama bağlantısını yeniden gönderme ekranı yok** (API ucu var:
  `POST /v1/auth/verify-email/resend`).
- **Avatar ve belgeler web sunucusundan geçiyor** (en fazla 11 MB). İlan fotoğrafları (Faz 2)
  için tarayıcıdan depoya doğrudan yükleme değerlendirilecek.
- **Sayfa bileşenleri birim testte ölçülmüyor;** Playwright ile test ediliyor. Görsel regresyon
  testi yok.
- **E-posta şablonları çeviri dosyasında;** Faz 2'de veritabanı `translations` tablosuna.
- **Gerçek SMS sağlayıcısı yok** (proje sahibinin hesabı açılınca). Üretime çıkmadan zorunlu;
  env doğrulaması üretimde `dev` sağlayıcıyı reddeder.
- **Yedek kodları yeniden üretme ucu yok.** Kullanıcı kodları biterse TOTP'yi kapatıp yeniden
  açmalı. Gerekirse eklenecek.
- **Yeni cihaz uyarısı yalnızca User-Agent + IP özetine bakıyor;** konum veya cihaz parmak izi
  yok.
- **Gerçek kimlik ve IBAN sağlayıcıları yok** (NVİ KPS, BG KYC, banka sahiplik doğrulaması).
  Sözleşmeler proje sahibinin şirketiyle; üretimde `dev` reddedilir.
- **Kurumsal başvuru inceleme ekranı yok** (Faz 8). Üretimde `manual` modda başvurular PENDING
  kalır.
- **Yüklenen belgelerde virüs taraması yok;** Faz 2'deki dosya işleme hattına eklenecek.
  ~~Yüklenip gönderilmeyen belgeler için S3 yaşam döngüsü kuralı yok.~~ T2-1'de bakım işi temizler (ADR-0086).
- **Tek S3 kovası** (TR/BG belgeleri önekle ayrılıyor). GDPR/KVKK veri yerelliği için market
  başına kova Faz 2'de değerlendirilecek.
- **Kurumsal adres düz alanlar;** Faz 2'deki market bazlı adres modeline taşınacak.
- ~~**IBAN benzersizliği uygulama düzeyinde;** eşzamanlı iki ekleme yarışında aynı IBAN iki hesaba
  yazılabilir (kısmi benzersiz dizin Prisma'da modellenemiyor). Gerekirse ham SQL dizini.~~ T3-1'de
  kısmi benzersiz dizin (ADR-0088).

## Faz 0 — 07.12.2026

### Kabul kriterleri

| Kriter                                                           | Durum            | Kanıt                                                                                                                          |
| ---------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `docker compose up` ile tüm servisler ayağa kalkıyor             | Sağlandı (yerel) | 8 servis `healthy`; `api-migrate` ve `s3-init` 0 koduyla bitti. `/health/ready`: database, redis, search, storage `up`         |
| CI yeşil                                                         | Sağlandı         | İlk push (`8dd8fc8`, 07.12.2026): `quality` ve `compose-smoke` işleri yeşil                                                    |
| Web ve API "merhaba dünya" yanıtı veriyor                        | Sağlandı         | API `GET /v1/hello` ve web `/tr`, `/bg`, `/en` sayfaları. TR → TRY / Türkçe, BG → EUR / Bulgarca, BG + Türkçe arayüz çalışıyor |
| (Bölüm 6) market + locale, i18n altyapısı, çeviri dosyası yapısı | Sağlandı         | `@argus/types`, `@argus/config`, `@argus/i18n`; `locales/{tr,bg,en}/{common,listing,payment,legal}.json`                       |
| (Bölüm 6) CI'da eksik çeviri kontrolü                            | Sağlandı         | `pnpm i18n:check` (anahtar, boş değer, ICU sözdizimi, argüman adı) + ESLint `i18next/no-literal-string`                        |

### Tamamlananlar

- Turborepo + pnpm monorepo: `apps/{api,web,admin,mobile}`, `packages/{types,config,i18n,ui,eslint-config}`.
- Docker Compose: PostgreSQL 18, Redis 8.8, Elasticsearch 9.5, RustFS (S3), Mailpit, API, web, admin; migration ve bucket oluşturma görevleri.
- ESLint 10, Prettier, Husky + lint-staged, commitlint (Conventional Commits).
- GitHub Actions: `quality` (format, lint, typecheck, i18n:check, test, build) ve `compose-smoke` (tüm servisler + uç nokta kontrolleri).
- `.env.example`; API ortamı zod ile doğrulanıyor, hata mesajında değer sızmıyor.
- API: pino yapılandırılmış log (istek kimliği, gizli başlıklar maskeli), Sentry (DSN yoksa kapalı, kişisel veri toplama kapalı), helmet, CORS, rate limit (`@nestjs/throttler`), `/health` ve `/health/ready`.
- Prisma 7 + `@prisma/adapter-pg`; ilk migration `Market`, `Locale`, `Currency` enum'larını oluşturuyor.
- `Money` tipi (tam sayı `amountMinor`, baz puanlı komisyon, para birimi karıştırma koruması).
- ADR 0001–0004 (`docs/adr/`), kök `README.md`, CLAUDE.md Bölüm 7.
- Testler: 108 test (api 44, i18n 25, types 14, config 14, web 7, ui 4). Kapsam: api %98, i18n %96, diğerleri %100 satır.

### Açık kalan işler

- ~~İlk commit, push ve `main` dalı koruması~~ — 07.12.2026'da yapıldı. `main` korumalı: PR zorunlu (onay sayısı 0), `quality` ve `compose-smoke` geçmeden ve dal güncel değilse birleştirme yok, doğrusal geçmiş, zorla push ve dal silme kapalı. Yönetici (repo sahibi) gerekirse korumayı aşabilir.
- Para ve tarih biçimi kararı (bkz. ADR-0002): CLDR çıktısı `₺1.234,56`, CLAUDE.md örneği `1.234,56 ₺`.

### Teknik borç

- **Mobil testler yok.** Faz 9'da `jest-expo` veya Maestro eklenecek. Şimdilik CI'da typecheck, lint ve Android bundle (`expo export`) çalışıyor.
- **Web sayfa testleri yok.** Yalnızca market çözümleme mantığı test ediliyor. Faz 3'te Playwright ile uçtan uca test.
- **Sentry kaynak haritası yüklemesi yok.** `withSentryConfig` ve tarayıcı tarafı Sentry, DSN alınınca eklenecek.
- ~~**Rate limit bellek içi.**~~ Faz 1a'da Redis deposuna taşındı.
- **Admin panelinde yetkilendirme yok.** Yalnızca `127.0.0.1`'e açık, `noindex`. Faz 8'de RBAC.
- ~~**Elasticsearch `analysis-icu` eklentisi yok.**~~ Faz 3a'da çözüldü (ADR-0019).
- **`lint-staged` yalnızca Prettier çalıştırıyor.** ESLint CI'da; commit anında ESLint istenirse eklenebilir.
- **TypeScript 6.0'da kalındı.** `typescript-eslint` 7.x desteğini verince yükseltilecek.
- **Market ayarları kod içi yapılandırma dosyasında.** Faz 8'de veritabanına ve admin paneline taşınacak.

### Notlar

- Bu makinede PATH'teki ilk Node 22.17 eski. Proje Node 26 istiyor (`/opt/homebrew/bin/node`).
- `~/.docker/cli-plugins` içinde eski Docker Desktop'tan kalan kırık bağlantılar var. Homebrew eklentileri `cliPluginsExtraDirs` ile bulunuyor, kırık bağlantılar zararsız.
- **Worker API süreciyle aynı süreçte.** Yük artınca `JOBS_WORKER_ENABLED=false` ile API ve ayrı
  worker süreçleri (aynı imaj) çalıştırılacak.
- **Yasal saklama süreleri hukukçuyla netleşmedi.** Rıza kayıtları ve denetim kayıtları süresiz
  kalıyor; 5651 / KVKK / GDPR saklama-imha süreleri belirlenince temizleme işi eklenecek. Faz 5'te
  finansal kayıtlar (vergi mevzuatı) anonimleştirmede ayrıca korunacak.
- **Profil fotoğrafı işlenmiyor** (boyutlandırma, WebP, EXIF silme) ve imzalı adresle 1 saat
  geçerli veriliyor; Faz 2'de görsel hattı + CDN.
- **RESTRICTED bir hesap silme talebini iptal ederse ACTIVE olur.** Kısıtlama Faz 7'de
  kullanılmaya başlayınca önceki durum saklanacak.
- **Silme bekleyen hesap** KYC gerektiren uçlar, profil düzenleme ve açık profilde engelli;
  telefon ve IBAN gibi diğer uçlar Faz 2+ uçlarıyla birlikte ortak bir guard'a taşınmalı.
- **Rıza metinlerinin kendisi yok** (yalnızca sürüm); metinler Faz 9'da, değişince yeniden onay
  akışı da o zaman.

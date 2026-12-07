# Faz planı

Genel kurallar ve Türkiye/Bulgaristan farkları için kök dizindeki `CLAUDE.md` dosyasına bak.

## Bölüm 2 — Faz 0 ile Faz 4 arası: temel platform

### Faz 0 — Proje iskeleti ve altyapı (tahmini 1 hafta)

**Görev:** Monorepo kur (Turborepo veya Nx): `apps/web`, `apps/mobile`, `apps/api`, `apps/admin`, `packages/ui`, `packages/types`, `packages/config`.

- Docker Compose ile yerel ortam: PostgreSQL, Redis, Meilisearch/Elasticsearch, MinIO (S3), Mailpit.
- ESLint, Prettier, Husky + lint-staged, Conventional Commits.
- GitHub Actions: lint, tip kontrolü, test, build; `main` dalına korumalı birleştirme.
- Ortam değişkenleri için `.env.example`, şema doğrulama (zod).
- Yapılandırılmış loglama (pino), Sentry, sağlık kontrolü uç noktası (`/health`).
- Mimari karar kayıtları için `docs/adr/` klasörü.

**Kabul kriterleri:** `docker compose up` ile tüm servisler ayağa kalkıyor; CI yeşil; web ve API "merhaba dünya" yanıtı veriyor.

### Faz 1 — Kullanıcı, kimlik ve güven sistemi (tahmini 2 hafta)

**Görev:** Kayıt, giriş ve kullanıcı profillerini kur.

- Kayıt: e-posta + şifre (argon2), telefon numarası SMS OTP doğrulaması zorunlu. Google/Apple ile giriş isteğe bağlı.
- JWT erişim tokenı (kısa ömürlü) + httpOnly yenileme tokenı, cihaz/oturum yönetimi, tüm oturumlardan çıkış.
- İki adımlı doğrulama (TOTP) ve şüpheli girişte e-posta uyarısı.
- Kullanıcı tipleri: **Bireysel**, **Kurumsal Mağaza** (vergi no, ticaret unvanı, fatura bilgisi), **Doğrulanmış Satıcı**.
- KYC seviyeleri: Seviye 0 (sadece göz atma), Seviye 1 (telefon doğrulandı: mesaj, satın alma), Seviye 2 (TC kimlik doğrulandı + IBAN: satış ve para çekme), Seviye 3 (kurumsal belge: mağaza açma, yüksek limit).
- IBAN, sadece kullanıcının kendi adına kayıtlı olabilir (ad-soyad eşleşmesi kontrolü).
- Profil: avatar, biyografi, üyelik tarihi, ortalama yanıt süresi, başarılı satış sayısı, puan (1–5) ve yorumlar, rozetler.
- Güven puanı hesaplama servisi (doğrulama seviyesi, işlem geçmişi, uyuşmazlık oranı, şikâyetler).
- KVKK: aydınlatma metni, açık rıza kayıtları (zaman damgalı), hesap silme ve veri indirme talepleri.

**Kabul kriterleri:** Kayıt → SMS doğrulama → giriş → profil düzenleme akışı uçtan uca test edildi; brute-force denemeleri rate limit ile engelleniyor.

### Faz 2 — Kategori ağacı ve ilan motoru (tahmini 3 hafta)

**Görev:** Sınırsız derinlikte kategori ağacı ve kategoriye göre dinamik ilan formu yap.

- Kategori modeli: `id, parentId, slug, ad, ikon, sıra, aktif, ilanTipi` (fiziksel ürün, gayrimenkul, araç, hizmet, iş ilanı, dijital ürün). Materialized path veya closure table ile hızlı ağaç sorgusu.
- **Dinamik özellik şeması:** her kategori için alan tanımları (`attributeDefinitions`: ad, tip \[metin, sayı, seçim, çoklu seçim, tarih, boolean\], zorunlu mu, filtrelenebilir mi, birim, seçenekler). Alt kategoriler üst kategorinin alanlarını miras alır. İlan değerleri JSONB'de saklanır ve şemaya göre doğrulanır.
- Örnek alanlar: Vasıta → marka, seri, model, yıl, km, yakıt, vites, kasa, renk, hasar kaydı, takas. Emlak → m², oda sayısı, bina yaşı, kat, ısıtma, aidat, tapu durumu. Moda → beden, marka, renk, kullanım durumu (etiketli / az kullanılmış / iyi). Dijital → oyun, sunucu, ürün tipi (e-pin, gold, hesap, item), teslimat tipi (anında otomatik / manuel), stok.
- İlan oluşturma sihirbazı: kategori seçimi (arama destekli) → özellikler → fotoğraflar (en fazla 20, sürükle-bırak sıralama, otomatik sıkıştırma, WebP, filigran) → fiyat, pazarlık, takas → konum (il/ilçe/mahalle, haritada yaklaşık konum) → teslimat seçenekleri (elden, kargo, dijital) → güvenli ödeme seçeneği → önizleme → yayınla.
- İlan durumları: taslak, onay bekliyor, yayında, pasif, satıldı, süresi doldu, reddedildi. Otomatik moderasyon (yasaklı kelime, yasaklı ürün listesi, görselde metin/telefon numarası tespiti) + manuel onay kuyruğu.
- İlan süresi (ör. 30 gün), yenileme, fiyat düşürme geçmişi ("fiyatı düştü" rozeti).
- Doping/öne çıkarma ürünleri: vitrin, acil, üst sıra, kalın başlık, renkli çerçeve (Faz 8'de ödemeye bağlanacak).
- İlan detay sayfası: SSR, schema.org `Product`/`Offer` yapısal verisi, Open Graph, galeri, satıcı kartı, benzer ilanlar, favori, paylaş, şikâyet et, "Güvenli Öde ile Satın Al" butonu.
- Favoriler, favori listeleri, kayıtlı aramalar ve fiyat düşüş bildirimi.

**Kabul kriterleri:** Admin panelden yeni bir kategori ve alanları tanımlanınca form kod değişmeden otomatik oluşuyor; üç farklı ilan tipi (araç, kıyafet, e-pin) uçtan uca yayınlanabiliyor.

### Faz 3 — Arama, filtreleme ve keşif (tahmini 2 hafta)

**Görev:** Sahibinden kalitesinde faceted arama yap.

- İlanlar arama motoruna olay tabanlı senkronize edilsin (outbox pattern).
- Türkçe analizör: büyük/küçük harf ve İ/ı sorunları, eş anlamlılar ("oto" = "otomobil"), yazım hatası toleransı, otomatik tamamlama.
- Kategoriye özel filtreler (aralık, çoklu seçim), fiyat aralığı, konum (il/ilçe ve "bana X km yakın" geo-arama), "sadece güvenli ödemeli", "sadece kurumsal", "fotoğraflı", "son 24 saat".
- Sıralama: önerilen, en yeni, en ucuz, en pahalı, en yakın, km/yıl (araç).
- Liste ve galeri görünümü, sonsuz kaydırma (mobil) / sayfalama (web, SEO için).
- SEO uyumlu URL'ler: `/vasita/otomobil/volkswagen/passat?yil_min=2018`, kategori ve filtre kombinasyonları için kanonik etiketler, otomatik site haritası.
- Ana sayfa: kişiselleştirilmiş vitrin, son bakılanlar, popüler kategoriler, yakınındaki ilanlar.

**Kabul kriterleri:** 1 milyon test ilanında filtreli arama p95 < 300 ms; "İstanbul Kadıköy 2+1 kiralık" gibi doğal sorgular doğru sonuç veriyor.

### Faz 4 — Mesajlaşma ve bildirimler (tahmini 2 hafta)

**Görev:** İlan bazlı, gerçek zamanlı ve güvenli mesajlaşma yap.

- Her sohbet bir ilana bağlı; metin, fotoğraf, teklif verme ("₺X teklif ediyorum" kartı, kabul/ret/karşı teklif), hazır cevaplar.
- Okundu bilgisi, yazıyor göstergesi, çevrimiçi durumu, engelleme ve şikâyet.
- **Dolandırıcılık önleme:** IBAN, telefon numarası, e-posta, WhatsApp/Telegram linki ve harici "ödeme linki" tespiti; tespit edilince mesajın üstünde uyarı bandı: "Ödemeyi yalnızca Argus Güvenli Öde ile yapın. Platform dışında yapılan ödemeler koruma kapsamında değildir." Tekrar eden ihlallerde hesap kısıtlama.
- Sadece platform alan adına ait linkler tıklanabilir; diğer linkler uyarıyla açılır.
- Bildirim merkezi: uygulama içi, push (FCM/APNs), e-posta, SMS; kullanıcı tercihleri kanal bazında ayarlanabilir.
- Teklif kabul edilince doğrudan güvenli ödeme sayfasına yönlendirme.

**Kabul kriterleri:** İki kullanıcı arasında gerçek zamanlı mesaj < 1 sn; IBAN içeren mesajda uyarı gösteriliyor; teklif kabulünden ödemeye geçiş çalışıyor.

## Bölüm 3 — Faz 5 ile Faz 9 arası: güvenli ödeme ve büyüme

### Faz 5 — Güvenli ödeme (escrow) ve sipariş yönetimi (tahmini 4 hafta, en kritik faz)

**Görev:** Alıcının parasını teslimat onaylanana kadar bloke tutan, satıcıya otomatik aktaran escrow sistemini kur.

**Yasal model:** Platform parayı kendi hesabında TUTMAZ. Ödeme, TCMB lisanslı bir ödeme/elektronik para kuruluşunun pazaryeri altyapısıyla alınır. Satıcılar "alt üye işyeri" olarak kaydedilir, para kuruluşta bloke bekler, platform sadece "onayla/aktar" ve "iade et" komutlarını API ile verir. Ödeme sağlayıcıyı bir adapter arayüzüyle soyutla (`PaymentProvider`: `createSubMerchant`, `charge`, `approveItem`, `refund`, `payout`, `webhook`), böylece sağlayıcı değiştirilebilsin.

**Sipariş durum makinesi:**

1. `ODEME_BEKLENIYOR` → alıcı ödeme sayfasında, 3D Secure ile kart ödemesi.
2. `ODENDI_BLOKEDE` → para sağlayıcıda bloke; ilan "rezerve" olur; satıcıya bildirim.
3. `KARGOLANDI` → satıcı X iş günü içinde (varsayılan 2 iş günü + 24 saat) kargo takip numarası girer veya entegre kargo etiketi oluşturur. Süre aşılırsa uyarı, ardından alıcıya iptal hakkı ve otomatik iade.
4. `TESLIM_EDILDI` → kargo API'si webhook'u veya dijital üründe anlık teslim.
5. `ALICI_ONAYI_BEKLENIYOR` → alıcı ürünü kontrol eder: "Onayla" veya "Sorun Bildir". Onay süresi kategoriye göre ayarlanabilir (fiziksel ürün: teslimden sonra 2–3 gün; dijital ürün: 24 saat; araç/emlak: ayrı akış).
6. `TAMAMLANDI` → alıcı onayı ya da süre dolunca otomatik onay (BullMQ zamanlanmış iş). Komisyon düşülür, kalan tutar satıcı bakiyesine/IBAN'ına aktarılır.
7. `IPTAL` / `IADE_SURECINDE` / `UYUSMAZLIK` / `IADE_EDILDI` → Faz 7'deki akış.

Her durum geçişi: yetki kontrolü, idempotency, ledger kaydı, denetim kaydı (kim, ne zaman, hangi IP) ve kullanıcı bildirimi üretir. Geçersiz geçişler reddedilir.

**Ledger (çift kayıtlı defter):** Hesaplar: `alici_odeme`, `escrow_havuz`, `satici_bakiye:{id}`, `platform_komisyon`, `kargo`, `iade`. Her işlem borç/alacak çiftiyle yazılır, toplam her zaman sıfır. Günlük mutabakat işi, ödeme sağlayıcının raporlarıyla ledger'ı karşılaştırır ve farkta alarm üretir.

**Ücretler ve komisyon:** kategori bazlı yüzde + sabit tutar; alıcı hizmet bedeli ve satıcı komisyonu ayrı ayrı ayarlanabilir. Satıcı ilan verirken "Elinize geçecek tutar" anlık önizlemesi görür; ödeme sayfasında gösterilen tutar ile tahsil edilen tutar birebir aynı olmalı (gizli ücret yok).

**Kargo entegrasyonu:** Yurtiçi, Aras, MNG, PTT, Sürat vb. için adapter; anlaşmalı kargo kodu/etiketi üretme, takip webhook'ları, kargo ücretinin alıcı veya satıcıdan alınması seçeneği.

**Elden teslim akışı (araç, büyük eşya):** alıcı ödemeyi bloke eder, buluşmada satıcının uygulamasında gösterilen tek kullanımlık QR/PIN'i okutarak teslimi onaylar; para o anda satıcıya geçer.

**Yüksek tutarlı işlemler (araç, emlak):** escrow yerine "kapora/ön ödeme güvencesi" ve noter/tapu randevusu sonrası serbest bırakma; işlem limitleri ve ek KYC.

**Satıcı cüzdanı:** bakiye (çekilebilir / blokede / beklemede), para çekme talebi, ödeme geçmişi, fatura ve dekontlar.

**Güvenlik:** kart verisi asla bizim sunucumuzdan geçmez (sağlayıcının hosted/iframe formu, PCI-DSS kapsamı dışında kalma), webhook imza doğrulaması, ödeme sayfası sadece platform alan adında.

**Kabul kriterleri:** Ödeme → bloke → kargo → teslim → onay → satıcıya aktarım akışı sandbox'ta uçtan uca çalışıyor; otomatik onay zamanlayıcısı doğru tetikleniyor; ledger her senaryoda dengede; aynı webhook iki kez gelince çift işlem olmuyor.

### Faz 6 — Dijital ürün, e-pin ve oyun ticareti (tahmini 2 hafta)

**Görev:** itemci tarzı dijital ticaret modülünü yap.

- Oyun kataloğu: oyun → sunucu → ürün tipi (e-pin, oyun parası, hesap, item/skin, boost/hizmet). Oyuna özel alanlar (sunucu, karakter adı, seviye, rank).
- **Otomatik teslimat (e-pin/kod):** satıcı kodları toplu yükler (CSV), kodlar AES-256 ile şifreli saklanır, ödeme onaylanınca kod alıcıya sadece bir kez ve sadece kendi hesabında gösterilir; gösterim zamanı loglanır. Stok kod sayısından otomatik hesaplanır.
- **Manuel teslimat (oyun parası, item):** satıcı belirli süre içinde (ör. 1 saat) teslim eder, teslim kanıtı (ekran görüntüsü/video, oyun içi işlem kaydı) yükler; alıcı 24 saat içinde onaylar veya sorun bildirir.
- **Hesap satışı:** hesap bilgileri platform içinde şifreli iletilir; alıcıya e-posta/şifre değiştirme kontrol listesi gösterilir; onay süresi daha uzun (ör. 72 saat) ve hesabın geri alınmasına karşı uyuşmazlık penceresi.
- Kurumsal e-pin bayileri için API ile stok entegrasyonu ve toplu fiyatlandırma.
- Oyun şirketlerinin kullanım koşullarını ihlal eden ürünler için kategori bazlı izin/yasak listesi.
- Satıcı mağaza sayfası: teslimat hızı ortalaması, başarılı teslim oranı, çevrimiçi durumu.

**Kabul kriterleri:** Bir e-pin satın alındığında kod 5 saniye içinde alıcıya gösteriliyor ve aynı kod ikinci kez satılamıyor; manuel teslimatta süre aşımı otomatik iadeyi tetikliyor.

### Faz 7 — İade, uyuşmazlık ve dolandırıcılık önleme (tahmini 2 hafta)

**Görev:** Alıcıyı ve satıcıyı eşit koruyan adil bir çözüm merkezi kur.

- Alıcı "Sorun Bildir" seçenekleri: ürün gelmedi, ilandan farklı, hasarlı/arızalı, sahte, eksik, dijital kod çalışmıyor. Zorunlu kanıt: fotoğraf/video (kutu açılış videosu önerilir).
- Satıcıya yanıt süresi (ör. 48 saat): kabul et (iade adresi ver) veya itiraz et (kendi kanıtını yükle: kargolama öncesi fotoğraf/video, seri numarası).
- İade kargosu: platform kodu ile; satıcı ürünü teslim alıp kontrol eder, aynı ürün olduğunu onaylar; anlaşmazlıkta platform hakemi.
- Hakem paneli: iki tarafın kanıtları, mesaj geçmişi, kargo kayıtları yan yana; karar seçenekleri: tam iade, kısmi iade, satıcı lehine kapatma; karar gerekçesi zorunlu ve iki tarafa iletilir.
- Kanıtsız iade onayı yapılmaz; iade nedeni ile ilan bilgisi tutarsızsa iade reddedilir.
- **Dolandırıcılık skorlama:** yeni hesap + yüksek tutar, aynı cihaz/IP'den çok hesap, VPN, ani fiyat düşürme, kopya ilan fotoğrafı (perceptual hash), hızlı ardışık işlemler. Yüksek skorda işlem ek onaya düşer.
- Kullanıcı ceza sistemi: uyarı → kısıtlama → askıya alma → kalıcı kapatma; her adımda gerekçe ve itiraz hakkı.
- Oltalama koruması: "Platform sizden asla platform dışı link ile ödeme istemez" bilgilendirmesi, sahte alan adı izleme.

**Kabul kriterleri:** Uyuşmazlık açma → kanıt → hakem kararı → otomatik para hareketi akışı test edildi; kararlar ledger'a doğru yansıyor.

### Faz 8 — Yönetim paneli, gelir modelleri ve raporlama (tahmini 2 hafta)

**Görev:** Operasyon ekibi için kapsamlı admin paneli yap.

- Rol tabanlı erişim (süper admin, moderatör, finans, destek, hakem); her işlem denetim kaydına yazılır.
- Kategori ve özellik şeması yönetimi, yasaklı kelime/ürün listeleri, ilan onay kuyruğu.
- Kullanıcı yönetimi, KYC belge onayı, ceza işlemleri.
- Finans: escrow'daki toplam tutar, günlük tahsilat/aktarım, komisyon geliri, iade oranı, mutabakat farkları, sağlayıcı raporu dışa aktarımı.
- Gelir modelleri: escrow komisyonu, doping/vitrin paketleri, kurumsal mağaza abonelikleri (galeri, emlak ofisi, e-pin bayisi), reklam alanları.
- Destek talepleri (ticket) ve canlı destek entegrasyonu.
- Analitik panosu: günlük aktif kullanıcı, yeni ilan, dönüşüm (ilan görüntüleme → mesaj → ödeme), kategori bazlı GMV.

**Kabul kriterleri:** Moderatör ilan onaylayıp reddedebiliyor; finans kullanıcısı dönemsel komisyon raporunu Excel olarak indirebiliyor.

### Faz 9 — Mobil uygulama, performans ve yayına alma (tahmini 3 hafta)

**Görev:** Mobil uygulamayı tamamla ve üretime çık.

- React Native (Expo) uygulaması: kamera ile hızlı ilan (letgo tarzı: fotoğraf çek → kategori önerisi → fiyat → yayınla), konuma göre keşif, push bildirim, derin bağlantılar, biyometrik giriş.
- Görselden kategori ve başlık önerisi (isteğe bağlı yapay zekâ özelliği).
- Performans: CDN, görsel lazy loading, veritabanı indeksleri, sorgu analizi, yük testi (k6) ile 1.000 eşzamanlı kullanıcı hedefi.
- Güvenlik denetimi: bağımlılık taraması, sızma testi, WAF, DDoS koruması.
- Yedekleme ve felaket kurtarma: günlük şifreli yedek, geri yükleme tatbikatı.
- Yasal sayfalar: kullanıcı sözleşmesi, mesafeli satış sözleşmesi şablonları, KVKK aydınlatma metni, çerez politikası, yasaklı ürünler listesi, güvenli alışveriş rehberi.
- App Store ve Google Play yayın süreci.

**Kabul kriterleri:** Uygulamalar mağazalarda test kanalında; yük testi hedefleri karşılandı; kritik güvenlik bulgusu yok.

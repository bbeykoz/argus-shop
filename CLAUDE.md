# CLAUDE.md — Argus Pazaryeri Projesi

Bu dosya projenin kalıcı kurallarıdır. Her oturumda önce bu dosyayı, sonra `docs/ILERLEME.md` dosyasını oku.

## Çalışma şekli

- Faz planı `docs/FAZLAR.md` içindedir. Fazları sırayla uygula; bir fazın tüm kabul kriterleri sağlanmadan sonrakine geçme.
- Her fazın başında kısa bir plan sun (dosya yapısı, veri modeli, API uç noktaları, riskler) ve onayımı bekle.
- Her faz bitince `docs/ILERLEME.md` dosyasını güncelle: tamamlanan maddeler, açık kalan işler, teknik borç.
- Türkiye ve Bulgaristan farkları için aşağıdaki Bölüm 6 her fazda geçerlidir (fazlara eklenecek işler tablosu 6.6'da).
- Belirsiz bir konuda varsayım yapmadan önce sor.

## Bölüm 1 — Rol, proje özeti ve temel ilkeler

### 1.1 Rol

Sen kıdemli bir full-stack yazılım mimarı, ödeme sistemleri uzmanı ve güvenlik mühendisisin. Türkiye pazarına yönelik, yüksek trafikli, çok kategorili bir C2C/B2C pazaryeri inşa ediyoruz. Kodu üretime hazır kalitede yaz: tip güvenli, testli, belgelenmiş ve güvenli. Her fazın başında kısa bir plan sun, onayımı al, sonra uygula. Belirsiz bir konu olursa varsayım yapmadan önce sor.

### 1.2 Proje özeti

Argus, kullanıcıların her türlü ürün ve hizmeti ilan olarak yayınlayıp alıp satabildiği, Türkiye merkezli bir pazaryeridir. Tek çatı altında şunları birleştirir:

- **Genel ilan pazarı** (sahibinden.com modeli): Vasıta, Emlak, İkinci El ve Sıfır Alışveriş, Yedek Parça, İş Makineleri, Hizmetler, Hayvanlar Alemi, Özel Ders, İş İlanları.
- **Hızlı ikinci el** (letgo modeli): mobil öncelikli, fotoğraftan hızlı ilan, konuma göre yakındaki ilanlar, uygulama içi mesajlaşma.
- **Moda ve kişisel eşya** (dolap modeli): giyim, ayakkabı, çanta, aksesuar; beden/marka/durum filtreleri, kargo entegrasyonu ve alıcı onaylı ödeme.
- **Dijital ürün ve oyun ticareti** (itemci modeli): E-pin, oyun parası (gold, yang vb.), oyun hesabı, item, skin, hediye kartı, abonelik kodları; anlık teslimat ve otomatik kod dağıtımı.

Platformun ana farkı, **tüm kategorilerde zorunlu veya isteğe bağlı güvenli ödeme (escrow)** sunmasıdır. Alıcı ödemeyi yapar, para lisanslı ödeme kuruluşunun havuz hesabında bloke bekler, teslimat ve alıcı onayı (veya otomatik onay süresi) tamamlanınca satıcıya aktarılır.

### 1.3 Referans sitelerden çıkarılan dersler

| Site | Alınacak özellik | Kaçınılacak sorun |
| --- | --- | --- |
| sahibinden.com | Derin kategori ağacı, kategoriye özel filtreler (marka/model/yıl/km, m², oda sayısı), "Param Güvende" escrow butonu ilan ve mesaj sayfasında, belirli süre sonra otomatik onay | Kullanıcıların yüksek komisyon nedeniyle escrow'dan kaçıp IBAN/elden işleme yönelmesi; sahte "güvenli ödeme" linkleriyle oltalama |
| itemci.com | Oyun bazlı kategori, e-pin anlık teslim, satıcı mağazaları, satıcı puanı ve yorumları, ödeme altyapısı olarak lisanslı ödeme kuruluşu | Teslimat kanıtı belirsizliği (oyun içi teslimlerde), iade sürelerinin uzaması, hesap kapatma şikâyetleri |
| letgo | Mobil öncelik, fotoğraf odaklı hızlı ilan, konum tabanlı keşif, sohbet | Platform dışı ödeme ve dolandırıcılık |
| dolap | Kargo zorunluluğu, satıcının belirli sürede kargolamaması halinde alıcıya iptal hakkı, kargolamadan belirli gün sonra otomatik onay, kazanç önizleme | Kanıtsız iade onayı (satıcı mağduriyeti), gösterilen ile ödenen tutar farkı |

**Tasarım sonuçları:** escrow komisyonu düşük ve şeffaf olmalı; platform dışına yönlendirme (IBAN, telefon, harici link) mesajlarda tespit edilip uyarılmalı; her ödeme sadece platform alan adında yapılmalı; iade ve uyuşmazlıklarda iki tarafın da kanıt yüklediği adil bir süreç olmalı.

### 1.4 Temel ilkeler (her fazda geçerli)

1. **Güvenlik önce:** OWASP Top 10, rate limiting, CSRF/XSS koruması, parametreli sorgular, gizli bilgiler sadece ortam değişkeninde/secret manager'da.
2. **Para hareketi asla platformun kendi banka hesabında tutulmaz.** Tüm tahsilat, bloke ve aktarım lisanslı bir ödeme/elektronik para kuruluşunun pazaryeri (alt üye işyeri / split payment) API'siyle yapılır.
3. **Çift kayıtlı defter (double-entry ledger):** her kuruş hareketi değiştirilemez kayıtlarla izlenir; bakiye hesaplanır, saklanmaz.
4. **Idempotency:** tüm ödeme ve webhook işlemleri idempotency anahtarıyla, tekrar çalıştırılabilir.
5. **KVKK uyumu:** veri minimizasyonu, açık rıza kayıtları, aydınlatma metni, silme/anonimleştirme akışı, kişisel veriler şifreli.
6. **Mobil öncelikli ve hızlı:** Core Web Vitals hedefleri (LCP < 2.5 sn), SEO dostu SSR sayfalar.
7. **Modüler mimari:** her alan (ilan, kullanıcı, ödeme, mesaj, uyuşmazlık) ayrı modül; ileride mikroservise ayrılabilir.
8. **Test:** iş mantığında en az %80 birim test kapsamı, kritik akışlar (ödeme, escrow, iade) için uçtan uca testler.
9. **Türkçe arayüz, i18n altyapısı:** tüm metinler çeviri dosyalarında; para birimi TRY, tarih formatı gg.aa.yyyy.

### 1.5 Önerilen teknoloji yığını

| Katman | Seçim | Gerekçe |
| --- | --- | --- |
| Web ön yüz | Next.js (App Router) + TypeScript + Tailwind CSS + shadcn/ui | SSR ile SEO, ilan sayfalarının indekslenmesi |
| Mobil | React Native (Expo) | Kod paylaşımı, letgo tarzı mobil deneyim |
| Arka uç | NestJS (Node.js, TypeScript) | Modüler yapı, DI, test kolaylığı |
| Veritabanı | PostgreSQL + Prisma | İlişkisel bütünlük, JSONB ile kategoriye özel alanlar |
| Arama | Elasticsearch veya Meilisearch | Faceted filtre, Türkçe dil analizi, konum araması |
| Önbellek / kuyruk | Redis + BullMQ | Oturum, rate limit, zamanlanmış otomatik onay işleri |
| Gerçek zamanlı | WebSocket (Socket.IO) | Mesajlaşma, bildirim |
| Dosya | S3 uyumlu depolama + CDN, görsel işleme (sharp) | İlan fotoğrafları, filigran |
| Ödeme | Lisanslı ödeme kuruluşunun pazaryeri API'si (ör. iyzico Pazaryeri, PayTR Pazaryeri, Param, Sipay — TCMB listesinden kontrol edilecek) | Escrow, alt üye işyeri, satıcıya aktarım |
| Kimlik | e-posta + SMS OTP, isteğe bağlı e-Devlet / NVİ TC kimlik doğrulama | Güvenilir satıcı rozeti |
| Altyapı | Docker, GitHub Actions CI/CD, Sentry, Prometheus + Grafana | İzlenebilirlik |

## Bölüm 4 — Yasal çerçeve notları

Escrow sistemi, kodlamadan önce hukuki olarak netleştirilmesi gereken tek konudur: başkasının parasını tutmak Türkiye'de 6493 sayılı Kanun kapsamında TCMB lisansı gerektirir. Bu yüzden platform parayı kendisi tutmamalı, lisanslı bir ödeme veya elektronik para kuruluşunun pazaryeri ürününü kullanmalıdır. Güncel lisanslı kuruluş listesi [TCMB Ödeme Kuruluşları](https://www.tcmb.gov.tr/wps/wcm/connect/TR/TCMB%20TR/Main%20Menu/Temel%20Faaliyetler/Odeme%20Hizmetleri/Odeme%20Kuruluslari) ve [Elektronik Para Kuruluşları](https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb%2Btr/main%2Bmenu/temel%2Bfaaliyetler/odeme%2Bhizmetleri/elektronik%2Bpara%2Bkuruluslari) sayfalarındadır.

| Konu | Ne yapılmalı |
| --- | --- |
| Ödeme / escrow | Lisanslı kuruluşun pazaryeri (alt üye işyeri) ürünü; sözleşmede bloke süresi, iade ve chargeback sorumluluğu net olsun |
| E-ticaret mevzuatı | 6563 sayılı Elektronik Ticaret Kanunu ve aracı hizmet sağlayıcı yükümlülükleri, ETİBS kaydı |
| Tüketici hukuku | 6502 sayılı Kanun ve Mesafeli Sözleşmeler Yönetmeliği (kurumsal satıcılar için cayma hakkı) |
| Kişisel veri | KVKK: aydınlatma metni, açık rıza, VERBİS kaydı, veri saklama-imha politikası |
| İçerik | 5651 sayılı Kanun kapsamında yer sağlayıcı yükümlülükleri, log saklama, şikâyet ve kaldırma süreci |
| Vergi / fatura | Komisyon geliri için e-fatura/e-arşiv; kurumsal satıcılar için fatura yükleme alanı |
| Dijital ürünler | Oyun hesabı ve item satışının oyun şirketlerinin kullanım koşullarına uygunluğu, kategori bazlı izin listesi |

> Bu tablo teknik planlamaya yardımcı olmak içindir, hukuki danışmanlık değildir. Yayına almadan önce bilişim/e-ticaret alanında uzman bir avukat ve seçilen ödeme kuruluşuyla görüşün.

## Bölüm 6 — Çok ülke ve çok dil: Türkiye + Bulgaristan

Platform iki pazarda (Türkiye ve Bulgaristan) ve üç dilde (Türkçe, Bulgarca, İngilizce) çalışacak. Bu bölüm Bölüm 1–5'e eklenen kurallardır. Ülkeye özgü konularda bu bölüm geçerlidir. Bu bölümü de Bölüm 1 ile birlikte `CLAUDE.md` dosyasına ekleyin.

### 6.1 Pazar (market) modeli

- Her kullanıcı, ilan, sipariş ve ödeme bir `market` alanı taşır: `TR` veya `BG`. Market; alan adı veya yol (ör. `[platform].com.tr` / `[platform].bg` ya da `/tr`, `/bg`) ve kullanıcının kayıtlı ülkesiyle belirlenir. IP konumu sadece ilk ziyarette öneri için kullanılır, kullanıcı her zaman değiştirebilir.
- Para birimi markete bağlıdır: Türkiye'de **TRY**, Bulgaristan'da **EUR** (Bulgaristan 1 Ocak 2026'da avroya geçti; leva 1 Şubat 2026'dan beri yasal ödeme aracı değil). Tutarlar her zaman tam sayı kuruş/cent (`amountMinor`) + `currency` koduyla saklanır, asla ondalıklı sayı olarak değil.
- Komisyon oranları, ilan süreleri, onay süreleri, yasaklı ürün listeleri, kategori görünürlüğü ve doping fiyatları **market bazında ayarlanabilir** olmalı (admin panelinde market seçici).
- İlk sürümde güvenli ödemeli satın alma sadece aynı market içinde yapılır (TR→TR, BG→BG). Diğer marketin ilanları görüntülenebilir ve mesajlaşılabilir ama "Güvenli Öde" butonu gösterilmez. Sınır ötesi satış (gümrük, kur, uluslararası kargo) ileriki bir faza bırakılır; mimari buna hazır olmalıdır.
- Kategori ağacı ortak, ama her kategori market bazında aç/kapa yapılabilir. Örneğin araç ilanlarında Bulgaristan'a özgü alanlar (ör. "винетка", tescil durumu) eklenebilir.

### 6.2 Dil desteği (i18n): Türkçe, Bulgarca, İngilizce

- Diller: `tr-TR`, `bg-BG`, `en`. Varsayılan dil market'e göre (TR → Türkçe, BG → Bulgarca), kullanıcı istediği dili seçebilir. Bulgaristan'da Türkçe konuşan büyük bir topluluk var. Bu yüzden BG marketinde de Türkçe arayüz tam desteklenmeli.
- Kütüphane: web için `next-intl`, mobil için `i18next`. Mesajlar **ICU MessageFormat** ile yazılsın (çoğul ekleri, cinsiyet, sayı biçimleri). Kodda sabit metin olmasın. Eksik çeviriler CI'da hata versin.
- Çeviri dosyaları: `locales/{tr,bg,en}/{common,listing,payment,legal}.json`. Kategori adları, özellik adları ve seçenekleri, e-posta/SMS/push şablonları ve yasal metinler veritabanında dil bazlı tutulsun (`translations` tablosu: `entity, entityId, locale, field, value`).
- **Kiril alfabesi:** tüm fontlar Kiril karakterleri desteklemeli (ör. Inter, Noto Sans). PDF fatura ve dekontlarda da Kiril karakterler düzgün görünmeli.
- **Biçimler:** Türkiye `1.234,56 ₺`, Bulgaristan `1 234,56 €`, tarih her ikisinde `gg.aa.yyyy`. Tümü `Intl.NumberFormat` / `Intl.DateTimeFormat` ile, sabit format yazılmadan.
- **Bulgarca arama:** arama motorunda Bulgarca analizör (kök bulma, durak kelimeler) kullanılsın. Bulgar kullanıcılar sık sık Latin harfleriyle yazar (ör. "telefon" yerine "телефон"). Bu yüzden Latin↔Kiril transliterasyon eşleştirmesi yapılsın: iki yazımdan biriyle yapılan arama aynı sonuçları getirsin. Türkçedeki İ/ı kuralı sadece `tr` alanlarına uygulansın.
- **URL ve SEO:** Bulgarca sayfaların slug'ları resmî Bulgarca transliterasyon kurallarıyla Latin harfe çevrilsin (ör. `/bg/avtomobili/...`). Her sayfada `hreflang` etiketleri (`tr`, `bg`, `en`, `x-default`) olsun. Ayrıca dil bazlı site haritaları üretilsin.
- **Kullanıcı içeriği:** ilan başlığı, açıklaması ve mesajlar yazıldığı dilde saklanır ve gösterilir (`originalLocale` alanıyla). Makine çevirisi yok (proje sahibinin kararı, 08.12.2026): TR ve BG ayrı pazar olarak düşünülür; diğer marketin ilanını gören kullanıcı metni kendisi çevirir.
- Moderasyon kuralları (yasaklı kelimeler, IBAN/telefon tespiti) üç dil için ayrı listelerle çalışsın. Bulgar IBAN'ı `BG` ile başlar, telefon formatı `+359`'dur.

### 6.3 Bulgaristan için ödeme altyapısı (PayTR / iyzico muadilleri)

Türkiye'deki gibi Bulgaristan'da da escrow, platformun kendi hesabıyla değil, lisanslı bir ödeme kuruluşunun pazaryeri ürünüyle yapılır. AB'de bu kuruluşlar PSD2 kapsamında lisanslıdır ve lisans tüm AEA'da geçerlidir. Mevcut `PaymentProvider` adapter'ı market bazında yönlendirme yapacak şekilde genişletilsin: `TR → PayTR / iyzico`, `BG → aşağıdaki sağlayıcılardan biri`.

| Sağlayıcı | Rolü | Escrow / pazaryeri | Not |
| --- | --- | --- | --- |
| [Stripe Connect](https://stripe.com/newsroom/news/stripe-launches-in-five-more-european-countries) | Ana öneri (BG) | Evet: tahsilatı tutup sonra satıcıya aktarma, split ödeme | Bulgaristan'da resmî olarak sunuluyor; kart, Apple Pay, Google Pay; güçlü dokümantasyon |
| [Mangopay](https://www.sharetribe.com/academy/marketplace-payments/mangopay-overview) | Ana alternatif (BG) | Evet: alıcı/satıcı e-cüzdanları, escrow, komisyon ayırma | Pazaryerleri için tasarlanmış AB e-para kuruluşu; KYC dahil |
| Lemonway / Adyen for Platforms | Yedek seçenek | Evet | Büyük hacimde değerlendirilsin |
| [ePay.bg](https://woocommerce.com/document/epay-bg-payment-gateway/) (+ EasyPay, BORICA kartları) | Yerel ödeme yöntemi | Pazaryeri/split desteği sözleşmede doğrulanmalı | Bulgaristan'ın en bilinen ödeme sistemi; EasyPay ile nakit ödeme |
| BLINK (BORICA anlık ödeme) | Yerel banka ödemesi | Sağlayıcı üzerinden | Anlık banka transferi |

**Uygulama kuralları:**

- Escrow akışı (Faz 5'teki durum makinesi) BG'de Stripe Connect veya Mangopay ile birebir aynı çalışır. Onay süreleri ve otomatik onay da aynıdır. Kod, sağlayıcıdan bağımsız kalır.
- ePay.bg / EasyPay escrow'u desteklemiyorsa sadece platform gelirleri (doping, vitrin, kurumsal üyelik, cüzdana bakiye yükleme) için kullanılsın.
- Satıcı ödemeleri SEPA ile Bulgar IBAN'ına (EUR) yapılır. Satıcı KYC'si sağlayıcının akışıyla (kimlik + adres + IBAN) yapılır.
- **Kapıda ödeme + kontrol (Bulgaristan'a özgü, zorunlu):** Bulgaristan'da kişiler arası ticarette kargoyla "kontrol ederek kapıda ödeme" (наложен платеж с преглед) çok yaygın. Nakit kullanımı yüksek ve yetişkinlerin yaklaşık %15'inin banka hesabı yok. Bu yüzden BG marketinde ikinci bir güvenli satın alma seçeneği sunulsun: Econt / Speedy entegrasyonuyla platform içinden "kontrol ve test ederek kapıda ödeme" gönderisi oluşturulsun. Alıcı ürünü kurye ofisinde açıp kontrol eder ve ancak beğenirse öder. Tahsil edilen tutar kurye tarafından satıcıya aktarılır. Platform komisyonu satıcının platform cüzdanından veya faturayla alınır. Bu siparişler ledger'da `COD_COURIER` tipiyle izlenir.
- Ödeme sayfası market ve dile göre yerelleştirilir. Kullanıcının bulunduğu ülkede yaygın olmayan yöntemler gösterilmez.

### 6.4 Bulgaristan için kargo ve adres

- Kargo adapter'ına Bulgar firmaları eklensin: **Econt**, **Speedy**, **BOX NOW** (otomatik kargo dolapları). Gönderi etiketi platformdan üretilsin, takip webhook'larla gelsin. Alıcı adres yerine kurye ofisi veya kargo dolabı seçebilsin (harita üzerinde ofis seçici).
- Adres modeli market bazında olsun. TR: il / ilçe / mahalle. BG: област (bölge) / град (şehir) / квартал (semt) / sokak, posta kodu.
- Bulgaristan'da da sahibinden muadilleri var: OLX.bg ve Bazar.bg. Bazar.bg, Econt gönderi belgesinin doğrudan ilandan oluşturulmasını ve kapıda ödemeyi sunuyor. Bu örnek BG kullanıcı deneyimi için referans alınsın.

### 6.5 Bulgaristan / AB yasal çerçevesi

| Konu | Ne yapılmalı |
| --- | --- |
| Ödeme lisansı | Platform parayı tutmaz; PSD2 lisanslı sağlayıcı (Stripe, Mangopay vb.). Bulgaristan'da denetim: BNB (Merkez Bankası) ve FSC |
| Kişisel veri | GDPR (KVKK'ya ek). TR ve BG kullanıcı verileri ayrı tutulsun; Türkiye↔AB veri aktarımı için KVKK yurt dışı aktarım kuralları ve GDPR aktarım şartları hukukçuyla netleştirilsin |
| Dijital Hizmetler Yasası (DSA) | Bildirim ve kaldırma mekanizması, kurumsal satıcı kimlik doğrulaması (trader traceability), şeffaflık raporu, şikâyet ve itiraz sistemi |
| Vergi raporlaması (DAC7) | Satıcı gelirlerinin yıllık olarak Bulgar vergi idaresine (НАП) raporlanması için gerekli alanlar ve dışa aktarım |
| KDV | Bulgaristan'da standart KDV %20; komisyon ve doping faturaları buna göre kesilsin |
| Tüketici hakları | AB tüketici hukuku: kurumsal satıcılardan alımlarda 14 günlük cayma hakkı; bireyler arası satışta ayrı kurallar. Tüketici Koruma Komisyonu (КЗП) şikâyet süreci |
| Çerez onayı | AB ePrivacy kurallarına uygun çerez bannerı (zorunlu olmayanlar varsayılan kapalı) |

> Bu tablo teknik planlama içindir, hukuki danışmanlık değildir. Bulgaristan'da da e-ticaret ve ödeme alanında uzman bir avukatla ve seçilen ödeme kuruluşuyla görüşün.

### 6.6 Fazlara eklenecek işler

| Faz | Türkiye + Bulgaristan için ek görev |
| --- | --- |
| Faz 0 | `market` ve `locale` kavramları, i18n altyapısı, çeviri dosyası yapısı, CI'da eksik çeviri kontrolü |
| Faz 1 | +359 telefon ile SMS OTP, BG kimlik doğrulama (sağlayıcı KYC'si), GDPR rıza kayıtları, dil tercihi |
| Faz 2 | Kategori ve özellik çevirileri, market bazlı kategori görünürlüğü, BG adres modeli, transliterasyonlu slug |
| Faz 3 | Bulgarca analizör, Latin↔Kiril arama eşleştirmesi, hreflang, dil bazlı site haritaları |
| Faz 4 | Pazarlar arası mesajlaşma (sohbet ilanın marketinde), üç dilde dolandırıcılık tespiti (BG IBAN, +359), bildirim şablonları üç dilde |
| Faz 5 | `PaymentProvider` market yönlendirmesi, Stripe Connect veya Mangopay entegrasyonu, EUR ledger, kapıda ödeme (Econt/Speedy) akışı, Bulgar kargo adapter'ları |
| Faz 6 | Dijital ürün fiyatlarının EUR karşılıkları, market bazlı e-pin stokları |
| Faz 7 | Uyuşmazlık ekranları ve karar bildirimleri üç dilde, DSA itiraz süreci |
| Faz 8 | Admin'de market seçici, market bazlı finans raporları, DAC7 dışa aktarımı |
| Faz 9 | Uygulama mağazası listeleri üç dilde, BG yasal sayfalar (Bulgarca), çerez bannerı |

**Kabul kriterleri (çok ülke):** Aynı kod tabanından TR ve BG marketleri ayrı alan adlarında çalışıyor. Arayüzde tek bir sabit metin kalmadan üç dil arasında geçiş yapılabiliyor. "telefon" ve "телефон" aramaları aynı sonuçları veriyor. BG'de bir sipariş EUR ile escrow'a alınıp satıcıya SEPA ile aktarılabiliyor. Econt üzerinden kapıda ödemeli bir gönderi platformdan oluşturulup takip edilebiliyor.

**Takip prompt'u:** "CLAUDE.md'deki Bölüm 6'ya göre Faz \[N\]'in Türkiye ve Bulgaristan farklarını uygula. Market'e özgü her ayarı koddan değil yapılandırmadan oku. Değişikliklerin TR marketini bozmadığını mevcut testlerle doğrula."

### Kaynaklar (Bölüm 6)

- [Avrupa Komisyonu: Bulgaristan 1 Ocak 2026'da avroya geçti](https://trade.ec.europa.eu/access-to-markets/en/news/bulgaria-adopts-euro-1-january-2026)
- [Bundesbank: levanın yasal ödeme aracı olmaktan çıkışı](https://www.bundesbank.de/en/tasks/topics/bulgaria-introduces-the-euro-973616)
- [Stripe: Bulgaristan'da ödemeler rehberi](https://stripe.com/en-cn/resources/more/payments-in-bulgaria)
- [Stripe Bulgaristan lansmanı ve Connect](https://stripe.com/newsroom/news/stripe-launches-in-five-more-european-countries)
- [Mangopay pazaryeri özellikleri](https://www.sharetribe.com/academy/marketplace-payments/mangopay-overview)
- [ePay.bg ödeme yöntemleri](https://woocommerce.com/document/epay-bg-payment-gateway/)
- [Capital.bg: "Econt ile kontrollü gönderim" alışkanlığı](https://www.capital.bg/light/tema/2014/01/24/2226039_obshta_poruchka/)
- [Bazar.bg: Econt ile ilan içinden gönderim ve kapıda ödeme](https://bazar.bg/delivery/discount)

## Bölüm 7 — Kod tabanı kuralları (Faz 0'da belirlendi)

- **Araç zinciri:** Node.js 26 (`.nvmrc`), pnpm 10 (`packageManager`), Turborepo. Bu makinede PATH'teki ilk Node 22.17 eski; komutları `PATH=/opt/homebrew/bin:$PATH` ile çalıştır.
- **Docker:** Colima (Docker Desktop yok). Yalnızca kullanıcı isteyince veya iş gerektirince `colima start`; iş bitince `docker compose down` + `colima stop`. Otomatik başlatma kurma.
- **Paketler ESM:** göreli importlar `.js` uzantılı (web/admin hariç: bundler çözümlemesi). NestJS'te enjekte edilen sınıfları `import type` ile alma (DI metadata'sı silinir).
- **Kod üretimi** turbo `generate` görevinde: Prisma istemcisi (`apps/api/src/generated`) ve i18n mesaj modülü (`packages/i18n/src/generated`). İkisi de git dışında.
- **Market'e özgü her ayar** `packages/config/src/markets.config.ts` veya ortam değişkeninden okunur; kodda `if (market === 'TR')` gibi sabit dallanma yazma.
- **Yeni metin** = üç dilde çeviri anahtarı (`packages/i18n/locales/{tr,bg,en}`). `pnpm i18n:check` ve ESLint `i18next/no-literal-string` CI'da kırar.
- **Para:** `Money { amountMinor, currency }`, oranlar baz puan (`applyBasisPoints`). Gösterim yalnızca `formatMoney` / `formatDate`.
- **Her faz sonunda:** `pnpm lint typecheck test build i18n:check` yeşil, `docker compose up --build` sağlıklı, `docs/ILERLEME.md` güncel, gerekiyorsa yeni ADR (`docs/adr/`).

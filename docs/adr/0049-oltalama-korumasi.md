# ADR-0049: Oltalama koruması ve sahte alan adı izleme

- **Durum:** Kabul edildi
- **Tarih:** 11.12.2026
- **Faz:** 7f

## Bağlam

Faz 7 planı oltalamaya karşı iki şey istiyor:

- "Platform sizden asla platform dışı link ile ödeme istemez" bilgilendirmesi.
- Sahte alan adı izleme.

Referans sitelerde (CLAUDE.md 1.3) en sık dolandırıcılık, sahte "güvenli ödeme" bağlantısıdır.

Daha önce yapılanlar:

- Mesaj taraması ödeme görünümlü ve marka taklidi bağlantıları uyarıyla işaretliyor (ADR-0025). İleti engellenmiyor.
- Dış bağlantılar bir ara sayfadan açılıyor.
- E-posta alt notunda aynı uyarı var.

Proje sahibinin kararları (11.12.2026):

- Sahte alan adlarının dört kaynağı var:
  - taklit adayı üretimi ve DNS sorgusu
  - sertifika şeffaflık (CT) kayıtları
  - kullanıcı bildirimi
  - personel girişi
- Doğrulanmış sahte alan adını içeren mesaj gönderilmez ve ihlal sayılır.
- Kuyruğu `RISK` rolü inceler.
- Uyarı bantları her zaman görünür ve kısadır; kapatılamaz. Bantlar ilan, sohbet, ödeme ve sipariş sayfalarında yer alır ve resmî alan adları sayfasına bağlanır.

## Karar

### Veri

Göç `20261231090000_faz7f_phishing`:

- `PhishingDomain`: şüpheli alan adının kaydı. Alanları:
  - kayıtlı alan adı (tekil; IDN alan adları punycode saklanır)
  - kaynaklar
  - durum: `NEW`, `CONFIRMED`, `DISMISSED`
  - benzediği resmî alan adı
  - son DNS adresleri ve MX kaydı
  - bildirim sayısı
  - ilk ve son görülme zamanı
  - karar ve gerekçesi
  - kaldırma takibi: `NONE`, `REQUESTED`, `DONE`, not ve tarih
- `PhishingReport`: bildirilen adres (500 karaktere kesilir), not ve IP özeti (HMAC). Görevli girişinde IP özeti boştur.
- `MessagingStrike.messageId` boş olabilir: engellenen ileti yazılmadığı için kimliği yoktur.
- Resmî alan adları ortam değişkeni `OFFICIAL_DOMAINS` içindedir; biçimi `MARKET_HOSTS` ile aynıdır (`host=MARKET`). Ortama bağlı oldukları için market ayarında tutulmazlar.
- Market ayarı `phishing`:
  - tarama aralığı (24 saat)
  - resmî alan adı başına en fazla 600 aday
  - markayla birleşen anahtar sözcükler: TR `odeme`, `guvenli`, `giris`; BG `plashtane`, `vhod`…
  - denenecek uzantılar
  - IP başına günlük bildirim sınırı (10)

### Alan adı karşılaştırması

- Karşılaştırma kayıtlı alan adı düzeyinde yapılır. `odeme.argus-pay.com` kaydı `argus-pay.com` olarak tutulur.
- `com.tr` gibi iki etiketli uzantılar tanınır.
- Ücretsiz barındırma alan adları (`netlify.app`, `github.io`, `web.app`…) uzantı sayılır. Böylece tek bir sahte site bütün hizmeti engellemez.
- Taklit adayları şu sırayla üretilir:
  1. uzantı değişimi
  2. anahtar sözcüklü birleşimler (`argus-odeme.com`)
  3. yazım hataları: harf düşürme, tekrar, yer değiştirme, benzer harf (`arqus`, `argu5`), tire
  4. Kiril harfli IDN taklitleri (`аrgus`)
- Benzerlik için iskelet karşılaştırması kullanılır: karıştırılan harfler tek biçime indirilir.
- Bir alan adı şu durumlarda taklit sayılır:
  - alt alan adında resmî alan adı geçiyor (`argus.com.tr.guvenli.xyz`)
  - marka adına bir harf uzaklıkta
  - marka adı anahtar sözcükle birlikte geçiyor
  - marka adı taklit harflerle yazılmış
- Yalnızca marka adını içeren alan adı (`argusmedia.com`) taklit sayılmaz.

### Kaynaklar

- **Tarama:** zamanlanmış BullMQ işi, market başına çalışır.
  1. Marketin resmî alan adlarından aday üretilir. Adaylar DNS'te sorgulanır (en çok 8 sorgu aynı anda). A, AAAA, MX veya NS kaydı olan aday kayıtlıdır.
  2. CT kayıtlarında marka adı aranır. Son iki tarama aralığındaki sertifikalardan taklit ölçütüne uyanlar alınır.
  - Kayıtlar kuyruğa `NEW` olarak düşer.
  - Kararı verilmiş kaydın yalnızca görülme bilgisi güncellenir. Reddedilen alan adı kuyruğa geri dönmez.
  - Tek bir adayın veya sağlayıcının hatası taramayı durdurmaz.
- **Adaptörler:**
  - `DomainResolver` (`DOMAIN_RESOLVER`): `dns` sistem çözümleyicisini kullanır.
  - `CertLogProvider` (`CERT_LOG_PROVIDER`): `crtsh`, crt.sh'ye anahtarsız sorgu gönderir. Sorguda yalnızca marka adı gider.
  - Geliştirme taklitleri ağa çıkmaz; yalnızca `DEV_PHISHING_DOMAINS` listesini bilir.
  - Üretimde taklit kullanılamaz.
- **Kullanıcı bildirimi:** `POST /v1/safety/phishing-reports`.
  - Giriş gerekmez. Kimlik doğrulama hız sınırına ek olarak IP başına günlük sınır vardır.
  - Resmî alan adı bildirilemez.
  - Benzemeyen alan adı da kuyruğa girer; benzerlik alanı boş kalır.
- **Görevli girişi:** `POST /v1/admin/:market/phishing-domains` (`RISK`). Dış ihbar istenirse aynı anda doğrulanır.

### İnceleme (`RISK`)

- `GET /v1/admin/:market/phishing-domains?status=`: kuyruk; en son görülen önce gelir.
- `GET :id`: ayrıntı. Kaynakları, DNS bilgisini ve son 20 bildirimi gösterir. Bildirenin IP özeti gösterilmez.
- `POST :id/decide`: `CONFIRMED` veya `DISMISSED`. Karar değiştirilebilir; her seferinde gerekçe zorunludur.
- `POST :id/takedown`: kayıt firmasına veya barındırıcıya yapılan başvurunun takibi. Yalnızca doğrulanmış kayıtta kullanılabilir.
- Her işlem denetim kaydına yazılır.
- Yönetim panelinde "Sahte alan adları" menüsü var: sekmeli kuyruk, ekleme formu, ayrıntı, karar ve kaldırma formları.

### Engel

- `PhishingBlocklist` iki marketin doğrulanmış kayıtlarını birleştirir, çünkü sohbet marketler arasıdır.
  - Liste örnek başına 60 saniye önbellekte tutulur.
  - Kararı veren örnek önbelleği hemen boşaltır.
- Mesaj taraması iki adımdır:
  - İletişim taraması bağlantıları bulur; "nokta com" gibi gizlenmiş yazımları da tanır.
  - Metindeki her sözcük ayrıca alan adı olarak denenir. İletişim taraması yalnızca bilinen uzantıları tanır; liste ise her uzantıyı içerebilir.
- Doğrulanmış sahte alan adı içeren metin iletisi gönderilmez:
  - Yanıt 422 `messaging.errors.phishingLink` olur.
  - Olay `phishingDomain` türünde ihlal sayılır ve otomatik kısıtlama eşiğine girer.
  - Denetim kaydı `messaging.phishing_blocked` yazılır.
- Yeni sohbetin ilk iletisinde sohbet açılmaz. İhlal, ilan kimliğiyle sayılır: alıcı ve ilan, sohbeti belirler.
- Fotoğraftaki metin (OCR) de denetlenir. Sahte alan adı bulunursa fotoğraf saklanmaz.
- `GET /v1/safety/link-check` bağlantıyı denetler. Sonuç `platform`, `phishing`, `unknown` veya `invalid` olur.
  - Web'in dış bağlantı sayfası `phishing` sonucunda devam bağlantısı göstermez.
  - Denetim yanıt vermezse sayfa eskisi gibi uyarıyla açılır.

### Bilgilendirme

- Uyarı bandı (`PhishingNotice`) şu sayfalarda yer alır:
  - ilan sayfası (sahibi değilse)
  - sohbet
  - teklif ödeme sayfası
  - Güvenli Öde satın alma sayfası
  - sipariş sayfası
- Bant kapatılamaz.
- Ödeme sayfasındaki eski uyarı satırı bu bantla değişti.
- Yeni "Güvenli alışveriş" sayfası şu yollarda açılır:
  - `/tr/guvenli-alisveris`
  - `/bg/bezopasno-pazaruvane`
  - `/en/safe-shopping`
- Sayfa resmî alan adlarını (`GET /v1/safety/official-domains`), korunma kurallarını ve giriş gerektirmeyen bildirim formunu içerir.
- Site alt bilgisi bu sayfaya bağlanır.

## Sonuçlar

- Doğrulanmış sahte bağlantı platform içinde dolaşamaz. Doğrulanmamış bağlantı eskisi gibi yalnızca uyarı alır, böylece yanlış pozitif iletiyi engellemez.
- Uzantı listesi kamu sonek listesinin (PSL) tamamı değildir. Listede olmayan iki etiketli uzantıda kayıtlı alan adı bir etiket geniş çıkar. Örneğin `x.co.jp` için kayıt `co.jp` olur. Görevli bu durumu ayrıntı sayfasında görür. Gerekirse PSL kütüphanesine geçilmeli.
- CT araması marka adını içeren her sertifikayı döndürür. Taklit ölçütü gürültüyü azaltır ama görevli kuyruğunda yanlış pozitif olabilir. Ret kalıcıdır.
- Tarama yalnızca kayıtlı alan adını bulur; sitenin içeriğine bakmaz. Görevli siteyi elle inceler.
- Kaldırma başvurusu elle yapılır ve yalnızca takip edilir. Kayıt firmalarına otomatik başvuru yoktur.
- Gerçek ortamda `DOMAIN_RESOLVER=dns` ve `CERT_LOG_PROVIDER=crtsh` açılmalıdır. crt.sh hız sınırlı ve zaman zaman yavaştır; hacim artarsa ücretli bir CT veya marka koruma hizmeti değerlendirilmeli.
- Bildirim formu girişsiz olduğu için kötüye kullanılabilir. Sınırlar IP başınadır; kuyruk yalnızca inceleme ister ve otomatik engel koymaz.

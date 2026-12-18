# ADR-0066: Yasal metinler, sürüm yayımı ve yeniden onay

- **Durum:** Kabul edildi
- **Tarih:** 18.12.2026
- **Faz:** 9a

## Bağlam

Faz 1 (ADR-0008) rıza kaydını getirdi. Kullanıcı kayıtta sözleşmeyi ve aydınlatma metnini onaylıyor; onay `LegalDocument` satırına bağlanıyordu. Ama metnin kendisi yoktu: satır yalnızca tür, sürüm tarihi (yapılandırmadan) ve dil taşıyordu. Sitede kullanıcı sözleşmesi, aydınlatma metni, çerez politikası, mesafeli satış sözleşmesi ve yasaklı ürünler listesi sayfaları da yoktu. FAZLAR Faz 9 bu sayfaları, CLAUDE.md 6.6 da Bulgarca yasal sayfaları istiyor. CLAUDE.md 6.2'ye göre yasal metinler veritabanında, dil bazında tutulur.

Proje sahibinin kararları (18.12.2026):

- **Saklama:** veritabanında market, dil ve sürüm bazında. `ADMIN` panelden yeni sürüm yayımlar.
- **Taslak metinler:** Claude yazar. Her metinde "avukat onayı bekleyen şablon" notu bulunur.
- **Diller:** TR marketinde Türkçe ve İngilizce; BG marketinde Bulgarca, Türkçe ve İngilizce. Eksik dilde marketin varsayılan dilindeki metin bir notla gösterilir.
- **Yeniden onay:** sözleşmenin yeniden onay isteyen yeni sürümünde oturumdaki kullanıcıya kapatılamayan bir bant ve "Kabul ediyorum" düğmesi gösterilir. Kabul edene kadar ilan yayımlama ve güvenli ödemeli sipariş kapalıdır.
- **Bölümleme:** 9a-1 API, veri ve metinler; 9a-2 web sayfaları, yönetim paneli ekranı ve E2E.

## Karar

### Veri modeli

- `LegalDocumentType` üç tür daha alır: `COOKIE_POLICY`, `DISTANCE_SALES`, `PROHIBITED_ITEMS`. Liste ve adres parçaları (`terms`, `privacy`, `cookies`…) `@argus/types` içindedir; web, panel ve mobil aynı listeyi kullanır.
- `LegalDocument` şu alanları alır:
  - `title`;
  - `body` (Markdown);
  - `changeSummary`;
  - `requiresReconsent`;
  - `publishedById`.

  Alanlar boş olabilir: eski satırlar yalnızca rıza kaydı içindir.

- Bir sürüm, türün dillerdeki satırlarıdır. Hepsi aynı işlemde ve aynı yayım anıyla yazılır.
- Sürüm adı marketin yerel günüdür (`2026-12-18`). Aynı gün ikinci yayım `-2`, `-3` ekini alır.
- Yayımlanan satır değişmez. Düzeltme yeni sürümdür. Eski sürümler `?version=` ile okunabilir kalır.

### Güncel sürüm

- Güncel sürüm, metni olan en son yayımdır.
- Yapılandırmadaki `legalDocuments` tarihleri yalnızca tohum sürümüdür. Metin yüklenirken ve hiç metin yokken rıza kaydında kullanılır.
- Rıza, kullanıcının dilindeki güncel metne bağlanır. O dilde metin yoksa varsayılan dildeki metne bağlanır.

### Taslak metinler ve tohum

- Taslaklar depodadır: `apps/api/prisma/data/legal/<market>/<adres>.<dil>.md`. İlk satır başlıktır.
- `{{legalName}}`, `{{address}}`, `{{email}}` ve `{{taxId}}` yer tutucuları marketin fatura kesen şirket bilgisinden doldurulur. Bu bilgi henüz yer tutucudur.
- `seed-legal` komutu (`seed` içinde de çalışır) metni olan türe dokunmaz. Yayımlanmış metin, yani paneldeki değişiklik, korunur.
- Faz 1'den beri rıza için açılmış metinsiz satırlar da doldurulur. Böylece eski onaylar da metne bağlanmış olur.

### API

- Herkese açık:
  - `GET /v1/legal`: dizin;
  - `GET /v1/legal/:adres?version=`: metin ve sürüm geçmişi.

  Market ve dil istekten gelir. Yanıtta `fallback` alanı, metnin istenen dilde olmadığını söyler.

- Yönetim (`ADMIN`):
  - `GET /v1/admin/:market/legal`;
  - `GET /v1/admin/:market/legal/:adres`;
  - `POST /v1/admin/:market/legal`.

  Varsayılan dildeki metin zorunludur. Her dil en fazla bir kez verilir. Yeniden onay yalnızca sözleşmede (`TERMS`) seçilebilir. Denetim kaydı: `legal.published`.

- Yeniden onay:
  - `GET /v1/me` yanıtında `pendingConsents` alanı yer alır.
  - `POST /v1/me/legal/accept` kabulü kaydeder: rıza ve denetim kaydı.
  - Bekleyen kullanıcı, türün yeniden onay isteyen son sürümünden önceki bir metni kabul etmiş ya da hiç kabul etmemiş kullanıcıdır.
- `@RequireCurrentTerms()` (`CurrentTermsGuard`) ilan yayını, yenileme ve etkinleştirme ile sipariş oluşturmada bekleyen onay varsa `403 legal.errors.reconsentRequired` döner.

### Web ve yönetim paneli (9a-2)

- Metin `@argus/ui` içindeki küçük bir Markdown işleyiciyle çizilir. Bağımlılık eklenmedi. Ham HTML işlenmez, her şey React metni olarak kaçırılır. Bağlantı yalnızca site içi yol veya `https` olabilir. Panel önizlemesi aynı işleyiciyi kullanır; görevli yayımlamadan önce sitedeki görünümü görür.
- Sayfa yolu dile göre çevrilir (`/yasal`, `/pravna-informatsiya`, `/legal`). Metnin adres parçası dilden bağımsızdır (`terms`). Eski sürüm sayfası arama motoruna kapalıdır. Site haritasına `pages.xml` eklendi.
- Yeniden onay bandı, oturumdaki kullanıcının `/v1/me` yanıtındaki `pendingConsents` alanından çizilir ve kapatılamaz. Kabul bir server action'dır.
- Panel formu güncel metinle dolu açılır, alanları denetimlidir: hata sonrası yazılan metin kaybolmaz. Varsayılan dil zorunludur. Diğer diller işaretlenirse gönderilir; işaretsiz dilde site varsayılan dili gösterir.
- Yeniden onaylı yayım, o ana kadar kayıt olan herkesi bekletir. Bu yüzden bu E2E testi ayrı bir Playwright projesindedir ve diğer tüm testlerden sonra koşar.

## Sonuçlar

- Metinler hukuki tavsiye değildir. Şirket unvanı ve adresi tescille güncellenince taslaklar avukatla birlikte yeniden yayımlanmalıdır.
- Yeniden onay engeli yalnızca yazma uçlarındadır. Kullanıcı gezinebilir, mesajlaşabilir ve mevcut siparişlerini sürdürebilir.
- Mesafeli satış sözleşmesi şablon olarak yayımlanır. Siparişe özel doldurulmuş sözleşme (taraflar, ürün, fiyat) ve e-postayla gönderimi ileriki bir adıma kaldı.
- Pazarlama izni metni değişince yeniden onay istenmez. İzin zaten ayrı ve geri alınabilir.

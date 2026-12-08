# ADR-0018: İnceleme, şikâyet ve kural ekranları; sayı alanlarının dile göre okunması

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 2f-2

## Bağlam

Otomatik moderasyon (ADR-0014) ve şikâyet akışı (ADR-0016) API'de hazırdı. Moderatörün bunları
kullanacağı ekranlar yoktu: işaretli ilanlar `PENDING_REVIEW` durumunda bekliyor, şikâyetler
yalnızca veritabanında görünüyordu.

Proje sahibi şunu onayladı (08.12.2026): moderasyon kuralları ekranı Faz 8'e bırakılmaz, şimdi
yapılır.

Araç ilanının uçtan uca testi iki hata buldu:

- Türkçe arayüzde `84.500` yazılan kilometre 84,5 olarak kaydediliyordu. Sihirbaz sayıyı
  `Number(text.replace(',', '.'))` ile okuyordu ve noktayı ondalık sayıyordu.
- İlan sayfasında yıl `2.019` görünüyordu. `tr-TR` biçimi dört basamaklı sayıyı da gruplar.

## Karar

### Ekranlar ve roller

Ekranlar ADR-0017'deki oturum, kapı (`staffAccess`) ve menü yapısını kullanır. Asıl yetki
denetimi API'deki `StaffGuard`'dadır.

| Bölüm      | Adres                        | Rol       |
| ---------- | ---------------------------- | --------- |
| İnceleme   | `/<dil>/<market>/moderation` | MODERATOR |
| Şikâyetler | `/<dil>/<market>/reports`    | MODERATOR |
| Kurallar   | `/<dil>/<market>/rules`      | ADMIN     |

ADMIN her rolü kapsar.

**İnceleme kuyruğu.**

- Süzgeç: tümü, işaretli, işaretsiz. İşaretli ilanlar önce gelir (API sırası).
- Sayfalama imleçlidir.
- Her satırda kapak, kategori, fiyat, durum, son değişiklik ve işaret rozetleri görünür.

**İlan ayrıntısı.** Sayfada şunlar bulunur:

- fotoğraflar ve tek tek kaldırma;
- açıklama ve alanlar;
- işaretler: kaynak, kod, alan ve alıntı; aynı fotoğraflı ilanın bağlantısı;
- şikâyetler ve kapatma düğmeleri;
- karar: onay ve hazır nedenli ret;
- durum geçmişi: işlemi yapan satıcı, personel veya sistem olarak gösterilir;
- yayındaki ilan için sitedeki sayfanın bağlantısı.

Karar kuralları API'den gelir:

- Onay yalnızca `PENDING_REVIEW` durumunda gösterilir.
- Ret `PENDING_REVIEW` ve `ACTIVE` durumlarında gösterilir. Yayındaki ilan şikâyet sonrası
  reddedilebilir.
- "Diğer" nedeninde satıcıya not zorunludur.

**Şikâyet kuyruğu.**

- En çok açık şikâyeti olan ilan önce gelir.
- Sayfalama sayfa numarasıyladır (API böyle döner).
- Her satırda neden dağılımı görünür. Satır ilan ayrıntısına götürür.
- Ayrıntıda iki kapatma seçeneği vardır:
  - "İlan uygun": ilan yayında kalır, şikâyetler `DISMISSED` olur.
  - "İşlem yapıldı": örneğin fotoğraf kaldırıldıysa kullanılır, şikâyetler `ACTIONED` olur.
- İlanı reddetmek şikâyetleri zaten kapatır.

**Kurallar.**

- Metin denemesi: kurallar kaydedilmeyen bir metinde denenir. Eşleşen kurallar ve bulunan
  iletişim bilgisi türleri gösterilir.
- Yeni kural formu ve arama/süzgeç (kelime, neden, işlem, durum) vardır.
- Her satır açılınca düzenleme ve silme gelir.
- Liste neden ve kelimeye göre sıralı, imleçle sayfalıdır. Bu yüzden belirli bir kural aramayla
  bulunur.

**Biçim.** Tarih ve tutarlar yalnızca `formatDateTime` ve `formatMoney` ile, marketin saat
dilimiyle gösterilir (`server/format.ts`).

**Çeviri.** Bayrak kodlarının bir kısmı yasaklı içerik nedenidir. Bunlar ortak
`moderation.reasons` çevirisinden gelir. Diğer kodlar (`CONTACT_LINK`, `DUPLICATE`, `REPORTS`)
panelin `admin.moderation.flagCodes` anahtarlarındadır. Şikâyet kaynağı için
`moderation.flagSources.REPORT` eklendi.

### Sayı alanları

`@argus/i18n` paketine iki işlev eklendi:

- `parseNumberInput(text, locale)`:
  - arayüz dilinin ondalık ayırıcısını esas alır;
  - binlik ayırıcıları üçlü gruplarla denetler;
  - diğer ayırıcı tek kez geçer ve ardından üçten farklı sayıda basamak gelirse ondalık sayar
    (Türkçede `84.5`);
  - anlaşılmayan girişte `null` döner, sayı tahmin edilmez.
- `formatNumberInput(value, locale)`: forma gruplamasız ve dilin ondalık ayırıcısıyla yazar.
  Böylece kaydedilen değer düzenlemede aynı sayı olarak geri okunur.

Bu kurallar fiyat alanındaki `parseAmountInput` kurallarıyla aynıdır. Sihirbaz artık bu
işlevleri arayüz diliyle kullanır. Okunamayan metin API'ye olduğu gibi gider ve API alan
hatası döner.

`formatNumber` binlik ayırıcıyı beş basamaktan itibaren kullanır (`useGrouping: 'min2'`).
Sonuçlar: `2019`, `84.500 km`. Bulgarca biçim zaten böyleydi.

## Sonuçlar

- Faz 2'nin moderasyon kabul kriteri uçtan uca testle doğrulanır
  (`e2e/admin-moderation.spec.ts`). Akış:
  1. Panelde "incelemeye al" kuralı tanımlanır.
  2. Kelimeyi içeren ilan kuyruğa düşer.
  3. Moderatör işareti görür ve onaylar.
  4. Alıcının şikâyeti şikâyet kuyruğunda görünür ve kapatılır.
- Araç ilanı (marka → model bağımlı seçim, yıl, km, fotoğraf, konum, elden teslim) uçtan uca
  testle yayımlanır (`e2e/listing-wizard.spec.ts`).
- Teknik borç: kural alıntısı katlanmış metinden gelir. Küçük harf, aksansız gösterilir;
  rakamlar harfe döner, tekrar eden harfler teke iner. Moderatör için asıl metinden alıntı daha
  okunur olur. API'de katlanmış konumdan asıl metne eşleme gerekir.
- Teknik borç: paneldeki katalog sayı alanları (`numberField`) hâlâ yalnızca virgülü ondalık
  sayar. Binlik ayırıcılı giriş API'de alan hatası verir, yanlış değer kaydedilmez.
- Faz 8'de eklenecekler: toplu karar, moderatöre atama ve denetim kaydı ekranı.

# ADR-0002: Market ve locale modeli

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 0

## Bağlam

Platform iki markette (TR, BG) ve üç dilde (tr, bg, en) çalışacak. Market para birimini, saat
dilimini, komisyon ve süre ayarlarını belirler; dil yalnızca arayüzü. Bir BG kullanıcısı Türkçe
arayüz kullanabilir ama ödediği para birimi yine EUR'dur (CLAUDE.md Bölüm 6).

## Karar

**Market ve dil birbirinden bağımsız iki eksen.**

- `Market = 'TR' | 'BG'`, `Currency = 'TRY' | 'EUR'` (`@argus/types`).
- `Locale = 'tr' | 'bg' | 'en'`: URL öneki ve çeviri klasör adı. BCP 47 etiketleri
  (`tr-TR`, `bg-BG`, `en`) `LOCALE_TAGS` ile eşlenir ve `<html lang>`, kullanıcı tercihi için
  kullanılır. Biçimlendirmede İngilizce için gün önce gelen `en-GB` seçildi.
- **Market ayarları yapılandırmada**, kodda değil: `packages/config/src/markets.config.ts`
  (para birimi, varsayılan dil, desteklenen diller, saat dilimi, telefon kodu, IBAN ülke kodu).
  Açılışta zod ile doğrulanır; hatalı ayar uygulamayı başlatmaz. Faz 8'de veritabanına ve admin
  panelindeki market seçiciye taşınacak.
- **Alan adı → market eşlemesi ortam değişkeninde:** `MARKET_HOSTS=argus.com.tr=TR,argus.bg=BG`.
  Yerelde `tr.localhost` ve `bg.localhost`.

**Çözümleme sırası**

|        | Web                                                                                             | API                                                                  |
| ------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Market | Host (güvenilen vekil arkasında `X-Forwarded-Host`) → `DEFAULT_MARKET`                          | `X-Argus-Market` başlığı → Host → `DEFAULT_MARKET`                   |
| Dil    | URL öneki (`/tr`, `/bg`, `/en`) → `NEXT_LOCALE` çerezi → `Accept-Language` → market varsayılanı | `?lang=` → `X-Argus-Locale` → `Accept-Language` → market varsayılanı |

Market bir güvenlik sınırı değildir; kullanıcı marketini her zaman değiştirebilir. Faz 1'den
itibaren yetki ve ödeme kararları kullanıcının kayıtlı marketine göre verilir.

**Para:** tutarlar her zaman `amountMinor` (tam sayı kuruş/cent) + `currency`. Komisyon oranları
tam sayı baz puan (1 bp = %0,01) ile hesaplanır, yarım-yukarı yuvarlanır. Farklı para birimleri
toplanamaz (`CurrencyMismatchError`). Veritabanında BIGINT.

**Biçimlendirme:** yalnızca `Intl.NumberFormat` / `Intl.DateTimeFormat`, sabit format yok.
Tarihler gg.aa.yyyy düzeninde ve market saat diliminde.

**Çeviriler:** `packages/i18n/locales/{tr,bg,en}/{common,listing,payment,legal}.json`, ICU
MessageFormat. Kaynak dil Türkçe. `i18n:check` CI'da şunları denetler: her dilde aynı dosyalar
ve anahtarlar, boş değer yok, geçerli ICU sözdizimi (plural içinde `other` zorunlu), kaynak dille
aynı argüman adları. JSX'te sabit metin ESLint kuralıyla yasak.

## Sonuçlar

- CLDR verisi gereği bazı çıktılar CLAUDE.md'deki örneklerden farklı:
  - `tr-TR`: `₺1.234,56` (sembol başta). CLAUDE.md örneği `1.234,56 ₺`.
  - `bg-BG`: dört basamaklı tutarlarda binlik ayırıcı yok (`1234,56 €`), beş basamaktan itibaren
    var (`12 345,67 €`).
  - `bg-BG` tarih: `07.12.2026 г.` (Bulgarca yazım kuralı gereği "г." eki).

  Bu çıktılar testlerle sabitlendi. Ürün kararıyla değiştirilirse `formatMoney` içinde
  `formatToParts` ile düzenlenebilir.

- Kategori adları, e-posta şablonları gibi veritabanı içerikleri için `translations` tablosu
  Faz 2'de eklenecek.

## Değerlendirilen seçenekler

- **Market'i URL yolunda tutmak (`/tr/...`, `/bg/...`):** dil önekiyle çakışıyor (BG marketinde
  Türkçe arayüz `/bg/tr/...` olurdu). Alan adı tabanlı market daha net ve SEO açısından ülke
  alan adlarıyla uyumlu.

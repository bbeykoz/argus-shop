# ADR-0064: Panelden düzenlenen market ayarları

- **Durum:** Kabul edildi
- **Tarih:** 17.12.2026
- **Faz:** 8l

## Bağlam

CLAUDE.md 6.1 şunu ister: komisyon oranları, ilan süreleri, onay süreleri ve benzeri ayarlar market bazında ayarlanabilir olsun ve yönetim panelinde market seçici bulunsun.

Bugüne kadar bu ayarlar yalnızca `packages/config/src/markets.config.ts` dosyasındaydı. Bir değeri değiştirmek yeni sürüm ve dağıtım gerektiriyordu. İstisna olarak ücret kuralları 6f'den beri panelden düzenleniyordu (`FeeOverride`, ADR-0042).

`getMarketConfig` eşzamanlıdır. API'de 195, web'de 12, yönetim panelinde 4 ve mobilde 1 yerde çağrılır. Çağıranların hepsini eşzamansız yapmak büyük ve riskli bir değişiklik olurdu.

Proje sahibinin kararları (17.12.2026):

- **Düzenleyici:** form şemadan üretilir. Karmaşık iç içe alanlar (ör. reklam alanları, mağaza planları) JSON alanı olarak düzenlenir. Değişen alanlar işaretlenir; kaydetmeden önce fark gösterilir.
- **Onay:** tek `ADMIN` yeterlidir. Her değişiklik gerekçeyle kaydedilir, geçmişte görünür ve tek tıkla geri alınabilir.
- **Bölümleme:** 8l-1 API, 8l-2 yönetim paneli ekranı ile web ve yönetim paneli tüketimi ve E2E.

## Karar

### Varsayılan dosyada, fark veritabanında

- Dosyadaki değerler varsayılandır. Veritabanı yalnızca bölüm başına varsayılandan farkı tutar.
- Birleştirme şemaya göre yapılır:
  - nesne alanları tek tek birleştirilir;
  - kayıt (record), dizi ve sayıl değerler bütün olarak değiştirilir.
- Kaydetme isteği bölümün bütün değerini gönderir. Sunucu farkı kendisi çıkarır. Fark boşsa bölüm dosya değerlerine döner.
- Dosyadaki bir varsayılan sonradan değişirse, fark içinde olmayan alan yeni varsayılanı alır.

### Düzenlenebilir bölümler ve kilitli alanlar

Kimlik niteliğindeki alanlar kodda kalır:

- `code`, `currency`, `defaultLocale`, `supportedLocales`, `timeZone`;
- `phoneCountryCode`, `phoneRegion`, `ibanCountryCode`, `nationalIdType`, `businessIdTypes`;
- `legalDocuments`, `minAge`.

Bu alanlar ya kayıtlı verinin anlamını belirler ya da hukuki metin sürümüdür.

Düzenlenebilir bölümler (`SETTING_SECTIONS`):

- `listing`, `payments`, `shipping`, `cashOnDelivery`, `deposit`, `reviews`, `support`;
- `messaging`, `notifications`, `digital`, `disputes`, `fraud`, `penalties`, `phishing`;
- `finance`, `promotions`, `stores`, `ads`, `analytics`;
- `storeStats`, `trustWeights`, `newMemberDays`, `accountDeletionGraceDays`, `dataExportLinkDays`.

Kilitli yollar (`LOCKED_PATHS`) bu bölümlerin içindedir ama panelden değiştirilemez:

| Yol                                                                               | Gerekçe                                            |
| --------------------------------------------------------------------------------- | -------------------------------------------------- |
| `payments.provider`                                                               | Sağlayıcı değişimi sözleşme, sır ve kod gerektirir |
| `payments.fees`, `payments.categoryFees`, `payments.mediatedCategoryFees`         | "Ücretler" ekranında yönetilir (ADR-0042)          |
| `shipping.carriers`, `shipping.pointDelivery.carriers`, `cashOnDelivery.carriers` | Her firma için adapter ve sözleşme gerekir         |
| `finance.invoicing.provider`, `finance.invoicing.number`                          | e-Fatura sağlayıcısı ve kesintisiz fatura numarası |
| `support.categories`                                                              | Açık talepler kategori koduna dayanır              |

### Doğrulama

Her kayıt şu sırayla denetlenir:

1. Bölüm düzenlenebilir olmalı. Değilse 404 `settings.errors.sectionUnknown`.
2. Şemada olmayan alan olmamalı (yazım hatası sessizce atılmaz).
3. Kilitli yol varsayılandan farklı olmamalı.
4. Varsayılan + bütün farklar tam şemadan geçmeli. Çapraz kurallar da denetlenir (ör. teslim noktası firmaları açık firmalar arasında olmalı, güven puanı ağırlıklarının toplamı 100'ü geçmemeli).

Sorun varsa 422 döner. `fields` içinde noktalı alan yolları vardır (ör. `listing.durationDays`).

### Eşzamanlı okuma, değişebilir kayıt

- `getMarketConfig` eşzamanlı kalır. `@argus/config` içindeki kayıt `applyMarketOverrides(market, overrides)` ile değiştirilir. `marketDefaults(market)` dosya değerlerini verir.
- API açılışta (`onModuleInit`) iki marketin farklarını yükler.
- Kaydeden örnek kendi kaydını hemen yeniler ve Redis'te `argus:market-settings` kanalına market kodunu yayınlar. Diğer örnekler yayını alınca o marketi yeniden yükler.
- Yayın kaçarsa her örnek 30 saniyede bir veritabanını yoklar. Satırların sürüm özeti değişmediyse yeniden doğrulama yapılmaz.
- Kayıtlı bir bölüm geçersizse o bölüm atlanır ve dosya değerinde kalır; diğer bölümler uygulanır. Bu durum hata olarak loglanır ve yönetim görünümünde `invalid` olarak işaretlenir. Sorun hiçbir bölüme bağlanamıyorsa bütün farklar bırakılır.
- Veritabanı okunamazsa geçerli kayıt korunur.

### Veri modeli

Market veritabanında iki tablo vardır (göç `20270224090000_faz8l_market_settings`):

- `MarketSetting(section, value, version, updatedById, updatedByMarket, updatedAt)`:
  - `value` boşsa bölüm dosya değerindedir;
  - satır silinmez, böylece sürüm sayacı geri gitmez;
  - iyimser kilit: istek beklenen sürümü gönderir; uyuşmazsa 409 `settings.errors.versionConflict`.
- `MarketSettingChange(section, before, after, version, reason, revertOfId, actorId, actorMarket, createdAt)`: önceki ve sonraki fark ile gerekçe.

Her değişiklik ayrıca denetim kaydına yazılır: `settings.saved`, `settings.reset`, `settings.reverted`.

### Uçlar

Yönetim uçları yalnızca `ADMIN` içindir ve yol marketine bağlıdır:

| Uç                                                   | İş                                                                        |
| ---------------------------------------------------- | ------------------------------------------------------------------------- |
| `GET /v1/admin/:market/settings`                     | Bölüm başına varsayılan, fark, geçerli değer, sürüm, son değiştiren, şema |
| `PUT /v1/admin/:market/settings/:section`            | `{ value, version, reason }`: kaydet                                      |
| `POST /v1/admin/:market/settings/:section/reset`     | `{ version, reason }`: dosya değerlerine dön                              |
| `GET /v1/admin/:market/settings/history?section=`    | Son 100 değişiklik                                                        |
| `POST /v1/admin/:market/settings/changes/:id/revert` | `{ version, reason }`: değişiklikten önceki farka dön                     |

- Gerekçe 3–500 karakterdir.
- Şema `z.toJSONSchema` ile bölüm başına JSON şeması olarak verilir (8l-2 formu bundan üretilir).

Herkese açık uç `GET /v1/markets/:market/settings`, `{ overrides, updatedAt }` döner. Web ve yönetim paneli sunucuları bu farkları kendi kayıtlarına uygular (8l-2).

Bu uç şu bölümleri vermez (`PRIVATE_SETTING_SECTIONS`): `fraud`, `penalties`, `phishing`, `messaging`, `trustWeights`. Dolandırıcılık eşikleri, yaptırım basamakları ve güven puanı ağırlıkları bilinirse kötüye kullanım kolaylaşır.

### Kapsam dışı

- Değişiklik yalnızca yeni işlemlere uygulanır. Açılmış siparişin süreleri ve tutar dökümü siparişte saklıdır.
- Zamanlanmış (ileri tarihli) değişiklik yoktur.
- İkinci onay (dört göz) yoktur. Karar gereği tek `ADMIN` yeterlidir; geçmiş ve geri alma bunu dengeler.

## Yönetim paneli, web ve panel tüketimi (8l-2)

Proje sahibinin kararı (18.12.2026): alanlar üç dilde çevrilmiş adla gösterilir; altında teknik anahtar küçük harfle durur. Açıklama metni yoktur, gerekirse sonra eklenir.

### Ayar ekranı

- Menüde "Market ayarları" (`ADMIN`). Genel bakışta bölümler ve rozetleri (dosya değeri, panelden değiştirildi, geçersiz kayıt, siteye verilmez) ile son 100 değişiklik vardır.
- Bölüm sayfasında form, API'nin verdiği JSON şemasından üretilir:
  - nesne alanları gruplanır (`fieldset`);
  - tam sayı ve sayı, açma/kapama, seçenek ve metin alanları doğrudan düzenlenir;
  - kayıt (record), dizi ve birleşik tipler (23 alan) JSON metni olarak düzenlenir; geçersiz JSON kaydı engeller.
- Alan adları `settings` ad alanındadır: 24 bölüm başlığı ve 226 alan, üç dilde (`fields.<yol>`, nokta yerine `__`). Bir birim testi her şema alanının üç dilde adı olduğunu denetler.
- Birim ipucu alan adının son ekinden gelir: `Bps` baz puan, `Minor` alt birim tutar, `Bytes` bayt.
- İşaretler: kilitli alan pasif ve "Kilitli"; dosya değerinden farklı alan "Varsayılandan farklı" ve altında dosya değeri; kaydedilmemiş alan "Kaydedilmedi".
- Kaydet iki adımlıdır: "Değişiklikleri gör" alan, şimdiki ve yeni değer tablosunu açar; gerekçe yazılıp kaydedilir.
- API alan hataları (ör. `too_small`, `locked`) ilgili alanın altında isteğin dilinde gösterilir. Bölüm geneli hata (çapraz kural) formun üstündedir.
- Kayıtlı değer dışarıdan değişirse (geri alma, sıfırlama) düzenlenmemiş form yeni değere eşitlenir. Bekleyen düzenleme korunur; sürüm çakışmasını API yakalar.
- "Dosya değerlerine döndür" ve geçmişteki "Geri al" gerekçe ister. Sıfırlama kartı bölüm dosya değerindeyken pasif kalır, onay mesajı kaybolmaz.

### Web ve yönetim paneli tüketimi

- Kayıt süreç geneline taşındı (`globalThis`, `Symbol.for('argus.marketConfigRegistry')`). Next.js `@argus/config` paketini sunucu bileşeni, SSR ve instrumentation paketlerine ayrı ayrı gömer. Modül içi değişken bu kopyalar arasında paylaşılmazdı. Her çağrı süreç genelindeki kaydı okur; yeniden yüklenen kopya önceki farkları yeni varsayılanlara yeniden uygular.
- `createMarketSettingsSync` (`@argus/config`) herkese açık uçtan iki marketin farklarını okur ve uygular. Geçersiz fark ya da hata kaydı değiştirmez.
- Web ve yönetim paneli `instrumentation.ts` içinde (yalnızca Node çalışma zamanı) eşitlemeyi başlatır:
  - ilk yükleme en çok 3 saniye beklenir; API yoksa varsayılanlarla açılır;
  - sonra `MARKET_SETTINGS_REFRESH_SECONDS` aralığıyla yenilenir (varsayılan 60, 5–600; compose'da 5).
- Web kök düzeni uygulanmış farkları istemciye verir; `MarketSettings` bileşeni tarayıcıdaki kayda uygular. Böylece istemci bileşenleri (ör. ilan sihirbazının kazanç önizlemesi) sunucuyla aynı değeri okur.
- Mobil uygulama farkları henüz okumaz.

## Sonuçlar

- Market ayarları dağıtım gerektirmeden değişir ve en geç 30 saniyede bütün API örneklerine yansır. Redis çalışıyorsa yansıma anında olur.
- Kod tabanındaki `getMarketConfig` çağıranları değişmez.
- Dosyadaki varsayılanlar kod incelemesiyle değişmeye devam eder. Panel değişiklikleri veritabanında geçmişiyle izlenir.
- Kayıtlı fark, dosyadaki şema değişikliğiyle geçersiz kalabilir. Bu durumda bölüm dosya değerine düşer ve panelde işaretlenir; uygulama durmaz.
- Web ve yönetim paneli farkları en geç `MARKET_SETTINGS_REFRESH_SECONDS` (varsayılan 60 sn) içinde alır.

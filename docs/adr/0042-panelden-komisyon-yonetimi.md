# ADR-0042: Panelden komisyon yönetimi

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 6f

## Bağlam

Faz 6 kararına göre komisyon oranları yönetim panelinden de değiştirilebilir olmalı: market,
kategori ve aracılık modu bazında, yapılandırma dosyası varsayılan.

Şimdiye kadar oranlar yalnızca `markets.config.ts` içindeydi. Tablolar: `payments.fees`,
`categoryFees` ve `mediatedCategoryFees`. İlan sihirbazının kazanç önizlemesi aynı dosyayı
tarayıcıda okuyordu.

Proje sahibinin kararları (10.12.2026):

- Oranları yalnızca ADMIN değiştirir. Finans rolü Faz 8'de gelince yetki ona da açılabilir.
- Bütün ücret alanları değiştirilebilir:
  - satıcı komisyonu yüzdesi,
  - komisyonun alt ve üst sınırı,
  - alıcı hizmet bedeli yüzdesi,
  - sabit hizmet bedeli.
- Kapsam: marketin genel kuralı, kategori istisnası ve kategorinin aracılı istisnası.
- Yeni oran hemen geçerli olur ve yalnızca yeni siparişlere uygulanır.

## Karar

### Veri

- Her market veritabanında `FeeOverride` tablosu.
- Alanlar:
  - `categoryKey`: boş metin marketin genel kuralı.
  - `mediated`.
  - `rule`: JSON, `feeRuleSchema.partial()`.
  - Yazan kişi: `updatedById` ve `updatedByMarket`.
- `(categoryKey, mediated)` benzersizdir.
- Kuralda verilmeyen alan yapılandırmadan gelir.
- Üst sınırda `null` "sınır yok" anlamına gelir. Bu yüzden kural JSON olarak saklanır: alanın
  verilmemesi ile `null` verilmesi ayrılır.

### Hesap

- `applyFeeOverrides(table, overrides)` (`@argus/config`) yapılandırmadaki tabloya panel
  istisnalarını uygular.
  - Aynı anahtarda panel alanları yapılandırmanın üzerine yazılır.
  - Genel kuralda aracılık yok sayılır.
- `feeRuleFor` sırası değişmez:
  - Genel kural.
  - En yakın kategori istisnası.
  - Aracılı işlemde en yakın aracılık istisnası.
- `FeesService.payments(market)` sipariş hesabının kullandığı ödeme ayarlarını verir. Ödeme
  sayfası önizlemesi ve sipariş açılışı aynı tabloyu kullanır.
- Açılmış siparişin tutar dökümü siparişte saklıdır. Oran değişikliği o siparişleri etkilemez.
- Önbellek:
  - Tablo market başına 30 saniye önbellekte tutulur.
  - Yazan API örneği kendi önbelleğini hemen temizler.
  - Diğer örnekler en geç 30 saniyede yeni oranı görür.
  - Önizleme ile sipariş açılışı arasında oran değişirse sipariş açılış anındaki oranla
    hesaplanır; tahsil edilen tutar siparişin tutarıdır.

### Uçlar

- `GET /v1/fees` herkese açıktır ve marketin geçerli tablosunu verir. Bu tablo zaten ödeme
  sayfasında görünen bilgidir.
  - İlan sihirbazının kazanç önizlemesi bu tabloyla ve ilandaki aracılık seçimiyle hesaplar.
  - Tablo okunamazsa yapılandırmadaki tablo kullanılır.
- `GET/PUT/DELETE /v1/admin/:market/fees` yalnızca ADMIN'e açıktır.
  - `PUT` aynı anahtardaki kaydı bütünüyle değiştirir. Alanlar birleştirilmez: form bütün
    alanları gönderir.
- Doğrulama:
  - Şema `strict`: bilinmeyen alan 400.
  - Boş kural 400.
  - Genel kuralda aracılık 400.
  - Katalogda olmayan kategori 422 `catalog.errors.categoryNotFound`.
  - Değişiklik sonrası tablodaki herhangi bir kuralda komisyonun alt sınırı üst sınırı aşarsa
    422 `payment.errors.feeRangeInvalid`.
- Her değişiklik siparişin marketindeki denetim kaydına yazılır. Kayıt türleri
  `fees.override_saved` ve `fees.override_deleted`. Kategori, mod, önceki ve yeni kural saklanır;
  yönetici başka marketteyse `actorMarket` de.
- Panelin değişiklik geçmişi bu kayıtlardan (son 50) gelir.

### Admin paneli

- Menüde "Komisyonlar" (ADMIN).
- Genel kuralın geçerli değerleri ve düzenleme formu.
- Kategori satırları: yapılandırmadaki ve paneldeki istisnalar. Her satırda kaynak rozeti
  (yapılandırma veya panel), düzenleme ve kaldırma.
- Yeni istisna formu ve değişiklik geçmişi.
- Form:
  - Oranlar yüzde (ör. 5,5), tutarlar ana birim (ör. 15,00) olarak girilir; baz puan ve alt
    birime çevrilir.
  - Boş alan yapılandırmadan gelir.
  - "Üst sınır yok" işaretliyse üst sınır `null` olur.

## Sonuçlar

- Oranlar kod dağıtmadan değişir. Yapılandırma dosyası güvenli varsayılan olarak kalır: panel
  kaydı silinince dosyadaki değere dönülür.
- Komisyon değişikliğinin kim tarafından, ne zaman ve hangi değerlerle yapıldığı denetim
  kaydındadır.

## Açık konular

- İleri tarihli oran değişikliği istenirse geçerlilik başlangıcı eklenir.
- Finans rolü (Faz 8) ve market bazlı finans raporları.

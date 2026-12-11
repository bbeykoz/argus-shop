# ADR-0054: Finans raporları ve DAC7

- **Durum:** Kabul edildi
- **Tarih:** 11.12.2026
- **Faz:** 8c

## Bağlam

Faz 8'in kabul kriterlerinden biri, finans kullanıcısının dönemsel komisyon raporunu Excel olarak indirebilmesidir. Bölüm 6.5 ayrıca BG marketi için DAC7 raporlamasını ister: platform, satıcı gelirlerini yıllık olarak Bulgar vergi idaresine (НАП) bildirir. Faz 8b'de finans panosu ve mutabakat ekranları kuruldu (ADR-0053), ama dosya olarak dışa aktarım yoktu.

Proje sahibinin kararları (11.12.2026):

- Komisyon oranları **KDV dahildir**. Rapor her tutarı net ve KDV olarak ayırır.
- DAC7 için gereken ek veriler (doğum tarihi, adres) bir **vergi bilgisi formuyla** toplanır. Form, satıcı eşiğe yaklaşınca istenir. Form doldurulmadan para çekilemez.
- DAC7 çıktısı şimdilik **.xlsx çalışma dosyasıdır**. Resmî XML biçimi sonraya bırakılır.
- Raporlar **arka plan işinde** üretilir: istek kuyruğa girer, dosya özel depoya yazılır, liste kısa ömürlü indirme bağlantısı verir.

## Karar

### Rapor türleri

| Tür          | Kaynak                                                  | Market                              |
| ------------ | ------------------------------------------------------- | ----------------------------------- |
| `COMMISSION` | Defterdeki `PLATFORM_COMMISSION` hareketleri            | Hepsi                               |
| `SETTLEMENT` | Yerel tahsilat ve aktarım kayıtları + kuruluşun raporu  | Hepsi                               |
| `DAC7`       | Dönemde tamamlanan siparişler + defter + satıcı kimliği | `finance.dac7` tanımlı olanlar (BG) |

Hangi türün açık olduğu ve tüm eşikler `markets.config.ts` içindeki `finance` bölümünden okunur:

- `vatRateBps`: KDV oranı (TR ve BG %20).
- `reportRetentionDays`: dosyanın depoda kalma süresi (30 gün).
- `dac7`: `null` ise DAC7 kapalıdır. BG'de raporlanabilirlik eşiği (30 satış veya €2.000 üstü) ve bilgi toplama eşiği (25 satış veya €1.500).

### Komisyon raporu

- Komisyon hareketleri sipariş ve yerel gün bazında toplanır. Tutar, serbest bırakma ve kapıda ödeme kayıtlarında platforma geçen satıcı komisyonu ile alıcı hizmet bedelidir. İadeler eksi yönde yansır.
- Brüt tutar `vatSplit` ile net ve KDV'ye ayrılır: KDV = brüt × oran / (1 + oran), yarım yukarı yuvarlanır. Net + KDV her zaman brüte eşittir.
- İki sayfa: kategori × satıcı türü (bireysel/kurumsal) özeti ve toplam satırı; sipariş bazında ayrıntı (kategori adı rapor dilinde, onaylı kurumsal satıcıda ticari unvan).

### Kuruluş raporu

- Dönem en fazla 31 gündür, çünkü kuruluşun rapor uç noktası sağlayıcı API'sinden okunur (`PaymentProvider.settlementReport`).
- Her kayıt eşleşir, tutar farklı, kuruluşta yok veya yerelde yok olarak işaretlenir. Farklar dosyanın başına sıralanır.

### DAC7 raporu

- Kapsam: takvim yılında `COMPLETED` olan siparişler. Çeyrek, tamamlanma tarihinin yerel ayından hesaplanır.
- Bedel (consideration): ürün bedeli − alıcıya yapılan iade (defterdeki `REFUNDS`), 0 ile ürün bedeli arasında.
- Ücret (fees): siparişin komisyon hareketleri − alıcı hizmet bedeli, 0 ile satıcı komisyonu arasında.
- Satır başına: satıcı, tür, ad, vergi kimlik numarası (TR: TCKN/VKN, BG: EGN/EIK) ve ülkesi, doğum tarihi, adres, IBAN ve hesap sahibi, dört çeyrek × (bedel, ücret, işlem), yıl toplamları, raporlanabilir mi ve eksik alanlar.
- Kişisel veriler dosya üretilirken `PiiCrypto` ile çözülür. Dosya yalnızca özel depoda tutulur.

### Arka plan işi ve indirme

- `ReportExport` tablosu isteği izler: `PENDING` → `DONE` / `FAILED`, saklama süresi bitince `EXPIRED`.
- Aynı tür ve dönem için bekleyen istek varsa yenisi oluşturulmaz, mevcut olan döner.
- BullMQ kuyruğu `finance-reports`: `build` işi (3 deneme), 6 saatte bir süresi dolan dosyaları silen `sweep`.
- Dosya `reports/<market>/<id>.xlsx` anahtarıyla yazılır. İndirme 5 dakikalık imzalı bağlantıdır. Dosya adı `argus-tr-commission-<başlangıç>_<bitiş>.xlsx` biçimindedir.
- İstek ve her indirme denetim kaydına yazılır: `finance.report_requested`, `finance.report_downloaded`.
- Uçlar `/v1/admin/:market/finance-reports` altındadır ve `FINANCE` rolü ister. `/v1/admin/:market/reports` adresi moderasyonun ilan şikâyet kuyruğuna aittir.

### xlsx yazıcısı

`exceljs` değerlendirildi ve reddedildi: bağımlılık ağacında yüksek önem dereceli bir güvenlik uyarısı (`unzipper`) ve bakımı bırakılmış paketler (`uuid`, `glob`) var. Bunun yerine `fflate` (`zipSync`) üzerinde küçük bir yazıcı yazıldı:

- yalnızca satır içi metin hücreleri, formül yok (CSV/formül enjeksiyonu riski yok)
- sütun türleri: metin, tam sayı, para (`#,##0.00 "₺"` / `"€"`), tarih (`dd.mm.yyyy`), yüzde
- kalın başlık satırı, dondurulmuş başlık, otomatik filtre
- para hücreleri `amountMinor / 100` olarak yazılır; kaynak değer her zaman tam sayıdır

### Vergi bilgisi formu ve çekim engeli

- `SellerTaxInfo` tablosu: doğum tarihi ve adres, ikisi de şifreli.
- `GET|PUT /v1/me/tax-info`:
  - `applies`: market DAC7 kapsamında mı.
  - `required`: satıcı bu yıl bilgi toplama eşiğini geçti mi.
  - `completed`: form doldurulmuş mu.
- Doğum tarihi EGN'den çıkarılabiliyorsa formda sorulmaz. Form, kimliği doğrulanmış satıcıdan istenir.
- Adres ülkesi AB ülkeleri listesinden (`EU_COUNTRIES`) seçilir.
- `required && !completed` iken para çekme talebi `payment.errors.taxInfoRequired` (409) ile reddedilir. Web cüzdan sayfası bu durumda çekim formu yerine forma yönlendiren bir uyarı gösterir.
- Kaydetme denetim kaydına yazılır (`kyc.tax_info_saved`).

## Sonuçlar

- Finans ekibi komisyon, kuruluş ve DAC7 dosyalarını panelden ister ve indirir. Uzun süren sorgular istek iş parçacığını bekletmez.
- DAC7 için gereken veriler satıcı eşiğe ulaşmadan toplanır. Eksik bilgi raporda ayrı sütunda görünür.
- Rapor dosyaları kişisel veri içerir: özel depoda, kısa ömürlü bağlantıyla ve 30 gün sonra silinerek tutulur. Her indirme denetlenir.

## Açık konular

- Resmî DAC7 XML biçimi (НАП şeması) ve elektronik gönderim.
- KVKK/GDPR silme talebi ile DAC7'nin 10 yıllık saklama yükümlülüğünün çakışması hukukçuyla netleştirilmeli.
- Mobil uygulamada vergi bilgisi formu yok. Mobilde çekim talebi `taxInfoRequired` hata mesajıyla reddedilir; form web'den doldurulur.
- DAC7 tutarları yaklaşıktır: ücret, defterdeki komisyon hareketlerinin net toplamından alıcı hizmet bedeli düşülerek bulunur. Kargo bedeli bedele dahil edilmez. Direktifin tanımıyla birebir uyum muhasebeciyle doğrulanmalı.

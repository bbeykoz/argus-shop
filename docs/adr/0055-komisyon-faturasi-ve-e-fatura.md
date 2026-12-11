# ADR-0055: Komisyon faturası ve e-fatura adapter'ı

- **Durum:** Kabul edildi
- **Tarih:** 11.12.2026
- **Faz:** 8d

## Bağlam

Platform, alıcı ile satıcı arasındaki satışın faturasını kesmez; o belge satıcının yükümlülüğüdür. Platformun kendi geliri ise satıcıdan kesilen aracılık komisyonudur. Bu gelir KDV'ye tabidir ve belgelenmesi gerekir:

- TR: VUK'a göre hizmet geliri faturayla belgelenir (e-Arşiv / e-Fatura, GİB entegratörü üzerinden).
- BG: ЗДДС'ye göre KDV mükellefine fatura zorunludur. Zorunlu e-fatura yoktur; PDF faturanın kendisidir.

Komisyon oranları KDV dahildir (8c kararı). Kiril karakterler PDF'te düzgün görünmelidir (CLAUDE.md 6.2).

Proje sahibinin kararları (11.12.2026):

- İşlem başına fatura kesilmez. **Satıcı başına aylık toplu fatura** kesilir: günde 200 bin işlem 200 bin fatura demek değildir.
- Alıcıdan alınan hizmet bedeli için alıcıya fatura **şimdilik kesilmez**.
- Belge dili **marketin dilidir**: TR faturası Türkçe, BG faturası Bulgarca.
- Dönem sonrası iade için iade faturası (TR) ve кредитно известие (BG) sonraya bırakılır.

## Karar

### Yapılandırma

`markets.config.ts` içinde `finance.invoicing`:

- `provider`: e-fatura adapter adı. Şimdilik yalnızca `dev` var; gerçek entegratör sözleşmeyle eklenir.
- `recipients`: `ALL` veya `BUSINESS`. Mali müşavir bireysel satıcıya fatura gerekmediğini söylerse kod değişmeden `BUSINESS` yapılır.
- `number`: önek, yıllık mı ve hane sayısı.
  - TR: `ARG` + yıl + 9 hane, ör. `ARG2027000000001` (16 karakter, e-Arşiv biçimi).
  - BG: 10 haneli kesintisiz sayı, ör. `0000000001` (ЗДДС чл. 78).
- `issuer`: düzenleyen şirketin unvanı, vergi numarası, vergi dairesi, KDV numarası, adresi ve e-postası. Şimdilik yer tutucu değerler; şirket tescili ve entegratör sözleşmesiyle güncellenir.

### Veri modeli

- `Invoice`:
  - Satıcı ve dönem (`YYYY-MM`) başına tektir.
  - Tutarlar `amountMinor` olarak tutulur: net, KDV, brüt.
  - Alıcı bilgileri kesim anındaki hâliyle saklanır. Ad, vergi kimlik numarası ve adres `PiiCrypto` ile şifrelidir.
  - Kullanıcıya yabancı anahtarı yoktur: mali kayıt olduğu için kullanıcı silinse de saklanır.
- `InvoiceLine`: sipariş, açıklama (ilan başlığı), gün, net, KDV, brüt.
- `InvoiceSequence`: yıl (veya `ALL`) başına sayaç.

### Numara kesintisiz

Numara, fatura satırıyla **aynı veritabanı işleminde** sayaç satırı artırılarak verilir (`upsert` + `increment`). Sayaç satırı işlem bitene kadar kilitlidir. İşlem geri alınırsa numara da geri alınır.

Aynı dönem eşzamanlı çalışırsa `(userId, period)` tekil kısıtı ikinci işlemi düşürür ve onun numarası da geri alınır. İptal edilen fatura silinmez; numarası boşa düşmez.

### Satırlar

Satırlar defterden hesaplanır. Dönemde siparişin `PLATFORM_COMMISSION` hareketlerinin net toplamından alıcı hizmet bedeli düşülür ve sonuç satıcı komisyonuyla sınırlanır (8c DAC7 ücret formülüyle aynı). Ardından tutar `vatSplit` ile net ve KDV'ye ayrılır.

- Dönem içindeki kısmi iade aynı satırda netleşir.
- Satıcı payı sıfır olan sipariş satıra girmez.
- Dönem sonrası geri alma bu faturayı değiştirmez.

### İki adımlı kesim

1. **Dönem işi:** BullMQ zamanlayıcısı, her ayın 1'i saat 04:00'te marketin saat diliminde çalışır. Önceki ayın satırlarını hesaplar, numarayı verir ve `PENDING` kaydı yazar. Faturası olan satıcı atlanır; iş tekrar çalıştırılabilir. Yalnızca kapanmış aylar faturalanır.
2. **Kesim işi:** her fatura için ayrı çalışır. Adımları:
   - PDF'i üretir.
   - Faturayı `EInvoiceProvider.issue` ile sağlayıcıya gönderir.
   - Dosyayı `invoices/<market>/<yıl>/<numara>.pdf` anahtarıyla özel depoya yazar.
   - Durumu `ISSUED` yapar.
   - Satıcıya `invoiceIssued` bildirimini gönderir (uygulama içi ve e-posta, üç dilde, cüzdan sayfasına bağlantı).

   Kesim işi 5 deneme ve üstel geri çekilmeyle çalışır. Son denemede de düşerse fatura `FAILED` olur; görevli yeniden dener ve numara aynı kalır. Sağlayıcı numarayı tekil anahtar saydığı için `issue` tekrar çağrılabilir.

### PDF

- `pdfkit` (bakımı süren, bağımlılık ağacı temiz) kullanılır. Noto Sans Regular ve Bold gömülüdür (OFL-1.1, `apps/api/assets/fonts`); Latin, Türkçe ve Kiril karakterleri tam kapsar.
- İçerik (`invoiceDocument`) ile düzen (`renderInvoicePdf`) ayrıdır; içerik birim testinde metin olarak doğrulanır.
- Düzen A4'tür:
  - Düzenleyen bilgisi, belge başlığı ve künye (numara, tarih, dönem).
  - Alıcı bilgisi.
  - Satır tablosu: tarih, açıklama ve altında sipariş numarası, net, KDV, toplam.
  - Toplamlar ve notlar.
  - Satırlar sayfaya sığmazsa sütun başlığı yeni sayfada tekrarlanır. Sayfa numarası en sonda yazılır.
- Tutar ve tarih `formatMoney` / `formatDate` ile biçimlenir; metinler `payment.invoice.*` anahtarlarındadır.

### Uçlar

- Satıcı:
  - `GET /v1/me/invoices`: kesilmiş ve iptal edilmiş faturalar.
  - `POST /v1/me/invoices/:id/download`: 5 dakikalık imzalı bağlantı.
- Finans (`FINANCE` rolü, `/v1/admin/:market/invoices`):
  - Liste: durum ve dönem süzgeciyle.
  - `run`: dönemi elle çalıştırır.
  - `:id/retry`: yalnızca `FAILED` fatura.
  - `:id/cancel`: gerekçe 10–500 karakter; yalnızca `ISSUED` fatura, sağlayıcıda da iptal edilir.
  - `:id/download`.
  - Çalıştırma, yeniden deneme, iptal ve indirme denetim kaydına yazılır: `finance.invoices_run`, `finance.invoice_retried`, `finance.invoice_cancelled`, `finance.invoice_downloaded`.

### Arayüz

- Web cüzdan sayfasında "Komisyon faturaları" bölümü: numara, dönem, tutarlar, durum ve PDF indirme.
- Yönetim panelinde Faturalar sayfası:
  - Dönemi elle çalıştırma formu (varsayılan önceki ay).
  - Durum süzgeci.
  - Yeniden deneme, gerekçeli iptal ve indirme.
  - Bekleyen fatura varken sayfa kendini yeniler.

## Sonuçlar

- Satıcı ayda bir fatura alır. Belge sayısı işlem sayısıyla değil aktif satıcı sayısıyla büyür.
- Gerçek GİB entegratörü (TR) yalnızca yeni bir `EInvoiceProvider` ve yapılandırmada adının değişmesiyle eklenir. Numara bizde verilir; entegratör kendi numarasını verirse adapter onu `providerRef` olarak saklar.
- Fatura kayıtları kullanıcı silinse de kalır. Silme talebinde kişisel veriler şifreli hâlde saklama süresi boyunca tutulur.

## Açık konular

- Bireysel satıcılara fatura kesilip kesilmeyeceği (fatura sınırı, toplu belge) mali müşavirle netleşmeli; gerekirse `recipients: 'BUSINESS'`.
- Alıcı hizmet bedeli için alıcıya fatura kesilmiyor; bu gelirin nasıl belgeleneceği mali müşavirle netleşmeli.
- İade faturası ve кредитно известие yok. Dönem sonrası komisyon iadesi henüz belgelenmiyor.
- Gerçek e-fatura entegratörü yok (`dev` sağlayıcısı). Şirket bilgileri yer tutucu.
- Fatura saklama süresi (TR 5 yıl, BG 10 yıl) ve KVKK/GDPR silme talebiyle ilişkisi hukukçuyla netleşmeli.
- İptal edilen faturanın yerine yeni fatura otomatik kesilmez.

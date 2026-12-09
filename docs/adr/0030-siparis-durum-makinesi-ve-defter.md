# ADR-0030: Sipariş durum makinesi, çift kayıtlı defter ve ücret hesabı

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 5a

## Bağlam

Faz 5 güvenli ödemeyi (escrow) kurar. Bu ADR para çekirdeğini tanımlar: sipariş durum makinesi, çift kayıtlı defter, ücret hesabı ve tekrar koruması. Ödeme kuruluşu adapter'ı (5b), sipariş ve kargo uçları (5c) bu çekirdeğin üzerine gelir.

Yasal model değişmez (CLAUDE.md 1.4 ve Bölüm 4): para platformun hesabında durmaz. Defter, lisanslı kuruluşta bekleyen paranın platform tarafındaki kaydıdır. Mutabakat bu kaydı kuruluşun raporlarıyla karşılaştırır (5e).

Proje sahibinin kararları (09.12.2026):

- Satıcıdan %5 komisyon (en az 5 ₺ / 0,50 €); alıcıdan ek ücret yok.
- Ödemeye hem kabul edilen tekliften hem ilandaki "Hemen Al" düğmesinden geçilir.
- Tamamlanan siparişin parası satıcının cüzdanına geçer; satıcı çekme talebiyle IBAN'ına alır.
- Kargo ücretini kimin ödediğini satıcı ilanda seçer; varsayılan alıcı.
- Satıcı 2 iş günü + 24 saat içinde kargolar. Aşılırsa alıcı iptal edebilir, 2 gün daha geçerse sipariş kendiliğinden iade edilir. Teslimden sonra otomatik onay: fiziksel üründe 72 saat, dijitalde 24 saat.
- Faz 5 kapsamı: kargolu escrow, elden teslim (QR/PIN) ve Bulgaristan'da kapıda ödeme. Araç ve emlak kaporası Faz 8'de.

## Karar

### Ücret hesabı

`quoteOrder` (`@argus/config`) ürün tutarı, kargo ücreti, kargoyu ödeyen taraf ve kategori yolundan tutar dökümünü üretir. API ve web aynı fonksiyonu kullanır; ödeme sayfasında gösterilen tutar tahsil edilen tutarın aynısıdır.

- Satıcı komisyonu: ürün tutarı × oran, alt ve üst sınırla kırpılır. Kargo komisyona girmez.
- Alıcı hizmet bedeli: oran + sabit tutar (şimdilik sıfır).
- Kategori istisnası market ayarındadır (`payments.categoryFees`, kategori anahtarıyla). Alt kategoriler miras alır, en yakın atanın kuralı geçerlidir.
- Satıcıya kalan tutar sıfır veya eksiye düşerse güvenli ödeme yapılamaz (`QuoteError`).
- Yuvarlama baz puanla yarım-yukarı (`applyBasisPoints`).

### Sipariş

`Order` ilanın marketinin veritabanındadır. Güvenli ödeme yalnızca aynı market içinde çalışır, alıcı da aynı markettedir.

- Tutarlar siparişe yazılır (döküm anlık görüntüsü): ürün, kargo, alıcı bedeli, alıcının ödediği toplam, komisyon, satıcının kargosu, satıcıya kalan.
- İlan ve kullanıcıya yabancı anahtar yoktur. Hesap veya ilan silinse de sipariş ve defter kalır (vergi ve ticaret mevzuatı saklama süresi). Sipariş anındaki ilan başlığı siparişte tutulur.
- `version` alanı iyimser kilittir: her geçiş `where status = ? and version = ?` ile yazılır.

### Durum makinesi

| Olay                | Kimden                      | Geçiş                        | Koşul                            | Defter  |
| ------------------- | --------------------------- | ---------------------------- | -------------------------------- | ------- |
| `paid`              | sağlayıcı, sistem           | PENDING_PAYMENT → PAID       | —                                | bloke   |
| `paymentExpired`    | sistem                      | PENDING_PAYMENT → CANCELLED  | ödeme süresi doldu               | —       |
| `shipped`           | satıcı, sistem              | PAID → SHIPPED               | kargolu veya kapıda ödeme        | —       |
| `delivered`         | sağlayıcı, sistem, personel | SHIPPED → DELIVERED          | —                                | —       |
| `approved`          | alıcı                       | DELIVERED → COMPLETED        | —                                | serbest |
| `autoApproved`      | sistem                      | DELIVERED → COMPLETED        | onay süresi doldu                | serbest |
| `handedOver`        | alıcı                       | PAID → COMPLETED             | elden teslim                     | serbest |
| `cancelledBySeller` | satıcı                      | PAID → REFUNDED              | —                                | iade    |
| `cancelledByBuyer`  | alıcı                       | PAID → REFUNDED              | kargoluda kargolama süresi doldu | iade    |
| `autoRefunded`      | sistem                      | PAID → REFUNDED              | otomatik iade zamanı geldi       | iade    |
| `issueReported`     | alıcı                       | DELIVERED → REFUND_REQUESTED | onay süresi dolmadı              | —       |

- FAZLAR.md'deki `TESLIM_EDILDI` ve `ALICI_ONAYI_BEKLENIYOR` tek durumdur (`DELIVERED`): teslimle onay süresi başlar.
- `CANCELLED` para hareketi olmadan biten siparişi, `REFUNDED` paranın alıcıya döndüğü siparişi anlatır.
- `REFUND_REQUESTED` ve `DISPUTED` sonrası Faz 7'dedir.
- Ödeme anında kargolu siparişe kargolama süresi (iş günü, market saatine göre; hafta sonu sayılmaz) ve otomatik iade zamanı yazılır. Teslimde onay süresi yazılır.

Her geçiş tek veritabanı işleminde yapılır:

1. Sipariş okunur. Alıcı ve satıcı yalnızca kendi siparişini değiştirebilir; başkasınınki 404'tür.
2. Sipariş zaten bu olayın hedef durumundaysa ve olay kayıtlıysa hiçbir şey yapılmaz (`replayed`). Webhook tekrarı ve çift tıklama böyle zararsızdır.
3. Rol, kaynak durum, teslim şekli ve zaman koşulu denetlenir; uymazsa 409.
4. Durum ve süreler sürüm koşuluyla yazılır; sürüm tutmazsa 409 `payment.errors.conflict`.
5. Defter kaydı yazılır (anahtar `order:<id>:<olay>`).
6. Olay kaydı yazılır: olay, önceki ve yeni durum, rol, kullanıcı, IP, tarayıcı, ek bilgi. Bu, siparişin denetim izidir.

Bildirimler işlem dışında, 5c'de üretilir.

### Defter

Hesaplar (`LedgerAccount`) ilk kayıtta oluşur. Sistem hesapları market başına tektir; satıcı hesapları kullanıcı başınadır:

| Hesap                   | Anlamı                                    |
| ----------------------- | ----------------------------------------- |
| `buyer_payments`        | Alıcılardan gelen tahsilat (kaynak, eksi) |
| `escrow`                | Kuruluşta bloke bekleyen tutar            |
| `seller_available:<id>` | Satıcının çekilebilir bakiyesi            |
| `seller_payouts:<id>`   | Satıcıya yapılan aktarımlar (5e)          |
| `platform_commission`   | Komisyon ve hizmet bedeli                 |
| `shipping`              | Kargo firmasına ödenecek kargo ücretleri  |
| `refunds`               | Alıcıya iade edilen tutarlar              |

Kayıt (`JournalEntry`) satırlarının (`Posting`) toplamı sıfırdır. Satır tutarı hesabın bakiyesindeki değişimdir (artı artış, eksi azalış). Bakiye saklanmaz, satırların toplamıdır.

- Bloke: `buyer_payments −toplam`, `escrow +toplam`.
- Serbest bırakma: `escrow −toplam`, `seller_available +kalan`, `platform_commission +(komisyon + alıcı bedeli)`, `shipping +kargo`.
- İade: `escrow −toplam`, `refunds +toplam`.

Bütünlük iki katmanda korunur:

- Servis yazmadan önce dengeyi, para birimini ve en az iki satırı denetler. Aynı anahtarla ikinci kayıt yazılmaz.
- Veritabanı tetikleyicileri:
  - ertelenmiş kısıt tetikleyicisi COMMIT'te her kaydın toplamının sıfır olduğunu ve tek para birimi kullanıldığını denetler;
  - kayıt ve kayıt satırları güncellenemez ve silinemez;
  - kayıt satırının para birimi hesabınkiyle aynı olmalıdır.

### Tekrar koruması

`IdempotencyKey` tablosu (`scope`, `key`, istek özeti, yanıt) istemci isteklerini (`Idempotency-Key` başlığı, 5c) ve sağlayıcı bildirimlerini (olay kimliği, 5b) korur:

- aynı anahtar ve aynı gövde ilk yanıtı döner, iş tekrar yapılmaz;
- aynı anahtar başka gövdeyle gelirse 422;
- ilk istek sürüyorsa 409;
- iş hata verirse anahtar silinir, istemci tekrar deneyebilir.

## Sonuçlar

- Para hareketi yalnızca durum makinesinden geçer; elle defter kaydı yazan kod yoktur.
- Resmî tatiller iş günü hesabında sayılmıyor; market ayarına tatil takvimi eklenmeli (teknik borç).
- `IdempotencyKey` kayıtlarının temizliği 5c'de zamanlanmış işle eklenir.
- İlan "rezerve" durumu ve satın alma akışı 5c'de.

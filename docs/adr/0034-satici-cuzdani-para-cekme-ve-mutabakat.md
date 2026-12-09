# ADR-0034: Satıcı cüzdanı, para çekme ve günlük mutabakat

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 5e

## Bağlam

Tamamlanan siparişlerde satıcının payı defterde `seller_available:<satıcı>` hesabına geçer
(ADR-0030). Kapıda ödemede komisyon aynı hesaptan düşülür ve hesap eksiye inebilir (ADR-0033).
Satıcının bu tutarı görmesi ve banka hesabına çekebilmesi gerekir. Para platformun hesabından
geçmez: aktarımı ödeme kuruluşu yapar (CLAUDE.md 1.4.2). Ayrıca platform kayıtları ile kuruluşun
kayıtları her gün karşılaştırılmalıdır.

Proje sahibinin kararları (09.12.2026):

- En az çekim tutarı 100 ₺ / 10 €, çekim ücreti yok.
- Onay otomatiktir. Büyük tutarlar (25.000 ₺ / 1.000 € üstü) ve satıcının ilk çekimi personel
  incelemesinden geçer. İnceleme API'si şimdi, yönetim ekranı Faz 8'de.
- Tamamlanan siparişin tutarı hemen çekilebilir; ek bekleme yok.

## Karar

### Cüzdan

- Bakiye saklanmaz, defterden hesaplanır. `GET /v1/me/wallet` şunları döner:
  - `available`: çekilebilir bakiye (eksiyse 0);
  - `debt`: eksi bakiye, yani kapıda ödeme komisyon borcu;
  - `blocked`: emanetteki (kapıda ödeme dışı, açık) siparişlerin satıcı payı toplamı;
  - `pending`: işlenmekte olan çekimler (`seller_payouts:<satıcı>`);
  - `minWithdrawal`, `fee`, `payoutReady` (kuruluş kaydı ve banka hesabı hazır mı).
- `GET /v1/me/wallet/transactions`: çekilebilir bakiye hesabının hareketleri, imleçle sayfalı.
- Borç ayrıca mahsup edilmez: sonraki satışların payı aynı hesaba girdiği için borç kendiliğinden
  kapanır. Bakiye eksiyken çekim yapılamaz.

### Para çekme

- `POST /v1/me/withdrawals { amountMinor }`: KYC 2 ve `Idempotency-Key` zorunlu.
- Denetimler:
  - en az tutar (`payment.errors.withdrawalTooSmall`);
  - kuruluş kaydı etkin ve banka hesabı var (`payment.errors.sellerNotReady`);
  - aynı anda tek açık talep (`payment.errors.withdrawalOpen`);
  - bakiye yeterli (`payment.errors.insufficientBalance`).
- Talep, satıcının kuruluş kaydı satırı kilitlenerek tek işlemde açılır. Eş zamanlı iki talep
  bakiyeyi aşamaz.
- Durumlar: `REVIEW` → `PENDING` → `PAID`; `REVIEW` → `REJECTED`; `PENDING` → `FAILED`.
  - İlk çekim (`payouts.reviewFirst`) veya eşiği aşan tutar (`payouts.reviewAboveMinor`)
    `REVIEW` ile açılır. Diğerleri `PENDING` açılır ve kuyruğa gider.
- Defter (`withdrawal:<id>:<aşama>`, toplam sıfır):
  - talep: `seller_available` −(tutar + ücret), `seller_payouts` +tutar,
    `platform_commission` +ücret;
  - ödendi: `seller_payouts` −tutar, `payouts_sent` +tutar;
  - ret veya başarısız: talep kaydının tersi; tutar çekilebilir bakiyeye döner.
- Aktarım `payment-commands` kuyruğunda `payout` işidir. Kuruluşa `PaymentProvider.payout`
  çekim kimliği idempotency anahtarıyla gider. Kesin ret veya denemelerin tükenmesi çekimi
  `FAILED` yapar. Tarama işi kuyruktan kaybolan `PENDING` çekimleri yeniden kuyruğa koyar.
- Personel uçları (`ADMIN`, ikinci adımlı oturum, market yetkisi):
  - `GET /v1/admin/:market/withdrawals?status=`
  - `POST /v1/admin/:market/withdrawals/:id/approve`
  - `POST /v1/admin/:market/withdrawals/:id/reject { note }`
- Kurallar market ayarındadır (`payments.payouts`).

### Günlük mutabakat

- `PaymentProvider.settlementReport({ market, from, to })` kuruluşun günlük raporunu döner:
  tahsilat, onay, iade ve aktarım kayıtları (`entity`, `reference`, tutar, para birimi).
- Platform tarafı aynı aralıktaki kayıtları üretir: başarılı ödemeler, tamamlanan kuruluş
  komutları ve ödenen çekimler. Anahtar kuruluş referansıdır.
- Karşılaştırma bir önceki yerel günü kapsar. Market saatinde her gün `reconciliationHour`
  (04:00) BullMQ zamanlayıcısıyla çalışır.
- Fark türleri: `MISSING_AT_PROVIDER`, `MISSING_LOCALLY`, `AMOUNT_MISMATCH`. Farklar
  `ReconciliationIssue` tablosuna yazılır, loglanır ve Sentry'ye gider. Otomatik düzeltme yok;
  personel inceler. Aynı gün yeniden çalışırsa çözülmemiş farklar yeniden hesaplanır.
- `GET /v1/admin/:market/reconciliation/issues`: çözülmemiş farklar.
- Geliştirme kuruluşunun raporu yerel kayıtlardan üretilir; fark çıkmaz.

### İlan formu

- Kargo seçiliyken satıcı paket boyutunu (S/M/L, market tarifesiyle) ve kargo ücretini kimin
  ödediğini seçer (`Listing.parcelSize`, `Listing.shippingPayer`).
- Güvenli Öde açıkken "Elinize geçecek tutar" anlık gösterilir. Hesap, ödeme sayfasıyla aynı
  `quoteOrder` fonksiyonundan gelir; gösterilen ile ödenen tutar farklı olamaz (CLAUDE.md 1.3).

### Veritabanı

- Migration `20261217090000_faz5e_wallet_payouts`: `Withdrawal`, `ReconciliationRun`,
  `ReconciliationIssue`, `LedgerAccountType.PAYOUTS_SENT`.

## Sonuçlar

- Satıcı bakiyesi, blokedeki tutarı ve borcunu tek ekranda görebilir. Çekimin her aşaması
  defterde izlenir ve deneme dengesi sıfır kalır.
- İlk çekim ve büyük tutar insan gözünden geçer; hesap ele geçirilmesi ve dolandırıcılık riski
  azalır.
- Kuruluş ile platform kayıtları arasındaki fark ertesi sabah görünür.

## Teknik borç

- Gerçek kuruluş raporu (iyzico/PayTR, Stripe/Mangopay) ve Econt/Speedy kurye aktarım raporu
  sözleşmeyle gelecek.
- İnceleme ve mutabakat ekranları Faz 8 (yönetim paneli). Farkı "çözüldü" işaretleme ucu orada.
- Cüzdan web sayfası 5f'de.

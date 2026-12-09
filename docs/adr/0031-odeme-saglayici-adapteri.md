# ADR-0031: Ödeme sağlayıcı adapter'ı, imzalı webhook ve komut kuyruğu

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 5b

## Bağlam

ADR-0030 sipariş durum makinesini ve defteri kurdu. Para lisanslı ödeme kuruluşunda durur (CLAUDE.md 1.4, Bölüm 4, 6.3): TR'de iyzico/PayTR, BG'de Stripe Connect veya Mangopay. Sözleşmeler şirket üzerinden sonra imzalanacak. Bu yüzden kod sağlayıcıdan bağımsız bir sözleşmeye yazılır ve geliştirmede bir taklit (dev stub) kullanılır.

Gereksinimler:

- Webhook imzası doğrulanır; aynı olay iki kez gelirse tek işlem yapılır.
- Satıcı ödeme alabilmek için kuruluşta alt üye işyeri olmalıdır (KYC + IBAN).
- Durum makinesindeki onay ve iade kararları kuruluşa güvenilir biçimde iletilmelidir; kuruluş geçici olarak ulaşılamaz olsa bile karar kaybolmamalıdır.

## Karar

### Sağlayıcı sözleşmesi

`PaymentProvider` soyut sınıfı: `createSubMerchant`, `charge` (ödeme oturumu ve yönlendirme adresi), `approveItem` (satıcıya aktarım onayı), `refund`, `payout` ve `webhook` (imza doğrulama + `ProviderEvent` birliğine çeviri). Olaylar: `payment.succeeded`, `payment.failed`, `subMerchant.updated`.

`PaymentProviders.for(market)` sağlayıcıyı `PAYMENT_PROVIDER_TR` / `PAYMENT_PROVIDER_BG` ortam değişkeninden seçer. Market ayarındaki `payments.provider` hedef sağlayıcıyı belgeler; kodda market dallanması yoktur.

### Geliştirme taklidi

`DevPaymentProvider`:

- Oturum anahtarı `dev_<market>_<paymentId>`.
- Yönlendirme web'deki `/{locale}/dev-payment/{session}` sayfasına (5f).
- `POST /v1/dev/payments/:session/complete` başarı veya ret olayını üretir ve webhook ucuna imzalı gönderir. 1313 kuruş/cent tutar her zaman reddedilir (test için).
- İmza: `x-argus-dev-signature: t=<ms>,v1=<hex>`, HMAC-SHA256(`t.gövde`), 5 dakika tolerans, sabit zamanlı karşılaştırma. Gizli anahtar `PAYMENT_WEBHOOK_SECRET_TR/BG` (en az 32 karakter).
- Üretimde `ALLOW_DEV_PROVIDERS` olmadan açılmaz (diğer taklitlerle aynı koruma). Dev uçları, market sağlayıcısı taklit değilse 404 döner.

### Webhook gelen kutusu

`POST /v1/payments/webhooks/:market/:provider` herkese açıktır ve hız sınırından muaftır; güvenlik imzadan gelir. İmza ham gövde üzerinden doğrulanır (`rawBody: true`).

- Geçersiz imza: 400 `payment.errors.webhookRejected`. Yanlış sağlayıcı adı: 404.
- Olay `PaymentWebhookEvent` tablosuna (`[provider, eventId]` birincil anahtar) yazılır. İşlenmiş bir olay tekrar gelirse `{ duplicate: true }` ile 200 döner.
- Aynı olay işlenirken ikinci kopya gelirse 60 saniye boyunca 409 döner; sağlayıcı daha sonra yeniden dener. Süre geçmişse işlem yarıda kalmış sayılır ve yeniden işlenir.
- `payment.succeeded`: tutar ve para birimi `Payment` kaydıyla karşılaştırılır, ödeme `SUCCEEDED` olur ve durum makinesinde `paid` olayı uygulanır (meta: `paymentId`, `eventId`).
- Geç veya çift ödeme (sipariş artık `PENDING_PAYMENT` değil ya da başka bir ödeme zaten başarılı): ödeme `late` olarak işaretlenir, defterde iade kaydı ve `REFUND` komutu oluşur. Para kuruluşta kalmaz.

### Komut kuyruğu (outbox)

Durum makinesi kuralları `command: 'APPROVE' | 'REFUND'` taşır. Onay (`approved`, `autoApproved`, `handedOver`) ve iade/iptal olayları, aynı veritabanı işleminde bir `PaymentCommand` satırı yazar (`[paymentId, type]` tekil). İşlem tamamlandıktan sonra komut BullMQ `payment-commands` kuyruğuna eklenir.

- İşçi sağlayıcıyı çağırır; başarıda `DONE` ve `providerRef`, hatada üstel geri çekilmeyle 8 deneme, sonra `FAILED` ve `lastError`.
- Kuyruğa ekleme kaybolursa süpürücü (`PAYMENT_COMMAND_SWEEP_MINUTES`, varsayılan 5) 2 dakikadan eski `PENDING` komutları yeniden kuyruğa koyar.
- Sağlayıcı çağrısı komutun kimliğini idempotency anahtarı olarak gönderir; tekrar çalıştırmak güvenlidir.

### Alt üye işyeri

`GET /v1/me/seller-account` durumu döner. `POST /v1/me/seller-account` (KYC seviye 2) kimlik ve IBAN bilgisini şifre çözülmüş olarak sağlayıcıya gönderir ve `SubMerchant` kaydını oluşturur. Eksik bilgi: `payment.errors.sellerAccountIncomplete`. Satıcısı hazır olmayan siparişte ödeme başlatılamaz: `payment.errors.sellerNotReady`.

### Tablolar

Migration `20261214090000_faz5b_payments`: `Payment`, `SubMerchant`, `PaymentWebhookEvent`, `PaymentCommand` ve ilgili enum'lar.

## Sonuçlar

- Gerçek sağlayıcı eklemek yalnızca yeni bir `PaymentProvider` alt sınıfı ve ortam değişkeni değeri gerektirir; webhook, defter ve durum makinesi değişmez.
- Onay ve iade kararları durum geçişiyle aynı işlemde saklanır; kuruluş ulaşılamaz olsa da kaybolmaz.
- Webhook'lar tekrar ve eş zamanlı teslime karşı güvenlidir.

## Teknik borç

- Gerçek sağlayıcılar yok: iyzico/PayTR (TR), Stripe Connect/Mangopay (BG). Her birinin kendi imza şeması (`webhook`) ve alt üye akışı (Stripe'ta barındırılan onboarding) yazılacak.
- `FAILED` komutlar için yönetici ekranı ve uyarı yok (Faz 8 admin).
- Kuruluş raporlarıyla günlük mutabakat 5e'de.
- Webhook gelen kutusu için saklama süresi ve temizlik işi yok.

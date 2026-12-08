# ADR-0025: Mesajlarda dolandırıcılık önleme

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 4b

## Bağlam

Pazaryerlerinde dolandırıcılık çoğu zaman sohbette başlar (CLAUDE.md 1.3). Yaygın yöntemler:

- alıcıyı IBAN ile ön ödemeye ikna etmek;
- WhatsApp veya Telegram'a taşımak;
- sahte "güvenli ödeme" sayfası bağlantısı göndermek.

Faz 4 bu bulguları tespit etmek ister. Bulgu olan mesajın üstünde bir uyarı bandı çıkar. Tekrar eden ihlalde hesap kısıtlanır. Yalnızca platform bağlantıları doğrudan açılır.

İlanlardaki iletişim bilgisi tespiti Faz 2'de yazıldı (ADR-0014, `moderation/contact.ts`). Mevcut kapsamı:

- TR ve BG telefonu ile IBAN;
- e-posta, bağlantı ve kullanıcı adı.

Bu tespit her iki market için de çalışır.

## Karar

### Tarama

Her metin mesajı gönderilirken taranır (`fraud-scanner.ts`). Mesaj engellenmez. Bulgular `Message.warnings` alanında saklanır ve iki tarafa da gösterilir.

| Uyarı         | Ne yakalar                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------- |
| `iban`        | Geçerli IBAN (mod-97; TR, BG ve komşu ülkeler) veya "IBAN:" sonrası rakam dizisi              |
| `phone`       | TR ve BG cep/sabit, uluslararası (+90, +359, 00...)                                           |
| `email`       | E-posta, "at/nokta" ile gizlenmiş yazım dahil                                                 |
| `social`      | "instagram: ad", @kullanıcıadı                                                                |
| `messenger`   | wa.me, t.me, viber; "whatsapp/telegram/viber/вайбър" sözcükleri; uygulama etiketli numara     |
| `paymentLink` | Ödeme görünümlü veya platform adını taşıyan yabancı alan adı; ödeme sözcüğüyle gelen bağlantı |

Bağlantılar üç gruba ayrılır:

- **Platform:** `MARKET_HOSTS` alan adları ve alt alan adları. Yok sayılır.
- **Ödeme bağlantısı:** iki koşuldan biri yeter.
  - Alan adında `pay`, `odeme`, `guvenli`, `secure`, `checkout`, `iyzico` gibi bir parça var.
  - Alan adı platform adını taşıyor ama platformun değil (`argus-destek.com`, `argus.com.tr.xyz`). Platform adı `MARKET_HOSTS` değerinden çıkarılır, kodda yazmaz.
  - Mesajda üç dilde bir ödeme sözcüğü var ("öde", "güvenli", "pay", "плащане"). Bu durumda sıradan bir bağlantı da ödeme bağlantısı sayılır.
- **Diğer:** uyarı bandı çıkmaz. Arayüz bu bağlantıyı ara sayfadan açar.

### İhlal ve kısıtlama

Market ayarı `messaging.fraud` şu değerleri tutar:

- **`strikeKinds`:** ihlal sayılan uyarılar. Varsayılan `iban`, `paymentLink`, `messenger`, `email`, `social`.
  - Telefon uyarı bandı çıkarır ama ihlal sayılmaz. Araç ve emlakta elden satış için numara paylaşmak olağandır.
- **`strikeWindowDays`:** 7 gün içinde
- **`restrictAfter`:** 5 farklı sohbette ihlal eden hesap kısıtlanır. Aynı sohbette tekrar tek sayılır; böylece bir pazarlıkta birkaç kez yazılan numara hesabı kapatmaz.
- **`restrictHours`:** kısıtlama 72 saat sürer.

İhlal kaydı (`MessagingStrike`) gönderenin kendi marketinde tutulur. Pazarlar arası sohbette de sayaç aynı işler.

Kısıtlanan hesabın durumu şöyle değişir:

- `status = RESTRICTED` olur ve `restrictedUntil` dolar.
- Hesap okuyabilir ve giriş yapabilir.
- Mesaj ve teklif gönderemez: 403 `messaging.errors.restrictedTemporary`, kalan saat yanıtta.
- Süre dolunca kısıtlama ilk gönderme denemesinde kalkar. Zamanlanmış iş yok.
- Kısıtlama ve kaldırılması denetim kaydına yazılır (`messaging.restricted`, `messaging.restriction_lifted`). Kayıtta mesaj metni yok.

Kısıtlama yalnızca etkin hesaba uygulanır. Şu durumlardaki hesaplara dokunulmaz:

- personelin süresiz kısıtlaması (`restrictedUntil` boş);
- askıya alınmış hesap.

Süre içinde ihlal sürerse, kısıtlama kalktıktan sonraki ilk ihlal yeniden kısıtlar.

### Dış bağlantı ara sayfası

Web'deki `/{locale}/external-link?url=` sayfası şunları yapar:

- Hedef alan adını belirgin biçimde gösterir.
- Kart bilgisi, şifre ve kod girilmemesi uyarısını gösterir.
- Hedefe `rel="noopener noreferrer nofollow ugc"` ve `referrerPolicy="no-referrer"` ile gider.
- Yalnızca http ve https kabul eder. Kullanıcı bilgisi taşıyan adres (`user:pass@`) reddedilir.
- Platform adresi ise doğrudan yönlendirir.

Mesajlardaki bağlantılar 4d'de `outboundHref` ile bu sayfaya bağlanır.

## Sonuçlar

- Tespit yanlış pozitif verebilir. Bu yüzden mesaj engellenmez, yalnızca uyarı gösterilir. Kısıtlama için ihlal farklı sohbetlerde tekrarlanmalıdır.
- Yasaklı ürün kuralları (ADR-0014) mesajlara uygulanmaz. Bunlar ilan içindir; mesajda şikâyet akışı yeterli.
- Fotoğraftaki yazı (OCR) taraması mesaj fotoğraflarıyla birlikte 4d'de eklenecek.
- Kısıtlanan kullanıcıya bildirim 4e'de, personelin kısıtlamayı kaldırması 4f'de.
- Eşik ve süreler market ayarındadır. Faz 8'de admin panelinden değişecek.

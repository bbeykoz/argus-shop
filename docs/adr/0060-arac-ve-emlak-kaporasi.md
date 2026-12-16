# ADR-0060: Araç ve emlak kaporası

- **Durum:** Kabul edildi
- **Tarih:** 12.12.2026
- **Faz:** 8h

## Bağlam

Araç ve emlakta satışın kendisi platform dışında, noterde veya tapuda yapılır. Tutarlar yüksektir ve devir resmî bir işlemdir. Tam tutarlı güvenli ödeme (ADR-0030) bu kategorilerde iki sorun çıkarır:

- Kargo veya elden teslim kodu yoktur: "teslim" noter/tapu işlemidir.
- Alıcı yüz binlerce lirayı haftalarca bloke etmek istemez; komisyon da bu tutarlarda caydırıcıdır.

Piyasadaki alışkanlık kaporadır: alıcı küçük bir tutar öder, satıcı ilanı başkasına satmaz, taraflar randevuda buluşur. Kapora elden veya IBAN ile verildiğinde dolandırıcılık riski yüksektir (CLAUDE.md 1.3).

Proje sahibinin kararları (12.12.2026):

- **Tutar:** satıcı ilanda belirler; alt ve üst sınır market ayarındadır.
- **Serbest bırakma:** satıcı noter/tapu randevusunu girer. Randevudan sonra alıcı onaylar veya süre dolunca kapora satıcıya geçer.
- **Vazgeçme:** alıcı vazgeçerse kapora satıcıya geçer; satıcı vazgeçerse (veya süresinde randevu girmezse) alıcıya iade edilir.
- **Ücret:** alıcıdan sabit hizmet bedeli; satıcıdan komisyon alınmaz.
- **Kapsam:** kapora kategorilerinde tam tutarlı güvenli ödeme kapanır, yerine kapora gelir.

## Karar

### Yapılandırma

`markets.config.ts` içinde market başına `deposit`:

| Alan                 | TR                        | BG       |
| -------------------- | ------------------------- | -------- |
| `categories`         | `vehicles`, `realEstate`  | aynı     |
| `minBps` / `maxBps`  | %1 / %10                  | aynı     |
| `minMinor`           | 1.000 ₺                   | 50 €     |
| `maxMinor`           | 250.000 ₺                 | 12.500 € |
| `buyerFeeMinor`      | 250 ₺                     | 15 €     |
| `buyerKycLevel`      | 2 (kimlik doğrulandı)     | 2        |
| `appointmentDays`    | 14 (randevu girme süresi) | 14       |
| `maxAppointmentDays` | 30 (ödemeden itibaren)    | 30       |
| `releaseHours`       | 72                        | 72       |
| `maxReschedules`     | 2                         | 2        |

Kategoriler anahtarla eşleşir ve alt kategorileri kapsar (`isDepositCategory`). Kapora aralığı fiyatın oranlarıdır, mutlak sınırlarla kesilir (`depositBounds`). Çok yüksek fiyatta alt sınır da üst sınıra iner. Çok düşük fiyatta (mutlak alt sınır oranın üst ucunu aşıyorsa) kapora alınamaz.

### İlan

- `Listing.depositMinor` (CHECK > 0). Emlak ilanında da Güvenli Öde seçilebilir (`safePaymentAllowed`); kapora kategorisinde Güvenli Öde "kapora alıyorum" demektir.
- Tam doğrulamada (`assertComplete`): kapora kategorisinde Güvenli Öde açıksa kapora zorunlu ve sınırlar içinde. Kategori dışında veya Güvenli Öde kapalıyken kapora girilemez; Güvenli Öde kapanınca kapora silinir. Fiyat değişikliği kaporayı yeniden doğrular.
- Herkese açık görünümde `deposit` (Güvenli Öde açıksa).

### Sipariş

- Yeni teslim şekli `Fulfillment.DEPOSIT`. Kapora kategorisinde başka teslim şekli `payment.errors.depositOnly` (409) ile reddedilir. Kapora tutarı ilanda sabittir: teklif (`offerId`) kabul edilmez; pazarlıkla belirlenen fiyat noterde/tapuda ödenir.
- Alıcı KYC 2 ister (`kyc.errors.levelRequired`, 403).
- Döküm (`quoteDeposit`): ürün = kapora, kargo yok, alıcı hizmet bedeli sabit, satıcı komisyonu sıfır, satıcıya kaporanın tamamı.
- İlan siparişle rezerve edilir (diğer fiziksel siparişlerdeki gibi).

### Durum makinesi

Mevcut kurallar mümkün olduğunca yeniden kullanılır. "Teslim" randevu saatinin geçmesidir:

| Olay                        | Geçiş                        | Kim            | Not                                                                  |
| --------------------------- | ---------------------------- | -------------- | -------------------------------------------------------------------- |
| `paid`                      | PENDING_PAYMENT → PAID       | sağlayıcı      | `autoRefundAt = paidAt + appointmentDays`                            |
| (randevu)                   | PAID → PAID                  | satıcı         | Geçiş değil: `PUT /v1/orders/:id/appointment`, `autoRefundAt` kalkar |
| `autoRefunded`              | PAID → REFUNDED              | sistem         | Randevu girilmedi: hizmet bedeliyle tam iade                         |
| `cancelledBySeller`         | PAID → REFUNDED              | satıcı         | Satıcı vazgeçti: tam iade                                            |
| `appointmentPassed`         | PAID → DELIVERED             | sistem         | `appointmentAt` geçti; onay süresi `releaseHours`                    |
| `approved` / `autoApproved` | DELIVERED → COMPLETED        | alıcı / sistem | Kapora satıcıya, ilan satıldı                                        |
| `depositForfeited`          | PAID, DELIVERED → COMPLETED  | alıcı          | Alıcı vazgeçti: kapora satıcıya, ilan yeniden yayında                |
| `issueReported`             | DELIVERED → REFUND_REQUESTED | alıcı          | Uyuşmazlık (ADR-0044)                                                |

`cancelledByBuyer` kaporada kapalıdır: alıcının vazgeçmesi iade değildir. Defter kayıtları mevcut kurallardır: tamamlanma `releaseLines` (hizmet bedeli komisyon hesabına), iade `refundLines`.

Randevu bir durum geçişi değildir. Makinenin tekrar koruması aynı olayla kendi durumuna dönen geçişi tekrar sayar; randevu değişikliği ise birden çok kez yapılabilmelidir. Randevu iyimser kilitle (`version`) yazılır ve `appointmentSet` / `appointmentChanged` sipariş olayı olarak (IP, tarayıcı, tarih ve tür) kaydedilir. Kurallar:

- Yalnızca satıcı, yalnızca PAID'de.
- Tarih şimdiden sonra ve en geç `paidAt + maxAppointmentDays`.
- Randevu saati gelene kadar `maxReschedules` kez değiştirilebilir (`payment.errors.rescheduleLimit`).
- Tür `NOTARY` veya `LAND_REGISTRY`; yer notu (en çok 200 karakter) iki tarafa gösterilir.

### Uyuşmazlık

Kaporada sebepler `DEAL_NOT_COMPLETED` (randevuda satış olmadı) ve `NOT_AS_DESCRIBED`. "Satış olmadı"da kanıt isteğe bağlıdır. İade kargosu yoktur: satıcı kabul ederse iade doğrudan yapılır. Hakemin kısmi iade bölüşümü (ADR-0046) aynen çalışır.

### Zamanlayıcılar ve bildirimler

- Tarama: `appointmentPassed` (PAID, DEPOSIT, `appointmentAt <= now`) ve randevudan `reminderHours` önce iki tarafa bir kez hatırlatma (`appointmentReminderAt`). Hatırlatma penceresinin içine girilen randevu ayrıca hatırlatılmaz.
- Yeni bildirimler: `depositPaid` (satıcı; SMS dahil; kaporada `orderPaid` gitmez), `depositAppointment` (alıcı), `depositAppointmentSoon` (iki taraf), `depositDue` (alıcı, randevu geçti), `depositForfeited` (satıcı). Onay süresi hatırlatması (`approveDeadlineSoon`) kaporada da gider.
- Bildirimlerde randevu tarihi yoktur (şablonlar tarih değeri taşımıyor); ayrıntı sipariş sayfasındadır.

### Web (8h-2)

- **Sihirbaz:** teslimat adımında kapora kategorisinde Güvenli Öde kutusu "Kapora ile satış" olur. İşaretlenince tutar alanı açılır. Aralık ipucu fiyattan hesaplanır (`depositBounds`). Aralık dışı veya çok düşük fiyat istemcide uyarılır; sunucu yeniden denetler.
- **İlan sayfası:** düğme "<tutar> kapora öde" olur ve altında kalan tutarın noterde/tapuda ödeneceği notu yer alır. Teslim seçenekleri `checkoutFulfillments` ile kategoriye göre belirlenir: kapora kategorisinde yalnızca `DEPOSIT`, o da kapora girilmişse.
- **Ödeme sayfası:** başlık "Kapora öde". Adres yok. Kurallar kutusunda randevu süresi, onay süresi, vazgeçme ve iade anlatılır. Dökümde kapora ve hizmet bedeli var. KYC 2 eksikse hata mesajında Doğrulama sayfasına bağlantı verilir.
- **Sipariş sayfası:**
  - Randevu kartı iki tarafa gösterilir: tür, tarih-saat (market saat dilimi), yer notu ve kurallar.
  - Satıcıya randevu formu gösterilir: `datetime-local` market saat diliminde, en erken şimdi, en geç `paidAt + maxAppointmentDays`. Kalan değişiklik hakkı yazılır.
  - Alıcıya "Satış gerçekleşti, onayla", sorun bildir ve onaylı "Satıştan vazgeç" gösterilir.
  - İlerleme adımları Kapora → Randevu → Onay → Tamam şeklindedir. Süre satırı randevu girme süresi, randevu saati veya onay süresidir.
- **Uyuşmazlık formu:** kaporada "satış olmadı" (kanıtsız) ve "ilandan farklı" seçilebilir.
- **Finans raporu:** teslim şekli sütununda "Kapora".

Duvar saati dönüşümü (`zonedDateTime`, `toLocalInput`) `Intl` ile yapılır, ek kütüphane gerekmez. Yaz saati geçişinde iki adımda düzeltilir.

KYC 2 projenin seviye modelindeki anlamıyla kullanılır: kimlik ve doğrulanmış IBAN (ADR-0007). Kapora alıcısı için IBAN istemek fazladan bir adımdır, ama ayrı bir "yalnızca kimlik" seviyesi açmak yerine mevcut model korundu.

## Sonuçlar

- Araç ve emlakta platform içi ödeme kaporayla sınırlı kalır; yüksek tutar platformdan geçmez, komisyon tartışması olmaz. Gelir alıcının sabit hizmet bedelidir.
- Sipariş durumları ve defter değişmeden kalır; kapora mevcut onay, iade ve uyuşmazlık akışlarını kullanır.
- Güvenli Öde'li mevcut araç ilanları kapora girilene kadar satın alınamaz; düzenlemede kapora istenir.
- Randevu bir resmî kayıtla doğrulanmaz. Satış olup olmadığına alıcının onayı, sorun bildirimi ve gerekirse hakem karar verir.

## Hukuki notlar

Teknik planlama içindir, hukuki danışmanlık değildir:

- Türk Borçlar Kanunu md. 177–178: alıcı vazgeçince kaporanın satıcıda kalması "cayma parası" niteliğindedir. Kullanım koşullarında açıkça yazılmalıdır.
- Noterlerin araç satışında kullandığı güvenli ödeme sistemi ile ilişki ve kaporanın satış bedelinden düşülmesi hukukçu ve noterlik uygulamasıyla netleştirilmelidir.
- BG'de kapora (задатък, halk arasında капаро; Закон за задълженията и договорите чл. 93) benzer işler. Tüketici hukuku açısından kurumsal satıcılardan (galeri, emlak ofisi) alınan kaporanın cayma hakkıyla ilişkisi ayrıca incelenmelidir.

# ADR-0041: Aracılı devir ve sipariş sohbeti

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 6e

## Bağlam

Hesap satışında satıcı ilanda aracılı devri seçebilir (%10 komisyon, ADR-0040). Faz 6
kararına göre aracılı devirde bir destek görevlisi, alıcı ve satıcıyla platform içi üçlü sipariş
sohbetinde devri yönetir. 6d'de aracılı ve aracısız devir aynı akışla yürüyordu; yalnızca
komisyon farklıydı.

Proje sahibinin kararları (10.12.2026):

- Satıcının ilettiği bilgileri önce destek görevlisi doğrular. Bilgiler ancak doğrulamadan sonra
  alıcıya açılır.
- Destek doğrulaması için ayrı bir süre vardır. Doğrulanmazsa sipariş otomatik iade edilir.
- Üçlü sohbet yalnızca aracılı siparişlerde açılır. Diğer sorunlar Faz 7 uyuşmazlık ve Faz 8
  destek talebi sürecinde çözülür.
- Destek görevlisinin kuyruk ve sohbet ekranları 6e'de admin panelinde yapılır. Alıcı ve satıcı
  ekranları 6g'de.

## Karar

### Rol

- Yeni personel rolü `SUPPORT` (destek görevlisi). Rol CLI ile verilir (`grant-role`).
- ADMIN her rolü kapsar. Market yetkisi ve 2FA, StaffGuard'ın her istekteki denetimiyle aynıdır
  (ADR-0010).

### Durum makinesi

- `accountDelivered` artık yalnızca aracısız devirde geçerlidir.
- Yeni olay `accountSubmitted` (satıcı, `PAID` → `PAID`):
  - Bilgiler şifreli yazılır (`accountEnc`, ADR-0040 ile aynı).
  - `accountSubmittedAt` yazılır.
  - Kargolama süresi kalkar: görevli doğrularken alıcı iptal edemez.
  - Otomatik iade zamanı yeniden kurulur: şimdi + `digital.mediationVerifyHours` (24 saat,
    market ayarı).
- Doğrulanana kadar satıcı bilgileri düzeltebilir. Düzeltme geçiş değildir: yalnızca şifreli
  veri güncellenir, süre uzamaz.
- Yeni olay `mediationVerified` (görevli, `PAID` → `DELIVERED`):
  - Koşulu: satıcı bilgileri iletmiş olmalı.
  - Teslim etkileri aynıdır: ilan satıldı, onay süresi 48 saat.
  - Alıcı bilgileri görür; kontrol listesi ve 14 günlük kazanç bekletme 6d'deki gibi.
- Yeni olay `mediationRejected` (görevli, `PAID` → `REFUNDED`):
  - İade defter kaydı, kuruluşa `REFUND` komutu, ilan yeniden yayına.
- Bildirimler:
  - Doğrulama ve aracısız devir alıcıya `orderDelivered` gönderir.
  - Ret iki tarafa `orderCancelled` gönderir.

### Üstlenme

- Kuyruk `GET /v1/admin/:market/mediation`:
  - `view=open`: sahipsiz, ödenmiş aracılı siparişler; en eski önce.
  - `view=mine`: görevlinin süren işleri.
- `POST .../:id/claim`: koşullu güncellemeyle yapılır, aynı anda tek görevli üstlenebilir.
  İkincisi 409 `digital.errors.alreadyClaimed` alır.
- `POST .../:id/release`: siparişi bırakır. Üstlenen görevli veya ADMIN yapabilir.
- Görevli kendi marketinin veritabanındadır. Sipariş `supportId` ve `supportMarket` alanlarıyla
  görevliyi taşır.
- Yazan işlemler yalnızca üstlenen görevliye açıktır. Diğerleri 403 `digital.errors.notClaimed`
  alır. Yazan işlemler: ileti, bilgi görüntüleme, doğrulama, ret.
- Aracısız sipariş ve başka marketin kimliği personel için 404'tür.

### Bilgi görüntüleme

- `GET .../:id/account` (`no-store`) satıcının ilettiği bilgileri döner.
- Her gösterim `DigitalCodeView` tablosuna görevlinin kimliğiyle ve denetim kaydına
  (`support.account_viewed`) yazılır.
- Alıcının ilk görüntüleme zamanı (`codesViewedAt`) değişmez.

### Sohbet

- Yeni tablo `OrderMessage`, siparişin marketinde. Taraf BUYER, SELLER veya SUPPORT; sistem
  iletisinde boş.
- Uçlar:
  - Alıcı ve satıcı için `GET/POST /v1/orders/:id/chat`.
  - Görevli için `GET/POST /v1/admin/:market/mediation/:id/messages`.
- Metin, sohbet mesajlarıyla aynı kurallara uyar:
  - Normalleştirilir, en çok 2000 karakter.
  - Dolandırıcılık tarayıcısının uyarıları (IBAN, telefon, dış bağlantı) iletiyle saklanır.
  - Uyarılar ihlal sayacını artırmaz, çünkü görevli sohbettedir.
- Yazılabilen durumlar `PAID`, `DELIVERED`, `REFUND_REQUESTED`. Sipariş kapanınca sohbet salt
  okunur olur.
- Sistem iletileri `digital.chat.system.*`:
  - Görevli üstlendi veya bıraktı.
  - Bilgiler iletildi veya güncellendi.
  - Doğrulandı veya reddedildi.
- Ret gerekçesi (10–1000 karakter) iadeden önce görevlinin iletisi olarak yazılır.
- Yeni ileti üç tarafa gerçek zamanlı olayla gider: `order:message`, okuyanın bakışıyla `mine`.
- Görevlinin iletisi alıcı ve satıcıya `orderChatMessage` bildirimi üretir. Bildirim uygulama
  içi ve anlık gider; e-posta yoktur.
- KVKK: hesap silinince kullanıcının bütün marketlerdeki sipariş sohbeti iletileri içeriksizleşir.
  İleti yeri kalır, sipariş mali kayıt olarak kalır.

### Admin paneli

- Menüde "Aracılı devir" (SUPPORT).
- Kuyruk sayfası iki sekmeli.
- Sipariş sayfasında:
  - Sohbet ve ileti formu.
  - Durum ve süreler.
  - Üstlen, bırak, doğrula, reddet işlemleri.
  - "Hesap bilgilerini göster": bilgiler sayfada saklanmaz, her basışta yeniden okunur ve
    kaydedilir.
- Admin panelinde gerçek zamanlı yayın yok: sayfa işlemden sonra yenilenir.

## Sonuçlar

- Alıcı, aracılı devirde hesap bilgisini ancak görevli doğruladıktan sonra görür.
- Görevli doğrulamazsa 24 saatte para alıcıya döner.
- Görevli hesap bilgisini görebilir. Bu erişim gerekçeli ve kayıtlıdır, sadece üstlenilen
  siparişte mümkündür.
- Sohbet altyapısı Faz 7 uyuşmazlık ekranlarında yeniden kullanılabilir.

## Açık konular

- Alıcı ve satıcının sohbet ve devir ekranları 6g'de.
- Admin paneline gerçek zamanlı sohbet ve görevliye yeni iş bildirimi.
- Görevlinin bilgi görüntüleme kayıtlarının saklama süresi KVKK politikasıyla belirlenecek.

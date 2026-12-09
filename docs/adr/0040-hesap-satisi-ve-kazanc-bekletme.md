# ADR-0040: Hesap satışı ve kazanç bekletme

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 6d

## Bağlam

FAZLAR.md'ye göre oyun hesabı satışında hesap bilgileri platform içinde şifreli iletilir. Alıcıya
e-posta ve şifre değiştirme kontrol listesi gösterilir. Onay süresi daha uzundur ve hesabın geri
alınmasına karşı bir uyuşmazlık penceresi vardır. Kategori, oyunların kullanım koşulları
incelenene kadar kapalıydı.

Proje sahibinin kararları:

- 09.12.2026:
  - Hesap satışı açık; hukuki risk proje sahibindedir.
  - Market bazında oyun yasak listesi tutulur.
  - Aracısız devirde komisyon %6, aracılı devirde %10'dur.
- 10.12.2026:
  - Aracılık seçimini satıcı ilanda yapar. Komisyonu satıcı öder.
  - Onay süresi 48 saattir.
  - Tamamlanan siparişin kazancı 14 gün bekler. Bu sürede alıcı hesabın geri alındığını
    bildirirse para bloke kalır; uyuşmazlık Faz 7'de çözülür.
  - Yasak liste boş başlar.

## Karar

### Katalog ve ilan

- `digital.gameAccount` tohumda açık.
  - Tohum yalnızca yeni kategori oluşturur. Mevcut veritabanlarında kategori yönetim panelinden
    açılır.
- Kategori, üst kategorinin `deliveryType` alanını tek seçenekle ezer: `account` (hesap devri).
- Yeni alan `mediation`: `direct` veya `mediated`. Zorunlu ve süzülebilir.
- Market ayarı `digital.accountBannedGames` (`game` seçenek değerleri):
  - Listedeki oyunun hesap ilanı yayına çıkamaz. Hata 422 `digital.errors.gameBanned`.
  - Sipariş de açılamaz. Hata 409.

### Komisyon

- Yeni market ayarı `payments.mediatedCategoryFees`. Aracılı işlemde bu ayar kategori istisnasının
  üzerine yazılır.
- Varsayılanlar:
  - `categoryFees['digital.gameAccount']`: %6.
  - `mediatedCategoryFees['digital.gameAccount']`: %10.
- Aracılık sipariş anında ilandan `Order.mediated` alanına yazılır. Oran siparişte dondurulur,
  çünkü tutar dökümü siparişte saklanır.
- 6f'de bu oranlar veritabanından da okunacak (yönetim paneli).

### Sipariş ve devir

- Hesap tektir: adet 1. Sipariş ilanı fiziksel üründeki gibi rezerve eder.
  - `reserveStock` teslim türüne göre ayrılır: kodlar, sayaç veya ilan.
  - `settleListing` stok yardımcısına taşındı.
  - Teslimde ilan satıldı olur, iptal veya iadede yeniden yayına girer.
- Yeni olay `accountDelivered`: `PAID` durumundan `DELIVERED` durumuna geçer; yalnızca satıcı
  uygular.
  - Uç: `POST /v1/orders/:id/account`.
  - Gövde: `login` ve `password` zorunlu; `email`, `emailPassword` ve `notes` isteğe bağlı.
  - Bilgiler `DigitalCrypto` ile `account:<sipariş>` bağlamında şifrelenip `Order.accountEnc`
    alanına yazılır. Başka siparişe taşınan şifreli veri açılmaz.
  - Onay süresi `approveHours.account` (48 saat).
- `GET /v1/orders/:id/account` yalnızca alıcıya açıktır. Yanıt `no-store`.
  - Her gösterim `DigitalCodeView` tablosuna kaydedilir; ilk gösterim `codesViewedAt` alanına
    yazılır.
  - Yanıt kontrol listesinin maddelerini de döner: şifre, e-posta, iki adımlı doğrulama,
    kurtarma bilgileri, oturumlar. Metinleri `digital.accountChecklist.*` anahtarlarındadır.
- `POST /v1/orders/:id/account/checklist`: alıcı bilgileri gördükten sonra listeyi onaylar.
  - `approved` olayının koşulu: hesap devrinde liste onaylanmadan alıcı onayı 409
    `digital.errors.checklistRequired` döner.
  - 48 saatte otomatik onay liste onayı olmadan da gerçekleşir.

### Kazanç bekletme

- Önceki davranış: tamamlanma, emanetten satıcıya defter kaydı yazar ve kuruluşa `APPROVE`
  komutu gönderir.
- Hesap satışında ikisi de yapılmaz. Bunun yerine `payoutReleaseAt` = tamamlanma +
  `digital.accountPayoutHoldDays` (14 gün) yazılır. Para kuruluşun havuzunda, bloke kalır;
  platform parayı tutmaz.
- Zamanlayıcı süresi dolan siparişte `OrderTransitions.releasePayout` çağırır. Tek işlemde:
  - Defter kaydı yazılır (`order.payoutReleased`, aynı satırlar).
  - `APPROVE` komutu oluşur.
  - `payoutReleased` olayı kaydedilir.
  - Koşullu güncelleme sayesinde ikinci çağrı bir şey yapmaz.
- `POST /v1/orders/:id/account/recovery`: alıcı bekleme süresinde hesabın geri alındığını bildirir.
  - `payoutHeldAt` yazılır, olay `accountRecoveryReported` kaydedilir, satıcıya
    `orderIssueReported` bildirimi gider.
  - Zamanlayıcı bu siparişi bırakmaz. Çözüm Faz 7'de.
  - Süre geçtiyse 409 `digital.errors.recoveryWindowClosed`.
- Cüzdanda bekleyen kazanç "blokede" tutarında görünür.
- Sipariş görünümünde `digital.payout` (`releaseAt`, `releasedAt`, `heldAt`) ve `mediated`
  alanları yer alır.
- Yeni işlem anahtarları:
  - Satıcı: `deliverAccount`.
  - Alıcı: `account`, `checklist`, `recovery`.

## Sonuçlar

- Satıcı hesabı geri alırsa alıcının parası 14 gün boyunca kuruluşta güvendedir.
- Komisyon geliri hesap satışında bırakmada deftere geçer.
- Aracılı devirde destek görevlisinin rolü ve üçlü sohbet 6e'de. Bu adımda aracılı ve aracısız
  devir aynı akışla yürür, yalnızca komisyon farklıdır.
- Web ekranları 6g'de.

## Açık konular

- Yasak listesi oyun adlarıyla hukuki inceleme sonrası doldurulacak.
- Geri alma bildiriminin incelenmesi, iade ve kısmi iade Faz 7'de.
- Hesap bilgisi gösterim kayıtlarının saklama süresi KVKK politikasıyla belirlenecek.

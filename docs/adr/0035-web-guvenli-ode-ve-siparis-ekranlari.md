# ADR-0035: Web'de Güvenli Öde, sipariş ekranları ve elden teslim kodu

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 5f

## Bağlam

Faz 5'in API tarafı hazır: sipariş durum makinesi, defter, ödeme kuruluşu adaptörü, kargo,
elden teslim kodu, kapıda ödeme ve cüzdan (ADR-0030–0034). Web'de güvenli ödeme düğmesi kapalıydı
ve satın alma, sipariş takibi ve teslim ekranları yoktu.

Proje sahibinin kararları (09.12.2026):

- Güvenli ödeme TR ve BG'de açılır (`payments.enabled: true`). Üretimde geliştirme sağlayıcısı
  `ALLOW_DEV_PROVIDERS` olmadan zaten çalışmaz; gerçek kuruluş sözleşmeyle gelir.
- Elden teslimde alıcı satıcının QR kodunu kamerayla okutur; tarayıcı desteklemiyorsa 6 haneli
  PIN girer.
- Sipariş bildirimlerinde uygulama içi ve e-posta kilitli, push ve SMS isteğe bağlı (5g).
- 5f satın alma ve sipariş ekranları; cüzdan sayfası, bildirimler ve Faz 5 kapanışı 5g.

## Karar

### Satın alma

- Yeni yol `/satin-al/[ilan]` (bg `/kupi/...`, en `/buy/...`). Kabul edilen teklif `?offer=`
  ile aynı sayfaya gelir; teklif sayfasındaki "Güvenli Öde" düğmesi buraya gider.
- İlan sayfasındaki düğme yalnızca aynı markette, ilan yayında, Güvenli Öde açık ve kullanıcı
  satıcı değilse görünür (`canSafePay`).
- Satın alınabilir teslim şekli olmayan ilanda (şimdilik yalnızca dijital) düğme yerine
  "yakında" notu görünür.
- Teslim şekilleri ilanın teslim seçeneklerinden gelir. Kapıda ödeme markette açıksa kargolu
  ilanlarda eklenir. Dijital teslim Faz 6'da; o zamana kadar dijital ilan satın alınamaz.
- Tutar dökümü her seçimde API'nin `POST /v1/orders/quote` ucundan gelir; istemcide hesap yapılmaz.
  Düğmedeki tutar tahsil edilecek tutardır (CLAUDE.md 1.3: gösterilen = ödenen).
- Adres: market adres modeli (il → ilçe, област → град; `Place`) veya BG'de kargo ofisi ya da
  dolap kodu. Haritalı ofis seçici Faz 9'da.
- `Idempotency-Key` sayfa çizilirken sunucuda üretilir ve formda gizli alanla gider. Çift
  tıklama veya yeniden gönderim tek sipariş açar. Doğrulama hatasında API anahtarı siler; aynı
  anahtarla düzeltilmiş istek gönderilebilir.
- Sipariş açılınca ödeme kuruluşunun sayfasına yönlendirilir. Yönlendirme adresi API'den gelir
  ve yalnızca `http(s)` kabul edilir. Kapıda ödemede doğrudan sipariş sayfasına gidilir.
- Kart bilgisi Argus'tan geçmez: kart formu kuruluşun sayfasındadır.

### Geliştirme ödeme sayfası

- `/{locale}/dev-payment/{oturum}` yolu API'deki taklitle aynıdır. Sayfada "TEST" bandı,
  "Ödeme başarılı" ve "Kart reddedildi" düğmeleri var; kart alanı yok.
- Sonuç imzalı bildirim olarak webhook yolundan işlenir. Ardından sipariş sayfasına dönülür.
  Oturum yanıtı bunun için siparişin herkese açık kimliğini taşır.
- Geliştirme sağlayıcısı kapalıysa API 404 döner ve sayfa açılmaz.

### Siparişlerim ve sipariş ayrıntısı

- `/hesabim/siparisler`: "Aldıklarım" ve "Sattıklarım" sekmeleri, durum rozeti, alıcıya toplam,
  satıcıya net tutar. Ödeme, kargolama, teslim kodu veya onay bekleyen siparişte "Sıra sizde".
- `/hesabim/siparisler/[id]` şunları gösterir:
  - teslim şekline göre ilerleme adımları;
  - bulunulan aşamanın süresi (ödeme, kargolama, elden teslim iadesi, onay);
  - tarafa göre tutar dökümü;
  - kargo bilgisi ve takip hareketleri;
  - teslim adresi (satıcıya ödemeden sonra);
  - sipariş geçmişi.
- İşlemler API'nin `actions` listesinden gelir; web kural tekrarlamaz:
  - öde;
  - kargoya ver: platform gönderi kodu veya elle takip numarası; kapıda ödemede yalnızca
    platform kodu;
  - onayla, iptal et, sorun bildir. Bunlar ikinci bir onay adımı ister.

### Elden teslim kodu

- Satıcının QR'ı sunucuda `qrcode` kütüphanesiyle SVG olarak üretilir. Dış hizmete gitmez.
  `data:` adresli resim olarak gösterilir; HTML'e ham SVG gömülmez. Yanında PIN, kalan deneme
  sayısı ve "Yeni kod üret" düğmesi var.
- Alıcı tarafında tarayıcının yerleşik `BarcodeDetector`'ı ve arka kamera kullanılır. Görüntü
  cihazdan çıkmaz; okunan içerik aynı forma yazılıp gönderilir. Destek yoksa ya da kamera
  açılamazsa PIN girilir.
- PIN boşluk veya tireyle de yazılabilir. Doğrulama ve deneme sınırı API'dedir.

### Satıcı hesabı

- Doğrulama sayfasına "Güvenli ödemeyle satış" bölümü eklendi. KYC 2 tamamlanınca satıcı, ödeme
  kuruluşunda alt üye işyeri kaydını açar. IBAN değişince aynı düğmeyle kayıt güncellenir.
- Bu bölüm olmadan web'den hiçbir satıcı güvenli ödemeyle satış yapamıyordu.

## Sonuçlar

- Faz 5 akışı web'den uçtan uca çalışıyor: ödeme, bloke, kargo kodu, takip bildirimi, teslim,
  onay; elden teslimde kodla tamamlanma.
- Ödeme sayfası ve sipariş ekranları kural tekrarlamaz; durum makinesi tek yerde (API).

## Teknik borç

- Sipariş bildirimleri ve kargolama süresi uyarısı, cüzdan sayfası ve Faz 5 kapanışı 5g'de.
- BG ofis ve dolap seçici (harita) Faz 9'da; şimdilik kod elle giriliyor.
- Kayıtlı adres defteri yok; adres her siparişte yeniden giriliyor.
- `BarcodeDetector` Firefox'ta yok; orada yalnızca PIN.

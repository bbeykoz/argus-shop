# ADR-0075: Mobil siparişler, elden teslim ve yaptırım bandı

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9f-1

## Bağlam

Sipariş API'si (Faz 5, ADR-0032, ADR-0033) ve web sipariş sayfaları hazır. Mobil uygulamada Siparişler sekmesi boştu; sipariş bildirimleri sitede açılıyordu. Faz 9 kararına göre mobilde siparişler, teslim onayı ve Güvenli Öde çekirdek akışlardır. Kapora ve DSA formu web'e yönlendirilir.

Proje sahibinin kararları (20.12.2026):

- 9f iki adımda yapılır:
  - 9f-1: siparişler ve yaptırım bandı;
  - 9f-2: uygulamada Güvenli Öde.
- Ödeme ekranı uygulamadadır: teslim şekli, adres ve ücret dökümü. Kart ve 3D Secure adımı ödeme kuruluşunun sayfasında, uygulama içi tarayıcıda yapılır.
- Elden teslimde PIN ve QR kullanılır. Satıcı QR ve PIN gösterir; alıcı kamerayla okutur ya da PIN'i yazar.

## Karar

- **Siparişler sekmesi:**
  - Alışlarım ve Satışlarım sekmeleri, imleçle sayfalı liste, çekerek ve sekmeye dönünce yenileme.
  - Satırda alıcıya toplam, satıcıya net tutar gösterilir. Sırası gelen sipariş işaretlenir ("Sıra sizde").
- **Sipariş ayrıntısı (`/order/[id]`):**
  - Durum, ilerleme adımları ve bulunulan aşamanın süresi gösterilir. Kurallar web `lib/orders.ts` ile aynıdır.
  - Tutar dökümü: alıcıya hizmet bedeli ve kargo, satıcıya komisyon ve net.
  - Kargo takibi, teslim bilgileri (satıcıya, ödemeden sonra) ve geçmiş gösterilir.
  - İşlemler API'nin `actions` listesine göre gösterilir:
    - Öde: `POST /v1/orders/:id/pay` kuruluşun güvenli sayfasının adresini döner. Adres yalnızca http(s) ise açılır. Tarayıcı kapanınca sipariş yenilenir; ödeme sonucu kuruluşun bildirimiyle (webhook) gelir.
    - Onay ve iptal: önce geri alınamaz olduğunu söyleyen bir onay penceresi çıkar.
    - Kargoya ver: anlaşmalı gönderi kodu ya da takip numarası. Kapıda ödemede yalnızca gönderi kodu kullanılır; firmalar market ayarından gelir.
    - Elden teslim:
      - Satıcı QR'ı ve gruplanmış PIN'i görür, kalan deneme sayısını izler ve yeni kod üretebilir.
      - Alıcı PIN yazar ya da QR'ı `expo-camera` ile okutur. Kamera yalnızca QR okur ve ilk geçerli kodu kullanır.
      - Kod biçimi istemcide de denetlenir. Doğrulama ve deneme sınırı API'dedir.
  - Sitede kalanlar: sorun bildirme ve uyuşmazlık, dijital teslim, hesap devri, kapora randevusu, yorum. Bunlar için "Sitede devam et" düğmesi siparişin sitedeki sayfasını açar.
- **Bağlantılar:**
  - `APP_LINK_PAGES` listesine `order` eklendi. Bu yüzden sipariş bildirimi ve sitedeki sipariş adresi uygulamada açılır.
  - `.well-known` dosyaları ve Android bağlantı filtreleri aynı listeden üretilir.
- **Yaptırım bandı:**
  - Kısıtlı, askıdaki veya kapatılmış hesapta Hesap, Siparişler, İlan ver ve sipariş ekranlarında kapatılamayan bir bant görünür. Metinler web ile aynıdır; `statusUntil` varsa tarih gösterilir.
  - Gerekçe ve itiraz sitedeki yaptırımlar sayfasındadır.
  - Kapalı işlemler:
    - yaptırım altındaki hesapta İlan ver;
    - kısıtlı veya askıdaki hesapta ilandan ilk mesaj. Yerinde kısa bir not gösterilir.
  - Asıl engel API'dedir.
- **Metinler:** web'in `orders` ve `standing` anahtarları mobil ad alanına kopyalandı. Mobile özgü metinler `orders.app` altında.

## Sonuçlar

- Sipariş kuralları (adımlar, süreler, dikkat isteyen işlemler) web ile mobilde iki kopya halinde. Paylaşılan pakete taşınması teknik borçtur.
- Ödeme dönüş adresi sitenin sipariş sayfası. Uygulama içi tarayıcıda o sayfa oturumsuz açılabilir; kullanıcı tarayıcıyı kapatınca uygulama durumu yeniler. Uygulamaya otomatik dönüş, kuruluş sözleşmesiyle birlikte değerlendirilecek.
- Teslim adresinde il ve ilçe adları gösterilmiyor (yer zinciri isteği yok). Adres satırı, mahalle ve posta kodu gösteriliyor.

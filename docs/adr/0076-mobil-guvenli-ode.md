# ADR-0076: Mobilde Güvenli Öde ile satın alma

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9f-2

## Bağlam

9f-1'de (ADR-0075) mobil siparişler, ödeme yeniden açma ve elden teslim geldi. Satın alma hâlâ sitedeydi: ilan sayfasında "Sitede aç" vardı, sohbetteki kabul edilen teklif sitenin ödeme sayfasını açıyordu. 9f kararına göre ödeme ekranı uygulamadadır: teslim şekli, adres ve tutar dökümü. Kart ve 3D Secure adımı ödeme kuruluşunun sayfasında, uygulama içi tarayıcıda yapılır.

## Karar

- **Giriş noktaları:**
  - İlan ayrıntısında "Güvenli Öde ile satın al" düğmesi. Kapora kategorisinde (araç, emlak) düğmenin adı "Kapora öde".
  - Sohbette kabul edilen teklifin "Güvenli Öde" düğmesi ödeme ekranını teklifle açar (`/checkout?listing=…&offer=…`). Tutar teklifte kilitlidir; ekranda bir not bunu söyler.
- **Düğme ne zaman görünür:**
  - Kurallar web ile aynıdır (`canSafePay`): satıcı Güvenli Öde'yi açmış, ilan yayında, markette ödeme açık, alıcı aynı markette ve ilan kendisinin değil.
  - En az bir teslim seçeneği olmalı (`checkoutFulfillments`, web ile aynı).
  - Satın almaya kapalı hesapta (askı, kapatma; ADR-0075) düğme gösterilmez.
  - Oturum yoksa düğme görünür ve giriş ekranını açar.
- **Ödeme ekranı (`/checkout`, oturum gerekli):**
  - Teslim şekli: kargo, elden teslim ve kapıda ödeme (markette açıksa, kargolu ilanda). Her seçimde tutar `POST /v1/orders/quote` ile yeniden alınır; yalnızca son isteğin yanıtı kullanılır.
  - Teslim bilgileri (kargo ve kapıda ödeme):
    - Adrese teslim: ad soyad, telefon, il/ilçe (`PlacePicker`), mahalle, adres ve posta kodu.
    - Ofis veya dolap: kuruluş ofis teslimini açtıysa seçilebilir. Kapıda ödemede yalnızca kapıda ödeme firmaları listelenir (BG: Econt, Speedy).
    - Boş alanlar gönderilmez. Doğrulama API'dedir; alan hataları ilgili alanın altında gösterilir.
  - Tutar dökümü: ürün, kargo (satıcı öderse "Ücretsiz"), hizmet bedeli, toplam. Altında Güvenli Öde veya kapıda ödeme notu yer alır.
  - Satıcı hazır değilse uyarı gösterilir ve düğme kapanır.
  - Telefon doğrulaması eksikse (`kyc.errors.levelRequired`) "Kimliğinizi doğrulayın" düğmesi telefon ekranını açar.
- **Sipariş açma:**
  - `POST /v1/orders` ekran başına tek bir `Idempotency-Key` ile gönderilir. Ağ kesilip yeniden denenirse ikinci sipariş açılmaz. Hatalı istekte API anahtarı siler, düzeltilen istek aynı anahtarla gider.
  - Kartla ödemede ödeme kuruluşunun sayfası uygulama içi tarayıcıda açılır. Adres yalnızca http(s) ise açılır. Tarayıcı kapanınca sipariş ekranına geçilir (`router.replace`); ödeme sonucu kuruluşun bildirimiyle gelir.
  - Kapıda ödemede ödeme sayfası yoktur; doğrudan sipariş ekranı açılır.
- **Sitede kalanlar:** dijital teslim (adet, stok, teslim notu) ve kapora (ek kimlik doğrulaması, randevu kuralları). Ödeme ekranı bunlar için sitenin satın alma sayfasını teklifle birlikte açar.
- **Tipler:** mobil `PublicListing` tipine `delivery` ve kategori yolunun `key` alanı eklendi. API bunları zaten dönüyordu.

## Sonuçlar

- `canSafePay` ve `checkoutFulfillments` web ile mobilde iki kopya. Sipariş kurallarıyla birlikte paylaşılan pakete taşınması teknik borçtur (ADR-0075).
- Mobilde kayıtlı adres defteri yok; her siparişte adres yeniden yazılır (web'de de yok).
- Ofis veya dolap kodu elle yazılır. Harita üzerinde ofis seçici (CLAUDE.md 6.4) kargo sözleşmeleriyle birlikte gelecek.
- Dijital teslim ve kapora sitede tamamlanır. Uygulamaya taşınmaları ileride değerlendirilecek.

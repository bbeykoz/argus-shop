# ADR-0038: Anında dijital teslim ve kod ayırma

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 6b

## Bağlam

ADR-0037 kod deposunu kurdu. Bu adımda alıcı e-pin ve hediye kartı kodlarını Güvenli Öde ile
satın alır. Ödeme onaylanınca kodlar 5 saniyenin altında teslim edilir.

Proje sahibinin kararları (09.12.2026):

- Bir siparişte 1–10 adet olabilir. Kodlar adet kadar ayrılır ve ilan stok bitene kadar yayında
  kalır.
- Teslim edilen kodlar alıcıya her zaman gösterilir. Her gösterim zaman, IP ve cihazla
  kaydedilir.
- Teslim süresi 1 saattir. Süre aşılırsa alıcı iptal edebilir. 24 saatte otomatik iade yapılır.
  Teslimden sonra onay süresi 24 saattir.

Fiziksel üründe (ADR-0032) sipariş ilanı rezerve eder ve ilan başına tek açık sipariş olur.
Kodlu ilanda bu kural işlemez, çünkü bir ilanın stoğu yüzlerce koddur.

## Karar

### Sipariş ve stok

- `Order` tablosuna yeni alanlar eklendi:
  - `quantity`: varsayılan 1; veritabanında 1–100, market ayarında 10.
  - `digitalDelivery`: `INSTANT`, `MANUAL` veya `ACCOUNT`. Sipariş anında ilanın
    `deliveryType` alanından alınır.
  - `codesViewedAt`: kodların ilk gösterim zamanı.
- Açık sipariş tekilliği (`Order_open_listing_key`) dijital siparişleri kapsamaz. Kodlu ilanda
  aynı anda birçok açık sipariş olabilir.
- Sipariş açılırken ilan rezerve edilmez. Sipariş aynı işlemde en eski kullanılabilir kodlardan
  adet kadarını `RESERVED` yapar ve siparişe bağlar.
  - Koşullu güncelleme yalnızca hâlâ `AVAILABLE` olan kodları alır.
  - Eşzamanlı başka bir sipariş aynı kodları kaptıysa işlem geri alınır ve 3 kez yeniden
    denenir. Stok gerçekten yetmiyorsa 409 `digital.errors.outOfStock` döner.
- Tutar adet × birim fiyattır. Kargo ve adres yoktur. Teklif tek adetin fiyatıdır, bu yüzden
  teklifle açılan siparişte adet 1 olmalıdır.
- Ön izleme (`POST /v1/orders/quote`) adet, kullanılabilir stok ve en çok alınabilecek adedi
  döner.
- Bu adımda yalnızca anında teslimli ilan satın alınabilir. Elle teslim 6c'de, hesap satışı
  6d'de gelir.

### Durum makinesi

- `paid` dijital siparişte süreleri dakika ve saatle kurar:
  - `shipDeadline` = ödeme + `digital.deliveryMinutes` (60). Bu süreden sonra alıcı iptal
    edebilir.
  - `autoRefundAt` = ödeme + `digital.autoRefundHours` (24).
- Yeni olay `digitalDelivered`: `PAID` durumundan `DELIVERED` durumuna geçer. Onay süresi
  `approveHours.digital` (24 saat). `delivered` olayı artık yalnızca kargoludur.
- Kural tablosuna iki kanca eklendi:
  - `codes`: `sell` ayrılan kodları `SOLD` yapar. `release` kodları stoka geri döndürür
    (`paymentExpired`, iptaller, otomatik iade).
  - `next`: geçiş kaydedildikten sonra sistemin hemen uygulayacağı olay.
    - Anında teslimli siparişte `paid` olayından sonra `digitalDelivered` gelir. Kodlar ödeme
      bildirimiyle aynı istekte teslim edilir.
    - Zincirdeki olay ayrı bir işlemdir. Başarısız olursa ödeme kaydı geçerli kalır.
    - Zamanlayıcı taraması, 1 dakikadan uzun süredir teslim bekleyen anında teslimli siparişi
      yeniden dener.
- Anında teslimde satılan kod sayısı adetten azsa teslim geri alınır. Böylece eksik kodla
  "teslim edildi" denmez.
- İlanın durumu stoka göre değişir:
  - Son kod satılınca, yani kullanılabilir ve ayrılmış kod kalmayınca, yayındaki ilan `SOLD`
    olur.
  - Satıcı yeni kod yüklerse ilan yeniden yayına girer. Yayın süresi geçmişse ilan `EXPIRED`
    olur ve satıcı ilanı yeniler.
  - Arama dizini mevcut tetikleyiciyle güncellenir.

### Kod gösterimi

- Uç: `GET /v1/orders/:id/codes`. Yalnızca alıcı ve yalnızca teslimden sonra çağrılabilir.
  Satıcı ve diğer kullanıcılar 404, teslim edilmemiş sipariş 409 alır. Yanıt başlığı
  `Cache-Control: no-store`.
- Kodlar ilan bağlamıyla (`code:<ilan>`) çözülür.
- Her gösterim `DigitalCodeView` tablosuna yazılır: sipariş, kullanıcı, IP, cihaz, zaman. İlk
  gösterim `Order.codesViewedAt` alanına yazılır.
- Sipariş görünümünde `quantity` ve `digital` (`delivery`, `codesViewedAt`) yer alır. Satıcı,
  alıcının kodları ne zaman ilk kez gördüğünü görür; bu bilgi uyuşmazlıkta (Faz 7) kanıttır.
- Alıcının işlem listesine `codes` eklendi.
- Kodlar e-postayla gönderilmez. E-posta yalnızca sipariş sayfasına bağlantı verir.

### Bildirimler

- Anında teslimde satıcıya ödeme anında `orderPaid` ("süresinde gönderin") gitmez, çünkü
  satıcının yapacağı bir iş yoktur.
- Teslimde iki yeni bildirim türü gider: alıcıya `digitalCodesReady`, satıcıya `digitalSold`.
  İkisi de adet bilgisini taşır.
- İki tür üç dilde ICU çoğul biçimiyle yazıldı. SMS yoktur.

## Sonuçlar

- Stok kod sayısıyla düşer. Bir kod iki siparişe ayrılamaz, satılan kod bir daha satılamaz.
  Ödenmeyen veya iade edilen siparişin kodları stoka döner.
- Bir ilanda birçok açık sipariş olabilir. Fiziksel siparişteki tek açık sipariş kuralı sürer.
- Web ekranları 6g'de gelir: adet seçici, kod gösterimi, satıcının stok ekranı.

## Açık konular

- Teslimden sonra kod çalışmazsa iade akışı Faz 7'nin uyuşmazlık sürecindedir. Satılmış kod
  stoka dönmez.
- Gösterim kayıtları sipariş olayları gibi saklanır. Saklama ve imha süresi KVKK politikasıyla
  birlikte belirlenecek.

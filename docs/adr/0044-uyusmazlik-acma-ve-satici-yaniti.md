# ADR-0044: Uyuşmazlık açma, kanıt ve satıcı yanıtı

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 7a

## Bağlam

Faz 5'ten beri alıcı teslimden sonra "sorun bildir" diyebiliyordu (`issueReported`). Sipariş
`REFUND_REQUESTED` durumuna geçiyor ve onay süresi duruyordu. Sonrası yoktu: sipariş orada
kalıyordu, kanıt alınmıyordu, satıcının yanıt hakkı yoktu.

Faz 7'nin hedefi alıcıyı ve satıcıyı eşit koruyan bir çözüm merkezi. Bu ADR yalnızca ilk adımı
kapsar: açma, kanıt ve satıcının yanıtı. İade kargosu 7b'de, hakem 7c'de.

Proje sahibinin kararları (10.12.2026):

- Satıcı 48 saatte yanıt vermezse talep kabul edilmiş sayılır.
- Fiziksel üründe yanıt vermeyen satıcı iade adresi vermemiştir. Bu durumda tam iade hemen
  yapılır ve ürün alıcıda kalır.
- "Ürün gelmedi" sebebinde kanıt isteğe bağlıdır (kargo kayıtları var). Diğer sebeplerde en az
  bir fotoğraf veya video zorunludur.
- İade kargosu ücretini haksız çıkan öder; kısmi iadede komisyon kalan tutara oranla alınır
  (7b ve 7c'de uygulanır).

## Karar

### Veri

- `Dispute`: siparişte en çok bir tane.
  - Alanlar: sebep, açıklama, durum, yanıt süresi, satıcının itiraz metni, şifreli iade adresi,
    sonuç, iade tutarı.
  - İyimser kilit (`version`).
- `DisputeEvidence`: taraf (alıcı, satıcı, görevli), tür (görsel, video), depo anahtarı.
- `Order.notArrivedAt`: kargolamadan `notArrivedAfterDays` gün sonra. Kargo teslim
  bildirmediyse alıcı bu andan sonra "ürün gelmedi" diyebilir.
- Market ayarı `disputes`: `sellerResponseHours` (48), `notArrivedAfterDays` (7), kanıt sınırları
  (başvuru başına 10 dosya, görsel 10 MB, video 100 MB).

### Durumlar

| Uyuşmazlık        | Sipariş            | Ne zaman                                                      |
| ----------------- | ------------------ | ------------------------------------------------------------- |
| `AWAITING_SELLER` | `REFUND_REQUESTED` | Alıcı açtı                                                    |
| `RETURN_PENDING`  | `REFUND_REQUESTED` | Satıcı iade adresiyle kabul etti; ürün geri gelecek (7b)      |
| `IN_ARBITRATION`  | `DISPUTED`         | Satıcı kanıtla itiraz etti; hakem karar verecek (7c)          |
| `RESOLVED`        | `REFUNDED`         | Tam iade: kabul (gelmeyen ürün, dijital) veya yanıtsız satıcı |
| `RESOLVED`        | `COMPLETED`        | Alıcı geri çekti: sipariş onaylanmış sayılır, para satıcıya   |

Yeni sipariş olayları:

- `disputeEscalated`: satıcı itiraz etti.
- `disputeRefunded`: tam iade. Defterde emanetten iadeye geçer ve kuruluşa iade komutu gider.
  Fiziksel ilan yeniden yayına alınır. Teslim edilen dijital kodlar stoka dönmez.
- `disputeWithdrawn`: onayla aynı defter kaydı ve komut. Hesap satışında kazanç bekletmesi
  (ADR-0040) aynen uygulanır.

İade kargolu kabul bir sipariş geçişi değildir. Olay kaydına `disputeReturnRequested` yazılır.

Uyuşmazlık kaydı sipariş geçişiyle aynı veritabanı işleminde yazılır. Bunun için
`TransitionContext.within` eklendi.

### Kurallar

- Yalnızca parası emanette olan siparişlerde açılır: kargolu ve dijital. Kapıda ödemede alıcı
  ödemeden önce kontrol eder; elden teslimde kod okutulunca sipariş tamamlanır.
- Açılabilme zamanı:
  - Teslimden sonra, onay süresi içinde.
  - Kargo teslim bildirmediyse yalnızca `notArrivedAt`ten sonra ve yalnızca "ürün gelmedi"
    sebebiyle.
- Sebep teslim şekliyle tutarlı olmalı; tutarsız sebep reddedilir:
  - Fiziksel: gelmedi, ilandan farklı, hasarlı/arızalı, sahte, eksik.
  - Dijital: çalışmıyor, ilandan farklı, eksik.
- Satıcının yanıtı:
  - Kabul: ürün alıcıdaysa iade adresi zorunlu; gelmeyen üründe ve dijitalde iade hemen yapılır.
  - İtiraz: açıklama ve en az bir kanıt zorunlu.
  - Süre geçtikten sonra yanıt verilemez.
- Zamanlayıcı: süresi dolan `AWAITING_SELLER` uyuşmazlıklar mevcut sipariş taramasında tam
  iadeyle kapanır.
- Alıcı karar verilmeden (yanıt beklerken, iade beklerken, hakemdeyken) talebi geri çekebilir.
- Tam iadeyle kapanan uyuşmazlık mağaza başarı oranında satıcı kaynaklı başarısızlık sayılır
  (ADR-0043).

### Kanıt dosyaları

- Yükleme imzalı adresle geçici öneke yapılır: `uploads/disputes/<market>/<sipariş>/<uuid>`.
- Görsel: sharp ile çözülür ve yeniden kodlanır (yön düzeltme, konum dahil meta veri temizliği,
  WebP). Çözülemeyen dosya reddedilir.
- Video: baş baytlarından doğrulanır (MP4/QuickTime `ftyp`, WebM EBML). Bildirilen türle
  uyuşmayan dosya reddedilir.
- Geçerli dosyalar kalıcı ve gizli öneke taşınır: `disputes/<market>/<sipariş>/`. Geçici dosya
  silinir. İşlem başarısız olursa taşınanlar da silinir.
- Görüntüleme: yalnızca taraflar, 10 dakikalık imzalı adresle. Görevli erişimi 7c'de.

### Uç noktalar

`/v1/orders/:id/dispute` altında:

- `POST uploads`: kanıt yükleme adresi.
- `POST /`: açma.
- `GET /`: görüntüleme; role göre `actions`.
- `POST accept`, `POST contest`, `POST withdraw`.

Eski `POST /v1/orders/:id/report` (kanıtsız sorun bildirimi) kaldırıldı.

### Bildirimler

Üç dilde, uygulama içi ve e-posta:

- `orderIssueReported` (satıcıya): yanıt verilmezse talebin kabul sayılacağı yazıyor.
- `disputeAccepted` (alıcıya, iade kargolu kabul).
- `disputeEscalated` (alıcıya).
- `disputeRefunded`: işlemi yapmayan tarafa; yanıtsızlıkta iki tarafa.

## Sonuçlar

- Kanıtsız iade yapılmaz. İstisnalar: "ürün gelmedi" (kargo kaydı) ve yanıt vermeyen satıcı.
- Yanıt vermeyen satıcı hem parayı hem ürünü kaybedebilir. Bu bilinçli bir karar: bildirim
  e-postası ve uygulama içi bildirim süreyi açıkça yazıyor.
- Video meta verisi (ör. konum) temizlenmez. Dosyayı yalnızca taraflar ve görevliler görür;
  ffmpeg ile temizlik teknik borç.
- Web ekranları 7g'de. Bu arada web'deki eski "Sorun bildir" düğmesi kaldırıldı.

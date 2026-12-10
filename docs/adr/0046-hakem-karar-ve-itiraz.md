# ADR-0046: Hakem paneli, karar, kısmi iade ve itiraz

- **Durum:** Kabul edildi
- **Tarih:** 10.12.2026
- **Faz:** 7c

## Bağlam

ADR-0044 ve ADR-0045'te bazı uyuşmazlıklar `IN_ARBITRATION` durumunda kalıyordu:

- satıcının itirazı,
- satıcının iade edilen ürüne itirazı,
- alıcıya geri dönen iade.

Bu uyuşmazlıklara karar verecek kimse yoktu. Yolda kaybolan iadenin süresi yoktu. Faz 6d'deki
hesap geri alma bildirimi kazancı süresiz bekletiyordu. Tam iadede gidiş kargosu kimseden
alınmıyordu.

Proje sahibinin kararları (10.12.2026):

- Kargo kayıtlarında 3 gün hareket görmeyen iade hakeme düşer.
- Tam iadede gidiş kargosu haksız çıkan satıcıdan alınır.
- İade ürün satıcıdayken hakem satıcıyı haklı bulursa ürünün alıcıya geri gönderilip
  gönderilmeyeceğini hakem seçer.
- Hakem kararına 48 saat içinde bir kez itiraz edilebilir. İtirazı başka hakem inceler; para
  hareketi itiraz süresi bitince yapılır.
- Alıcının ödemesi gereken kargo bedeli varsa hakem bu bedeli kısmi iadeyle dengeler. Bedel
  alıcının iadesinden düşülür.
- Kısmi iadede kalan tutardan önce kargo ödenir; komisyon ve hizmet bedeli kalan tutara oranla
  alınır.

## Karar

### Rol ve kuyruk

- Yeni personel rolü `ARBITER`. `ADMIN` her rolün yetkisine sahiptir. Hakem yalnızca yetkili
  olduğu marketin uyuşmazlıklarını görür. Yönetim uçları 2FA ister.
- `/v1/admin/:market/disputes`:
  - Kuyruk görünümleri: `open` (sahipsiz, en eski önce), `mine`, `decided` (itiraz süresinde).
  - `GET :id`: ayrıntı.
  - `POST :id/claim`, `POST :id/release`.
  - `POST :id/decision`.
- Hakeme düşme sebebi (`escalation`):
  - satıcı itirazı,
  - iadeye itiraz,
  - iade teslim edilemedi,
  - iade yolda takıldı (`returnLostDays`, 3 gün),
  - hesap geri alındı.
- Hesap geri alma bildirimi (ADR-0040) artık bir uyuşmazlık kaydı açar. Sebep
  `ACCOUNT_RECOVERED`, durum doğrudan `IN_ARBITRATION`. Sipariş `COMPLETED` kalır, kazanç
  bekletilir.
- Ayrıntı ekranı şunları yan yana gösterir:
  - iki tarafın açıklaması ve kanıtı,
  - ilan sohbeti (son 100 ileti) ve aracılı siparişte sipariş sohbeti,
  - üç gönderinin kargo hareketleri,
  - tutarlar ve karar formunun sınırları.
- Taraflar yalnızca rolleriyle görünür. İnceleme, üstlenme, bırakma ve karar denetim kaydına
  yazılır.

### Karar ve itiraz

| Adım             | Uyuşmazlık                   | Sipariş     | Para                |
| ---------------- | ---------------------------- | ----------- | ------------------- |
| İlk karar        | `DECIDED`                    | `DISPUTED`  | Emanette bekler     |
| İtiraz (bir kez) | `IN_ARBITRATION`             | `DISPUTED`  | Emanette bekler     |
| Süre doldu       | `RESOLVED`                   | Sonuca göre | Zamanlayıcı uygular |
| İtiraz kararı    | `DECIDED` → hemen `RESOLVED` | Sonuca göre | Hemen; kesin        |

- Gerekçe zorunludur ve iki tarafa iletilir. Bildirim gerekçenin sipariş sayfasında olduğunu ve
  itiraz süresini yazar.
- İtirazı ilk kararı veren hakem üstlenemez.
- İtirazdaki karar `appealDeadline = şimdi` ile kaydedilir ve hemen uygulanır. Uygulama başarısız
  olursa zamanlayıcı yeniden dener.

### Sonuçlar ve para

| Sonuç         | Sipariş olayı                              | Defter                                                               |
| ------------- | ------------------------------------------ | -------------------------------------------------------------------- |
| Tam iade      | `disputeRefunded` / `recoveryRefunded`     | Emanetten iadeye. Gidiş ve iade kargosu satıcıdan.                   |
| Kısmi iade    | `disputeSettled` / `recoverySettled`       | Hakemin bölüşümü (aşağıda); iade ve onay komutu birlikte (`SETTLE`). |
| Satıcı lehine | `disputeRejected`; hesapta bekletme kalkar | Onayla aynı. Alıcıdan alınacak kargo bedeli varsa seçilemez.         |

Kısmi iade bölüşümü (`splitSettlement`). Hakem brüt iade `R` girer; `C` alıcının ödeyeceği
kargo bedelidir (iade kargosu ve hakem seçerse yeniden gönderim):

- Alıcıya: `R − C`.
- Kargo hesabına: gidiş kargosu + `C`.
- Kalan `toplam − R − gidiş kargosu` tutarından komisyon ve hizmet bedeli, kargo dışı tutara
  oranla alınır (yarım yukarı yuvarlama).
- Geri kalanı satıcıya. Satıcı bakiyesi eksiye düşmez.
- Geçerlilik: `C ≤ R`, `R > 0` ve kalan tutar gidiş kargosunu karşılamalı.

Ödeme kuruluşu sözleşmesine `approveItem.amount` eklendi. Kısmi iadeden sonra satıcıya geçen
tutar kalem tutarından azdır. Komut tablosu ödeme başına bir onay ve bir iade tutar
(`@@unique([paymentId, type])`). Kısmi iade bu ikisini birlikte kullanır.

Hakem ürünün alıcıya geri gönderilmesini seçerse karar uygulanınca `REDELIVERY` türünde gönderi
açılır. Satıcı platform koduyla kargolar ve alıcının adresini görmez. Bu seçenek yalnızca iade
satıcıya teslim edildiyse ve tam iade dışındaki sonuçlarda var.

### Gidiş kargosu

Tam iadeyle biten her uyuşmazlıkta gidiş kargosu satıcıdan alınır. Satıcı ürünü kargoya vermiş
olmalıdır. Bu, 7a ve 7b'deki tam iadeleri de kapsar: satıcının yanıt vermemesi, kabul, kontrol
süresinin dolması. Anahtar `dispute:<id>:outboundShipping`.

### Zamanlayıcı

Sipariş taramasına eklenenler:

- `returnsLost`: `RETURN_IN_TRANSIT` durumunda `returnMovedAt` 3 günden eskiyse hakeme düşer
  (sistem `disputeEscalated`). Her takip hareketi `returnMovedAt` değerini yeniler.
- `decisionsApplied`: itiraz süresi dolan kararlar uygulanır.

### Bildirimler

Üç dilde, uygulama içi ve e-posta:

- `disputeDecided`: iki tarafa, itiraz süresiyle.
- `disputeAppealed`: karşı tarafa.
- `disputeSettled`: iki tarafa.
- `disputeRejected`: alıcıya; satıcıya `orderCompleted`.
- Tam iade: mevcut `disputeRefunded`.

## Sonuçlar

- Hakem kararı paraya tek yoldan dokunur: sipariş geçişi, defter, kuruluş komutu ve uyuşmazlık
  kaydı aynı işlemde.
- Tam iadede ürün alıcıda kalır. Hakem "iade kargosuyla tam iade" seçemez; ürünün geri gelmesi
  gerekiyorsa kısmi iade ve geri gönderim kullanılır. Gerekirse sonraki fazda eklenecek.
- Yeniden gönderim kodu açılamazsa (kargo sağlayıcı hatası) günlüğe yazılır ve yeniden denenmez.
  Gerçek sağlayıcıda kuyruk gerekir.
- Hesap geri alma kararının entegrasyon testi yok; durum makinesi ve birim akışı test edildi.
- Kullanıcı tarafı ekranları (karar, itiraz, iade kodu) 7g'de.

# ADR-0024: Mesajlaşma modeli, teklifler ve engelleme

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 4a

## Bağlam

Faz 4, ilana bağlı mesajlaşma ister: metin, fotoğraf, teklif kartı, okundu bilgisi, engelleme
ve şikâyet. Teklif kabul edilince alıcı ödemeye geçer.

Her market ayrı veritabanındadır (ADR-0005). CLAUDE.md 6.1'e göre diğer marketin ilanı
görüntülenir ve mesajlaşılır, ama Güvenli Öde gösterilmez.

Proje sahibinin kararları (08.12.2026):

- Pazarlar arası sohbet ilanın marketinde tutulur.
- Makine çevirisi yok; TR ve BG ayrı pazar olarak düşünülür.
- Teklif kabulü ödeme sayfası iskeletine gider; Güvenli Öde Faz 5'te.

## Karar

### Veri modeli (her marketin veritabanında)

- **`Conversation`**: ilan + alıcı başına tek sohbet (`listingId, buyerMarket, buyerId` tekil).
  - Satıcı ilanın sahibidir, aynı veritabanındadır (yabancı anahtar).
  - Alıcı başka marketten olabilir: yabancı anahtarsız `buyerMarket + buyerId`.
  - Gelen kutusu için son iletinin zamanı, türü, tarafı ve kısa özeti sohbette tutulur.
  - Okundu bilgisi taraf başına son okuma zamanıdır (`sellerLastReadAt`, `buyerLastReadAt`).
    Gönderen kendi iletisine kadar okumuş sayılır.
- **`Message`**: tür `TEXT`, `PHOTO` (4d), `OFFER`, `SYSTEM`. Gönderen kimliği taraftan çıkar
  (`side`). Sistem iletisi bir koddur (`offerAccepted`); metni arayüz çevirir. Dolandırıcılık
  bulguları `warnings` alanında (4b).
- **`Offer`**: tutar `amountMinor` + ilanın para birimi. Durumlar `PENDING`, `ACCEPTED`,
  `REJECTED`, `COUNTERED`, `WITHDRAWN`, `EXPIRED`.
- **`UserBlock`**: engelleyenin marketinde; engellenen `market + kimlik`.
- **`MessageReport`**: sohbetin marketinde; şikâyet eden taraf ve isteğe bağlı olarak karşı
  tarafın tek iletisi.

### Kimlikler

Sohbet, ileti ve teklif kimlikleri dışarıya marketi taşıyarak verilir (`tr_<uuid>`, ADR-0005).
API hangi veritabanına gideceğini kimlikten bilir. Kullanıcı taraf değilse yanıt 404'tür;
sohbetin varlığı sızmaz.

### Kurallar

- **Gönderme şartları:**
  - hesap `ACTIVE` olmalı. Kısıtlı hesap (`RESTRICTED`) gönderemez; okumaya devam eder;
  - KYC seviyesi market ayarındaki `messaging.minKycLevel` değerinden düşük olamaz
    (varsayılan 1: telefon doğrulandı, Faz 1 seviye tanımı);
  - taraflar arasında hiçbir yönde engel olmamalı.
- **Yeni sohbet:**
  - yalnızca yayındaki ilana açılır; kendi ilanına açılmaz;
  - aynı alıcı aynı ilana tekrar yazarsa mevcut sohbete eklenir;
  - spam sınırı: alıcı olarak saatte en fazla `messaging.newConversationsPerHour` yeni sohbet
    (bütün marketler toplamı, varsayılan 30).
- Var olan sohbette ilan satılsa da yazışma sürer. Teklif ise yayındaki ilan ister.
- **Teklif:**
  - sohbette bekleyen en fazla bir teklif olur. Veritabanında kısmi benzersiz dizinle
    korunur; eş zamanlı iki istekten biri 409 alır;
  - karşı taraf yeni tutar önerirse bekleyen teklif `COUNTERED` olur. Aynı taraf ikinci teklifi
    ancak öncekini geri çekince verir;
  - yanıtsız teklif `messaging.offerHours` (varsayılan 48 saat) sonra düşer. Süre okunurken
    uygulanır; ayrı zamanlanmış iş yok;
  - kabul ve ret karşı tarafın, geri çekme teklif verenin işidir. Her yanıt sohbete sistem
    iletisi düşer;
  - **pazarlar arası sohbette teklif yok.** Teklif ödemeye gider; ödeme aynı market içindedir
    (CLAUDE.md 6.1).
- **Ödeme sayfası iskeleti:** `GET /v1/offers/:id/checkout`. Yalnızca alıcı, yalnızca kabul
  edilmiş teklif. Tutar teklifte kilitlidir. Güvenli Öde açık değilse `safePayEnabled: false`.
  Komisyon önizlemesi Faz 5'te (oranlar henüz tanımlı değil).
- **Engelleme:** iki yönde de yeni ileti, teklif ve kabulü durdurur; eski iletiler görünür
  kalır. Kullanıcı başına en çok 500 engel.
- **Şikâyet:** tarafın sohbette tek açık şikâyeti olur (kısmi benzersiz dizin). Moderatör
  kuyruğu 4f'de.

### Uç noktalar

| Uç                                                 | İş                                                 |
| -------------------------------------------------- | -------------------------------------------------- |
| `GET /v1/conversations?cursor=`                    | Gelen kutusu: bütün marketlerden, son iletiye göre |
| `GET /v1/conversations/unread`                     | Okunmamış iletisi olan sohbet sayısı               |
| `POST /v1/conversations`                           | İsteğin marketindeki ilana ilk ileti               |
| `GET /v1/conversations/:id`                        | Başlık: ilan, karşı taraf, engel, okundu, teklif   |
| `GET/POST /v1/conversations/:id/messages?before=`  | İletiler (en yeniden eskiye, 50'şer) ve gönderme   |
| `POST /v1/conversations/:id/read`                  | Okundu                                             |
| `POST /v1/conversations/:id/offers`                | Teklif veya karşı teklif                           |
| `POST /v1/conversations/:id/reports`               | Sohbet şikâyeti                                    |
| `POST /v1/offers/:id/{accept,reject,withdraw}`     | Teklif yanıtı                                      |
| `GET /v1/offers/:id/checkout`                      | Ödeme sayfası iskeleti                             |
| `GET/POST /v1/blocks`, `DELETE /v1/blocks/:userId` | Engellediklerim                                    |

**Gelen kutusu marketleri birleştirir.** Satıcı olarak kendi marketindeki, alıcı olarak her
marketteki sohbetler okunur. Sonuç son ileti zamanı ve kimliğe göre sıralanır. İmleç bu ikili
olduğu için marketler arasında da sıralı sayfalanır.

## Sonuçlar

- Bir kullanıcının gelen kutusu her istekte iki veritabanına gider (market sayısı kadar).
- Alıcı başka marketteyse sohbet ile alıcı arasında yabancı anahtar yok. Alıcının hesabı
  silinirse sohbet kalır; karşı taraf adsız görünür (`available: false`).
- İleti metinleri düz metin saklanır; dolandırıcılık taraması (4b) ve moderasyon bunu ister.
  Kişisel veri dışa aktarımına ve silme akışına iletiler 4f'de eklenecek.
- Sohbet ilanla birlikte silinir (cascade). Uyuşmazlık kanıtı olarak saklama kuralı Faz 7'de
  gözden geçirilecek.

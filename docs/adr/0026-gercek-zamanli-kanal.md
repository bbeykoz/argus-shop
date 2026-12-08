# ADR-0026: Gerçek zamanlı kanal (Socket.IO, bilet, çevrimiçi durumu)

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 4c

## Bağlam

Faz 4 iki kullanıcı arasında mesajın 1 saniyeden kısa sürede ulaşmasını ister. Ayrıca okundu, yazıyor ve çevrimiçi göstergeleri gerekir.

Web'de erişim tokenı tarayıcıya hiç gitmez. Tokenları BFF tutar, API yalnızca bearer token kabul eder (ADR-0009). API birden fazla örnekle çalışabilir.

Proje sahibinin kararı (08.12.2026): web, BFF'den kısa ömürlü ve tek kullanımlık bir bilet alır. Bu biletle API'nin Socket.IO ucuna doğrudan bağlanır.

## Karar

### Bağlantı

- **Socket.IO API'nin HTTP sunucusundadır.**
  - Yol: `/v1/realtime/socket`.
  - Yalnızca WebSocket taşıması kullanılır; uzun sorgu (polling) yok. Bu yüzden yük dengeleyicide yapışkan oturum gerekmez.
  - Ayrı bir süreç yok. CLI ve iş kuyruğu süreçlerinde sunucu açılmaz; oralarda yayın sessizce atlanır.
- **Bilet:** `POST /v1/realtime/tickets` oturumlu bir istektir ve rate limit'e tabidir.
  - Yanıt: `{ ticket, expiresIn: 60, path }`.
  - Bilet 32 bayt rastgele değerdir. Redis'te yalnızca SHA-256 özeti tutulur (`rt:ticket:*`, 60 sn).
  - Bağlanırken `GETDEL` ile tüketilir; ikinci kullanım reddedilir.
  - Bağlanırken oturum iptali de denetlenir.
- **Web:** `realtimeTicketAction` Server Action'ı bileti oturum adına alır. Tarayıcıya iki şey döner:
  - bilet;
  - `REALTIME_PUBLIC_URL`.
  - Her bağlanma ve yeniden bağlanma yeni bilet ister.
- **Origin:** tarayıcıdan gelen bağlantının Origin'i `CORS_ORIGINS` içinde olmalı. Origin'siz istemci (mobil) yalnızca bilete güvenir.
- **Oturum iptali:** çıkış, tüm cihazlardan çıkış ve şifre sıfırlama, o oturumların bağlantılarını hemen keser. Her bağlantı `s:<oturum>` odasındadır.
- **Çok örnek:** `@socket.io/redis-adapter`, Redis pub/sub ile olayları bütün API örneklerine dağıtır.

### Olaylar (`@argus/types` `realtime.ts`)

Kalıcı durum REST'tedir. Kanaldan yalnızca bildirim akar. İstemci bağlantı koparsa REST'ten yeniden yükler.

| Yön     | Olay                   | İçerik                                                                               |
| ------- | ---------------------- | ------------------------------------------------------------------------------------ |
| sunucu  | `message:new`          | `{ conversationId, message }`; metin, teklif ve sistem iletisi                       |
| sunucu  | `conversation:read`    | `{ conversationId, by: 'them' \| 'me', at }`                                         |
| sunucu  | `typing`               | `{ conversationId }`                                                                 |
| sunucu  | `presence`             | `{ userId, online, lastSeenAt }`                                                     |
| istemci | `conversation:watch`   | `{ conversationId }` → yanıt `{ ok, online, lastSeenAt }` veya `{ ok: false, code }` |
| istemci | `conversation:unwatch` | `{ conversationId }`                                                                 |
| istemci | `typing`               | `{ conversationId }`                                                                 |

- **Yeni ileti** iki tarafın bütün bağlantılarına gider (`u:<kullanıcı>` odası). Gönderenin diğer sekmeleri de alır.
  - Görünüm her tarafın kendi bakışıyladır (`fromMe`).
  - Teklif ve sistem iletileri teklif kartıyla gelir.
  - Yayın, veritabanı işlemi kaydedildikten sonra yapılır.
- **Okundu bilgisi** iki tarafa gider: karşı tarafa `them`, kendi diğer sekmelerime `me`.
- **İzleme:** "yazıyor" ve çevrimiçi bilgisi yalnızca izlenen sohbette alınır.
  - İzlemek için sohbette taraf olmak gerekir; değilse `conversationNotFound`.
  - Taraflar arasında engel varsa durum ve "yazıyor" paylaşılmaz. Engel durumu izleme anında okunur.
  - Bir bağlantı en çok 50 sohbet izler; sınır aşılınca en eskisi bırakılır.
- **Yazıyor** sohbet başına en çok 2 sn'de bir iletilir.

### Çevrimiçi durumu

- **Sayaç:** her API örneği kendi bağlantılarını sayar.
  - Bağlı kullanıcılar için `rt:online:<kullanıcı>` anahtarı 90 sn ömürle tutulur ve 30 sn'de bir yenilenir.
  - Örnek çökerse anahtar en geç 90 sn'de düşer.
- **Son bağlantı kapanınca** önce bütün örneklere sorulur (`fetchSockets`). Kimse kalmadıysa:
  - "son görülme" yazılır (`rt:seen:<kullanıcı>`, 30 gün);
  - izleyenlere duyurulur.
- **Hata durumu:** Redis hatası mesajlaşmayı durdurmaz; durum "bilinmiyor" (çevrimdışı) görünür.

## Sonuçlar

- **Ölçüm:** yerel ölçümde REST gönderimi başlangıcından karşı tarafa ulaşma süresi medyan 4,2 ms, p95 5,0 ms (20 ileti, `realtime.int-spec.ts`). Kabul kriteri 1 sn.
- **Bağlantı yerleşimi:** bağlantılar API örneklerinde tutulur. Ölçeklenince API ve gerçek zamanlı kanal birlikte büyür. Gerekirse kanal ayrı bir sürece taşınabilir; sözleşme (`@argus/types`) değişmez.
- **Engel değişimi:** engel izleme sırasında değişirse yeni durum bir sonraki izlemede geçerli olur. Yeni ileti zaten REST'te engellenir.
- **Kişisel veri:** son görülme bilgisi kişisel veridir. Yalnızca sohbetteki karşı tarafa gösterilir ve 30 gün sonra silinir.
- **Arayüz:** gelen kutusu, sohbet ekranı ve bağlantı yönetimi 4d'de.

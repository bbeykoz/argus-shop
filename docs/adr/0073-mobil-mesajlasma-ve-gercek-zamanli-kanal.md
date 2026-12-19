# ADR-0073: Mobil mesajlaşma ve gerçek zamanlı kanal

- **Durum:** Kabul edildi
- **Tarih:** 19.12.2026
- **Faz:** 9e-2

## Bağlam

Mesajlaşma API'si (Faz 4, ADR-0024…0027), teklifler ve gerçek zamanlı kanal (Socket.IO, kısa ömürlü bilet, ADR-0026) web için hazır. Mobil uygulama ilan ayrıntısından satıcıya yazamıyor, gelen kutusu ve sohbet ekranı yoktu. letgo tarzı deneyimin merkezi uygulama içi sohbet olduğu için 9e-2 bu boşluğu kapatır.

Proje sahibinin kararı (19.12.2026): sohbette metin, teklif (ver, kabul, ret, geri çek) ve fotoğraf olur; sohbet şikâyet edilebilir, kullanıcı engellenebilir.

## Karar

- **Gerçek zamanlı kanal (`RealtimeProvider`):**
  - Oturum açıkken ve uygulama ön plandayken `POST /v1/realtime/tickets` ile bilet alınır. `socket.io-client` yalnızca `websocket` taşımasıyla, API'nin `path` değeriyle bağlanır.
  - Bilet `auth` geri çağrısında verilir: ilk bağlantıda alınan bilet, her yeniden bağlanmada yenisi. Bilet tek kullanımlık ve kısa ömürlü olduğu için uygulamada saklanmaz.
  - Uygulama arka plana geçince veya oturum kapanınca bağlantı kapatılır. 10 başarısız denemeden sonra kanal "kapalı" sayılır; ekranlar uyarı gösterir ve çekerek yenilemeyle çalışmaya devam eder.
  - Olaylar ekranlara abonelikle dağıtılır (`useRealtime().on`). Sağlayıcı dışında kanca kapalı kanal döndürür (testler, girişsiz ekranlar).
  - Okunmamış sohbet sayısı (`/v1/conversations/unread`) girişte, uygulama ön plana gelince ve `message:new` olayında yenilenir; Mesajlar sekmesinde rozet olarak görünür.
- **Gelen kutusu:** imleçli sayfalama, çekerek yenileme, sekmeye her dönüşte sessiz yenileme. `message:new` gelince liste sessizce yenilenir. Eski istek sonuçları kuşak sayacıyla atılır.
- **Sohbet ekranı (`/conversation/[id]`):**
  - Açılışta ayrıntı ve son iletiler yüklenir, sohbet okundu işaretlenir. Kanal canlıyken `conversation:watch` ile izlenir. Yeniden bağlanınca son iletiler tekrar çekilir; kaçan ileti kalmaz.
  - Gelen ileti, okundu bilgisi, "yazıyor" (4 sn gösterilir, en çok 2 sn'de bir gönderilir) ve çevrimiçi durumu olaylarla güncellenir.
  - İletiler kimliğe göre birleştirilir; teklif kartları her teklifin son durumunu gösterir.
  - Hızlı yanıtlar yalnızca kutu boşken görünür (alıcı ve satıcı için ayrı listeler).
  - Fotoğraf: kamera veya galeri, imzalı yükleme bileti ile depolamaya yüklenir, sonra iletiye bağlanır (ilan fotoğrafıyla aynı yol). Büyük görsel uygulama içi tarayıcıda açılır.
  - Teklif: tutar ilan para birimiyle ayrıştırılır (`parseAmountInput`), kabul edilen teklifte "Güvenli Öde" sitedeki ödeme sayfasını açar.
  - Seçenekler: ilanı aç, engelle veya engeli kaldır (onaylı), şikâyet et (neden + not).
  - Diğer marketin ilanında sohbet olur ama teklif ve ödeme olmaz; ekranda bilgi notu görünür.
- **İlandan ilk ileti:** ilan ayrıntısındaki "Satıcıya yaz" düğmesi oturum yoksa girişe, telefon doğrulanmamışsa (KYC 1) doğrulamaya yönlendirir. Doğrulanmışsa hızlı yanıtlı bir sayfa açılır; gönderince sohbet açılır. Kendi ilanında ve oturum yüklenirken düğme gösterilmez.
- **Güvenlik:**
  - İleti metni seçilebilir ama içindeki bağlantılar tıklanamaz (oltalama, ADR-0025). Platform dışı ödeme uyarıları (IBAN, telefon, harici bağlantı) API'nin işaretlerine göre bant olarak gösterilir.
  - Bilet ve token günlüğe yazılmaz. Fotoğraflar yalnızca imzalı adreslere yüklenir.
- **Metinler:** web'in `messages` anahtarları mobil ad alanına kopyalandı. Uyarılar ve ödeme metinleri `messaging` ve `payment` ad alanlarından okunur.

## Sonuçlar

- Sohbet mantığının bir kısmı (birleştirme, son teklif, okundu) web'deki `lib/messaging.ts` ile aynı. Paylaşılan pakete taşınması teknik borçtur.
- Ödeme 9f'ye kadar sitede yapılır. Push ve derin bağlantı (bildirime dokununca sohbetin açılması) 9e-3'te gelir.
- İleti bazında şikâyet, tam ekran görsel görüntüleyici ve iletilerdeki bağlantıların güvenli önizlemesi yok.
- Uygulama arka plandayken ileti yalnızca push ile ulaşır (9e-3).

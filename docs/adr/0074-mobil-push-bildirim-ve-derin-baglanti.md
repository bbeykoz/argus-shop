# ADR-0074: Mobil push, bildirim ekranları ve derin bağlantılar

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9e-3

## Bağlam

API tarafı hazır: Expo push sağlayıcısı, push iletisinde uygulama hedefi (`data: {url, page, params}`), cihaz kaydı (`/v1/devices`) ve alan adı doğrulama dosyaları (ADR-0028, ADR-0072). Mobil uygulamada push izni, cihaz kaydı ve bildirim listesi yoktu. Bildirime veya site bağlantısına dokunulunca uygulama doğru ekranı açmıyordu.

Proje sahibinin kararları (19.12.2026):

- Push izni anlamlı anda sorulur: ilk ileti, ilk ilan veya bildirim ayarları. Önce kısa bir açıklama gösterilir.
- Bildirimlere iki yerden girilir: ana sayfa başlığındaki zil ve Hesap sekmesi.

## Karar

- **İzin ve kayıt (`PushProvider`):**
  - İzin durumları:
    - `granted`;
    - `undetermined`: henüz sorulmadı;
    - `denied`: sistem ayarından kapalı;
    - `unavailable`: simülatör veya EAS proje kimliği olmayan derleme. Bu durumda Expo push tokenı alınamaz.
  - Sorma sırası:
    - `suggest()` ilk iletiden sonra, ilandan ilk mesajdan sonra ve ilk ilan yayınından sonra çağrılır.
    - İzin hiç sorulmadıysa önce açıklama kartı çıkar. Kart cihazda bir kez gösterilir.
    - "Şimdi değil" denirse sistem penceresi açılmaz; izin sonra bildirim ayarlarından istenir.
    - Reddedilmişse ayarlarda telefon ayarlarına giden düğme görünür.
  - Kayıt:
    - İzin varsa oturum açılınca Expo tokenı alınır ve `POST /v1/devices` ile kaydedilir. Token değişmiş olabileceği için her açılışta yenilenir.
    - Android'de bildirim kanalı da bu sırada oluşturulur.
    - API'nin verdiği cihaz kimliği SecureStore'da tutulur.
  - Çıkış:
    - Oturum çıkışında, oturum henüz açıkken cihaz kaydı silinir. Bunun için `Session.onLogout` kancası eklendi.
    - Kapanan hesaba bu cihazdan push gitmez.
  - Ön plan ve rozet:
    - Uygulama öndeyken push bant olarak gösterilir. Açık olan sohbetin push'u gösterilmez.
    - Uygulama simgesindeki sayı okunmamış bildirim sayısıdır.
- **Dokunma:**
  - Push'taki `page` ve `params` uygulama ekranına çevrilir: ilan, sohbet, mesajlar, bildirimler. Liste `APP_LINK_PAGES` ile aynıdır.
  - Diğer sayfalar (sipariş, destek…) `localizedUrl` ile sitede, uygulama içi tarayıcıda açılır. Push'taki `url` doğrudan açılmaz; adres sayfa adından yeniden üretilir.
  - Uygulama kapalıyken yapılan dokunma da son yanıt olarak okunur. Aynı yanıt bir kez işlenir.
- **Bildirimler ekranı:**
  - Web'deki zille aynı API ve aynı `notifications.types.*` metinleri kullanılır. Tutar dilde biçimlenir.
  - Liste `before` imleciyle sayfalanır ve çekerek yenilenir. Dokunulan bildirim iyimser olarak okundu yapılır; "tümünü okundu yap" düğmesi vardır.
  - `notification:new` olayı listeyi ve okunmamış sayısını canlı günceller. Sayaç `RealtimeProvider` içindedir.
- **Bildirim ayarları:**
  - Ekranda bu cihazın push kartı ve kategori × kanal anahtarları bulunur. Web tablosuyla aynı API kullanılır.
  - Kilitli kanal ile doğrulanmamış e-posta veya telefonun kanalı değiştirilemez.
  - Kayıt iyimserdir; hata olursa değişiklik geri alınır ve hata gösterilir.
- **Derin bağlantılar:**
  - `app.config.ts`, site adresleri https ise iOS `associatedDomains` ve Android `autoVerify` `intentFilters` üretir. Yollar `appLinkPatterns()`'tan gelir; ADR-0072'deki sunucu dosyalarıyla aynıdır.
  - `+native-intent` site adresini `matchLocalizedPath` ile ekrana çevirir. Ekranı olmayan site yolu ana sayfaya düşer.
  - `argus://` yolları olduğu gibi açılır. Başka alan adları eşlenmez.
  - EAS proje kimliği `EAS_PROJECT_ID` ile girilir.

## Sonuçlar

- Gerçek push için EAS projesi, FCM ve APNs anahtarları ile mağaza imza bilgileri gerekir. Bunlar 9j'de girilir. O zamana kadar derlemelerde izin durumu `unavailable` olur ve ayarlarda bilgi notu görünür.
- Bildirim metni istemcide üretildiği için yeni bildirim türü mobil sürüm gerektirmez; çeviri paketi yeterlidir.
- Push gövdesinde ileti içeriği yoktur (ADR-0072).
- Expo, Apple ve Google veri işleyen olarak aydınlatma metnine eklenmelidir.
- Diğer marketin alan adından gelen bağlantı: sohbet kimliği marketi taşıdığı için sohbet açılır. İlan ise uygulamanın seçili marketinde aranır ve "bulunamadı" görünür. Bağlantının alan adından marketi seçip ilanı o markette açmak teknik borçtur.

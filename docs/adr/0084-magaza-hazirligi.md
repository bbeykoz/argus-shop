# ADR-0084: Mağaza hazırlığı ve uygulama içi hesap silme

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** 9j

## Bağlam

Faz 9'un kabul kriteri uygulamaların mağazalarda test kanalında olmasıdır. Apple Developer, Google Play ve Expo hesapları henüz yok. Proje sahibinin kararıyla (23.12.2026) bütün gerçek hesap ve sağlayıcı bağlantıları proje sonunda birlikte yapılacak. O zamana kadar kod, yapılandırma ve runbook hazırlanır; bağlantı günü yalnızca değerler doldurulur.

Mağazaların yayından önce istediği ve koda düşen işler:

- derleme ve gönderim yapılandırması;
- mağaza metinleri;
- gizlilik beyanları ve iOS gizlilik bildirimi (privacy manifest);
- yaş sınırı;
- **uygulama içinden hesap silme.** Uygulama hesap açtırdığı için Apple 5.1.1(v) ve Google Play bunu zorunlu tutar. Silme yalnızca web'de vardı (ADR-0008).

## Karar

### Derleme: `apps/mobile/eas.json`

- Üç profil:
  - `development`: geliştirme istemcisi, iOS simülatör;
  - `preview`: dahili dağıtım, Android APK;
  - `production`: mağaza, Android AAB.
- Node 26 ve pnpm 10.34.9 sabit.
- Ortama bağlı değerler (`EXPO_PUBLIC_*`, `EAS_PROJECT_ID`) dosyada değil, EAS ortam değişkenlerinde (`environment`). Depo herkese açık. Değerler henüz yok.
- Sürüm numarası EAS sunucusunda (`appVersionSource: remote`), üretim derlemesinde kendiliğinden artar. Görünen sürüm 1.0.0.
- Gönderim profili:
  - Android dahili kanala taslak olarak;
  - iOS metinleri `store/store.config.json`'dan.
- Güncelleme kanalı (`expo-updates`) yok. Kablosuz güncelleme ayrı bir karar gerektirir: imza, geri alma, mağaza kuralları.

### Mağaza metinleri: kod olarak

- App Store: EAS Metadata (`store/store.config.json`). İçinde ad, alt başlık, açıklama, anahtar kelimeler, sürüm notu, kategoriler (Alışveriş, Yaşam Tarzı) ve yaş anketi var.
- App Store Bulgarca mağaza sayfasını desteklemiyor. Sayfa Türkçe ve İngilizce (ABD); BG'deki kullanıcı İngilizce sayfayı görür. Uygulama Bulgarca açılır (`CFBundleAllowMixedLocalizations`, iOS izin metinleri üç dilde).
- Google Play: `store/play/{tr-TR,bg,en-US}/` altında fastlane `supply` klasör yapısı. Konsola elle yapıştırılabilir veya araçla gönderilebilir.
- Uzunluk sınırları bir jest testiyle denetlenir (`src/test/store-metadata.test.ts`):
  - App Store: ad ve alt başlık 30, anahtar kelimeler 100, açıklama 4000;
  - Play: başlık 30, kısa açıklama 80, uzun açıklama 4000, sürüm notu 500.
- Metinler yalnızca var olan özellikleri anlatır. Kapıda ödeme yalnızca Bulgarca Play metninde var, çünkü bu yöntem yalnızca BG markette.

### Gizlilik

- İzleme yok, reklam yok, mobilde üçüncü taraf analitik veya hata izleme SDK'sı yok. Kart verisi uygulamaya girmez (ADR-0076).
- `app.json` `ios.privacyManifests`:
  - `NSPrivacyTracking: false`;
  - toplanan veri türleri, hepsi kimliğe bağlı ve App Functionality amacıyla;
  - gerekçeli API'ler: UserDefaults `CA92.1`, dosya zaman damgası `C617.1`, açılıştan geçen süre `35F9.1`, disk alanı `E174.1`.
- App Store "App Privacy" ve Google Play "Data safety" form yanıtları runbook'ta (`docs/runbook/magaza-yayini.md`). Kaynak tek: bildirim ve runbook aynı listeyi taşır.
- `usesNonExemptEncryption: false`: yalnızca işletim sisteminin HTTPS'i kullanılıyor.
- Kamera izin metni teslim QR'ını okutmayı da anlatır (ADR-0075). Eklentideki İngilizce metinle üç dildeki `InfoPlist` metinleri aynı.

### Yaş sınırı: 18+

Proje sahibinin kararı. Üyelik 18 yaş şartlı (`minAge`). Uygulama ödeme yapılan bir pazaryeri ve kullanıcılar arası mesajlaşma içerir.

- Apple anketinde içerik soruları "Yok"; ardından yaş derecelendirmesi elle 18+'ya yükseltilir.
- Google'da hedef kitle "18 ve üstü".

### Uygulama içi hesap silme

- Hesabım > Ayarlar > "Hesabımı sil" (`/delete-account`). Ekran:
  - web ile aynı API'yi kullanır (`POST /v1/me/delete`);
  - şifre ister; 2FA açıksa kod alanı da çıkar;
  - onay kutusu işaretlenmeden istek gitmez.
- Bekleme süresi ekranda market ayarından gösterilir (`accountDeletionGraceDays`).
- Başarıda:
  - API tüm oturumları kapatır;
  - uygulama cihazdaki oturumu siler;
  - silinme tarihini bir uyarı penceresinde bildirir.
- `GET /v1/me` `deletionScheduledFor` taşıyorsa Hesabım'da tarihli bant ve "Silmeyi iptal et" (`POST /v1/me/delete/cancel`) gösterilir. Silme bağlantısı bu sırada gizlenir.
- Metinler üç dilde (`mobile.deleteAccount`).

## Sonuçlar

- Hesaplar açıldığında runbook sırayla uygulanır. Koddaki tek değişiklik `store.config.json`'a destek, pazarlama ve gizlilik adreslerinin eklenmesidir.
- Faz 9 kabul kriterinin "test kanalında" kısmı hesaplar açılana kadar açık kalır. Proje sonu bağlama listesinde (ILERLEME) yer alır.
- **Risk: dijital ürünler.** Uygulama dijital satın almayı (e-pin, oyun parası, hesap) web'e yönlendirir. Apple 3.1.1 ve Google Play ödeme politikası bunu itiraz konusu yapabilir. İtiraz gelirse iOS ve Android derlemesinde dijital satın alma düğmesi market ve platform bazlı bir yapılandırma bayrağıyla kapatılır. Bayrak bugün yok; inceleme sonucuna göre eklenir.
- `supportsTablet: true` iPad ekran görüntüsü ve iPad incelemesi gerektirir.
- Apple AB tacir beyanı şirket bilgilerini AB mağazasında herkese açık gösterir (DSA).

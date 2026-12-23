# Mağaza yayını: App Store ve Google Play

Bu belge Argus mobil uygulamasını test kanalına ve mağazaya çıkarma adımlarını anlatır. Kararların gerekçesi ADR-0084'tedir.

Hesaplar proje sonunda proje sahibiyle birlikte açılır ve bağlanır. Koddaki hazırlık:

- `apps/mobile/eas.json`: derleme ve gönderim profilleri;
- `apps/mobile/store/`: mağaza metinleri;
- `apps/mobile/app.json`: iOS gizlilik bildirimi ve izin metinleri.

Bu belge sırayla uygulanır.

## 0. Önkoşullar

| Gerekli                         | Not                                                                                          |
| ------------------------------- | -------------------------------------------------------------------------------------------- |
| Şirket ve D-U-N-S numarası      | Apple kurumsal geliştirici hesabı D-U-N-S ister. Numara birkaç günde çıkar.                  |
| Apple Developer Program (kurum) | Yıllık ücretli. Ekip kimliği (Team ID, 10 karakter) web'deki `APPLE_TEAM_ID`'ye yazılır.     |
| Google Play Console (kurum)     | Tek seferlik ücret. Kurumsal hesapta D-U-N-S ve kimlik doğrulaması istenir.                  |
| Expo hesabı (kurum)             | EAS Build ve EAS Submit. Ücretsiz plan derleme kuyruğu yavaş; yayın haftasında ücretli plan. |
| Canlı alan adları               | Destek, gizlilik ve hesap silme sayfaları mağaza formunda zorunlu (adım 5).                  |
| Demo hesap                      | İnceleme ekibi için: TR markette, e-posta ve telefonu doğrulanmış, 2FA kapalı (adım 7).      |

## 1. EAS projesi

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest init          # EAS proje kimliği oluşur
```

1. Çıkan proje kimliğini EAS ortam değişkeni `EAS_PROJECT_ID` olarak üç ortama da yazın: `development`, `preview`, `production`. `app.config.ts` bu kimliği okur. Kimlik boşsa push kaydı yapılmaz.
2. Aynı ortamlara şu değişkenleri yazın (hepsi "Plain text", gizli değil):

| Değişken                  | production örneği       | preview         |
| ------------------------- | ----------------------- | --------------- |
| `EXPO_PUBLIC_API_URL`     | `https://api.<alan>`    | hazırlık API'si |
| `EXPO_PUBLIC_SITE_URL_TR` | `https://<tr alan adı>` | hazırlık TR web |
| `EXPO_PUBLIC_SITE_URL_BG` | `https://<bg alan adı>` | hazırlık BG web |
| `EAS_PROJECT_ID`          | adım 1'deki kimlik      | aynı            |

3. `eas.json` sürüm numarasını sunucuda tutar (`appVersionSource: remote`). Görünen sürüm `app.json`'daki `version`'dır (1.0.0). Derleme numarası her üretim derlemesinde kendiliğinden artar.

## 2. İmza ve push anahtarları

1. iOS: `npx eas-cli credentials -p ios`. EAS dağıtım sertifikasını ve profili kendisi oluşturur. Push için APNs anahtarını da EAS'a oluşturtun.
2. Android: ilk derlemede EAS bir yükleme anahtarı üretir. Play App Signing açık kalır; asıl imza anahtarını Google tutar.
3. Android push: Firebase projesi açın ve `app.argus.mobile` paketini ekleyin. FCM V1 hizmet hesabı anahtarını `eas credentials -p android` ile EAS'a yükleyin. `google-services.json` gerekmez: Expo push yalnızca FCM V1 anahtarını kullanır.
4. API'de `PUSH_PROVIDER=expo` ve `EXPO_ACCESS_TOKEN` ayarlayın. EAS'ta "Enhanced push security" açıksa token zorunludur.
5. Alan adı bağlantıları (web ortamı, ADR-0072):
   - `APPLE_TEAM_ID`: Apple ekip kimliği;
   - `ANDROID_CERT_FINGERPRINTS`: Play Console > Uygulama bütünlüğü > Uygulama imzalama sayfasındaki **uygulama imzalama** SHA-256 parmak izi. Yükleme anahtarının parmak izi işe yaramaz.
   - Ayarı yaptıktan sonra `https://<alan>/.well-known/apple-app-site-association` ve `/.well-known/assetlinks.json` adreslerinin 200 döndüğünü kontrol edin.

## 3. Test derlemesi

```bash
npx eas-cli build --profile preview --platform all
```

- `preview` dahili dağıtımdır: Android APK bağlantısı ve iOS ad hoc (cihaz kaydı `eas device:create` ile).
- Maestro akışlarını bu derlemede çalıştırın (`apps/mobile/README.md`).
- `development` profili geliştirme istemcisidir. iOS simülatör içindir.

## 4. Mağaza kayıtları

### App Store Connect

1. Uygulama oluşturun:
   - paket kimliği `app.argus.mobile`;
   - birincil dil Türkçe;
   - SKU `argus-mobile`.
2. App Store Bulgarca mağaza sayfası desteklemez. Desteklenen diller listesinde Bulgarca yok (Aralık 2026). BG'deki kullanıcılar İngilizce sayfayı görür. Uygulamanın kendisi Bulgarca açılır.
3. Metinleri gönderin:

```bash
npx eas-cli metadata:push    # store/store.config.json (eas.json'daki metadataPath)
```

Destek, pazarlama ve gizlilik adreslerini gönderimden önce `store.config.json`'a ekleyin (`supportUrl`, `marketingUrl`, `privacyPolicyUrl`; adım 5).

4. **AB tacir durumu (DSA):** Bulgaristan'da dağıtım için Apple tacir beyanı ister. Şirket tacir olarak beyan edilir; adres, telefon ve e-posta AB mağazasında herkese açık görünür.

### Google Play Console

1. Uygulama oluşturun:
   - varsayılan dil Türkçe (`tr-TR`);
   - tür "Uygulama";
   - ücretsiz.
2. Mağaza girişi metinleri `store/play/<dil>/` altında:
   - `title.txt`;
   - `short_description.txt`;
   - `full_description.txt`;
   - sürüm notu `changelogs/default.txt`.

   Diller: `tr-TR`, `bg`, `en-US`. Konsola elle yapıştırılır veya fastlane `supply` ile gönderilir. Klasör yapısı fastlane ile uyumludur.

3. **İlk AAB elle yüklenir.** Google, API ile gönderimi ilk yüklemeden sonra açar.
   1. İlk yüklemeyi `eas build --profile production -p android` çıktısıyla Dahili test kanalına yapın.
   2. Sonrakiler için Play hizmet hesabı anahtarını EAS'a tanıtın.
   3. Ardından `eas submit -p android` kullanın. Profil dahili kanala taslak olarak gönderir.

## 5. Zorunlu adresler

| Alan                      | Adres (yollar `packages/config/src/paths.config.ts`)                                     |
| ------------------------- | ---------------------------------------------------------------------------------------- |
| Gizlilik politikası       | `https://<tr alan>/yasal/privacy`; BG: `https://<bg alan>/pravna-informatsiya/privacy`   |
| Destek                    | `https://<tr alan>/guvenli-alisveris` (girişsiz açılır; destek talebi `/hesabim/destek`) |
| Hesap silme (Google Play) | `https://<tr alan>/hesabim/gizlilik`: giriş yapıp "Hesabımı sil"                         |
| Pazarlama (isteğe bağlı)  | ana sayfa                                                                                |

Uygulama içinde hesap silme: Hesabım > Ayarlar > "Hesabımı sil". Apple 5.1.1(v) ve Google Play hesap silme şartını karşılar. Silme talebi şifre ister, 2FA açıksa kodu da ister. Bekleme süresi market ayarındaki `accountDeletionGraceDays` kadardır (30 gün). Bu süre boyunca Hesabım'da "Silmeyi iptal et" görünür.

## 6. Gizlilik beyanları

İzleme (tracking) yok. Uygulamada reklam ve reklam kimliği (IDFA/AAID) yok, üçüncü taraf analitik SDK'sı yok. Kart bilgileri uygulamaya hiç girmez: ödeme, lisanslı kuruluşun sayfasında uygulama içi tarayıcıda yapılır.

### App Store "App Privacy"

Tümü **kimliğe bağlı**, **izleme için değil**, amaç **App Functionality**. Apple'ın tanımında bu amaç güvenlik ve dolandırıcılık önlemeyi de kapsar (ör. iletilerde IBAN ve telefon uyarısı).

| Apple veri türü              | Neden                                                           |
| ---------------------------- | --------------------------------------------------------------- |
| Name                         | Görünen ad, teslim alıcısı                                      |
| Email Address                | Hesap ve bildirim                                               |
| Phone Number                 | SMS doğrulaması (ilan vermek için), kargo                       |
| Physical Address             | Kargo teslim adresi                                             |
| User ID                      | Hesap kimliği                                                   |
| Coarse Location              | Yakındaki ilanlar ve ilan konumu (yalnızca kullanıcı isteyince) |
| Photos or Videos             | İlan ve sohbet fotoğrafları                                     |
| Emails or Text Messages      | Uygulama içi mesajlaşma                                         |
| Other User-Generated Content | İlan metinleri, teklifler                                       |
| Purchase History             | Siparişler                                                      |

Toplanmayanlar: Precise Location (Android'de ince konum izni engelli, iOS'ta yaklaşık konum istenir), Payment Info, Contacts, Health, Browsing History, Search History (cihazda), Diagnostics (mobilde hata izleme SDK'sı yok), Device ID, Advertising Data.

`app.json` içindeki `ios.privacyManifests` aynı listeyi bildirir. Zorunlu gerekçeli API'ler: UserDefaults `CA92.1`, dosya zaman damgası `C617.1`, açılıştan geçen süre `35F9.1`, disk alanı `E174.1`. Expo modülleri kendi bildirimlerini ayrıca getirir. Derlemeden sonra Xcode Organizer'daki "Privacy Report" ile birleşik bildirimi kontrol edin.

İhracat uyumluluğu: uygulama yalnızca işletim sisteminin standart HTTPS şifrelemesini kullanır. `ITSAppUsesNonExemptEncryption = false` (`ios.config.usesNonExemptEncryption`).

### Google Play "Data safety"

- **Veri toplama:** Evet. **Paylaşım:** Ödeme ve kargo kuruluşlarına işlem için aktarım, Google'ın tanımında "hizmet sağlayıcı" sayılır ve paylaşım olarak beyan edilmez.
- **Aktarımda şifreleme:** Evet (HTTPS). **Silme talebi:** Evet (uygulama içi ve web adresi, adım 5).

| Kategori: tür                                 | Zorunlu mu   | Amaç                                   |
| --------------------------------------------- | ------------ | -------------------------------------- |
| Kişisel bilgi: ad, e-posta, kullanıcı kimliği | Zorunlu      | Hesap yönetimi, uygulama işlevi        |
| Kişisel bilgi: telefon                        | İsteğe bağlı | Hesap güvenliği, uygulama işlevi       |
| Kişisel bilgi: adres                          | İsteğe bağlı | Uygulama işlevi (kargo)                |
| Finansal bilgi: satın alma geçmişi            | İsteğe bağlı | Uygulama işlevi                        |
| Konum: yaklaşık konum                         | İsteğe bağlı | Uygulama işlevi                        |
| Mesajlar: uygulama içi mesajlar               | İsteğe bağlı | Uygulama işlevi, dolandırıcılık önleme |
| Fotoğraflar                                   | İsteğe bağlı | Uygulama işlevi                        |
| Uygulama etkinliği: diğer kullanıcı içeriği   | İsteğe bağlı | Uygulama işlevi                        |
| Cihaz veya diğer kimlikler: push jetonu       | İsteğe bağlı | Uygulama işlevi (bildirim)             |

## 7. Yaş sınırı ve inceleme

**Yaş sınırı 18+.** Proje sahibinin kararıdır (23.12.2026). Üyelik zaten 18 yaş şartlıdır (`minAge`). Uygulama ödeme yapılan bir pazaryeridir ve kullanıcılar arası mesajlaşma içerir.

- **Apple:**
  - Yaş derecelendirme anketinde şiddet, cinsellik, kumar ve benzeri soruların tümü "Yok".
  - Kullanıcı içeriği ve mesajlaşma "Var"; sınırsız web erişimi "Hayır".
  - Sonra "Age Rating Override" ile **18+** seçilir.
  - `store.config.json` `seventeenPlus: true` taşır. Apple'ın yeni 18+ seçeneği formda elle işaretlenir.
- **Google:**
  - IARC anketinde kullanıcı etkileşimi, konum paylaşımı ve dijital alışveriş "Evet".
  - Hedef kitle "18 yaş ve üstü"; uygulama çocuklara yönelik değildir.
- **Kullanıcı içeriği (Apple 1.2):** İlan ve kullanıcı şikâyeti ile engelleme var. Moderasyon kuyruğu ve 24 saat içinde işlem bilgisi inceleme notuna yazılır.
- **Ödemeler (Apple 3.1.3(e), 3.1.5; Google Play ödemeler politikası):** Fiziksel ürün ve hizmet ödemesi uygulama içi satın alma dışında yapılır. Bu izinlidir.
  - Risk: dijital ürünlerde (e-pin, oyun parası, hesap) uygulama web'e yönlendirir.
  - İnceleme bunu itiraz konusu yapabilir. O durumda iOS derlemesinde dijital satın alma düğmesi kapatılır; bu iş bir yapılandırma bayrağıyla ileride eklenir.
  - Mağaza ve hukuk açısından proje sonunda netleştirilir.
- **İnceleme notu** (`store.config.json` > `review`). Gönderimden önce şunlar eklenir:
  - demo hesap e-postası ve şifresi;
  - "Güvenli Öde, lisanslı ödeme kuruluşunun sayfasında 3D Secure ile; test kartı: …";
  - elden teslim QR'ı için ikinci demo hesap.

## 8. Ekran görüntüleri

`supportsTablet: true` olduğu için App Store iPad görüntüsü de ister. Gerekli boyutlar:

- iPhone 6,9" (1320 × 2868) zorunlu, 6,5" isteğe bağlı;
- iPad 13" (2064 × 2752);
- Play telefon (en az 1080 px kısa kenar), en az 2, en çok 8.

Önerilen sıra: keşfet, ilan ayrıntısı + Güvenli Öde, hızlı ilan, mesajlar, sipariş takibi. Her dilde ayrı çekilir: `tr`, `bg` (Play), `en`. Görüntüler sentetik verili hazırlık ortamından alınır, gerçek kullanıcı verisi kullanılmaz.

## 9. Yayın kontrol listesi

- [ ] `pnpm --filter @argus/mobile test`: mağaza metni sınırları ve hesap silme testleri geçti.
- [ ] `EAS_PROJECT_ID` ve `EXPO_PUBLIC_*` üretim ortamında; `app.json` sürümü doğru.
- [ ] Push: gerçek cihazda bildirim geldi (iOS ve Android).
- [ ] Alan adı bağlantıları: ilan bağlantısı uygulamada açılıyor.
- [ ] TestFlight dahili test ve Play dahili test kanalında derleme var (Faz 9 kabul kriteri).
- [ ] Gizlilik ve yaş formları bu belgeyle aynı.
- [ ] Demo hesap çalışıyor, inceleme notu dolu.

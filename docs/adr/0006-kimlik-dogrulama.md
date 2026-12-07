# ADR-0006: Kimlik doğrulama ve oturumlar

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 1

## Bağlam

Faz 1 kayıt, giriş, oturum yönetimi ve şifre sıfırlama istiyor. Kullanıcı verisi market başına
ayrı veritabanında (ADR-0005). Web (Next.js), mobil (Expo) ve ileride üçüncü taraf istemciler
aynı API'yi kullanacak. Proje sahibi hazır bir kimlik servisi (Auth0, Keycloak vb.) yerine
kendi modülümüzü seçti (07.12.2026).

## Karar

- **Parola:** argon2id (19 MiB, 2 tur, 1 iş parçacığı; OWASP önerisi). Uzunluk 10–128,
  karmaşıklık kuralı yok (NIST SP 800-63B). Parametreler değişirse girişte yeniden özetlenir.
- **Erişim tokenı:** 15 dakikalık JWT (HS256, `jose`). `sub` = `tr_<uuid>`, `mkt` = market,
  `sid` = oturum. API yalnızca `Authorization: Bearer` kabul eder; çerez okumaz.
- **Yenileme tokenı:** opak, 256 bit rastgele, `tr.` / `bg.` önekli; yalnızca SHA-256 özeti
  saklanır. Her kullanımda döner. Kullanılmış bir token tekrar gelirse oturum iptal edilir
  (çalınmış token tespiti). Oturum 30 gün kullanılmazsa düşer.
- **Anında iptal:** çıkış, tüm cihazlardan çıkış ve şifre sıfırlamada oturum kimliği, erişim
  tokenının ömrü kadar Redis'te iptal listesine yazılır; guard her istekte bakar.
- **Web:** Next.js sunucusu tokenları kendi httpOnly, `SameSite=Lax`, `Secure` çerezinde tutar
  (BFF). Tarayıcı JavaScript'i tokena erişemez. API çerez kullanmadığı için API'de CSRF yüzeyi
  yoktur; web'in kendi form uçları Faz 1e'de CSRF korumasıyla yazılacak.
- **Mobil:** tokenlar `expo-secure-store` içinde.
- **Hesap varlığı sızmaz:** kayıt, doğrulama tekrarı ve şifre sıfırlama her zaman 202 döner.
  Kayıtlı e-postaya yeni kayıt denemesinde hesap sahibine bilgi e-postası gider. Giriş hatası
  tek mesajdır; kullanıcı yokken de parola özeti hesaplanır.
- **Kaba kuvvet:** IP başına kimlik uçları rate limit'i (Redis, `AUTH_THROTTLE_*`), ayrıca
  hesap başına 5 / IP başına 30 hatalı girişte 15 dakika kilit. Kilit sayacı kayıtlı olmayan
  e-postalar için de tutulur. Redis erişilemezse giriş reddedilir (kapalı başarısızlık).
- **Tek kullanımlık bağlantılar** (e-posta doğrulama 48 saat, şifre sıfırlama 30 dakika)
  URL parçasında (`#token=`) taşınır; sunucu loglarına ve Referer başlığına düşmez.
- **Kişisel veri:** e-posta AES-256-GCM ile şifreli, aramalar HMAC kör diziniyle; IP yalnızca
  HMAC özeti olarak saklanır.

- **Telefon doğrulama (1b):** 6 haneli SMS kodu, Redis'te HMAC özeti olarak 5 dakika; kullanıcı
  başına 60 sn yeniden gönderme beklemesi, numara başına günde 10 kod (SMS pompalama
  dolandırıcılığına karşı), kod başına 5 deneme. Numaranın başka hesapta kayıtlı olduğu ancak kod
  doğrulandıktan sonra söylenir. SMS sağlayıcısı adaptör arkasında (`SmsProvider`); sağlayıcı
  bağlanana kadar geliştirme taklidi SMS'i Mailpit'e gönderir.
- **İki adımlı doğrulama (1b):** TOTP (RFC 6238, `otplib`), ±30 sn tolerans, aynı zaman adımı
  ikinci kez kabul edilmez. 10 tek kullanımlık yedek kod (HMAC özeti saklanır). TOTP açıksa
  giriş `mfaRequired` + kısa ömürlü `mfaToken` döner (5 deneme); `POST /v1/auth/login/mfa`
  ikinci adımı tamamlar. Kapatmak parola ve kod ister.
- **Yeni cihaz uyarısı (1b):** son 90 günde ne bu tarayıcı ne bu ağ görülmediyse kullanıcının
  dilinde e-posta. İlk giriş ve yalnızca birinin değişmesi uyarı üretmez (gereksiz uyarı
  yorgunluğuna karşı).

## Sonuçlar

- Kimlik altyapısı bizim sorumluluğumuzda: güvenlik güncellemeleri, anahtar döndürme ve
  denetimler bizim. Google / Apple girişi (proje sahibinin kararıyla en sona bırakıldı) bu
  modüle bağlanacak.
- HS256 tek bir sırla çalışır; API'den başka servis token doğrulayacaksa (mikroservis)
  asimetrik imzaya (EdDSA) geçilecek.
- E-postalar şimdilik süreç içinde arka planda gönderiliyor; kalıcı kuyruk Faz 4'te.

## Değerlendirilen seçenekler

- **Hazır kimlik servisi (Keycloak, Auth0, Ory):** hızlı, ama iki veritabanlı veri yerleşimi,
  Türkçe/Bulgarca e-posta şablonları ve ileride NVİ / KYC akışlarıyla entegrasyon zorlaşır;
  barındırılan servislerde kişisel veri üçüncü tarafa gider.
- **Yalnızca oturum çerezi (sunucu tarafı oturum):** web için basit, mobil ve üçüncü taraf
  istemciler için ayrı mekanizma gerektirir.
- **Uzun ömürlü JWT:** iptal edilemez; reddedildi.

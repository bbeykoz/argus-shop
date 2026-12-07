# ADR-0009: Web BFF, oturum çerezleri ve sunucu tarafı yükleme

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 1e

## Bağlam

API (ADR-0006) kısa ömürlü erişim JWT'si ve dönen yenileme tokenı verir. Web arayüzünün bu
tokenları nerede tutacağı, yenilemeyi nasıl yapacağı, istemci IP'sini API'ye nasıl ileteceği
(kaba kuvvet koruması ve şüpheli giriş uyarısı IP'ye bakar) ve dosyaları (profil fotoğrafı,
kurumsal belge) nesne deposuna nasıl yükleyeceği belirlenmeliydi. Tokenları tarayıcı
JavaScript'ine vermek XSS'te hesabı ele geçirmeye açar.

## Karar

- **BFF (backend for frontend):** tarayıcı API'ye hiç gitmez. Sayfalar ve Server Action'lar
  API'yi sunucudan çağırır (`apps/web/src/server/api.ts`). API'nin iç adresi `API_INTERNAL_URL`.
- **Tokenlar httpOnly çerezlerde:** `argus_at` (erişim), `argus_rt` (yenileme), `argus_mfa`
  (iki adımlı girişin ara tokenı). `SameSite=Lax`, yol `/`. HTTPS'te `Secure` ve `__Host-` öneki
  (`COOKIE_SECURE`; üretimde varsayılan açık). Tema tercihi (`argus_theme`) gizli değildir ve
  istemci yazar.
- **CSRF:** durum değiştiren her işlem Server Action'dır; Next.js Server Action isteklerinde
  `Origin` ile `Host` başlığını karşılaştırır. GET istekleri durum değiştirmez. Ters vekil
  `Host`'u değiştiriyorsa `serverActions.allowedOrigins` ayarlanmalıdır.
- **Yenileme tek noktada:**
  - Sayfa gezinmesinde `proxy.ts` erişim tokenının süresi dolmuşsa veya 30 sn içinde dolacaksa
    yeniler. Yeni çerezlerle aynı adrese 307 ile yönlendirir.
  - Server Action içinde `api()` 401 alırsa bir kez yeniler ve isteği tekrarlar.
  - Aynı yenileme tokenı için eşzamanlı istekler (iki sekme, paralel istekler) 10 sn boyunca tek
    API çağrısını paylaşır. Böylece API'nin "kullanılmış token yeniden geldi" tespiti oturumu
    kapatmaz.
  - Yenileme tokenı geçersizse çerezler silinir. API'ye ulaşılamıyorsa çerezlere dokunulmaz.
- **İstemci IP'si:** Next.js istemcinin gönderdiği `X-Forwarded-For` başlığını korur ve sonuna
  soket adresini ekler. Web bu yüzden zinciri sağdan, güvenilen vekil sayısı
  (`TRUSTED_PROXY_HOPS`) kadar atlayarak okur. Soldaki, istemcinin uydurabileceği değerlere
  bakılmaz. API `X-Forwarded-For`'u yalnızca güvenilen vekillerden kabul eder (`TRUST_PROXY`,
  Express `trust proxy`). Yerel compose'da bu konteyner ağıdır (`uniquelocal`).
- **Sunucu tarafı yükleme:** dosya Server Action'a gelir (gövde sınırı 11 MB). Web API'den imzalı
  PUT adresi alır ve dosyayı depoya kendisi yükler. API kaydetmeden önce nesnenin türünü ve
  boyutunu yeniden denetler. Tarayıcı depoya yazmaz, bu yüzden S3 CORS ayarı gerekmez. Okuma
  bağlantıları (profil fotoğrafı) imzalı ve kısa ömürlüdür. Yerelde imzalı adresin hem
  tarayıcıdan hem web konteynerinden açılabilmesi için depo `s3.localhost` adıyla erişilir
  (compose ağ takma adı).
- **Arayüz:**
  - Yollar dile göre çevrilir (`@argus/config` `LOCALIZED_PATHS`; next-intl `pathnames`). API'nin
    e-postalardaki bağlantıları da aynı tablodan üretilir.
  - Tek kullanımlık tokenlar URL parçasında (`#token=`) gelir. Sayfa tokenı okur, adres
    çubuğundan siler ve Server Action ile API'ye gönderir.
  - Girişten sonraki `next` adresi yalnızca dil önekli site içi yol olabilir (açık yönlendirmeye
    karşı).

## Sonuçlar

- Üretimde web'in önündeki load balancer için `TRUSTED_PROXY_HOPS` en az 1 olmalıdır. API'de
  `TRUST_PROXY` yalnızca web sunucularının ağı olmalıdır. Aksi hâlde IP'ye bağlı hız sınırı
  aşılabilir.
- Yenileme paylaşımı tek web süreci içindedir. Birden çok web örneğinde aynı kullanıcının iki
  isteği farklı örneklere düşüp aynı anda yenilenirse oturum kapanabilir. Yapışkan oturum veya
  Redis'te paylaşılan kilit gerekirse eklenecek.
- Mobil uygulama (Faz 9) BFF kullanmaz; tokenları güvenli depoda tutup API'yi doğrudan çağırır.
- Yerel compose'da kimlik uçlarının hız sınırı 100/dk'dır (`AUTH_THROTTLE_LIMIT`). Tüm tarayıcı
  ve uçtan uca test istekleri tek IP'den gelir. Üretim varsayılanı 10/dk.

## Değerlendirilen seçenekler

- **Tokenlar `localStorage`'da, tarayıcı API'yi doğrudan çağırır:** XSS'te tokenlar çalınır;
  CORS ve CSRF yüzeyi büyür. Reddedildi.
- **API kendi çerezini koyar (aynı site):** API ile web aynı üst alan adında olmalı ve iki market
  alan adında ayrı çerez yönetimi gerekir. BFF daha basit. Reddedildi.
- **Tarayıcıdan depoya doğrudan yükleme:** büyük dosyalarda daha verimlidir ama depo CORS'u ve
  RustFS/sağlayıcı farkları gerekir. Faz 2'de ilan fotoğrafları için yeniden değerlendirilecek.

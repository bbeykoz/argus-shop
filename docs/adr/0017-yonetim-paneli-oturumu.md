# ADR-0017: Yönetim paneli oturumu ve katalog ekranları

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 2f-1

## Bağlam

Faz 2'nin kabul kriteri şunu ister: yönetim panelinden yeni bir kategori ve alanları tanımlanınca
ilan formu kod değişmeden oluşmalı. Katalog yönetimi API'si Faz 2a'dan beri vardı (ADR-0010).
Yönetim paneli (`apps/admin`) ise yalnızca Faz 0 iskeletiydi: giriş, oturum ve API bağlantısı
yoktu.

ILERLEME kararı: personel rolleri şimdi, tam yönetim paneli Faz 8'de. Personel işlemlerinde 2FA
zorunludur (ADR-0010).

Proje sahibinin onayladığı öneriler (08.12.2026):

- Panel üretimde ayrı alt alan adında çalışır. IP kısıtlaması Faz 8'de gelir.
- Moderasyon kuralları ekranı şimdi (2f-2) yapılır, Faz 8'e bırakılmaz.

## Karar

### Ortak BFF paketi

Web'in oturum parçaları `@argus/bff` paketine taşındı. Web ve panel aynı kodu kullanır:

- oturum çerezleri: `sessionCookieKit`;
- token yenileme ve tekilleştirme: `refreshTokens`;
- istemci IP'si ve token süresi;
- form durumu: `FormState`, `errorState`, `safeNext`.

Paket çerçeveden bağımsızdır, Next'e bağlı değildir. `server/api.ts` ve `proxy.ts` her
uygulamada ayrı kalır, çünkü ortam değişkenleri ve market çözümü farklıdır.

### Panel oturumu

Panel, web ile aynı BFF modelini kullanır (ADR-0009): tarayıcı API'ye ve tokenlara erişmez,
çağrıları server action ve sunucu bileşenleri yapar.

**Çerezler.** Panel çerezlerinin adı ayrıdır: `argus_admin_at`, `argus_admin_rt`,
`argus_admin_mfa`. Ayrı ad gerekir, çünkü çerezler bağlantı noktasına göre ayrılmaz:
`localhost:3000` ile `localhost:3001` aynı çerezleri görür. Böylece site oturumu panele, panel
oturumu siteye taşınmaz. Panel çerezleri `SameSite=Strict`'tir: başka bir siteden gelen hiçbir
istek panel oturumunu taşımaz. Üretimde `__Host-` öneki kullanılır.

**Giriş.** Giriş iki adımlıdır: önce e-posta ve şifre, sonra TOTP veya yedek kod.

- API 2FA istemeden token verirse hesapta 2FA kapalıdır. Panel bu oturumu hemen kapatır
  (`/v1/auth/logout`). Kullanıcıya sitedeki Güvenlik sayfasının bağlantısı gösterilir.
- İkinci adımdan sonra `/v1/me` okunur. Personel rolü veya yönetilen market yoksa oturum
  kapatılır, çerez yazılmaz.
- Giriş iki marketin veritabanına da bakar (ADR-0005). Bu yüzden girişte market seçilmez.
  `DEFAULT_MARKET` yalnızca hangi veritabanına önce bakılacağını belirler.
- Oturum, sitedeki oturumlar listesinde "Argus Admin" cihaz adıyla görünür.

**Yetki.**

- `/v1/me` artık `staffRoles` ve `staffMarkets` alanlarını döner. Hesap etkin değilse ikisi boş
  dizidir. Panel bu alanları yalnızca menüyü, market seçiciyi ve "erişim yok" sayfasını çizmek
  için kullanır.
- Asıl denetim her API isteğinde `StaffGuard`'dadır. Rol, 2FA ve market her istekte
  veritabanından okunur.
- Rolü geri alınan personel bir sonraki istekte 403 alır.

### Adresler

Adres biçimi `/<arayüz dili>/<market>/<bölüm>` şeklindedir. Örnek: `/tr/bg/catalog`, yani
Türkçe arayüzle BG kataloğu.

- Market seçici yalnızca personelin yönettiği marketleri gösterir.
- Geçersiz market parçası 404 döner. Yetkisi olmayan market "erişim yok" sayfasını açar.
- Menü role göre çizilir. ADMIN her rolü kapsar.

### Katalog ekranları (CATALOG_ADMIN)

**Kategori ağacı.**

- Sıralama önce sıra numarasına, sonra ada göredir.
- Her satırda anahtar, ilan tipi, alan sayısı ve "bu markette kapalı" işareti görünür.
- Aynı sayfada yeni kategori formu bulunur.

**Kategori sayfası.**

- Bilgiler düzenlenebilir: üç dilde ad ve adres parçası, üst kategori (kendi alt ağacı hariç),
  ilan tipi, simge, sıra ve market görünürlüğü.
- Sayfada şunlar da bulunur:
  - alan listesi, üst kategoriden gelenler işaretli;
  - yeni alan formu;
  - form önizlemesi;
  - diğer markete kopyalama;
  - arşivleme.

**Alan sayfası.**

- Bilgiler düzenlenebilir: üç dilde ad, birim ve açıklama, zorunluluk, filtre, aralık, uzunluk ve
  bağlı alan.
- Seçimli alanlarda seçenekler yönetilir:
  - ekleme, düzenleme ve arşivleme;
  - bağımlı alanda üst seçeneğe göre süzme;
  - CSV ile içe aktarma.
- Seçimli alan oluşturulunca doğrudan alan sayfasına gidilir, çünkü sıradaki iş seçenekleri
  girmektir.

**Form önizlemesi.** Önizleme web sihirbazının kurallarını izler: alan sırası, zorunlu veya
isteğe bağlı etiketi, birim ve açıklama aynıdır. Denetimler kapalıdır. Panel web'in
bileşenlerini içe aktarmaz; önizleme yalnızca şemayı gösterir.

**Kalıcılık.** Kayıtlar silinmez, arşivlenir. Arşivlemeden önce açıklama ve ikinci bir onay
düğmesi gösterilir.

**Dil.** Bütün panel metinleri `admin` çeviri ad alanındadır ve üç dilde yazılır. Eski
`common.admin` anahtarları kaldırıldı.

## Sonuçlar

- Yeni kategori ve alanlar koddan değil, panelden tanımlanır. Uçtan uca testte panelde
  tanımlanan kategori web sihirbazında hemen kullanılır ve ilan yayımlanır
  (`e2e/admin-catalog.spec.ts`).
- Moderasyon, şikâyet ve kural ekranları (2f-2) aynı oturum, kapı ve menü yapısına eklenir.
- Panel çerezleri sitedekilerden ayrı olduğu için aynı tarayıcıda iki oturum birlikte açık
  kalabilir. Bu kasıtlıdır: personel kendi alıcı hesabıyla da siteye girebilir.
- Faz 8'de eklenecekler:
  - IP kısıtlaması;
  - market ayarlarının panelden düzenlenmesi;
  - denetim kaydı ekranı;
  - rol atamanın panelden yapılması (şimdilik `node dist/cli.js grant-role`).

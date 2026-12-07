# ADR-0010: Kategori kataloğu, market başına kopya ve personel yetkileri

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 2a

## Bağlam

Kategori ağacı iki markette ortaktır, ama her kategori ve alan markete göre açılıp kapatılabilir.
Bulgaristan'a özgü alanlar vardır (vinyet, tescil, Akt 16); Türkiye'ye özgü alanlar da vardır
(tapu durumu). Market başına ayrı veritabanı kullanıyoruz (ADR-0005). Bu yüzden kataloğun nerede
duracağına karar vermek gerekiyordu.

Kataloğu personel yönetecek. Tam yönetim paneli Faz 8'de gelecek, ama Faz 2'nin kabul kriteri şu:
"admin yeni kategori ve alan tanımlayınca form kod değişmeden oluşuyor". Bu yüzden personel
rolleri şimdi gerekiyor.

## Karar

- **Katalog her marketin veritabanında, aynı kimliklerle durur.** Tablolar şunlar: `Category`,
  `CategorySlug`, `AttributeDefinition`, `AttributeOption`, `Translation`.
  - İlanlar ve kategoriler aynı veritabanında olur. Böylece yabancı anahtar ve birleştirme
    (join) market içinde kalır.
  - Bir marketin kesintisi diğerinin kataloğunu etkilemez.
- **Başlangıç verisi aynı kimliklerle yüklenir.** Kimlik addan türetilir (UUIDv5,
  `stableId('category:vehicles.cars')`).
  - Komut: `node dist/cli.js seed-catalog`. Compose'da `api-seed` bunu her açılışta çalıştırır.
  - Yalnızca eksik kayıtlar eklenir; yönetim panelindeki değişiklikler ezilmez.
  - Markete özgü kategori ve alanlar veride `markets` ile işaretlenir.
- **Yönetimde "diğer markete kopyala":** bir alt ağaç; alanları, seçenekleri ve çevirileriyle
  hedef markete aynı kimliklerle yazılır.
  - Hedefte tek işlemde yazılır. İki veritabanı tek işlemde birleşmez; kaynak yalnızca okunur.
  - Hedefteki görünürlük (`enabled`) korunur. Böylece bir markette kapatılmış kategori yeniden
    kopyalamada açılmaz.
  - Hedefte aynı anahtar ya da adres başka bir kayıttaysa işlem reddedilir.
- **Ağaç sorgusu için materialized path kullanılır:** `path = /<kökId>/…/<id>/` ve `depth`.
  - Alt ağaç sorgusu `path LIKE '<önek>%'` ile yapılır; bunun için `text_pattern_ops` dizini var.
  - Taşıma tek bir SQL güncellemesidir. Kategoriyi kendi alt ağacına taşımak reddedilir.
- **Adresler (slug) dil başına tekildir:** `CategorySlug(locale, slug)`.
  - Bulgarca adresler resmî transliterasyonla Latin harfe çevrilir (`/bg/avtomobili`).
  - Üretilen adres doluysa önce üst kategorinin adresiyle birleştirilir, sonra sayı eklenir.
    Elle verilen adres doluysa hata döner.
- **Görünür ağaç süreç içinde 60 sn önbelleğe alınır.** Yönetim değişikliği bu süreçteki
  önbelleği hemen temizler.
- **Personel rolleri `User` tablosunda tutulur:** `staffRoles` (MODERATOR, CATALOG_ADMIN, ADMIN)
  ve `staffMarkets`.
  - Yönetim uçları `/v1/admin/:market/...` biçimindedir ve `@RequireStaff(rol)` ile işaretlenir.
  - `StaffGuard` her istekte üç şeyi veritabanından denetler: rol, oturumun ikinci adımla açılmış
    olması ve yoldaki marketin personelin marketleri arasında olması. Geri alınan yetki bu yüzden
    hemen düşer.
  - ADMIN her rolün yetkisine sahiptir.
- **Personel için iki adımlı oturum zorunludur:** `Session.secondFactorAt`. Bu alan yalnızca TOTP
  veya yedek kodla tamamlanan girişte dolar; parolayla açılan oturum yönetim uçlarına giremez.
- **Rol verme şimdilik komut satırından yapılır:** `grant-role` ve `revoke-roles`. Her ikisi de
  denetim kaydına yazılır. Rol yönetim ekranı Faz 8'de gelecek.

## Sonuçlar

- Katalog değişikliği iki markete ayrı ayrı uygulanır; "kopyala" bunu tek tıka indirir. İki
  katalog zamanla ayrışabilir. Bu bilinçli bir seçimdir, çünkü market bazlı görünürlük ve alanlar
  isteniyor.
- Personel kendi marketinin veritabanındaki kullanıcıdır. Başka markette yaptığı işlemin denetim
  kaydında `actorMarket` yazar.
- Önbellek süreç içindedir. Birden çok API örneğinde diğer örnekler en geç 60 sn sonra yenilenir.
  Gerekirse Redis yayın/abone ile anında temizleme eklenecek.

## Değerlendirilen seçenekler

- **Ortak katalog veritabanı (üçüncü veritabanı):** tek kaynak olurdu, ama ilan ↔ kategori
  bütünlüğü veritabanları arasında kalırdı ve tek nokta arızası oluşurdu. Reddedildi.
- **Closure table:** derin ağaçta okuma hızlıdır, ama taşıma ve ekleme daha karmaşıktır.
  Ağacımız birkaç yüz düğüm olacak. Reddedildi.
- **Ayrı personel hesapları (ayrı tablo veya ayrı kimlik sistemi):** daha güçlü bir ayrım sağlar,
  ama ikinci bir giriş akışı gerektirir. Şimdilik zorunlu 2FA ve market yetkisi yeterli. Faz 8'de
  yeniden değerlendirilecek.

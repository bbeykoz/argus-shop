# ADR-0052: Personel ve kullanıcı yönetimi

- **Durum:** Kabul edildi
- **Tarih:** 11.12.2026
- **Faz:** 8a

## Bağlam

Faz 8'in ilk adımı yönetim panelinin temelini tamamlar. Bu adımdan önce dört eksik vardı:

- Personel rolü yalnızca komut satırından (`grant-role`) verilebiliyordu.
- Personelin bir kullanıcıyı bulup durumunu göreceği bir ekran yoktu. Yaptırım geçmişine yalnızca bir ilan veya şikâyet üzerinden ulaşılabiliyordu.
- Kurumsal belgeler (KYC seviye 3) için inceleme ekranı yoktu. Geliştirmede `BUSINESS_REVIEW_MODE=auto` başvuruyu kendiliğinden onaylıyordu.
- Denetim kaydı yazılıyordu ama panelde okunamıyordu.

Proje sahibinin kararları (11.12.2026):

- Yeni `FINANCE` rolü eklenir.
- `ADMIN` süper admindir: rol verir ve ayarları yönetir. Ayrı bir `SUPER_ADMIN` rolü yoktur.

## Karar

### Roller ve yetki

- `StaffRole` listesine `FINANCE` eklenir. Bu adımda finans görevlisi yalnızca kullanıcı arama ve ayrıntısını görür. Finans ekranları 8b ve 8c'de gelir.
- `RequireStaff` birden çok rol alabilir; sayılan rollerden biri yeter. `ADMIN` her rolü kapsamaya devam eder.
- Kullanıcı arama ve ayrıntısı şu rollere açıktır: `MODERATOR`, `SUPPORT`, `ARBITER`, `RISK`, `FINANCE`. Katalog yöneticisi kullanıcıları görmez.
- Panelin menü öğeleri de rol listesi alabilir. Menü ve sayfa kapısı API ile aynı kuralı izler.

### Panelden rol verme (yalnızca ADMIN)

Kurallar:

- Yönetici kendi rollerini değiştiremez. Bu kural kendini kilitlemeyi ve yetki yükseltmeyi önler. Yönetici kendisi `ADMIN` olarak kaldığı için son yönetici de düşürülemez.
- Rol yalnızca etkin ve iki adımlı doğrulaması açık hesaba verilir. Rol kaldırma her durumdaki hesapta yapılabilir.
- Yönetici yalnızca kendi yönettiği marketleri verip alabilir. Kullanıcının başka marketlerdeki yetkisi olduğu gibi kalır.
- Tüm roller kaldırılınca market yetkileri de boşalır.

Her değişiklik `staff.role_granted` eylemiyle denetim kaydına yazılır. Kayıtta yeni ve önceki roller, marketler ve `via: 'panel'` bulunur. Komut satırı aracı aynı eylemi `via: 'cli'` ile yazmaya devam eder.

### Kullanıcı arama ve ayrıntı

Arama şu değerlerle yapılır:

- herkese açık kimlik (`tr_<uuid>`) veya UUID
- tam e-posta adresi
- tam telefon numarası
- görünen adın bir parçası (en az 3 karakter)

E-posta ve telefon şifreli saklanır. Bu yüzden yalnızca tam değerle, mevcut HMAC özetleri (`emailHash`, `phoneHash`) üzerinden bulunur. Kısmi e-posta araması bilinçli olarak yoktur. Telefon market bölgesine göre E.164'e çevrilir. Başka marketin kimliği boş sonuç verir.

Kişisel veri en aza indirilir (KVKK/GDPR):

- Listede ve ayrıntıda e-posta maskelidir (`al******@example.com`).
- Telefon maskelidir (`+90********67`).
- Silinmiş hesabın iletişim bilgisi çözülmez.

Ayrıntı sayfası şunları gösterir:

- hesap ve doğrulama durumu (e-posta, telefon, kimlik, 2FA, KYC seviyesi)
- yaptırım bitişi
- ilan, sipariş, açık uyuşmazlık ve yaptırım sayıları
- kurumsal başvuru özeti

Rolüne göre bağlantılar da vardır: yaptırım geçmişi (`MODERATOR`), kurumsal inceleme (`RISK`) ve denetim kayıtları (`ADMIN`). Ayrıntıyı açmak `staff.user_viewed` olarak denetlenir.

### Kurumsal belge incelemesi (RISK)

Belge onayı uyum ve dolandırıcılık önleme işidir; bu yüzden `RISK` rolüne verildi. Kuyruk üç görünümlüdür:

- bekleyenler: en eski gönderim önce
- onaylananlar: en yeni karar önce
- reddedilenler: en yeni karar önce

Ayrıntı sayfasında görevli bilgileri belgeyle karşılaştırır:

- Vergi numarası açık gösterilir.
- Kimlik doğrulamasından gelen ad yanında gösterilir.
- Belgeler 10 dakika geçerli imzalı bağlantıyla açılır.

Ayrıntıyı açmak `kyc.business_viewed` olarak denetlenir.

Kararlar:

- Görevli kendi kurumsal başvurusuna karar veremez (`kyc.errors.businessSelfReview`, 409); çıkar çatışması.
- Karar yalnızca `PENDING` başvuruya verilir: koşullu `updateMany` kullanılır. Aynı anda iki karar tek kayıt üretir; ikincisi `kyc.errors.businessNotPending` (409) alır.
- **Onay:** KYC seviyesi yeniden hesaplanır. Seviye 3 olursa hesap kurumsal olur.
- **Ret:** 10–500 karakter gerekçe zorunludur. Gerekçe kullanıcının Doğrulama sayfasında gösterilir. Kullanıcı bilgileri düzeltip yeniden gönderebilir.
- Karar veren görevli `BusinessProfile.reviewedById` alanında tutulur. Yeniden gönderimde bu alan temizlenir.
- Kullanıcıya `businessReviewed` bildirimi gider (`account` kategorisi, uygulama içi ve e-posta). Bildirim Doğrulama sayfasına bağlanır.

`compose.yaml` ve `.env.example` varsayılanı artık `BUSINESS_REVIEW_MODE=manual`. CI duman testi gönderimden sonra `PENDING` bekler; onay ve seviye 3 akışını aynı yığındaki E2E panel üzerinden sınar. `auto` yalnızca yerel geliştirmede kalır; üretimde ortam doğrulaması bunu zaten reddediyor.

### Denetim kaydı görüntüleyici (yalnızca ADMIN)

Filtreler:

- eylem: tam ad (`kyc.business_approved`) veya alan öneki (`kyc`)
- işlemi yapan ve hedef (UUID veya herkese açık kimlik)
- gün aralığı: ISO gün, UTC, bitiş günü dahil

Davranış:

- Geçersiz kimlik filtresi yok sayılmaz, boş sonuç döner.
- Sayfa başına 100 kayıt gösterilir.
- IP yalnızca özet olarak saklanır ve gösterilmez.
- İşlemi yapan personelin adı iki marketin veritabanında aranır, çünkü personel başka marketin kullanıcısı olabilir.
- Hedef aramasını hızlandırmak için `AuditLog(targetId, createdAt)` indeksi eklendi.

## Sonuçlar

- Rol vermek için sunucuya bağlanmak gerekmez. Komut satırı aracı ilk yöneticiyi oluşturmak ve acil durumlar için kalır.
- Kısmi e-posta veya telefonla arama yoktur. Bu bilinçli bir veri koruma tercihidir. Destek ekibi kullanıcıdan tam adresi ister.
- Kurumsal başvurular artık geliştirme yığınında da elle incelenir. Kurumsal hesap gerektiren E2E akışları inceleme adımını içerir.
- Finans görevlisinin asıl ekranları (finans panosu, çekim onayı, raporlar) 8b ve 8c'de bu role bağlanacak.

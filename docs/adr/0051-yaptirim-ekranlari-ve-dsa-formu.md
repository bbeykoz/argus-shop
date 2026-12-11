# ADR-0051: Yaptırım ekranları, yaptırım altındaki hesap deneyimi ve DSA formu

- **Durum:** Kabul edildi
- **Tarih:** 11.12.2026
- **Faz:** 7h

## Bağlam

Faz 7e yaptırım sistemini, itirazı ve girişsiz DSA bildirimini API ve yönetim paneli olarak tamamladı (ADR-0048). Web'de üç eksik kalmıştı:

- Kullanıcının yaptırımlarını, gerekçelerini ve itiraz hakkını göreceği sayfa yoktu.
- Yaptırım altındaki hesap, kapalı işlemleri ancak API hatasıyla öğreniyordu.
- DSA bildirim formu ve e-posta doğrulama sayfası yoktu.

Ayrıca DSA e-postalarının alt bilgisi "hesabınızla ilgili bir işlem" diyordu. Hesabı olmayan bildirim sahipleri için bu yanlıştı.

Proje sahibinin kararları (11.12.2026):

- Yaptırım altındaki hesapta iki şey olur:
  - her sayfada kapatılamayan bir bant
  - kapalı işlemlerin yerinde kapalı düğme veya kısa açıklama
- DSA formuna iki yoldan gelinir:
  - İlan sayfasından gelinirse ilan seçili açılır.
  - Alt bilgiden gelinirse kullanıcı ilan adresini yapıştırır.
- "Yaptırımlar" menü bağlantısı her zaman görünür. Yaptırım yoksa sayfa bunu söyler.
- Oturum açıksa DSA formunda ad ve e-posta hesaptan dolar ve değiştirilebilir. E-posta doğrulaması yine yapılır.

## Karar

### Hesap durumu

- `GET /v1/me` artık `statusUntil` alanını döner: kısıtlamanın veya askının bitişi. Süresizse ya da yaptırım yoksa alan boştur.
- Kapalı işlemlerin kuralı web'de tek yerdedir (`lib/standing.ts`):
  - Kısıtlı hesapta yeni ilan yayını ve yeni sohbet kapalıdır. Yayın, yenileme ve yeniden etkinleştirme bu kapsamdadır.
  - Askıdaki ve kalıcı kapatılan hesapta şunlar da kapalıdır: satın alma, ileti, favori, kayıtlı arama, şikâyet ve ilan yönetimi.
  - Kural API'deki `AccountStandingGuard` kuralıyla aynıdır. Asıl engel API'dedir; web yalnızca düğmeleri kapatır.
- Bant (`StandingBanner`) düzende başlığın altında durur:
  - Metin durumu ve bitiş tarihini söyler.
  - Bant "Gerekçe ve itiraz" bağlantısıyla yaptırımlar sayfasına gider.
- Kapalı işlemler:
  - Başlıktaki "İlan ver" düğmesi kapalı görünür.
  - Yeni ilan sayfası sihirbazı açmaz.
  - Önizlemedeki yayın paneli ve İlanlarım satırındaki yayın işlemleri gösterilmez.
  - İlan sayfasında Güvenli Öde ve "Satıcıya yaz" yerine kısa açıklama çıkar. Favori ve şikâyet gizlenir.
  - Sohbette yazma alanının yerine açıklama çıkar.
  - Aramada kayıtlı arama ve favori gizlenir.

### Yaptırımlar sayfası

`/tr/hesabim/yaptirimlar` sayfası şunları gösterir:

- hesap durumu
- her yaptırımın seviyesi, sebebi, gerekçesi, otomatik olup olmadığı, başlangıcı ve bitişi
- etkin yaptırımın etkisi
- itiraz formu (süresi içinde, bir kez) ve itirazın sonucu

Yönetim panelindeki kullanıcı yaptırım geçmişi artık itirazın ayrıntısına bağlanır.

### DSA formu

- Form `/tr/yasa-disi-icerik-bildir` adresinde, giriş gerektirmez. API isteği oturum bilgisi taşımaz.
- İlan kimliği yapıştırılan adresin son parçasından (`slug-kimlik`) okunur. Yalnızca kimlik de kabul edilir.
- Alanlar:
  - sebep
  - açıklama (en az 30 karakter)
  - ad (çocuk güvenliğinde isteğe bağlı)
  - e-posta
  - iyi niyet beyanı
- Doğrulama sayfası (`/onay#token=…`) token'ı adres çubuğundan siler.
- DSA e-postaları ayrı alt bilgi kullanır: `email.footerNotice` ("…içerik bildiriminiz nedeniyle aldınız"). Hangi şablonun bu metni kullanacağı şablon tablosundaki `noAccount` bayrağıyla belirlenir.

## Sonuçlar

- Bant ve düğmeler her istekte `GET /v1/me` ile okunan duruma bağlıdır (istek başına bir kez). Yaptırım kalkınca bir sonraki sayfa yüklenişinde kaybolur.
- Kapalı işlem kuralı web'de API'den ayrı bir kopyadır. Kural değişirse ikisi birlikte güncellenmeli.
- Mobil uygulamada aynı deneyim Faz 9'da yapılacak.

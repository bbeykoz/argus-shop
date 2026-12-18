# ADR-0065: DSA şeffaflık raporu, bildirim–yaptırım bağı ve yorum gizleme gerekçesi

- **Durum:** Kabul edildi
- **Tarih:** 18.12.2026
- **Faz:** 8m

## Bağlam

Faz 7e (ADR-0048) giriş yapmadan yasa dışı içerik bildirimini (DSA md. 16), hesap yaptırımlarını, gerekçe bildirimini (md. 17) ve itirazı (md. 20) getirdi. Üç eksik kaldı:

- **Şeffaflık raporu yok.** DSA md. 15 ve 24 şunların yıllık raporlanmasını ister: bildirimler ve kararlar, platformun kendi girişimiyle yaptığı moderasyon, otomatik araçların kullanımı, yaptırımlar, itirazlar ve aylık ortalama etkin alıcı sayısı.
- **Bildirim yaptırıma bağlanmıyor.** `Penalty.dsaNoticeId` alanı vardı ama arayüzden hiç dolmuyordu. Görevli, bildirimi çözdükten sonra kullanıcı geçmişi ekranından ayrı bir yaptırım veriyordu ve iki karar arasında kayıtlı bir bağ yoktu.
- **Gizlenen yorumun yazarı bilgilendirilmiyor.** Moderatör bir yorumu gizlediğinde yazar ne kararı ne de gerekçesini öğreniyordu (md. 17).

Proje sahibinin kararları (18.12.2026):

- **Rapor:** yönetim panelinde sayfa ve Excel (xlsx) indirme. Sitede herkese açık yayın hukukçu onayından sonra yapılacak.
- **Bildirim–yaptırım bağı:** isteğe bağlı. Görevli "içerik kaldırıldı" kararı verirken satıcıya yaptırımı da aynı formda seçebilir.
- **Yorum gizleme:** yazara uygulama içi bildirim ve e-postayla gerekçe ile itiraz yolu gider.
- **Bölümleme:** 8m-1 API, 8m-2 yönetim paneli sayfaları, E2E ve Faz 8 kapanışı.

## Karar

### Şeffaflık raporu

Uç: `GET /v1/admin/:market/transparency?from&to`. `MODERATOR` (ve `ADMIN`) erişir, yalnızca yetkili olduğu market için.

Rapor saklanmaz; her istekte kayıtlardan hesaplanır.

Dönem kuralları:

- Dönem marketin yerel takvim günleriyle verilir ve iki uç da dahildir.
- Dönem verilmezse içinde bulunulan yarıyılın başından bugüne kadardır.
- Ters aralık önce düzeltilir. Sonra gelecek gün bugüne çekilir. En fazla 366 gün alınır (finans panosuyla aynı kural).

Sayılar, dönemde **açılan** kayıtların bugünkü durumudur. Dönemde gelen bir bildirimin kararı dönemden sonra verildiyse de sayılır.

| Bölüm                        | Kaynak                                                                                                                                | DSA            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Aylık etkin alıcı ortalaması | `AnalyticsActiveDay.monthlyUsers` dönem günleri ortalaması (giriş yapmış, 30 günlük tekil)                                            | md. 24/2       |
| Bildirimler                  | Onaylanan `DsaNotice` (gerekçe × karar), onaydan karara süre ortancası (saat), yaptırıma bağlananlar                                  | md. 15/1-b     |
| Kullanıcı şikâyetleri        | İlan, mesaj ve yorum şikâyetleri: gerekçe × sonuç (işleme alındı, reddedildi, açık)                                                   | md. 15/1-b     |
| Kendi girişimimiz            | İlan reddi (`ListingEvent` → `REJECTED`, ret kodu), tarayıcının onaya bıraktığı yorum, gizlenen yorum                                 | md. 15/1-c     |
| Otomatik araçlar             | Kullanıcı şikâyeti dışındaki ilan işaretleri (metin, fotoğraf metni, kopya fotoğraf, dolandırıcılık): doğru çıktı, yanlış çıktı, açık | md. 15/1-e     |
| Yaptırımlar                  | Seviye × kaynak (görevli, otomatik), gerekçe, sonradan kaldırılan                                                                     | md. 15/1-c, 23 |
| İtirazlar                    | Sayı, sonuç (yaptırım yerinde, kaldırıldı, bekliyor), karar süresi ortancası                                                          | md. 15/1-d     |

Ret kodu ilan olayının gerekçesinden okunur. Gerekçe `KOD` veya `KOD: not` biçimindedir. Tanınmayan değer `OTHER` sayılır.

Excel dışa aktarımı:

- Uç: `POST /v1/admin/:market/transparency/export {from?, to?, locale}`.
- Beş sayfa üretilir: özet, DSA bildirimleri, kullanıcı şikâyetleri, kendi girişimimiz, yaptırımlar.
- Başlıklar ve gerekçe adları istenen dildedir. Mevcut çeviriler kullanılır: `dsa.reasons`, `listing.rejectReasons`, `penalties.reasons` vb.
- Dosya küçüktür; depoya yazılmaz, yanıtta base64 olarak gider.
- Her dışa aktarım denetim kaydına yazılır: `transparency.exported`.

### Bildirim–yaptırım bağı

`POST /v1/admin/:market/dsa-notices/:id/resolve` gövdesi isteğe bağlı bir `penalty {level, reason, statement, days?}` alanı alır. Bu alan yalnızca `CONTENT_REMOVED` kararında kabul edilir. Yaptırım ilanın satıcısına verilir ve ilan ile bildirime bağlanır.

Akış sırası:

1. **İşlem öncesi denetim:** kendine yaptırım, süre sınırı ve hesabın durumu (`PenaltiesService.precheck`). Yaptırım verilemiyorsa ilan reddedilmez ve bildirim açık kalır.
2. **İlan reddi:** mevcut akışla yapılır.
3. **Tek işlem:** bildirimin kapanması ve yaptırımın kaydı (`PenaltiesService.issueIn`, `dsaNoticeId` ile). Denetim kaydı `penaltyId` taşır.
4. **İşlem sonrası:** askıya alma ve kapatmada ödenmemiş siparişler iptal edilir ve satıcıya gerekçe bildirimi gider (`afterIssue`).

`PenaltiesService.apply` aynı üç parçaya bölündü. Davranışı değişmedi.

Bildirim ayrıntısı bağlı yaptırımı da döner: seviye, gerekçe, kaldırıldıysa tarihi.

### Gizlenen yorumun gerekçesi

- Gizleme kararında not zorunludur: en az 10 karakter. Not yoksa veya kısaysa `400` döner, alan `note`, kod `too_small`.
- Yorum gizlenince yazara `reviewHidden` bildirimi gider. Kategori `orders` olduğu için e-posta kapatılamaz. Bildirim sipariş sayfasına bağlanır.
- Metin üç dildedir. Gerekçeyi ve itiraz yolunu ("Yardım ve destek" sayfasından talep) içerir. İtirazı kararı vermeyen bir görevli inceler.
- Yönetim panelinde "Gizle" düğmesi gerekçe alanlı forma dönüştü. Paylaşılan `ReasonAction` bileşeni alan adı ve etiket alıyor.

### Yönetim paneli (8m-2)

- "Şeffaflık raporu" sayfası `MODERATOR` rolüne açıktır. Görünüm grafik değil, özet kartları ve tablolardır: rapor bir denetim belgesidir, sayıların kendisi okunur.
- Dönem kısayolları (bu/geçen yarıyıl, bu/geçen yıl) marketin saat dilimindeki bugünden hesaplanır; elle tarih aralığı da girilebilir. Excel düğmesi API'nin dosyasını panelin dilinde indirir.
- DSA karar formunda yaptırım alanları yalnızca "İçerik kaldırıldı" seçilip "Satıcıya yaptırım uygula" işaretlenince görünür ve gönderilir. Doğrulama yaptırım formuyla aynıdır; alan hataları `penalty.<alan>` adıyla döner. Süre üst sınırı ve varsayılan süre market ayarından, önerilen seviye satıcının yaptırım geçmişinden gelir.

## Sonuçlar

- Raporun sayıları kayıtlardan türetilir; ayrı bir sayaç tutulmaz. Dönemde açılan kayıt yaklaşımı bir dönemin raporunun sonradan biraz değişebileceği anlamına gelir (geç verilen karar). Yayımlanan rapor dışa aktarılan dosyadır.
- Moderasyon kuralının `BLOCK` sonucu ilanı hiç oluşturmadığı için kayıt bırakmaz; raporda sayılmaz. Mesajlardaki otomatik IBAN/telefon uyarıları da (gönderene uyarı, engel değil) moderasyon kararı sayılmadı.
- Resmî makamlardan gelen emirler (md. 9–10) için akış yok; raporda bölüm yok.
- AB şeffaflık veritabanına gerekçe gönderimi (md. 24/5) ve herkese açık rapor sayfası hukukçu onayına kaldı.

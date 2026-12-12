# ADR-0058: Mağaza doping kredisi ve çalışan hesapları

- **Durum:** Kabul edildi
- **Tarih:** 12.12.2026
- **Faz:** 8f-2

## Bağlam

ADR-0057 kurumsal mağaza aboneliğini, kotayı ve vitrini getirdi. Abonelik faydalarından ikisi bu adıma kaldı:

- aylık dahil doping kredisi,
- mağaza adına çalışan hesapları.

Proje sahibinin kararları (12.12.2026):

- Kredi para cinsindendir ve her ay sıfırlanır; harcanmayan kısım devretmez.
- Çalışan davet koduyla katılır; e-posta veya telefonla arama yoktur.
- Çalışan yalnızca ilan ve mesaj yönetir. Sipariş, para, abonelik ve mağaza ayarı sahipte kalır. Her işlem kimin yaptığıyla kaydedilir.
- Koltuk ve kredi tutarları yapılandırmadan gelir:

  | Plan         | Koltuk | Aylık kredi TR | Aylık kredi BG |
  | ------------ | ------ | -------------- | -------------- |
  | Galeri       | 5      | 500 TL         | 20 €           |
  | Emlak ofisi  | 5      | 500 TL         | 20 €           |
  | E-pin bayisi | 3      | 250 TL         | 10 €           |

  Bu değerler yer tutucudur.

## Karar

### Yapılandırma

Plan başına iki alan eklendi:

- `monthlyCreditMinor`: aylık kredi, KDV dahil alt birim; varsayılan 0.
- `seats`: çalışan koltuğu; varsayılan 0.

Market başına `stores.inviteDays` (7) davet kodunun geçerlilik süresidir.

### Aylık doping kredisi

**Kredi ayı:**

- Abonelik başlangıcından itibaren takvim ayıdır (UTC, ay sonu kırpılır).
- Abonelik ay bitmeden biterse kredi de onunla biter.
- Bir ayda kullanılmayan kredi sonraki aya devretmez.

**Kapsam:** kredi yalnızca planın kategorilerindeki ilanlarda harcanır. Örneğin galeri kredisi yalnızca vasıta ilanlarına harcanır.

**Ödeme:**

- Doping alımına yeni bir yöntem eklendi: `PromotionMethod.CREDIT`.
- Bir alım tek bir ayın kredisinden ödenir. Kredi alımın tamamını karşılamalıdır. Kart veya cüzdanla bölüşerek ödeme yoktur.
- Birden çok plan uygunsa önce biten kredi harcanır.

**Kayıt:**

- Her ay için bir `StoreCreditGrant` satırı tutulur (tekil anahtar: kullanıcı + plan + ay başı). Satır ilk harcamada açılır.
- Harcama sırasında satır kilitlenir. Eş zamanlı iki alım aynı krediyi iki kez harcayamaz.
- Alım, harcandığı satırı `creditGrantId` alanında taşır.

**Muhasebe:**

- Kredi abonelik ücretinin içinde zaten tahsil edildi. Bu yüzden krediyle alım para hareketi değildir:
  - deftere yazılmaz,
  - aylık hizmet faturasına girmez,
  - mutabakata girmez.
- Finans ekranında listelenir, ama gelir toplamına girmez.
- Aylık kredi yetmezse 409 döner: `listing.errors.creditInsufficient`.

**Görünürlük:**

- Doping ekranı ilan için kullanılabilir krediyi ve yenilenme anını gösterir.
- Mağazam özeti planların kredi ve koltuk değerlerini ve bu ayın kalan kredisini döner.

### Çalışan hesapları

**Davet:**

- Sahip tek kullanımlık bir kod üretir. Örnek: `ABCD-EFGH-JKMN`.
  - Alfabe Crockford base32'dir. I, L, O ve U yoktur; elle yazarken karışmaz.
  - Kod yalnızca üretildiği yanıtta görünür. Veritabanında özeti (SHA-256) saklanır.
- Bekleyen davetler de koltuk sayar.
- Sahip kodu çalışana kendisi iletir.

**Katılım:**

- Çalışan kendi hesabında kodu girer (`POST /v1/me/store-memberships/join`).
- Koşullar: telefon doğrulanmış (KYC 1), kimlik doğrulama hız sınırı, sahip satırı kilitli.
- Davet sonrası plan biterse katılım koltuk yetersizliğiyle reddedilir.

**Ekip yönetimi:**

- Sahip: `GET /v1/me/store/team`, `POST .../invites`, `DELETE .../invites/:id`, `DELETE .../members/:id`, `GET .../activity`.
- Çalışan: `GET /v1/me/store-memberships`, `DELETE /v1/me/store-memberships/:owner`.
- Davet, katılım, çıkarma ve ayrılma denetim kaydına yazılır.

**Mağaza adına işlem (`X-Act-As: <sahibin genel kimliği>`):**

1. `StoreDelegationGuard` kimlik doğrulamadan hemen sonra çalışır.
2. Uç `@Delegable()` ile işaretli olmalıdır. İşaretsiz her uç `profile.errors.storeActionNotAllowed` (403) döner, böylece unutulan uç kapalı kalır.
3. Çalışan şu koşulların hepsini sağlamalıdır:
   - mağazanın üyesi,
   - koltuğunun içinde,
   - kendi hesabı etkin.
   - Sahip silinme sürecinde olmamalı.

   Koltuk, sahibin etkin planlarının en yükseğidir. Koltuk azalınca ilk katılanlar kalır. Abonelik bitince koltuk sıfırlanır.

4. Koşullar geçerse istek sahibin kimliğiyle sürer: `userId` sahip, `actorId` çalışandır. Sonraki hesap durumu ve KYC denetimleri sahibe uygulanır. Kısıtlı mağaza adına da yeni ilan yayınlanamaz.

**Temsil edilebilen uçlar:**

- İlanlar: liste, sayılar, oluşturma, düzenleme, silme, yayın, yenileme, etkinleştirme, pasife alma, satıldı, fotoğraflar.
- Mesajlar: gelen kutusu, okunmamış, sohbet, iletiler, gönderme, okundu, fotoğraf, teklif ve teklif yanıtları, şikâyet.
- Gerçek zamanlı bilet.

Tam liste bir testte sabittir (`store-delegation-endpoints.spec.ts`). Listeye uç eklemek bilinçli bir yetki kararıdır.

**Mesajlaşma:**

- Çalışan yalnızca satıcı tarafındaki sohbetleri görür. Sahibin alış sohbetleri gelen kutusunda, okunmamış sayısında, sohbet ve teklif erişiminde yoktur.
- Çalışanın yazdığı ileti `Message.actorId` alanını taşır. Taraf yine satıcıdır; alıcı farkı görmez.

**Gerçek zamanlı bağlantı:**

- Mağaza adına alınan bilet çalışanı taşır.
- Çalışanın soketi sahibin kullanıcı odasına girmez. Yalnızca satıcı tarafı sohbet olaylarının gittiği `d:<sahip>` odasına girer. Sahibin bildirimleri ve sipariş sohbeti çalışana gitmez.
- Çalışan bağlantısı sahibin çevrimiçi durumunu değiştirmez.
- Çalışan çıkarılınca veya ayrılınca `d:<sahip>:<çalışan>` odasındaki bağlantıları kesilir.

**Kim yaptı kaydı:**

- `ListingEvent.actorId` ve ilan risk kaydı çalışanı yazar.
- `StoreActivityInterceptor`, başarılı her yazma işlemini `StoreActivity` tablosuna yazar: kim, ne, hangi kayıt. Kayıt yazılamazsa istek bozulmaz, hata günlüğe düşer.
- Sahip etkinlik kaydını sayfalı görür.

### Web'de mağaza adına çalışma (8f-3)

- Çalışanın seçtiği mağaza httpOnly çerezde tutulur (`__Host-argus_act_as`, değer sahibin genel kimliği, 30 gün). Çıkışta silinir.
- BFF `X-Act-As` başlığını yalnızca temsil edilebilen API yollarına ekler. Liste API'deki `@Delegable()` uçlarının aynasıdır ve birim testiyle sabitlenir. Diğer istekler çalışanın kendi hesabıyla gider; böylece cüzdan, siparişler ve ayarlar çalışana aittir.
- Her sayfada bant mağaza adını ve "Kendi hesabıma dön" düğmesini gösterir. Üyelik artık geçerli değilse bant uyarıya döner; API zaten 403 verir.
- İlanlarım'da doping ve stok bağlantıları çalışana gösterilmez (bu uçlar temsil edilemez).

### Gizlilik

Hesap anonimleştirmede silinenler:

- kredi satırları,
- sahip veya çalışan olarak üyelikler,
- davetler,
- sahibin etkinlik kaydı.

Başka bir mağazanın kaydında çalışanın yalnızca kimliği kalır.

## Sonuçlar

- Kredi parasal değildir. Abonelik geliri kredi kullanımıyla değişmez, bu yüzden doping geliri ve faturası krediyle alınan dopingi içermez.
- Temsil, mevcut servis kodunu değiştirmeden çalışır (`userId` sahiptir). Yeni bir uç varsayılan olarak temsil edilemez.
- Çalışan sahibin satıcı tarafı sohbetlerinin tamamını görür. Sohbet bazında atama yoktur.

## Açık konular

- Web ekranları 8f-3'te tamamlandı. İletide "mağaza çalışanı" gösterimi yok: API `actorId` tutuyor ama arayüze vermiyor.
- Mobil uygulamada mağaza adına geçiş yok.
- Mevcut bağlantılar ancak çalışan çıkarılınca kesilir. Abonelik bitince açık soket yeniden bağlanana kadar satıcı sohbet olaylarını almaya devam eder; HTTP istekleri hemen reddedilir.
- Satıcı tarafında "yazıyor" bilgisi çalışanlara gitmez.
- Kredi ile kısmi ödeme (kredi + kart) yok.
- Kredi ve koltuk değerleri yer tutucu.

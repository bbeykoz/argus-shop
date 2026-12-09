# ADR-0029: Mesaj şikâyeti moderasyonu ve mesajlaşmada kişisel veri

- **Durum:** Kabul edildi
- **Tarih:** 09.12.2026
- **Faz:** 4f

## Bağlam

Faz 4a'da kullanıcılar sohbeti şikâyet edebiliyordu (`MessageReport`), ama şikâyetleri inceleyen bir ekran yoktu. Ayrıca hesap silme (KVKK md. 7, GDPR md. 17) ve veri dışa aktarma (KVKK md. 11, GDPR md. 15 ve 20) akışları Faz 1'de yazılmıştı. Bu akışlar mesajlaşma tablolarını bilmiyordu: silinen kullanıcının iletileri karşı tarafta kalıyordu. Dışa aktarma dosyasında da sohbetler yoktu.

Proje sahibinin kararları (09.12.2026):

- Moderatörün iki kararı var: **Reddet** (kural ihlali yok) ve **Kısıtla**. Kısıtlama, market ayarındaki `messaging.fraud.restrictHours` süresi kadardır (72 saat). Hesap askıya alma Faz 8'de gelir.
- Hesap silinince içerik silinir, sohbet kalır:
  - silinen kullanıcının ileti metni ve fotoğrafları kalkar, yerinde "Bu ileti silindi" yazar;
  - karşı taraf "Silinmiş kullanıcı" olarak görünür;
  - karşı tarafın kendi iletileri ve teklifler kalır.
- Silinen kullanıcının ilanlarındaki sohbetler ilanla birlikte silinir.
- Dışa aktarma, kullanıcının taraf olduğu sohbetleri içerir: ilan başlığı, karşı tarafın görünen adı, iki tarafın ileti metni ve teklifler. Fotoğraflar yalnızca dosya adıyla yer alır, bağlantı verilmez.

## Karar

### Moderasyon

- Uçlar `@RequireStaff('MODERATOR')` ile korunur. Moderatör yalnızca yetkili olduğu marketi görür:
  - `GET /v1/admin/:market/message-reports?page=` açık şikâyetleri en eskiden yeniye listeler (20'lik sayfa);
  - `GET /v1/admin/:market/message-reports/:id` şikâyeti ve sohbetin son 200 iletisini verir;
  - `POST /v1/admin/:market/message-reports/:id/resolve` gövdesi `{ "decision": "DISMISS" | "RESTRICT" }`.
- Şikâyet, sohbetle birlikte ilanın marketindedir. Pazarlar arası sohbette şikâyeti ilanın marketinin moderatörü görür. Kuyrukta bu durum işaretlenir.
- İnceleme görünümü şikâyet edenin bakışıyladır (`fromMe` = şikâyet eden). Şikâyet edilen ileti vurgulanır. Fotoğraflar 15 dakikalık imzalı adresle gösterilir.
- **İnceleme denetim kaydına yazılır** (`messaging.report_viewed`). Özel yazışmayı kimin, ne zaman okuduğu izlenebilir olmalıdır. Karar da yazılır (`messaging.report_resolved`).
- Karar işlemi tek seferliktir. Şikâyet `OPEN` değilse 409 `messaging.errors.reportClosed` döner. İki moderatör aynı anda karar verirse yalnızca biri uygulanır (`updateMany ... where status = OPEN`).
- **Kısıtla**, şikâyet edilen tarafı kendi marketinde `RESTRICTED` yapar. Süre ADR-0025'teki otomatik kısıtlamayla aynıdır. Kurallar:
  - etkin hesap kısıtlanır;
  - süreli kısıtlaması daha erken biten hesabın süresi uzar;
  - süresiz kısıtlama (personel kararı) ve askı ezilmez.
  - Kayıt `messaging.restricted` olarak, moderatör kimliği ve `by: 'moderator'` ile yazılır.

### Hesap silme

Anonimleştirme (`PrivacyJobs.anonymize`) üç adımda mesajlaşmayı temizler:

1. **Alıcı tarafı, her market:** kullanıcının alıcı olduğu sohbetler başka marketlerde olabilir. Her market veritabanında ayrı bir işlem yapılır:
   - kullanıcının metin ve fotoğraf iletilerinde `body`, `photoKey` ve `warnings` boşalır, `redactedAt` dolar;
   - gelen kutusu özeti bu iletilerden geliyorsa silinir;
   - kullanıcının şikâyet notları silinir.

   Fotoğraf dosyaları hemen silinir; kayıttaki anahtar kalktığı için sonradan bulunamazlar. Adım tekrar çalıştırılabilir: `redactedAt` dolu iletiye dokunulmaz.

2. **Satıcı tarafı, kendi market:** ilanlarındaki sohbetler iki tarafın iletileri, teklifleri ve şikâyetleriyle birlikte silinir. Ardından ilanlar silinir. Fotoğraf dosyaları işlemden sonra silinir. Veritabanındaki cascade'e güvenilmez; sıra açıkça yazılmıştır.
3. **Kişisel kayıtlar, kendi market:** mesajlaşma ihlalleri, kullanıcının koyduğu engeller, bildirimler, gönderim kayıtları, tercihler ve push cihazları silinir.

Teklif iletileri silinmez. Tutar ve durum karşı tarafın da kaydıdır ve kişisel veri içermez. Başkalarının kullanıcıyı engellediği kayıtlar da kalır; onlar engelleyenin verisidir.

`messageView` artık `redacted` alanını döndürür. Web, içeriksiz iletide "Bu ileti silindi" yazar. Karşı taraf profili bulunamazsa (`available: false`) "Silinmiş kullanıcı" gösterilir. Gelen kutusunda boş özetli metin iletisi de "Bu ileti silindi" olarak görünür.

### Dışa aktarma

Dosyaya üç yeni bölüm eklenir:

- `conversations`: satıcı olarak kendi marketindeki, alıcı olarak her marketteki sohbetler (en yeni 500). Her sohbet için `role`, `listingTitle`, karşı tarafın görünen adı (`counterpart`) ve en yeni 500 ileti verilir. Her iletide `at`, `fromMe`, `kind`, `text`, `photo` (yalnızca dosya adı), `offer` (tutar, para birimi, durum) ve `system` alanları vardır.
- `notifications`: en yeni 500 bildirim (tür, veri, okunma).
- `notificationPreferences`: kullanıcının varsayılandan farklı seçimleri.

Karşı tarafın e-postası, telefonu veya kimliği dosyaya girmez. Yalnızca, sohbette zaten gördüğü görünen adı girer.

## Sonuçlar

- Moderatör ekranı: kuyruk, inceleme (sohbet, taraflar, ilan bağlantısı) ve iki karar düğmesi. Admin menüsünde "Mesaj şikâyetleri".
- Silinen hesabın adı, karşı tarafların bildirim kayıtlarında (`data.from`) 90 günlük saklama süresi dolana kadar kalabilir. Bu kayıtlar karşı tarafa aittir ve süre sonunda silinir.
- Alıcı tarafındaki temizlik ana işlemden önce, ayrı işlemlerle yapılır. Ana işlem başarısız olursa iletiler yine içeriksizdir ve iş tekrar çalıştırılınca kalan adımlar tamamlanır.
- Yükleme aşamasında kalmış (iletiye bağlanmamış) fotoğraf dosyaları bu akışta silinmez; depolama yaşam döngüsü kuralına bırakılır.

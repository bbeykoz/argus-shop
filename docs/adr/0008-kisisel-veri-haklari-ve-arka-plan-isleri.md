# ADR-0008: Kişisel veri hakları ve arka plan işleri

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 1d

## Bağlam

KVKK md. 11 ve GDPR md. 15–20 kullanıcıya verilerine erişme, taşıma ve silinmesini isteme hakkı
verir; açık rızanın ispatı da veri sorumlusundadır. Dışa aktarma dosyası üretmek ve süresi dolan
silmeleri uygulamak istek-yanıt döngüsüne sığmaz. Proje sahibi 30 günlük silme bekleme süresini
ve indirme bağlantısının e-postayla gönderilmesini onayladı (07.12.2026).

## Karar

- **Rıza kaydı:** yalnızca ekleme yapılan `Consent` tablosu; hangi metnin hangi sürümü, hangi
  dilde, ne zaman, hangi IP özeti ve tarayıcıyla. Sürümler market yapılandırmasında
  (`legalDocuments`); `LegalDocument` satırı ilk kullanımda oluşturulur.
- **Veri indirme:** talep `DataRequest` olarak kaydedilir, BullMQ işi JSON dosyasını (alan adları
  sabit, makinece okunabilir) özel S3 kovasına yazar ve `dataExportLinkDays` gün geçerli imzalı
  bağlantıyı e-postayla gönderir. Günde bir talep. Süresi dolan dosyalar periyodik taramada
  silinir (S3 yaşam döngüsü kuralına bağlı kalınmaz; RustFS ve sağlayıcılar arasında taşınabilir).
- **Hesap silme:** parola ve (açıksa) ikinci adım ister. Hesap hemen `PENDING_DELETION` olur:
  oturumlar kapanır, açık profil ve KYC gerektiren işlemler kapanır; kullanıcı giriş yapıp
  iptal edebilir. `accountDeletionGraceDays` sonra tarama hesabı **anonimleştirir**: satır kalır
  (yabancı anahtarlar ve denetim izi bozulmasın), kişisel alanlar boşaltılır, benzersiz özetler
  serbest bırakılır, bağlı kişisel kayıtlar ve dosyalar silinir. Rıza ve denetim kayıtları kişisel
  veri içermeden kalır (ispat ve 5651 yükümlülüğü).
- **Arka plan işleri:** BullMQ (Redis zaten yığında). Kuyruk ilk işte bağlanır; worker ve
  periyodik tarama (`upsertJobScheduler`) yalnızca `JOBS_WORKER_ENABLED=true` süreçte. İş kimliği
  talep kimliğinden üretilir; işler idempotent (durum `PENDING` değilse bir şey yapmaz). Son
  denemede başarısız olan dışa aktarma `FAILED` işaretlenir.

## Sonuçlar

- Testler işleri doğrudan çağırır; zaman yolculuğu için `sweep(now)` tarih alır.
- Faz 4'teki bildirim ve outbox işleri aynı altyapıyı kullanacak; Faz 5'teki otomatik onay
  zamanlayıcıları da.
- Finansal kayıtlar (Faz 5) anonimleştirmeden ayrıca korunmalı; saklama süreleri hukukçuyla
  netleşince temizleme işleri eklenecek.

## Değerlendirilen seçenekler

- **Hemen silme:** geri dönüşsüz yanlış silmelere ve hesap ele geçirilince kalıcı kayba açık.
  Reddedildi.
- **Satırı fiziksel silmek:** ilan, sipariş ve denetim kayıtlarının yabancı anahtarlarını bozar.
  Anonimleştirme seçildi.
- **Kullanıcı başına gecikmeli iş:** iptalde işin de silinmesi gerekir ve Redis kaybında iş kaybolur.
  Veritabanından okuyan periyodik tarama seçildi.

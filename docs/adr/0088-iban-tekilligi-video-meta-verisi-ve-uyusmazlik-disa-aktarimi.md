# ADR-0088: IBAN tekilliği, video meta verisi ve uyuşmazlık verisinin dışa aktarımı

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** Teknik borç T3-1

## Bağlam

- Aynı IBAN'ın iki hesaba yazılmasını yalnızca uygulamadaki ön denetim engelliyordu. Eşzamanlı iki eklemede ikisi de denetimi geçebiliyordu.
- Uyuşmazlık kanıtı videoları olduğu gibi saklanıyordu. Telefon videoları çekim konumunu ve cihaz bilgisini taşır (QuickTime `©xyz`, Apple `keys`/`ilst`, XMP, zamanlı meta veri izleri). Görseller zaten yeniden kodlanıyordu (ADR-0044).
- KVKK/GDPR veri dışa aktarmasında uyuşmazlıklar yoktu.

## Karar

### IBAN

- Kısmi benzersiz dizin: `BankAccount(ibanHash) WHERE deletedAt IS NULL`. Prisma kısmi dizini modelleyemediği için dizin yalnızca migration'da (`20270311090000_t3_iban_unique`).
- Ön denetim kullanıcıya doğru mesajı vermeye devam eder. Yarışta dizin ihlali (`P2002`) yakalanır ve 409'a çevrilir: kazanan kayıt aynı kullanıcınınsa `ibanExists`, değilse `ibanInUse`.
- IBAN ülkesi marketle aynı olmak zorunda (`ibanCountryCode`). Bu yüzden aynı IBAN iki markette bulunamaz ve market içi dizin yeterlidir.
- Değişmeyen kural (proje sahibi özellikle istedi): IBAN sahibinin adı, kimlik doğrulamasındaki resmî ad-soyadla uyuşmalıdır. Onaylı kurumsal hesapta şirket unvanı da kabul edilir. Kimliği doğrulanmamış kullanıcı IBAN ekleyemez. Bireysel kullanıcı için ayrı bir uyuşmazlık testi eklendi.

### Video meta verisi

- Video yeniden kodlanmaz ve sunucuda ffmpeg gerekmez. Meta veri kutuları aynı boyutta `free` kutusuna çevrilir ve içleri sıfırlanır. Dosya boyutu ve görüntü verisinin konumu (`stco`/`co64`) değişmez.
- Silinen kutular:
  - `moov`, `trak` ve `mdia` altındaki `udta`, `meta` ve `uuid` kutuları;
  - üst düzeydeki `udta`, `meta` ve `uuid` (XMP) kutuları;
  - işleyici türü `meta` olan izler (iPhone konum ve sahne izleri).
- Görüntü ve ses izleri, dönüş matrisi ve süre korunur.
- Dosyanın tamamı belleğe alınmaz:
  - kutu başlıkları ve `moov` aralıklı okumayla alınır (`moov` en çok 32 MB, üst düzeyde en çok 64 kutu);
  - dosya akışla okunur, yamalanır ve yeni anahtara yazılır (`StorageService.rewrite`).
  - Akışla yazmada S3 istemcisi sağlama toplamını yalnızca gerektiğinde hesaplar (`requestChecksumCalculation: WHEN_REQUIRED`), böylece RustFS ve R2 düz gövde alır.
- Kutu yapısı bozuk veya `moov` kutusu olmayan dosya, imza denetimini geçse bile reddedilir (`evidenceInvalid`).

### Uyuşmazlık verisinin dışa aktarımı

- Dosyaya `disputes` eklendi. Her uyuşmazlıkta şunlar var:
  - rol, sebep, durum;
  - kullanıcının kendi açıklaması (alıcıysa talep, satıcıysa itiraz) ve kendi itirazı;
  - hakem kararı (sonuç, gerekçe, iade tutarı), son durum;
  - kullanıcının yüklediği kanıtların listesi (tür, boyut, tarih). Dosyaların kendisi verilmez.
- Karşı tarafın metinleri ve kanıtları onun kişisel verisidir, dosyaya girmez.

## Sonuçlar

- Aynı IBAN'ın iki hesapta bulunması artık veritabanı düzeyinde imkânsız.
- Kanıt videoları çekim yerini ve cihazı açık etmez.
- Açık kalan: uyuşmazlık verisinin saklama süresi ve hesap silmede ne olacağı hukukçuyla belirlenmeli (uyuşmazlık, kayıtlı para hareketinin kanıtıdır).
- Açık kalan: `mvhd`/`tkhd` içindeki çekim zamanı korunur (kanıt değeri var).

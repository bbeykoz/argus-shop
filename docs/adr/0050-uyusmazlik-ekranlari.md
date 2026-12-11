# ADR-0050: Uyuşmazlık ekranları (web)

- **Durum:** Kabul edildi
- **Tarih:** 11.12.2026
- **Faz:** 7g

## Bağlam

Uyuşmazlık akışının API'si Faz 7a–7c'de tamamlandı (ADR-0044, ADR-0045, ADR-0046):

- açma ve kanıt
- satıcının kabulü veya itirazı
- iade kargosu ve satıcının kontrolü
- hakem kararı, itiraz ve alıcıya yeniden gönderim

Web'de bu adımların ekranı yoktu. Sipariş sayfası yalnızca "İnceleniyor" uyarısını gösteriyordu. Satıcıya "kazanç incelemede" bilgisi (ADR-0047) de gösterilmiyordu.

Proje sahibinin kararları (11.12.2026):

- Faz 7'nin son adımı ikiye bölündü:
  - 7g: uyuşmazlık ekranları, "kazanç incelemede" gösterimi, uyuşmazlık E2E'si.
  - 7h: yaptırım ve itiraz sayfası, askıdaki hesabın deneyimi, girişsiz DSA formu, Faz 7 kapanışı.
- Uyuşmazlık sipariş sayfasının içinde değil, siparişe bağlı ayrı bir sayfada gösterilir.

## Karar

### Sayfa ve yönlendirme

- Yeni yerelleştirilmiş yol `orderDispute`:
  - tr `/hesabim/siparisler/[id]/sorun`
  - bg `/profil/porachki/[id]/problem`
  - en `/account/orders/[id]/dispute`
- Sipariş ayrıntısı (`GET /v1/orders/:id`) artık `dispute: { status, outcome } | null` alanını döner. Ayrıntılar yine `GET /v1/orders/:id/dispute` ucundadır. Bu alan yalnızca bağlantı içindir.
- Sipariş sayfası iki durumda bağlantı gösterir:
  - Uyuşmazlık varsa "Uyuşmazlığı gör".
  - Alıcı sorun bildirebiliyorsa (`issueReported` işlemi) "Sorun bildir".
- İkisi de yoksa uyuşmazlık sayfası 404 döner.

### Sayfanın içeriği

Sayfa API'nin `actions` listesine göre yalnızca o rolün yapabileceği işlemleri gösterir:

- Alıcı, uyuşmazlık yokken:
  - Sebep seçer. Seçenekler teslim şekline göre değişir. Kargodayken yalnızca "Ürün gelmedi" seçilebilir.
  - Açıklama yazar.
  - Kanıt ekler. "Ürün gelmedi" dışında kanıt zorunludur.
- Satıcı:
  - Kabul eder. Ürün geri gelecekse iade adresi girer. Adres alanları ödeme sayfasıyla aynı bileşeni kullanır (`address-fields.tsx`).
  - Veya kanıtla itiraz eder.
  - İade gelince "beklenen durumda aldım" der ya da kanıtla iadeye itiraz eder.
- Alıcı:
  - Talebini geri çeker.
  - İade için platform gönderi kodu alır.
- İki taraf da hakem kararına bir kez itiraz eder.

Sayfa ayrıca şunları gösterir:

- durumun rol bazlı açıklaması ve o anki süre (yanıt, iade kargolama, kontrol, itiraz)
- hakem kararı, gerekçesi ve kesinliği
- iade ve yeniden gönderim kodları
- satıcıya kendi iade adresi
- tutarlar (iade, iade kargosu; gidiş kargosu yalnızca satıcıya)
- iki tarafın açıklama ve kanıtları
- geçmiş

### Kanıt yükleme

- Dosyalar seçilince tür ve boyut tarayıcıda denetlenir. Sonra her dosya ayrı bir Server Action çağrısıyla imzalı adrese yüklenir. Başvuruda yalnızca anahtarlar gider. Bu, satıcının elle teslim kanıtındaki (Faz 6g) desenin aynısıdır.
- Server Action gövde sınırı 11 MB'tır. Bu yüzden web'den tek dosyanın üst sınırı 10 MB'tır ve market sınırıyla karşılaştırılıp küçüğü kullanılır. Görsellerde market sınırı zaten 10 MB'tır. Video market ayarında 100 MB olsa da web'den en çok 10 MB yüklenebilir. Bu sınır teknik borç olarak kayıtlıdır.

### Kazanç incelemede

Satıcının tamamlanmış siparişi risk incelemesindeyse (`payoutReview`), sipariş sayfasında bilgi bandı görünür. Sinyaller gösterilmez (ADR-0047).

### E2E ve kabul kriteri

`e2e/disputes.spec.ts` Faz 7'nin "uyuşmazlık açma → kanıt → hakem kararı → otomatik para hareketi; kararlar deftere doğru yansıyor" kriterini uçtan uca sınar:

1. Alıcı kargolu siparişte kanıtla sorun bildirir.
2. Satıcı kanıtla itiraz eder.
3. Birinci hakem satıcı lehine karar verir. İtiraz süresinde bloke yerinde kalır.
4. Alıcı karara itiraz eder.
5. İkinci hakem tam iadeye karar verir.

İtirazdaki karar kesindir ve hemen uygulanır. Bu sayede para hareketi 48 saatlik itiraz süresini beklemeden görülür.

Defter, compose veritabanından sipariş kayıtlarının hesap türüne göre toplamıyla okunur:

- bloke 0
- iade tam tutar
- gidiş kargosu satıcının bakiyesinden düşülmüş
- toplam 0

## Sonuçlar

- Web ve API kuralları ayrı yerlerde: sebep listesi ve kanıt zorunluluğu web'de `lib/disputes.ts` içinde de var. Asıl denetimi API yapar; web kopyası yalnızca formu doğru seçeneklerle açar. Kurallar değişirse iki yer birlikte güncellenmeli.
- E2E yardımcıları (`orderSeller`, `orderBuyer`, `advanceShipment`, `payOnProviderPage`, `adminSession`, `ledgerByType`) `e2e/support.ts` içine taşındı.
- 10 MB üstü video web'den yüklenemiyor. Çözüm olarak doğrudan imzalı adrese tarayıcıdan yükleme (depoda CORS) veya mobil uygulama (Faz 9) değerlendirilecek.

# ADR-0057: Kurumsal mağaza abonelikleri

- **Durum:** Kabul edildi
- **Tarih:** 12.12.2026
- **Faz:** 8f

## Bağlam

Kurumsal mağaza aboneliği, ilan pazarlarının komisyon ve dopingden sonraki üçüncü gelir kalemidir. Galeri, emlak ofisi ve e-pin bayisi gibi satıcılar şu faydalar için düzenli ücret öder:

- marka sayfası,
- güven rozeti,
- bireysel satıcıdan yüksek ilan sınırı.

Altyapıda bunlar zaten hazırdı:

- Kurumsal profil ve KYC 3 (Faz 1, 8a).
- Escrow dışı kart tahsilatı ve cüzdandan ödeme (ADR-0056).
- Aylık hizmet faturası (ADR-0055).

Proje sahibinin kararları (12.12.2026):

- **Kota yalnızca vasıta ve emlakta.** Planı olmayan satıcının aktif ilan sınırı vardır; diğer kategoriler sınırsızdır. Mağaza planı kendi kategorilerinde kotayı yükseltir.
- **Ödeme peşin dönemle** (1, 3 veya 12 ay), kartla veya cüzdanla. Satıcı isterse süre bitince **cüzdandan otomatik yenilenir**. Saklı kart ve tekrarlayan kart çekimi yoktur.
- **Faydalar:** mağaza sayfası ve rozet, yüksek kota, aylık dahil doping kredisi, çalışan hesapları.
- **Çalışan yetkisi:** ilan ve mesaj. Sipariş, para ve abonelik yalnızca sahipte.
- **Kota aşımı:** abonelik bitince veya kota düşünce fazladaki ilanlar süreleri dolana kadar yayında kalır. Sınırın altına inene kadar yeni ilan yayınlanamaz ve ilan yenilenemez. Kota ilk kez geldiğinde sınırın üstündeki bireysel satıcılar da aynı kurala tabidir.
- **Bölümleme:** üç PR:
  - 8f-1: mağaza, abonelik, ödeme, yenileme, kota, fatura, yönetim.
  - 8f-2: doping kredisi, çalışan hesapları.
  - 8f-3: web ekranları, E2E.
- **E-pin bayisi API'si** (kod ve stok yükleme) ayrı bir adıma bırakıldı.

## Karar

### Yapılandırma

`markets.config.ts` içinde market başına `stores` bölümü:

- `freeQuotas`: kök kategori anahtarı → planı olmayan satıcının aktif ilan sınırı. Başlangıç değerleri `vehicles: 3`, `realEstate: 3`.
- `plans`: her plan şu alanları taşır:
  - `code`: çeviri anahtarı `listing.stores.plans.<kod>`.
  - `categories`: kök kategoriler.
  - `quotas`: yalnızca planın kategorilerinde verilir.
  - `periods`: ay ve fiyat (KDV dahil).

  Başlangıç planları `gallery`, `realEstateOffice` ve `epinDealer`'dır. Fiyatlar yer tutucudur.

- `reminderDays` (7): bitiş hatırlatması kaç gün önce gider.
- `renewLeadDays` (1): otomatik yenileme bitişten kaç gün önce denenir.

### Veri modeli

Migration `20270106090000_faz8f_stores`:

- `Store`: vitrin.
  - Satıcı başına tektir.
  - `slug` market içinde tekildir.
  - Alanlar: ad, tanıtım, şehir, logo, kapak.
- `StoreSubscription`: plan başına durum.
  - Tekil anahtar `(userId, plan)`.
  - Alanlar: başlangıç ve bitiş, otomatik yenileme tercihi ve dönemi.
  - Hatırlatma, yenileme hatası ve bitiş bildirimi işaretleri.
  - Görevli iptali.
- `StorePurchase`: alım. Mali kayıttır, kullanıcıya yabancı anahtarı yoktur. Yöntem ve durum enumları doping alımıyla ortaktır. `renewal` alanı otomatik yenilemeyi işaretler.
- Defterde `SUBSCRIPTION_REVENUE` hesabı; `InvoiceLine.kind` için `SUBSCRIPTION`. `purchaseId` doping veya abonelik alımını gösterir.
- `Store` ve `StoreSubscription` değişince bir tetikleyici satıcıyı arama outbox'ına yazar (`SELLER`).

### Vitrin

- Vitrini yalnızca kurumsal başvurusu onaylı satıcı (KYC 3) açar.
- Adres kuralları:
  - Küçük Latin harf, rakam ve tire; 3–40 karakter.
  - Tireyle başlayıp bitmez, art arda tire yoktur.
  - Ayrılmış kelimeler kullanılamaz.
- Logo ve kapak, profil fotoğrafıyla aynı imzalı yükleme kurallarına uyar.
- Herkese açık sayfa (`GET /v1/stores/:slug`, market bağlamdan) yalnızca etkin abonelikte ve görünür satıcıda açılır. Diğer durumlar "bulunamadı" döner.

### Satın alma ve süre

- `POST /v1/me/store/subscriptions` için `Idempotency-Key` başlığı gerekir. Vitrin açılmış ve kurumsal başvuru onaylı olmalıdır.
- **Kart:** `chargeDirect` kullanılır (escrow yok). `payment.succeeded` bildirimi önce doping, sonra abonelik alımını `sessionRef` ile arar; tutar uyuşmazsa işlem durur. `payment.failed` alımı `FAILED` yapar.
- **Cüzdan:** bakiye kontrolü ortak `reserveWalletBalance` ile yapılır (para çekmeyle aynı kilit). Tamamlama aynı işlemdedir.
- **Tamamlama** (`fulfillStorePurchase`) tekrar çağrılabilir:
  1. Abonelik satırı açılır ve kilitlenir.
  2. Etkin abonelik bitişinden, değilse şimdiden takvim ayı kadar uzar. 31 Ocak + 1 ay = 28/29 Şubat.
  3. Hatırlatma ve hata işaretleri sıfırlanır.
  4. Defter kaydı atılır: kartta `buyer_payments −`, cüzdanda `seller_available −`; karşılığı `subscription_revenue +`. İdempotency anahtarı `storePurchase:<id>:paid`.
- Mutabakat, kartla ödenmiş abonelikleri kuruluş tahsilatı sayar.

### Otomatik yenileme işi

BullMQ ile saatlik çalışır, market başına. Her adım koşullu güncellemedir; iş tekrar çalıştırılabilir.

1. **Yenileme:** tercih açık ve bitişe `renewLeadDays` kalmışsa yenileme denenir:
   - Abonelik satırı kilitlenir ve yeniden okunur.
   - Son dönemin güncel fiyatı cüzdandan alınır.
   - Başarıda `storeRenewed` bildirimi gider.
   - Bakiye yetmezse veya dönem artık satılmıyorsa `storeRenewalFailed` bildirimi gider. Bildirim dönemde bir kezdir; deneme bitişe kadar her turda sürer.
2. **Hatırlatma:** bitişe `reminderDays` kala `storeExpiring` bir kez gider. Metin yenileme türünü (otomatik veya elle) ve tutarı söyler.
3. **Bitiş:** `storeExpired` bir kez gider.

Bildirimler üç dildedir ve hepsi Mağazam sayfasını açar.

### Kota

`assertListingQuota` şu geçişlerde çağıranın işleminde çalışır:

- yayına gönderme,
- yeniden etkinleştirme,
- yenileme.

Kuralları:

- Satıcı satırı kilitlenir; eşzamanlı iki yayın kotayı aşamaz.
- Sayılan durumlar: yayında, incelemede ve siparişte (`RESERVED`). İlanın kendisi sayılmaz.
- Sınır `max(ücretsiz, etkin planların kotası)` değeridir; plan kotayı düşüremez.
- Aşımda `listing.errors.quotaExceeded` (409) döner. Fazladaki ilanlar yerinde kalır; hiçbir ilan otomatik pasife alınmaz.

### Arama

- Dizin eşleme sürümü 3'tür. Yeni alanlar `storeSlug`, `storeName`, `storeUntil`. `storeUntil`, etkin aboneliklerin en geç bitişidir.
- `store=true` süzgeci yalnızca mağaza ilanlarını getirir (`storeUntil > now`).
- Kart `store: { slug, name }` alanını taşır.
- Bitiş sorgu anında karşılaştırılır; abonelik bitince yeniden dizinleme gerekmez.

### Fatura, finans ve gizlilik

- Aylık hizmet faturasına abonelik satırı eklenir. Örnek: "Mağaza aboneliği: Galeri (3 ay)". Satırın referansı "Abonelik alımı" olarak görünür. İade edilmezlik notu da eklenir.
- Finans panosuna "Abonelik geliri" serisi eklenir.
- Yönetim panelinde Mağaza abonelikleri sayfası (`FINANCE`):
  - etkin, biten ve satışlar görünümleri,
  - ay ve durum süzgeci,
  - gerekçeli uzatma (1–365 gün; biten abonelik şimdiden uzar, iptal kalkar),
  - gerekçeli iptal (süre hemen biter, iade yok).
  - Uzatma ve iptal denetim kaydına yazılır.
- Hesap anonimleştirmede vitrin, görselleri ve abonelik durumu silinir. Abonelik alımları mali kayıt olarak kalır.

## Sonuçlar

- Bireysel satıcı vasıta ve emlakta 3 aktif ilanla sınırlıdır. Bu kural sahibinden modeline uygundur, ama mevcut kullanıcılar için yeni bir kısıttır. Sınır yapılandırmadan değiştirilir.
- Otomatik yenileme saklı kart gerektirmez. Satıcının satış geliri aboneliği finanse eder. Bakiyesi olmayan satıcı kartla elle yeniler.
- Mağaza rozeti ve süzgeci sorgu anında hesaplanır. Abonelik başladığında veya değiştiğinde tetikleyici satıcının ilanlarını yeniden dizinletir.

## Açık konular

- 8f-2: aylık dahil doping kredisi ve çalışan hesapları.
- 8f-3: web ekranları (Mağazam, herkese açık mağaza sayfası, kartta mağaza adı, "sadece mağazalar" süzgeci, kota hatası yönlendirmesi) ve E2E. Geliştirme ödeme sayfası abonelik alımından sonra Mağazam'a dönecek.
- Mağaza adı ve tanıtım metni otomatik moderasyondan geçmiyor (yasaklı kelime, IBAN/telefon). Bildirim ve kaldırma akışı ile birlikte ele alınmalı.
- Mağaza adresi değişince eski adres yönlendirilmiyor.
- E-pin bayisi API'si (kod ve stok yükleme, toplu fiyat) ayrı adım.
- Fiyatlar yer tutucu. Abonelik ücretinin iade edilmezliği kullanıcı sözleşmesine ve mesafeli sözleşme kurallarına göre hukukçuyla netleşmeli (kurumsal alıcıda cayma hakkı uygulanmayabilir).
- Ödenmeyen `PENDING` kart alımları için zaman aşımı işi yok (doping ile ortak borç).

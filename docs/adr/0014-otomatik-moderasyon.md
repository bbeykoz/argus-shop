# ADR-0014: Otomatik moderasyon: metin taraması, fotoğraf yazısı, kopya fotoğraf

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 2d

## Bağlam

Referans sitelerde dolandırıcılığın en sık yolu platform dışına çıkmaktır: ilanda telefon,
IBAN veya bağlantı paylaşılır, ödeme platform dışında yapılır (CLAUDE.md 1.3). İkinci sorun yasaklı
ürünlerdir (silah, uyuşturucu, sahte belge). Üçüncüsü başka satıcının fotoğrafıyla açılan kopya
ilandır. Her ilanı moderatörün elle onaylaması yavaştır ve büyümeyle ölçeklenmez. Kurallar üç
dilde çalışmalıdır. Bulgar kullanıcılar sık sık Latin harfle yazar (CLAUDE.md 6.2).

Proje sahibinin kararları (07.12.2026):

- OCR yerelde çalışır (tesseract.js). Fotoğraf dışarıdaki bir servise gönderilmez.
- İlan metnindeki veya fotoğraftaki iletişim bilgisi yayını engeller.
- İnceleme modu market ayarıdır. Üretimde `auto`: temiz ilan doğrudan yayına çıkar, işaretli ilan
  moderatöre düşer.
- Başlangıç yasaklı listesini Claude hazırlar. Liste yönetimden değiştirilebilir. Yayından önce
  avukat incelemelidir.

## Karar

### Metin tarayıcı (`src/moderation`)

Tarayıcı saf fonksiyonlardan oluşur ve Faz 4'te mesajlarda da kullanılacak.

**Katlama (`foldWords`).** Kural atlatma oyunlarına karşı metin ve kural aynı biçimde sadeleşir:

- NFKC ve görünmez karakterlerin silinmesi
- dile göre küçük harf (Türkçe I/İ kuralı yalnızca `tr` metinde)
- Kiril: Latin harfle karışık kelimede görsel benzerler Latin'e, tamamı Kiril kelimede resmî
  Bulgarca transliterasyon (`оръжие` → `orazhie`)
- aksanların silinmesi
- harf içeren kelimede rakam taklitleri (`s1l@h` → `silah`; fiyat ve sayılar değişmez)
- tek harf dizilerinin birleşmesi (`s.i.l.a.h` → `silah`)
- tekrarlanan harfin teke inmesi

**Kural eşleşmesi.** Kuralın kelimeleri metindeki ardışık kelimelerin başıyla eşleşir. Böylece
ekler yakalanır (`sahte kimlik` → `sahte kimlikler`, `фалшив паспорт` → `фалшиви паспорти`).
Başka bir kelimenin başı olabilen terimler tam kelimedir (`esrar` ≠ `esrarengiz`, `rakı` ≠
`rakip`, `bira` ≠ `biraz`). Kurallar ilk kelimenin ilk iki harfiyle dizinlenir.

**İletişim bilgisi (`findContacts`).** TR ve BG biçimleri her iki markette aranır:

| Tür          | Kapsam                                                                                                                                                                                                                                   |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Telefon      | TR cep ve sabit hat, BG cep ve Sofya sabit hattı, `+` ile her uluslararası numara. Gruplara bölünmüş (`0 5 3 2 …`) ve "O532" yazımları da bulunur. Tarih, fiyat, kilometre, beden dizisi ve tek parça uzun sayı (IMEI) telefon sayılmaz. |
| IBAN         | Ülke uzunluğu ve mod-97 denetimi; "IBAN" kelimesinden sonra gelen uzun rakam dizisi de                                                                                                                                                   |
| E-posta      | `ad@alan.com`, `(at)`/`(dot)`, `et`/`nokta`, `маймунка`/`точка` yazımları                                                                                                                                                                |
| Bağlantı     | `http`, `www`, bilinen uzantılı alan adı, `wa.me`, `t.me`                                                                                                                                                                                |
| Sosyal medya | `@kullanıcı` ve `insta: ad` gibi etiketli adlar                                                                                                                                                                                          |

### Kurallar (`ModerationRule`)

- Kurallar market veritabanındadır, yani her market kendi listesini yönetir. Bir kuralın alanları:
  terim, katlanmış biçim (tekil), dil, tam kelime, eylem ve neden.
  - Eylemler: `BLOCK` (yayın engellenir) ve `REVIEW` (ilan moderatöre düşer).
  - Nedenler: silah, uyuşturucu, reçeteli ilaç, sahte belge, taklit ürün, koruma altındaki
    hayvan, alkol, insan organı, kumar, diğer.
- Başlangıç listesi 160 kuraldır ve üç dili kapsar (`seed/rules.ts`). CLI `seed` (ve
  `seed-moderation`) yalnızca eksik kuralları ekler. Yönetimde değiştirilen veya kapatılan
  kural ezilmez. İlke: yalnızca açıkça yasa dışı olan ve başka anlamı olmayan ifade `BLOCK`
  olur. Anlamı bağlama göre değişen ifade `REVIEW` olur (boya tabancası, şarap kadehi).
- Yönetim (`ADMIN`, 2FA): `GET/POST /v1/admin/:market/moderation/rules`,
  `PATCH/DELETE …/rules/:id`, `POST …/rules/test`. Deneme ucu metni kaydetmez. Her değişiklik
  denetim kaydına yazılır.
- Kural kümesi süreç içinde 60 saniye önbelleklenir. Değişiklik yapılan süreçte önbellek hemen
  boşalır, diğer süreçlerde en geç 60 saniyede.

### İlan akışı

| Olay                                                      | Davranış                                                                                                                                             |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Yayınlama                                                 | Tam kayıt denetiminden sonra başlık, açıklama, mahalle ve kategorinin serbest metin alanları taranır.                                                |
| İletişim bilgisi veya `BLOCK` kuralı                      | 400 `listing.errors.contactInfo` / `prohibited`. Hata alanı ve türü/nedeni söyler, eşleşen ifadeyi söylemez (liste deneme yanılmayla çıkarılamasın). |
| `REVIEW` eşleşmesi                                        | `ListingFlag` (kaynak `TEXT`, alan, kural, katlanmış metinden kısa alıntı) oluşur.                                                                   |
| `auto` modda yayın                                        | İşaret yoksa ilan `ACTIVE` olur. İşaret varsa veya ilan reddedilip yeniden gönderildiyse `PENDING_REVIEW` olur.                                      |
| `manual` modda yayın                                      | Her zaman `PENDING_REVIEW` olur.                                                                                                                     |
| Yayındaki, pasif veya incelemedeki ilanın metni değişirse | Metin yeniden taranır. Açık metin işaretleri yenilenir. `auto` modda yeni işaret varsa ilan incelemeye düşer. Fiyat değişikliği taranmaz.            |
| Moderatör onayı                                           | Açık işaretler `APPROVED` olarak çözülür. Onaylanan eşleşme aynı alanda yeniden açılmaz (döngü olmasın).                                             |
| Moderatör reddi                                           | İşaretler `REJECTED` olarak çözülür. Reddedilen eşleşme yeniden açılır.                                                                              |
| Taslak                                                    | Taranmaz. Kayıt yayında taranır.                                                                                                                     |

`Listing.openFlags` çözülmemiş işaret sayısıdır. İşaretle aynı işlemde güncellenir ve kuyruk
sırasında kullanılır.

### Fotoğraf yazısı (OCR)

- `OcrService` tesseract.js 7 kullanır (Apache-2.0, WebAssembly). Türkçe, Bulgarca ve İngilizce dil
  verisi npm paketlerinden gelir (`@tesseract.js-data/{tur,bul,eng}`, MIT, LSTM `best_int`).
  Çalışırken hiçbir şey indirilmez. İşçi ilk kullanımda açılır ve süreç boyunca kalır.
  - Görsel başına zaman sınırı 30 saniyedir. Hata veya zaman aşımında işçi yenilenir ve fotoğraf
    yazısız sayılır: OCR hatası fotoğrafı reddettirmez.
  - `OCR_ENABLED=false` OCR'ı kapatır.
- `PhotoProcessor` 800 px görseli okur:
  - Telefon, IBAN veya e-posta varsa fotoğraf `FAILED` (`contact_info`) olur ve hiçbir dosya
    yayımlanmaz.
  - Bağlantı ve kullanıcı adı yalnızca işaretlenir (`CONTACT_LINK`). Ürün kutularında marka
    adresi (samsung.com) sık görülür.
  - Kural eşleşmesi `PHOTO_TEXT` işareti olur, `BLOCK` kuralı da dahil.
- Ölçüm: yerelde ve Alpine imajında 800 px görsel yaklaşık 110 ms'de okunur. İşçi başlangıcı
  yaklaşık 120 ms sürer. API süreci compose'da 222 MB bellek kullanıyor.

### Kopya fotoğraf

- `DuplicatePhotoFinder`, fotoğrafın dHash özetini aynı marketteki başka satıcıların hazır
  fotoğraflarıyla karşılaştırır. Taslak ve reddedilmiş ilanlar karşılaştırılmaz. Ölçüt: Hamming
  uzaklığı ≤ 4 (`bit_count(('x'||a)::bit(64) # ('x'||b)::bit(64))`, PostgreSQL 14+).
- Düz renkli görsellerin özeti (1 bit sayısı < 8 veya > 56) karşılaştırılmaz.
- Satıcının kendi ilanlarındaki aynı fotoğraf kopya sayılmaz.
- Bulunan kopya `DUPLICATE_PHOTO` işareti olur ve diğer ilanın kimliğini taşır.
- `auto` modda yayındaki veya pasif ilan fotoğraf işareti alınca incelemeye düşer. Olay kaydının
  gerekçesi `auto_moderation`, aktörü boştur.

### İnceleme kuyruğu

- `GET /v1/admin/:market/listings/review?flagged=` sırası: işaretli ilan önce, sonra en eski
  bekleyen. Her kalemde satıcı, açık işaret sayısı ve işaret özetleri (kaynak, neden) vardır.
- `GET /v1/admin/:market/listings/:id`: bütün fotoğraflar (işlenemeyenler dahil), işaretler
  (çözülenler dahil) ve son 50 durum geçişi.
- `DELETE /v1/admin/:market/listings/:id/photos/:photoId`: moderatör incelemedeki ilandan
  fotoğrafı dosyalarıyla kaldırır. Fotoğrafın açık işaretleri de kalkar. İşlem denetim kaydına
  yazılır.
- Onay, ilan en az fotoğraf sınırının altına indiyse 409 `photosBelowMinimum` döner.
- Ret hazır bir neden kodu ister:

  | Kod               | Anlamı                      |
  | ----------------- | --------------------------- |
  | `PROHIBITED_ITEM` | Yasaklı ürün                |
  | `CONTACT_INFO`    | İletişim bilgisi            |
  | `MISLEADING`      | Yanıltıcı ilan              |
  | `WRONG_CATEGORY`  | Yanlış kategori             |
  | `DUPLICATE`       | Kopya ilan                  |
  | `PHOTO_POLICY`    | Fotoğraf kurallarına aykırı |
  | `PRICE`           | Fiyat sorunu                |
  | `OTHER`           | Diğer (not zorunlu)         |

  Not isteğe bağlıdır, `OTHER` kodunda zorunludur. Satıcı kodu çevirisiyle
  (`listing.rejectReasons.*`) ve notu görür. Eski serbest metin retler göçte `OTHER` koduna
  geçti.

### İnceleme modu

- İnceleme modu market ayarıdır: `markets.config.ts → listing.reviewMode`. İki markette de değer
  `auto`.
- `LISTING_REVIEW_MODE` ortam değişkeni bütün marketlerde market ayarını geçersiz kılar (test ve
  saldırı dönemi). Değişken artık üretimde yasak değildir: `auto` gerçek moderasyonla çalışıyor.
- Compose ortamı değişkeni vermez; market ayarı geçerlidir.

## Sonuçlar

- Satıcıların çoğu beklemeden yayına çıkar. Moderatör yalnızca işaretli, reddedilip yeniden
  gönderilmiş ve (elle modda) bütün ilanları görür.
- Kural listesi yanlış pozitif ve yanlış negatif üretir. `REVIEW` ağırlıklı başlangıç ve
  yönetimden düzenleme bunu sınırlar. Listenin hukuki incelemesi açık iştir.
- OCR CPU yükü fotoğraf işçisindedir (`PHOTO_WORKER_CONCURRENCY`). Görsel başına yaklaşık
  0,1–0,3 saniyedir.
- Kopya sorgusu bütün hazır fotoğrafları tarar (O(n)). Büyük hacimde özet parçalarına göre aday
  seçimi (çoklu dizin) veya ayrı bir benzerlik dizini gerekir (Faz 3, teknik borç).
- Tarayıcı Faz 4 mesajlaşmasında aynen kullanılacak (uyarı ve maskeleme).

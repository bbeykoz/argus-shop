# ADR-0007: KYC seviyeleri ve doğrulama sağlayıcıları

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 1c

## Bağlam

Satış ve para çekme için kullanıcının kim olduğunu ve paranın kime gideceğini bilmemiz gerekiyor
(CLAUDE.md 1.3: platform dışı ödeme ve dolandırıcılık; Bölüm 4 ve 6.5: ödeme kuruluşu KYC'si,
DSA trader traceability, DAC7). Türkiye'de kimlik NVİ KPS ile, Bulgaristan'da ödeme
kuruluşunun KYC akışıyla (Stripe Identity / Mangopay) doğrulanacak. Sözleşmeler proje sahibinin
şirketi üzerinden yapılacak; geliştirme beklememeli (07.12.2026 kararı).

## Karar

- **Seviyeler** (`computeKycLevel`): 0 göz atma; 1 telefon doğrulandı; 2 + kimlik doğrulandı +
  doğrulanmış IBAN; 3 + onaylı kurumsal profil. Seviye kayıtlardan hesaplanır
  (`recalculateKycLevel`) ve `User.kycLevel` alanına yazılır; seviye 3'te `type = BUSINESS`.
- **Seviye denetimi:** `@RequireKycLevel(n)` + global `RequireKycGuard`. Seviye her istekte
  veritabanından okunur; JWT'de taşınmaz (seviye düşerse anında geçerli).
- **Sağlayıcı bağımsızlığı:** `IdentityProvider` (market başına, `IDENTITY_PROVIDER_TR/_BG`) ve
  `IbanVerifier` (`IBAN_VERIFIER`) soyut sınıfları. `dev` taklitleri yerel geliştirme içindir;
  üretimde `ALLOW_DEV_PROVIDERS=true` olmadan açılış reddedilir. Sağlayıcı `pending` dönebilir
  (yönlendirmeli / webhook'lu KYC için).
- **Biçim denetimi önce bizde:** T.C. kimlik no, VKN, ЕГН (doğum tarihiyle tutarlılık dahil),
  ЕИК sağlama toplamları sağlayıcıya gitmeden kontrol edilir. Yaş sınırı market yapılandırmasında
  (`minAge`). Günlük deneme sınırı (`KYC_MAX_IDENTITY_ATTEMPTS_PER_DAY`, Redis).
- **Veri minimizasyonu:** kimlik no, doğrulanmış ad, IBAN, IBAN sahibi ve vergi no şifreli
  (market anahtarıyla AES-256-GCM); benzersizlik HMAC özetiyle. Doğum tarihi saklanmaz. Kimlik
  no ve IBAN tüm marketlerde tek hesaba bağlanır (her marketin veritabanında kendi anahtarıyla
  aranır).
- **IBAN sahibi adı:** doğrulanmış kimlik adı veya onaylı şirket unvanıyla eşleşmeli
  (`sameName`: büyük/küçük harf, Türkçe karakter, Kiril↔Latin resmî transliterasyon, sözcük
  sırası farkları yok sayılır). Ülke kodu marketin `ibanCountryCode` değeri olmalı.
- **Kurumsal belgeler:** istemci, API'den aldığı 10 dakikalık imzalı PUT adresiyle doğrudan
  depolamaya yükler (tür ve boyut imzaya dahil; PDF/JPEG/PNG, en fazla 10 MB). Anahtar
  `kyc/business/<market>/<userId>/<uuid>.<uzantı>`; gönderimde önek ve nesnenin varlığı
  denetlenir. İnceleme `manual` (yönetim ekranı Faz 8) veya yalnızca yerelde `auto`.

## Sonuçlar

- Gerçek sağlayıcı geldiğinde yalnızca yeni bir adaptör sınıfı ve env değeri eklenir.
- Ödeme kuruluşu da ayrıca KYC yapacak (Faz 5); bizim kaydımız onun girdisi olur, yerine geçmez.
- Kurumsal adres şimdilik düz alanlar; Faz 2'deki market bazlı adres modeline taşınacak.

## Değerlendirilen seçenekler

- **Seviyeyi JWT'de taşımak:** her istekte DB okumasını önler ama seviye düştüğünde 15 dakika
  gecikir. Reddedildi.
- **Belgeleri API üzerinden yüklemek:** API'ye büyük gövde ve virüs tarama yükü getirir.
  İmzalı adres seçildi; virüs tarama Faz 2'deki görsel işleme hattına eklenecek.

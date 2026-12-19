# ADR-0070: Fotoğraftan ilan önerisi

- **Durum:** Kabul edildi
- **Tarih:** 19.12.2026
- **Faz:** 9d-1

## Bağlam

Faz 9 mobil hızlı ilanı letgo tarzında istiyor: fotoğraf çek, kategori önerisi al, fiyat yaz, yayınla. Görselden kategori ve başlık önerisi isteğe bağlı bir yapay zekâ özelliği.

Proje sahibinin kararları:

- 18.12.2026: öneri için adapter ve geliştirme stub'ı yazılır. Gerçek sağlayıcı şirket sözleşmesiyle sonra bağlanır.
- 19.12.2026: stub, markette en çok ilanı olan kategorileri önerir, başlık önermez.

İlan fotoğrafı ilana bağlı yüklenir. Taslak ilan için kategori gerekir. Öneri ise kategori seçilmeden önce lazım. Bu yüzden öneri fotoğrafı ilandan ayrı yüklenir.

## Karar

- **Akış:**
  1. `POST /v1/listing-suggestions/upload-url` `{contentType, size}` imzalı PUT adresi verir:
     - JPEG, PNG veya WebP;
     - en çok 1 MB;
     - anahtar kullanıcıya özel: `uploads/suggestions/<market>/<kullanıcı>/<uuid>`.
  2. Uygulama, küçültülmüş fotoğrafı (uzun kenar 1024 px) doğrudan depoya yükler.
  3. `POST /v1/listing-suggestions` `{key}` öneriyi döndürür: `{categories: [{id, name, parents, listingType}], title}`.
- **Güvenlik:**
  - Anahtar kullanıcının önekinde değilse veya dosya yüklenmemişse 422.
  - Dosyanın türü ve boyutu depodan yeniden denetlenir.
  - Dosya öneriden sonra, hata olsa da, her durumda silinir.
  - Oturum ister; telefon doğrulaması istemez, çünkü taslak da istemez.
- **Sağlayıcı:**
  - `ImageSuggester` adapter'ı `IMAGE_SUGGESTER` ile seçilir.
  - Sağlayıcıya fotoğrafın baytları ve 5 dakikalık imzalı indirme adresi verilir; hangisini kullanacağı sağlayıcıya kalır.
  - Sağlayıcı kategori kimlikleri ve başlık döndürür.
  - Servis yalnızca markette görünen yaprak kategorileri bırakır: en çok 3, yinelenmeden, üst kategori adları ve ilan türüyle. Başlığı 100 karaktere kırpar.
  - Hangi türlerin mobilde verileceğine istemci karar verir (9d-2: dijital ve iş hariç).
- **Geliştirme stub'ı (`dev`):** fotoğrafa bakmaz; markette en çok yayında ilanı olan kategorileri önerir. Üretimde `ALLOW_DEV_PROVIDERS` olmadan açılmaz.
- **Sınır:** kullanıcı başına günlük `LISTING_SUGGESTIONS_PER_DAY` (varsayılan 30) öneri, Redis sayacıyla. Aşılınca 429; mesaj kategoriyi elle seçmeyi önerir. Redis yoksa 503.
- **Gizlilik:** fotoğraf saklanmaz ve ilana bağlanmaz. Gerçek sağlayıcı sözleşmesinde fotoğrafı saklamama ve eğitimde kullanmama şartı aranacak (KVKK/GDPR).

## Sonuçlar

- Mobil hızlı ilan (9d-2) fotoğraf çekilir çekilmez öneri alabilir. Öneri boş gelirse başlıktan kategori önerisi (`/v1/search/suggest`) ve ağaçtan seçim kalır.
- Yüklenip öneri istenmeyen dosyalar silinmez. Üretim deposunda `uploads/suggestions/` için 1 günlük yaşam döngüsü kuralı tanımlanmalı; 9i (yedekleme ve depo) runbook'una eklenecek.
- Gerçek sağlayıcı eklemek için `ImageSuggester` genişletilir, `IMAGE_SUGGESTER` değerine eklenir ve ortam değişkenleriyle yapılandırılır.

# ADR-0003: Arama motoru — Elasticsearch

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 0 (kullanım Faz 3'te)

## Bağlam

Faz 3 gereksinimleri: 1 milyon ilanda filtreli aramada p95 < 300 ms, kategoriye özel faceted
filtreler, "bana X km yakın" geo-arama, Türkçe analizör (İ/ı, eş anlamlılar, yazım hatası
toleransı) ve Bulgarca analizör (kök bulma, durak kelimeler). Ayrıca Latin↔Kiril eşleştirmesi:
"telefon" ve "телефон" aynı sonuçları getirmeli (CLAUDE.md 6.2).

## Karar

**Elasticsearch 9.5** (yerelde `elasticsearch:9.5.7`, tek düğüm, güvenlik kapalı).

- Hazır `turkish` ve `bulgarian` analizörleri var. `turkish_lowercase` filtresi İ/ı kuralını
  yalnızca `tr` alanlarına uygular.
- `analysis-icu` eklentisindeki `icu_transform` (`Cyrillic-Latin`) ile Latin↔Kiril eşleştirmesi
  yapılabilir. Faz 3'te eklentili özel imaj (`infra/elasticsearch/Dockerfile`) oluşturulacak.
- Geo-arama, faceted toplama ve otomatik tamamlama yerleşik.

## Sonuçlar

- Yerelde yaklaşık 1 GB bellek kullanır (heap 512 MB). Colima sanal makinesine 6 GB ayrıldı.
- Üretimde TLS ve kimlik doğrulama zorunlu. Yönetilen servis (Elastic Cloud veya AWS OpenSearch)
  Faz 9'da değerlendirilecek.
- Lisans: Elasticsearch AGPLv3 / Elastic License / SSPL seçenekleriyle dağıtılıyor. Kendi
  sunucumuzda kullanmak sorun değil; hizmet olarak yeniden satış yapılmayacak.
- İlanlar veritabanından arama motoruna outbox deseniyle aktarılır. ICU eklentili imaj, dizin
  eşlemesi, analizörler ve senkron: ADR-0019 (Faz 3a).

## Değerlendirilen seçenekler

- **Meilisearch:** kurulumu ve işletmesi daha kolay. Ama Bulgarca kök bulma ve özel analizör
  zinciri (ICU transliterasyon) desteği sınırlı.
- **OpenSearch:** API'si büyük ölçüde uyumlu, Apache 2.0 lisanslı. Yönetilen AWS servisi
  seçilirse geçiş kolay; şimdilik Elasticsearch'in güncel analizör desteği tercih edildi.

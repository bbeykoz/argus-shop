# ADR-0023: Arama performans ölçümü (1 milyon ilan)

- **Durum:** Kabul edildi
- **Tarih:** 08.12.2026
- **Faz:** 3e

## Bağlam

Faz 3 kabul ölçütü (FAZLAR.md): 1 milyon test ilanında süzgeçli arama p95 < 300 ms. Doğal
sorgular ("İstanbul Kadıköy 2+1 kiralık") doğru sonuç vermeli.

Proje sahibinin kararı (08.12.2026): ölçüm ayrı bir dizinde ve sentetik belgelerle yapılır.
Veritabanına yazılmaz. Ölçüm sırasında Elasticsearch heap'i 1,5 GB.

## Karar

### Ölçüm aracı

`apps/api/src/bench/search-bench.ts` derlenip API konteynerinde çalışır:

```sh
ES_JAVA_OPTS="-Xms1536m -Xmx1536m" docker compose up --build -d --wait
docker compose exec -T -e SEARCH_INDEX_PREFIX=argus-bench api \
  node dist/bench/search-bench.js --count 1000000 --runs 200 --concurrency 4 --drop
```

- **Ayrı dizin.** `SEARCH_INDEX_PREFIX` `argus-bench` ile başlamazsa araç çalışmaz. Dizin
  `argus-bench-listings-tr-<zaman>`, takma ad `argus-bench-listings-tr`. Canlı dizin
  (`argus-listings-tr-*`) bu desene uymaz; takma ad taşıma onu silmez.
- **Sentetik belgeler gerçek yoldan geçer.** Katalog ve adres verisi veritabanından yalnızca
  okunur: görünür yaprak kategoriler, kalıtılan alanlar, seçenekler ve üç dildeki etiketleri,
  en alt adres birimleri ve zinciri. Belge `buildDocument` ile kurulur; alanlar canlı ilanlardaki
  gibi dizine yazılır.
- **Üretim kuralları.** Tohumlu sözde rastgele üretim (mulberry32); aynı tohum aynı derlemi
  verir.
  - Kategori ağırlığı: otomobil 40, kiralık ve satılık konut 15'er, telefon 8, diğerleri 1.
  - Bağımlı seçim (model) yalnızca seçilen markanın seçeneklerinden.
  - Fiyat log-düzgün dağılır; yayın tarihi son 90 gün içinde.
  - İlanların %85'i fotoğraflı, %30'u Güvenli Ödeli, %15'i kurumsal; 50.000 satıcı.
- **Yükleme.** Yükleme sırasında `refresh_interval: -1`; 5000'lik toplu yazma, aynı anda 3
  istek. Sonra yenileme ve takma ad taşıma.
- **Ölçüm.** 14 sorgu arama servisinin kendisiyle (`SearchService.search`) çalışır: sorgu
  yorumu, katalog ve adres çözümü, süzgeç sayımları, kart üretimi dahil. HTTP ve JSON
  serileştirme dahil değil (birkaç ms).
  - Önce her sorgu 5 kez ısınır.
  - Sonra sorgu başına `--runs` tekrar, karışık sırayla, `--concurrency` eş zamanlı istekle.
  - Sorgu ve genel p50, p95, p99 Markdown tablosu olarak yazılır.
  - Bir sorgunun p95'i 300 ms'yi aşarsa çıkış kodu 1.
- `--skip-load` var olan ölçüm dizinini yeniden ölçer. `--drop` ölçümden sonra dizini siler.

### Sonuç (08.12.2026)

Ortam: MacBook (10 çekirdek, 16 GB), Colima VM 4 CPU / 6 GiB. Tek düğümlü Elasticsearch
9.5.7, heap 1,5 GB. Dizin 1.000.000 belge, 1,02 GiB. Yükleme 71 sn.

Sorgu başına 200 tekrar, 4 eş zamanlı istek:

| Sorgu                                     |  Sonuç | p50 (ms) | p95 (ms) |  p99 (ms) |
| ----------------------------------------- | -----: | -------: | -------: | --------: |
| ana sayfa: en yeni                        | 10000+ |     52,0 |     91,0 |     119,0 |
| kategori: otomobil                        | 10000+ |     52,0 |     90,6 |     114,0 |
| otomobil: marka + yıl + km                |   1226 |     37,8 |     71,1 |      88,8 |
| otomobil: marka + model + fiyat           |   1381 |     23,7 |     50,3 |      67,2 |
| otomobil: ucuzdan pahalıya, kurumsal      | 10000+ |     21,3 |     41,5 |      59,2 |
| vasıta: güvenli öde + fotoğraflı + 7 gün  |   7469 |      9,3 |     21,2 |      26,5 |
| kiralık: İstanbul + 2+1 + fiyat           |    528 |      7,9 |     17,1 |      28,1 |
| satılık: Ankara, en yakın                 |   3437 |      7,9 |     15,1 |      19,4 |
| konum: 10 km yakın                        | 10000+ |      7,1 |     18,8 |      33,3 |
| metin: renault clio                       | 10000+ |     21,8 |     46,2 |      52,8 |
| metin: yazım hatası ("renaut clo")        | 10000+ |     11,1 |     26,6 |      35,2 |
| metin: телефон (Kiril)                    | 10000+ |     38,8 |     77,7 |      90,4 |
| doğal sorgu: İstanbul Kadıköy 2+1 kiralık |     22 |     11,3 |     27,3 |      31,8 |
| derin sayfa: otomobil 20. sayfa           | 10000+ |     54,6 |    104,4 |     117,3 |
| **Tümü**                                  |        | **21,8** | **67,4** | **100,6** |

- En yavaş sorgunun p95'i 104 ms. Hedef (300 ms) bütün sorgularda sağlandı.
- 8 eş zamanlı istekte (sorgu başına 100 tekrar) genel p95 103 ms, en yavaş sorgu p95 127 ms.
- **Doğal sorgu doğru.** Dizinde Kadıköy + kiralık + 2+1 olan ilan sayısı doğrudan sayımla 22. Arama 22 sonuç döndü; yer süzgeci ve metin yorumu birlikte çalışıyor.
- "10000+": toplam 10.000'de kesilir (`track_total_hits`, ADR-0020).

## Sonuçlar

- En pahalı sorgular geniş sonuçlu kategori ve ana sayfa sorgularıdır. Maliyetin çoğu süzgeç
  sayımlarıdır (bütün sonuç kümesi üzerinde). Gerekirse ilk çare: ana sayfada sayım
  istememek, kategori sayımlarını kısa süreli önbelleğe almak.
- Ölçüm tek düğümde ve yerel makinededir. Üretim kümesinin boyutu (kopya, düğüm sayısı)
  Faz 9'daki yük testiyle belirlenecek.
- Veritabanından yeniden dizinleme (`search-reindex`) ölçülmedi. 1 milyon ilanda kaynak
  okuma (Postgres, adres zinciri) baskın olacak. Kilit süresi (1 saat) Faz 9 yük testinde
  gerçek veriyle doğrulanacak.

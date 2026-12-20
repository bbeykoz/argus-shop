# ADR-0078: Yük testi araçları ve ilk darboğazlar

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9g-2

## Bağlam

Faz 9'un performans hedefi 1.000 eşzamanlı kullanıcıdır (FAZLAR.md). 9g-1 sorgu analizi aracını ve metrikleri ekledi (ADR-0077). Ölçüm için gerçekçi hacimde veri ve tekrarlanabilir bir yük senaryosu gerekiyordu.

Proje sahibinin kararları:

- 9g planında: test yerelde çalışır (Colima ve k6).
- 20.12.2026: üretim güçlü bir VPS'te çalışacak; depolama Cloudflare'da (S3 uyumlu R2 ve CDN). Yerel makinenin kapasite rakamları üretimi göstermez. Yerel koşunun amacı kod darboğazlarını bulmaktır. Kapasite yayından önce VPS'te aynı araçlarla ölçülür.

## Karar

### Sentetik veri: `bench/load-seed.ts`

```sh
docker compose --env-file infra/k6/bench.env exec -T api node dist/bench/load-seed.js --market TR
docker compose --env-file infra/k6/bench.env exec -T api node dist/cli.js search-reindex --market TR
```

- **Yalnızca bench veritabanı.** Adında `bench` geçmeyen veritabanına yazmaz.
  - `bench.env` veritabanlarını `argus_bench_tr` ve `argus_bench_bg` yapar. Arama dizini öneki `argus-bench` olur.
  - Geliştirme verisi değişmez.
- **Varsayılan hacim (market başına):** 20.000 kullanıcı ve 100.000 yayında ilan.
- **Yük kullanıcıları:** ilk 2.000 kullanıcının her biri için:
  - 10 sohbet, her sohbette 6 ileti;
  - 30 bildirim;
  - 20 favori;
  - 5 tamamlanmış sipariş.
- **Gerçek yazım yolu.**
  - Kullanıcılar kayıtla aynı biçimde yazılır: şifreli e-posta, HMAC, e-postası doğrulanmış.
  - Tek bir argon2 parola karması paylaşılır; girişte gerçek doğrulama yine çalışır.
  - İlanlar arama ölçümünün üretecinden gelir (ADR-0023). Katalog alanları ve adresler gerçektir; satıcılar bu kullanıcılardır.
- **Tekrarlanabilir.**
  - Kimlikler sabit önekli ve sıralıdır.
  - Yazımlar `skipDuplicates` kullanır; yeniden çalıştırmak yalnızca eksikleri ekler.
  - Yükleme sonunda `ANALYZE` çalışır.
- **Süre:** 100 bin ilan ve ilişkileri yerelde ~50 sn sürer. Arama dizini ~20 sn'de kurulur.

### Yük senaryosu: `infra/k6/load.js`

- **web (%60):** anonim ziyaretçi. Ana sayfa, kategori, arama ve ilan sayfalarını (SSR) gezer.
- **app (%40):** girişli uygulama kullanıcısı. Şu uçları çağırır:
  - okunmamış sayaçları;
  - gelen kutusu ve ileti listesi;
  - bildirimler, siparişler, favoriler;
  - kategori ve metin araması, ilan ayrıntısı.
- **Düşünme süresi:** her adımdan sonra 1–3 sn.
- **Rampa:** 3 dk boyunca 1.000 VU'ya çıkar, 5 dk tepede kalır, 1 dk iner.
- **Eşikler:** senaryo başına p95 < 500 ms ve hata oranı < %1.
- **Hazırlık (`setup()`):**
  - 400 yük kullanıcısıyla gerçek giriş yapar;
  - kategori ağacını ve aramadan ilan kimliklerini toplar.
- **Ayarlar:** `-e` ile verilir (`PEAK_VUS`, `RAMP`, `HOLD`, `WEB_URL`, …). Aynı betik VPS'te değişmeden çalışır.

### Bench ortamı

- `compose.yaml` şu değerleri ortamdan alır; varsayılanlar eski değerlerdir:
  - veritabanı adları (`DB_NAME_TR`, `DB_NAME_BG`);
  - `SEARCH_INDEX_PREFIX`;
  - `DATABASE_POOL_MAX`;
  - `ACCESS_TOKEN_TTL_SECONDS`.
- `infra/k6/bench.env` hız sınırlarını yükseltir, çünkü yükün tamamı tek IP'den gelir. Üretim sınırları değişmez.

### Bulgular ve düzeltmeler

Yerel ortam: Colima, 6 vCPU, 10 GB. API ve web birer Node sürecinde çalışır.

| Koşu                              | app p50 / p95 / p99 | app hata | web p95 | web hata | İstek/sn |
| --------------------------------- | ------------------- | -------- | ------- | -------- | -------- |
| 1. koşu (önce)                    | 86 / 703 / 1.230 ms | %0,01    | 39,4 sn | %1,00    | 321      |
| 2. koşu (gelen kutusu düzeltmesi) | 23 / 465 / 944 ms   | %0,00    | 37,9 sn | %0,95    | 341      |

1. **Gelen kutusu N+1 (düzeltildi).** `GET /v1/conversations` her sohbet için ayrı ayrı şunları yapıyordu:
   - ilan sorgusu ve kart sorgusu (fotoğraf, öne çıkarma);
   - okunmamış ileti sayımı;
   - karşı tarafın **tam herkese açık profili**: güven skoru, satıcı istatistikleri, yorum özeti, çevrimiçi durumu.

   Ekranda ise yalnızca ad ve avatar gösteriliyor. 20 sohbetlik bir sayfa ~100 sorgu demekti. Ölçümde 14 bin gelen kutusu isteği 157 bin ileti sayımı üretti.

   Düzeltme:
   - Market başına tek ilan sorgusu ve tek kart çağrısı.
   - Okunmamış sayıları tek bir gruplu sayımla alınır (`groupBy` ve `OR`). Sorgu `(conversationId, createdAt, id)` indeksini kullanır.
   - Karşı taraf için hafif `UsersService.summaries`: market başına tek sorgu, yalnızca ad ve avatar. Engel listesi de bunu kullanır.

   Sonuç: uygulama senaryosunda p50 86 ms'den 23 ms'ye, p95 703 ms'den 465 ms'ye indi.

2. **Veritabanı darboğaz değil.**
   - En pahalı sorguların ortalaması ≤ 0,4 ms. 10 dakikalık koşuda toplam veritabanı süresi ~25 sn.
   - Büyük tablolarda sıralı tarama yok. Sıralı taramalar yalnızca küçük katalog tablolarında.
   - **Yeni indeks eklenmedi.** Ölçüm süresince kullanılmayan indeksler (moderasyon kuyruğu, analitik, satıcı siparişleri) işler ve panel içindir. Silinmedi.
3. **Web SSR tek süreçte doyuyor.**
   - Next.js sunucusu tek iş parçacıklıdır. Bu makinede saniyede ~60–70 sayfa üretiyor.
   - Senaryodaki 600 anonim VU ~300 sayfa/sn istiyor. Web p95 ~38 sn, bağlantılar sıfırlanıyor.
   - Bu bir kod hatası değil, kapasite sorunudur. Üretimde çözüm, web'i çekirdek başına bir süreçle yük dengeleyici arkasında çalıştırmaktır. Web ve API durumsuzdur; gerçek zamanlı kanalın Redis yayını ADR-0026'dadır.
   - Kopya sayısı VPS'te ölçülerek belirlenir.
4. **`db-report` düzeltmeleri.**
   - Sıfırlama işlevleri `void` döndürdüğü için Prisma hata veriyordu.
   - Satır sayısı artık `pg_class.reltuples`'tan gelir; `pg_stat_reset()` `n_live_tup`'ı sıfırlıyordu.
   - Raporun kendi katalog sorguları listeden çıkarıldı.
5. **İzleme imajları doğrulandı.** `prom/prometheus:v3.16.0` ve `grafana/grafana:13.3.0` çekildi ve sağlıklı açıldı. Rota bazlı p95 Prometheus'tan okundu.

## Sonuçlar

- Yük testi araçları kalıcıdır ve aynı komutlarla VPS'te çalışır. Yayından önce (9j) VPS'te koşulur. Hedef her iki senaryoda p95 < 500 ms'dir. Web süreç sayısı bu koşuyla belirlenir.
- Gelen kutusu, donanımdan bağımsız olarak, sohbet sayısıyla doğrusal büyüyen sorgu yükünden kurtuldu.
- Yerel rakamlar yalnızca karşılaştırma içindir (önce/sonra). Mutlak kapasite iddiası değildir.

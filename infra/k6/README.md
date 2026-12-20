# Yük testi (k6)

Faz 9g-2, ADR-0078. Karışık yükü 1.000 sanal kullanıcıya kadar çıkarır. Kabul ölçütü: p95 < 500 ms
ve hata oranı < %1.

Senaryolar:

- **web** (%60): anonim ziyaretçi. Ana sayfa, kategori, arama ve ilan sayfalarını (SSR) gezer.
- **app** (%40): girişli uygulama kullanıcısı. Okunmamış sayaçlarını, gelen kutusunu, iletileri,
  bildirimleri, siparişleri, aramayı, ilanı ve favorileri okur.

Her adımdan sonra 1–3 sn düşünme süresi vardır.

Test ayrı veritabanlarında (`argus_bench_tr`, `argus_bench_bg`) ve ayrı arama dizininde
(`argus-bench-*`) çalışır. Geliştirme verisine dokunmaz.

## Çalıştırma

```sh
# 1. Yığın: bench veritabanları, ayrı dizin, yükseltilmiş hız sınırları
docker compose --env-file infra/k6/bench.env up --build -d --wait

# 2. Sentetik veri: 20.000 kullanıcı, 100.000 ilan. İlk 2.000 kullanıcı için sohbet, ileti,
#    bildirim, favori ve sipariş oluşturulur. Ardından arama dizini kurulur.
docker compose --env-file infra/k6/bench.env exec -T api node dist/bench/load-seed.js --market TR
docker compose --env-file infra/k6/bench.env exec -T api node dist/cli.js search-reindex --market TR

# 3. Sorgu istatistiklerini sıfırla, yükü çalıştır, raporu al
docker compose --env-file infra/k6/bench.env exec -T api node dist/cli.js db-stats-reset --market TR
k6 run infra/k6/load.js
docker compose --env-file infra/k6/bench.env exec -T api node dist/cli.js db-report --market TR

# 4. Kapat
docker compose down
```

Ayarlar (`k6 run -e AD=değer`):

| Değişken              | Varsayılan             | Anlamı                                        |
| --------------------- | ---------------------- | --------------------------------------------- |
| `PEAK_VUS`            | 1000                   | Tepe sanal kullanıcı sayısı                   |
| `WEB_SHARE`           | 0.6                    | Anonim web payı                               |
| `RAMP` / `HOLD`       | 3m / 5m                | Rampa ve tepe süresi (iniş 1 dk)              |
| `LOGIN_USERS`         | 400                    | `setup()` içinde giriş yapan kullanıcı sayısı |
| `WEB_URL` / `API_URL` | localhost:3000 / :4000 | Hedefler                                      |

Grafana panelini görmek için observability profilini açın: `--profile observability`. Panel adresi
http://localhost:3002.

## Notlar

- Bütün yük tek makineden gelir. Bu yüzden API hız sınırları `bench.env` içinde yükseltilir.
  Üretim sınırları değişmez.
- Tohum aracı yalnızca adında `bench` geçen veritabanına yazar. Aynı tohumla tekrar
  çalıştırıldığında yalnızca eksik kayıtları ekler.
- Sonuçlar ve bulunan darboğazlar ADR-0078'de.
- Yerel rakamlar yalnızca önce/sonra karşılaştırması içindir. Kapasite yayından önce VPS'te aynı
  betikle ölçülür: `-e WEB_URL=https://... -e API_URL=https://...`. Bench verisi yalnızca bench
  veritabanına yazılır.

# ADR-0082: Veritabanı yedeği: pgBackRest ve geri yükleme tatbikatı

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** 9i-1

## Bağlam

Faz 9 kabul ölçütü: günlük şifreli yedek ve geri yükleme tatbikatı (FAZLAR.md).

PostgreSQL kümesinde iki market veritabanı var: `argus_tr` ve `argus_bg`. Çift kayıtlı defter, siparişler ve kullanıcılar burada. Para ödeme kuruluşunda dursa da defterin kaybı mutabakatı günlerce elle yapmak demektir.

Diğer veri depoları yedek gerektirmez:

| Depo          | Neden yedeklenmez                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Redis         | Sipariş süreleri veritabanından taranır; zamanlanmış işler API açılışında yeniden kurulur. Yalnızca o an işlenen iş kaybolur, yeniden denenir |
| Elasticsearch | `search-reindex` dizini veritabanından yeniden kurar                                                                                          |
| R2 (medya)    | Cloudflare'in dayanıklılığı; ikinci kopya kararı 9i-2 runbook'unda                                                                            |

Proje sahibinin kararları (23.12.2026): pgBackRest, yer Cloudflare R2, saklama 30 gün.

## Karar

### pgBackRest

- Compose'daki PostgreSQL imajına pgBackRest eklenir (`infra/postgres/Dockerfile`). Ayarlar `PGBACKREST_*` ortam değişkenlerinden gelir; yapılandırma dosyası yok.
- **Sürekli WAL arşivi:** `archive_command` her WAL segmentini depoya gönderir. Üretimde `archive_timeout=60`: veri kaybı en fazla yaklaşık 1 dakika (RPO). Yerelde 0: boş veritabanı segment üretmez.
- **Yedek türleri:** haftalık tam, günlük fark yedeği. Zamanlayıcı sunucudadır (systemd, 9i-2); konteynerin içinde cron yoktur. Postmaster kendi başlatmadığı alt süreçleri sevmez.
- **Şifreleme ve sıkıştırma:** AES-256-CBC (`BACKUP_CIPHER_PASS`), zstd.
- **Saklama:** `retention-full-type=time`, 30 gün. Son 30 günün herhangi bir anına dönülebilir. Daha eski yedekler ve WAL'ler her yedekten sonra silinir.
- **Depo:** yerelde ve CI'da bir Docker birimi (posix). Üretimde ayrı bir R2 kovası (`infra/backup/compose.r2.yaml`). Kovanın anahtarı yalnızca bu kovaya yetkilidir; medya anahtarı yedeklere dokunamaz.
- **Depo bölümü (stanza):** yoksa ilk WAL arşivinde oluşturulur (`pgbackrest-archive-push`). Yeni kurulumda elle adım gerekmez. pgBackRest `archive_command` içinde "pgbackrest" kelimesini aradığı için betiğin adı böyledir.

Alternatifler:

- **Günlük `pg_dump`:** basit, ama kötü günde 24 saatlik veri kaybı. Reddedildi.
- **WAL-G:** benzer özellikler. pgBackRest'in Alpine paketi, zaman bazlı saklama kuralı ve `check` komutu tercih nedeni.

### Geri yükleme tatbikatı

`infra/backup/drill.sh` çalışan compose yığınında şunu yapar:

1. Tam yedek alır.
2. Yedekten **sonra** bir işaret kaydı yazar ve segmenti arşive gönderir.
3. Veri dizinini siler; pgBackRest son ana kadar geri yükler (WAL yeniden oynatılır).
4. Karşılaştırır: iki veritabanında her tablonun satır sayısı ve para birimine göre defter toplamı aynı olmalı. İşaret kaydı yerinde olmalı. Her para biriminde defter toplamı sıfır olmalı (çift kayıt dengesi).

CI compose duman testinde uçtan uca testlerden sonra çalışır: her PR'da gerçek veriyle yedek, silme ve geri yükleme denenir. Üretimdeki R2 deposuyla aylık elle tatbikat ayrı sunucuda yapılır (9i-2 runbook'u).

## Sonuçlar

- Veri kaybı sınırı yaklaşık 1 dakika. Son 30 günün herhangi bir anına dönülebilir (örneğin hatalı bir toplu güncellemeden hemen öncesine).
- Yedek ve geri yükleme betikleri her PR'da çalıştığı için çürümez.
- Parola kaybı yedekleri açılamaz kılar. Parola secret manager'da ve çevrimdışı mühürlü kopyada tutulur (9i-2 runbook'u).
- pgBackRest deposu dizin dosyalarını güncellediği için R2 kova kilidi bu kovaya uygulanamaz. Sunucu ele geçirilirse saldırgan yedekleri silebilir. Silinemez kopya 9i-2'de: günlük şifreli döküm, kilitli ayrı kova.
- Silinen kullanıcı yedekte en geç 30 gün kalır; gizlilik metninde belirtilir.

# Yedekleme ve felaket kurtarma

Bu belge Argus verisinin nasıl yedeklendiğini, yedeğin nasıl izlendiğini ve bir felakette nasıl geri dönüldüğünü anlatır. Kararların gerekçesi ADR-0082 (pgBackRest) ve ADR-0083'tedir (kasa dökümü). Kenar ve alan adı kurulumu ayrı belgede: [cloudflare-waf-ddos.md](cloudflare-waf-ddos.md).

## 1. Hedefler ve kapsam

| Hedef                         | Değer          | Nasıl                                                |
| ----------------------------- | -------------- | ---------------------------------------------------- |
| Veri kaybı sınırı (RPO)       | ~1 dakika      | Sürekli WAL arşivi, `archive_timeout=60`             |
| Geri dönüş süresi (RTO)       | 4 saat         | Hazır betikler ve bu belge; aylık tatbikatla ölçülür |
| Geri dönülebilecek en eski an | 30 gün önce    | pgBackRest zaman kuralı                              |
| Silinemez kopya               | 30 gün, günlük | Kasa kovası, R2 kova kilidi                          |

| Veri                                | Yedek                                                | Kayıp olursa                                                                |
| ----------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------------------- |
| PostgreSQL (`argus_tr`, `argus_bg`) | pgBackRest (R2, şifreli) + kasa dökümü (R2, kilitli) | Bu belge, bölüm 5                                                           |
| Gizli anahtarlar                    | Secret manager + çevrimdışı mühürlü kopya (bölüm 2)  | Bazıları geri getirilemez: tabloya bakın                                    |
| Redis                               | Yok (AOF açık)                                       | Zamanlanmış işler açılışta yeniden kurulur; o an işlenen iş yeniden denenir |
| Elasticsearch                       | Yok                                                  | `node dist/cli.js search-reindex`                                           |
| İlan fotoğrafları (R2)              | Cloudflare'in dayanıklılığı                          | Bölüm 5.5                                                                   |

## 2. Gizli anahtarlar

Yedek, anahtarı olmadan işe yaramaz. Aşağıdaki değerler secret manager'da tutulur. "Geri getirilemez" işaretli olanların ayrıca **çevrimdışı mühürlü bir kopyası** olur: kâğıda basılmış veya şifreli bir USB bellekte, kasada, iki ayrı yerde. Kopyaya kimin eriştiği tutanakla kayda geçer.

| Değer                                     | Kaybolursa                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `BACKUP_CIPHER_PASS`                      | **Geri getirilemez:** pgBackRest yedekleri açılamaz                                                          |
| Kasa gizli anahtarı (`AGE-SECRET-KEY-…`)  | **Geri getirilemez:** kasa dökümleri açılamaz. Sunucuda **durmaz**; yalnızca çevrimdışı ve secret manager'da |
| `PII_ENC_KEY_TR/BG`, `PII_HMAC_KEY_TR/BG` | **Geri getirilemez:** şifreli kişisel veri (TC kimlik, IBAN vb.) okunamaz                                    |
| `DIGITAL_ENC_KEY_TR/BG`                   | **Geri getirilemez:** teslim edilmiş e-pin ve hesap bilgileri okunamaz                                       |
| `JWT_ACCESS_SECRET`                       | Yenisi üretilir; tüm oturumlar kapanır                                                                       |
| Ödeme ve kargo webhook sırları            | Kuruluş panelinden yenilenir                                                                                 |
| R2 erişim anahtarları, tünel belirteci    | Cloudflare panelinden yenilenir                                                                              |

Dijital kod anahtarını döndürme (`DIGITAL_ENC_KEY_TR/BG`, ADR-0087):

1. Yeni anahtar üretin (`openssl rand -base64 32`) ve secret manager'a yazın. Eski anahtarı silmeyin.
2. Yeni anahtarı `DIGITAL_ENC_KEY_*`, eskisini `DIGITAL_ENC_KEY_PREVIOUS_*` olarak verin ve API'yi yeniden başlatın.
3. Bakım işi saatlik çalışır ve eski kayıtları yeniden şifreler. Günlükteki `sweep TR` / `sweep BG` satırlarında `digitalRekeyed` sayısı görünür. Sayı 0 ise veya satır hiç yazılmıyorsa iş bitmiştir. `digitalRekeyFailed` sıfırdan büyükse kayıtları inceleyin.
4. İş bitince `DIGITAL_ENC_KEY_PREVIOUS_*` değerini kaldırın. Eski anahtarı secret manager'da en az bir yedekleme döngüsü (30 gün) saklayın, çünkü eski yedekler onunla yazılmıştır.

Kasa anahtar çifti bir kez, internete bağlı olmayan bir bilgisayarda üretilir:

```bash
age-keygen -o argus-vault.key     # gizli anahtar: çevrimdışı kopya + secret manager
grep 'public key' argus-vault.key # açık anahtar (age1…): sunucuda BACKUP_VAULT_RECIPIENT
```

## 3. Kurulum (yayına almada bir kez)

### 3.1 R2 kovaları

1. İki kova oluşturun. Konum ipucu: Doğu Avrupa (EEUR).
   - `argus-backup`: pgBackRest deposu.
   - `argus-vault`: kasa.
2. Her kova için ayrı bir **R2 API belirteci** oluşturun: Object Read & Write, yalnızca o kova. Medya kovasının anahtarı yedek kovalarına dokunamaz.
3. `argus-vault` → Settings → **Bucket lock** → kural: tüm kova, 30 gün. Kilitli nesne 30 gün boyunca silinemez ve üzerine yazılamaz; R2 bu durumda `409 ObjectLockedByBucketPolicy` döner.
4. `argus-vault` → Settings → **Object lifecycle**: 31 günden eski nesneleri sil. Kilit süresi dolmadan kural nesneye dokunamaz.
5. Kilit kuralını yalnızca Cloudflare hesabının yöneticisi kaldırabilir. Hesapta 2FA zorunlu, yönetici sayısı en az.

Medya kovasına yaşam döngüsü kuralı gerekmez: kayda bağlanmayan yüklemeleri API'nin bakım işi siler (ADR-0086).

### 3.2 Sunucu

`/opt/argus/.env` (izin `600`) içinde:

```bash
COMPOSE_FILE=compose.yaml:infra/cloudflare/compose.yaml:infra/backup/compose.r2.yaml
PG_ARCHIVE_TIMEOUT=60
BACKUP_CIPHER_PASS=…               # openssl rand -base64 48
BACKUP_R2_ACCOUNT_ID=…
BACKUP_R2_BUCKET=argus-backup
BACKUP_R2_ACCESS_KEY_ID=…
BACKUP_R2_SECRET_ACCESS_KEY=…
BACKUP_VAULT_BUCKET=argus-vault
BACKUP_VAULT_ACCESS_KEY_ID=…
BACKUP_VAULT_SECRET_ACCESS_KEY=…
BACKUP_VAULT_RECIPIENT=age1…
BACKUP_HEARTBEAT_URL=https://hc-ping.com/<ping-key>
```

Zamanlayıcılar:

```bash
sudo cp infra/backup/systemd/* /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now argus-backup-full.timer argus-backup-diff.timer argus-backup-vault.timer
infra/backup/backup.sh full        # ilk tam yedek hemen
infra/backup/backup.sh vault       # ilk kasa dökümü hemen
systemctl list-timers 'argus-backup-*'
```

| İş    | Zaman (İstanbul)          | Komut             |
| ----- | ------------------------- | ----------------- |
| full  | Pazar 02:00               | `backup.sh full`  |
| diff  | Pazartesi–Cumartesi 02:00 | `backup.sh diff`  |
| vault | Her gün 03:30             | `backup.sh vault` |

### 3.3 İzleme

[Healthchecks.io](https://healthchecks.io) (veya aynı biçimde başka bir servis) üzerinde üç kontrol açılır. Adları (slug) `full`, `diff` ve `vault`; beklenen aralık sırasıyla 7 gün, 1 gün ve 1 gün, tolerans 2 saat.

- `backup.sh` başarıda `<BACKUP_HEARTBEAT_URL>/<iş>`, hatada `<…>/<iş>/fail` adresine istek atar.
- Zamanlayıcı hiç çalışmazsa sinyal gelmez ve servis alarm verir.
- Alarm e-postası en az iki kişiye gider.

WAL arşivi ayrıca izlenir: `pg_stat_archiver` içinde `failed_count` artıyorsa arşiv kırık demektir. Kırık arşivde `pg_wal` dolar ve veritabanı durur.

```bash
docker compose exec postgres psql -U argus -d postgres -c \
  'select archived_count, failed_count, last_failed_wal, last_failed_time from pg_stat_archiver'
```

## 4. Günlük işletme

```bash
infra/backup/backup.sh info    # yedekler, en eski geri dönüş anı, depo boyutu
infra/backup/backup.sh check   # WAL'in depoya ulaştığını doğrular
docker compose exec -T -u postgres postgres rclone lsl "vault:argus-vault/argus_tr/" | tail -3
```

## 5. Senaryolar

Her senaryoda önce **olay kaydı** açılır: başlangıç saati, etki, karar veren kişi. Geri yükleme kararı iki kişiyle verilir.

### 5.1 Hatalı toplu işlem (belirli bir ana dönme)

Örnek: yanlış bir yönetim komutu bir tabloyu bozdu.

1. Hatanın saatini bulun (uygulama logu, `OrderEvent` veya `AuditLog` kayıtları).
2. Canlı veritabanını ezmeyin: **ayrı bir sunucuda** o anın hemen öncesine geri yükleyin (5.2'deki adımlar, `restore` komutuna ek seçeneklerle):

   ```bash
   pgbackrest restore --type=time --target="2027-03-14 10:41:00+03" --target-action=promote
   ```

3. Etkilenen satırları geri yüklenen kopyadan dışa aktarıp canlıya aktarın (`COPY … TO` / `COPY … FROM`). Defter (`Posting`) satırlarına doğrudan yazılmaz: düzeltme her zaman ters kayıtla yapılır.
4. Kapsam çok genişse (tüm veritabanı) canlıyı durdurup aynı hedefle yerinde geri yüklemek bir seçenektir. Hedeften sonraki tüm işlemler kaybolur. Bu durumda ödeme kuruluşuyla mutabakat yapılır (günlük mutabakat işi, ADR-0034).

### 5.2 VPS kaybı

1. Yeni VPS'i kurun: Docker, depo (`/opt/argus`), `.env` secret manager'dan.
2. Yalnızca veritabanını başlatmadan geri yükleyin:

   ```bash
   docker compose run --rm --no-deps --entrypoint sh postgres -c \
     'install -d -o postgres -g postgres -m 700 "$PGBACKREST_PG1_PATH" && gosu postgres pgbackrest restore'
   docker compose up -d --wait postgres
   ```

3. Kontrol: `infra/backup/backup.sh info`, satır sayıları ve son siparişin zamanı.
4. Yığını başlatın: `docker compose up -d --wait`. Redis boş başlar; zamanlanmış işler API açılışında kurulur.
5. Arama dizinini yeniden kurun: `docker compose exec api node dist/cli.js search-reindex`.
6. Tüneli yeni sunucuda başlatın (aynı belirteç). DNS değişmez.
7. Ödeme kuruluşu webhook'larının kayıp dakikalarını kuruluş panelinden yeniden gönderin; mutabakat işini elle tetikleyin.

### 5.3 pgBackRest deposu bozuk veya silinmiş

Sunucu ele geçirilip `argus-backup` kovası silindiyse kasadan dönülür. Kayıp en fazla son kasa dökümünden bu yana (≤ 24 saat).

```bash
# Çevrimdışı gizli anahtar geçici olarak sunucuya alınır, iş bitince silinir.
rclone cat "vault:argus-vault/argus_tr/<zaman>.dump.age" | age -d -i argus-vault.key \
  | pg_restore -U argus -d argus_tr --clean --if-exists --no-owner --exit-on-error
```

Ardından yeni bir pgBackRest deposu başlatılır (`backup.sh full`), ele geçirilen tüm anahtarlar yenilenir.

### 5.4 Redis AOF bozuk

Disk dolarsa Redis'in AOF dosyası yarım kalabilir ve Redis açılmaz (`Bad file format reading the append only file`). 9h-2'deki ZAP taramasında yerel disk dolunca yaşandı, 9i'de bu komutla onarıldı.

```bash
docker compose run --rm --no-deps --entrypoint sh redis -c \
  'cd /data/appendonlydir && redis-check-aof --fix appendonly.aof.*.incr.aof'
```

Kesilen kuyruktaki işler kaybolur. Sipariş süreleri veritabanından tarandığı için iş akışı bozulmaz.

### 5.5 Fotoğraf kaybı

R2 nesneleri birden fazla kopyayla saklanır; donanım kaybı beklenmez. Asıl risk yanlış silmedir. R2'de sürümleme yok. Bu yüzden medya kovasının silme yetkili anahtarı yalnızca API'de durur. Toplu silme işi kodda yok.

## 6. Tatbikat

- **Her PR'da (CI):** `infra/backup/drill.sh`. Tam yedek, yedekten sonra işaret kaydı, veri dizinini silme, WAL ile geri yükleme ve kasa dökümünün çözülüp açılması; satır sayıları ve defter dengesi karşılaştırılır.
- **Ayda bir (elle, üretim deposuyla):**
  1. Ayrı bir sunucuda 5.2'yi uygulayın. Canlıya dokunulmaz; tünel başlatılmaz.
  2. Süreyi ölçün (RTO hedefi 4 saat).
  3. Son kasa dökümünü 5.3'teki gibi açın.
  4. Sonucu kayda geçirin: tarih, süre, sorunlar. Sunucuyu silin.

## 7. Kişisel veri (KVKK, GDPR)

- Silinen hesabın verisi yedeklerde en geç **30 gün** kalır, sonra kendiliğinden düşer. Bu süre gizlilik metninde belirtilir.
- Geri yüklemeden sonra, yedek tarihinden sonra gelen silme talepleri yeniden uygulanır.
- Yedekler Cloudflare R2'de, Türkiye dışında durur. TR kullanıcı verisinin yurt dışına aktarımı (KVKK m. 9) ve BG verisi için GDPR aktarım şartları **avukatla netleştirilecek**. Medya için verilen karar yedekleri de kapsar.

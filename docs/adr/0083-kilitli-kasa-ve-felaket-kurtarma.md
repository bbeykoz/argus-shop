# ADR-0083: Kilitli kasa dökümü ve felaket kurtarma

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** 9i-2

## Bağlam

ADR-0082 ile PostgreSQL sürekli olarak bir R2 kovasına yedekleniyor. pgBackRest her yedekte depo dizin dosyalarını güncellediği için bu kovaya R2 kova kilidi uygulanamaz. Sunucu ele geçirilirse saldırgan, sunucudaki anahtarla yedekleri silebilir; fidye yazılımlarının ilk hedefi de yedeklerdir.

Ayrıca yedeklerin düzenli alındığı izlenmeli ve bir felakette atılacak adımlar önceden yazılı olmalı.

## Karar

### Kasa dökümü

- `infra/backup/vault.sh` her gün iki market veritabanını `pg_dump` ile döker (özel biçim).
- Döküm **age** ile bir açık anahtara şifrelenir ve rclone ile ayrı bir R2 kovasına (`argus-vault`) akar. Diske ara dosya yazılmaz.
- **Asimetrik şifreleme:** sunucuda yalnızca açık anahtar (`BACKUP_VAULT_RECIPIENT`) durur. Gizli anahtar çevrimdışıdır. Ele geçen sunucu kasadaki dökümleri okuyamaz.
- **Kova kilidi:** kasa kovasında 30 günlük kilit kuralı. Kilitli nesne silinemez ve üzerine yazılamaz; yaşam döngüsü kuralı 31. günde siler. Kasa anahtarı yalnızca bu kovaya yetkilidir.
- **Nesne adları zaman damgalıdır** (`argus_tr/20261223T003000Z.dump.age`): kilitli nesnenin üzerine yazma denenmez.
- **Kayıp sınırı:** kasadan dönüş son dökümden bu yana en fazla 24 saattir. Kasa, pgBackRest deposunun kaybı için ikinci savunma hattıdır; günlük kullanımda pgBackRest yeterli.

Alternatif: pgBackRest'in ikinci deposunu (repo2) kilitli bir kovaya yazmak. Reddedildi: aynı dizin dosyası sorunu orada da var.

### Zamanlama ve izleme

- Sunucuda systemd zamanlayıcıları (`infra/backup/systemd`), İstanbul saatiyle:
  - haftalık tam yedek: Pazar 02:00;
  - günlük fark yedeği: Pazartesi–Cumartesi 02:00;
  - kasa dökümü: her gün 03:30.
- `Persistent=true`: sunucu kapalıyken kaçan iş açılışta çalışır.
- `backup.sh` başarıda ve hatada iş başına bir izleme adresine sinyal gönderir (`BACKUP_HEARTBEAT_URL`, Healthchecks.io biçimi). Zamanlayıcı hiç çalışmazsa beklenen sinyal gelmez ve alarm verilir. Hata bildirimi tek başına yetmez: hiç çalışmayan iş hata da üretmez.

### Tatbikat

CI'daki `drill.sh` (ADR-0082) genişletildi:

- Geçici bir age anahtar çiftiyle döküm kasaya (yerelde RustFS) yazılır.
- Döküm geri okunur, çözülür ve boş bir veritabanına açılır.
- Parmak izi kaynakla aynı olmalı: her tablonun satır sayısı ve defter toplamı.
- Tatbikat boyunca API durdurulur. Arka plan işleri veri yazarsa yedek ile karşılaştırma arasında sayılar oynar.

### Runbook

`docs/runbook/yedekleme-ve-felaket-kurtarma.md`:

- hedefler: RPO ~1 dk, RTO 4 saat;
- gizli anahtar envanteri: hangisi kaybolursa veri geri getirilemez, çevrimdışı mühürlü kopya;
- kurulum: kovalar, kilit, sunucu, zamanlayıcılar, izleme;
- senaryolar: belirli bir ana dönme, VPS kaybı, depo kaybı, Redis AOF onarımı, fotoğraf kaybı;
- aylık elle tatbikat;
- KVKK/GDPR notları.

## Sonuçlar

- Sunucunun tamamen ele geçirilmesi durumunda bile son 30 günün günlük dökümleri okunamaz ve silinemez durumda kalır.
- Kasa gizli anahtarı ve `BACKUP_CIPHER_PASS` kaybolursa yedekler açılamaz. Çevrimdışı kopya ve secret manager zorunlu.
- Kilit kuralını Cloudflare hesap yöneticisi kaldırabilir. Hesap 2FA ile korunur, yönetici sayısı en az tutulur.
- TR verisinin yurt dışındaki R2'de tutulması (KVKK m. 9) avukata soruldu sayılmaz: yayından önce netleştirilecek.
- Redis'in AOF dosyası disk dolunca bozulabilir. 9h-2'deki ZAP taramasında yerelde yaşandı. Onarım `redis-check-aof --fix` ile yapılır (runbook 5.4).

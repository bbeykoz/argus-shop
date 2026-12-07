# ADR-0004: Yerel S3 uyumlu depolama — RustFS

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 0

## Bağlam

Faz planı yerel ortamda MinIO öngörüyordu. Ancak MinIO, topluluk sürümünün hazır imajlarını
yayınlamayı bıraktı: `minio/minio` Docker Hub deposu artık yok. Eski bir imajı sabitlemek
güvenlik yaması almayan bir bileşen kullanmak demek.

## Karar

Yerel geliştirmede **RustFS 1.0.7** (`rustfs/rustfs:1.0.7`, Apache 2.0).

- S3 API'si `:9000`, yönetim konsolu `:9001` (yalnızca `127.0.0.1`).
- Sağlık ucu kimlik doğrulamasız: `GET /health`. API'nin `/health/ready` kontrolü bu yolu
  `S3_HEALTH_PATH` değişkeninden okur.
- Bucket `s3-init` servisinde AWS CLI ile oluşturulur (`argus-media`).

Uygulama depolamaya yalnızca standart S3 API'si ve `S3_ENDPOINT` / `S3_ACCESS_KEY` /
`S3_SECRET_KEY` / `S3_BUCKET` değişkenleriyle bağlanır. RustFS'e özgü hiçbir API kullanılmaz.

## Sonuçlar

- Üretimde yönetilen S3 uyumlu bir servis kullanılacak (AWS S3, Cloudflare R2 veya Türkiye/AB
  veri yerleşimi gerekiyorsa yerel bir sağlayıcı). Seçim KVKK/GDPR veri yerleşimi kararına bağlı
  ve Faz 2'de (fotoğraf yükleme) netleşecek.
- RustFS görece yeni bir proje. Yerelde sorun çıkarsa SeaweedFS veya Garage aynı değişkenlerle
  yerine konabilir.

## Değerlendirilen seçenekler

- **Son MinIO imajını sabitlemek:** güvenlik güncellemesi almıyor.
- **SeaweedFS:** olgun ama S3 kimlik bilgileri için ayrı JSON yapılandırması gerekiyor.
- **LocalStack:** S3 dışında da çok şey taklit ediyor; tek ihtiyaç için ağır.

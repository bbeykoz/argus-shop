# ADR-0109: Deneme sunucusu ve GitHub'da derlenen imajlar

- **Durum:** Kabul edildi
- **Tarih:** 26.12.2026
- **Faz:** Arayüz giydirme sırasında

## Bağlam

Yerel yığın, imaj derlemesi ve tarayıcı testleri geliştirme bilgisayarını yoruyordu. Proje sahibi çalışmayı bir VPS'e ve deneme alan adına taşıdı. Sunucu 4 GB RAM ve 4 çekirdeklidir; aynı makinede başka bir canlı proje çalışır ve ona dokunulmaz.

## Karar

- **Derleme ve testler GitHub Actions'ta.** `images.yml` altı imajı derler ve `ghcr.io/bbeykoz/argus-shop:<servis>-<commit>` etiketiyle gönderir. Sunucu yalnızca hazır imaj çeker. Next.js derlemesi sunucunun belleğini doldurup komşu projeyi düşürebilirdi.
- **Komşudan ayrı kurulum.** `/opt/argus-shop`, `argus-shop` compose projesi, kendi ağı ve birimleri, yalnızca `127.0.0.1`'e açık 43xx portları, ayrı nginx dosyası ve ayrı sertifika. Her sürekli serviste bellek sınırı ve `oom_score_adj` vardır: bellek biterse önce Argus kapanır.
- **Altı alan adı.** `tr.`, `bg.`, `en.` (TR sitesinin İngilizce sayfalarına yönlendirir), `yonetim.`, ana adres ve `www.`. Görsel deposu, gerçek zamanlı kanal ve deneme posta kutusu ana adresin altındadır (`/argus-media/`, `/v1/realtime/socket`, `/posta/`). API dışarı açılmaz; mobil uygulama bu sunucuya bağlanamaz.
- **Site kapalı.** Site, panel ve posta kutusu nginx parolası ister ve arama motorlarına kapalıdır. Ödeme, SMS ve kimlik doğrulama deneme sağlayıcılarıyla çalışır.
- **Sırlar sunucuda üretilir** (`infra/vps/init-env.sh`), depoya ve imaja girmez.

## Sonuçlar

- Bu kurulum üretim değildir: Cloudflare Tunnel (ADR-0081), R2 ve kasa yedeği (ADR-0082, ADR-0083) yoktur. Üretim proje sonu bağlamasında ayrıca kurulur.
- Yük testi burada anlamlı değildir (ADR-0078).
- İmaj etiketi commit'e bağlıdır; geri dönmek için `deploy.sh` eski commit ile çalıştırılır.

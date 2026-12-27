# Deneme sunucusu

Karar: [ADR-0109](../adr/0109-deneme-sunucusu.md). Aynı makinede başka bir canlı proje çalışır. Onun klasörüne, konteynerlerine, nginx dosyalarına ve sertifikasına dokunma; `docker system prune`, `docker compose down` (klasör dışında) ve nginx'i yeniden kurma gibi makine geneli işlem yapma.

## İlk kurulum

1. DNS: `@`, `www`, `tr`, `bg`, `en` ve `yonetim` için A kaydı.
2. `git clone https://github.com/bbeykoz/argus-shop /opt/argus-shop`
3. `infra/vps/init-env.sh <alan adı>`: sırları `.env` dosyasına bir kez yazar.
4. `/etc/nginx/argus-shop.htpasswd`: giriş parolası (`openssl passwd -apr1`).
5. `infra/vps/nginx.conf` içindeki `__DOMAIN__` değişir ve dosya `/etc/nginx/sites-available/argus-shop` olur. Sertifika `certbot certonly --webroot -w /var/www/argus-shop-acme` ile alınır. `nginx -t` temizse `systemctl reload nginx`.

## Sürüm geçişi

`images.yml` o commit için yeşil olunca: `infra/vps/deploy.sh <dal>`. Eski sürüme dönmek için aynı komut commit kimliğiyle çalışır; veritabanı göçleri geri alınmaz.

## Bakış

- Durum: `/opt/argus-shop` içinde `TAG=$(git rev-parse HEAD) docker compose -f compose.yaml -f infra/vps/compose.yaml ps`
- Bellek: `docker stats --no-stream`
- Doğrulama kodları: `https://<alan adı>/posta/`

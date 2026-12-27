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

## Örnek veri

`/opt/argus-shop` içinde, site ayaktayken. Giriş adı ve şifre komutta verilir, depoya yazılmaz. Yeniden çalıştırmak eksikleri tamamlar. İlanların yanında tamamlanmış siparişler, yorumlar, sorular, favoriler ve mağaza takipleri de gelir. Bu siparişlerin ödeme kaydı yoktur; mutabakata girmezler.

```bash
export TAG=$(git rev-parse HEAD)
dc() { docker compose -f compose.yaml -f infra/vps/compose.yaml "$@"; }
dc run --rm --no-deps api-seed node dist/demo/demo-seed.js --login <ad> --password <şifre>
dc run --rm --no-deps api-seed node dist/cli.js search-reindex
```

Gerçek fotoğraflar için CC0 lisanslı dosyaları `<klasör>/<konu>/*.jpg` düzeninde sunucuya koyun; konu adları `apps/api/src/demo/demo-photos.ts` içindedir. İlk komut şöyle çalışır, ardından yine `search-reindex` gerekir:

```bash
dc run --rm --no-deps -v <klasör>:/photos:ro api-seed node dist/demo/demo-seed.js --login <ad> --password <şifre> --photos /photos
```

## Bakış

- Durum: `/opt/argus-shop` içinde `TAG=$(git rev-parse HEAD) docker compose -f compose.yaml -f infra/vps/compose.yaml ps`
- Bellek: `docker stats --no-stream`
- Doğrulama kodları: `https://<alan adı>/posta/`

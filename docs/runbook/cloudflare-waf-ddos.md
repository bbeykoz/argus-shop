# Cloudflare: kenar güvenliği, WAF ve DDoS

Bu belge Argus'u üretimde Cloudflare arkasına alma adımlarını anlatır. Kararların gerekçesi ADR-0081'dedir. Önbellek kuralları ayrı belgede: [cdn-ve-onbellek.md](cdn-ve-onbellek.md).

Hedef plan **Free**. Pro'ya geçince açılan ayarlar her bölümün sonunda "Pro'da" notuyla verilir.

## Mimari

```
ziyaretçi / mobil uygulama
        │ HTTPS
        ▼
Cloudflare kenarı (DNS proxy, WAF, hız kuralı, DDoS, bot)
        │ Cloudflare Tunnel (VPS'ten dışarıya açılan bağlantı)
        ▼
VPS: cloudflared ──► web :3000 / admin :3000 / api :4000   (compose ağı)
```

- VPS'te dışarıya açık tek port SSH'tır. 80 ve 443 kapalıdır. Compose portları yalnızca `127.0.0.1`'e bağlıdır.
- Cloudflare'i atlayıp kökene doğrudan istek göndermek mümkün değildir. Bu yüzden Cloudflare'in yazdığı `CF-Connecting-IP` başlığına güvenilir.
- Depolama Cloudflare R2'de, ilan fotoğrafları R2 özel alan adından (CDN) sunulur.

## 1. Alan adları ve DNS

1. TR ve BG alan adlarını Cloudflare'e ekleyin; ad sunucularını kayıt firmasında değiştirin.
2. DNS kayıtlarını elle eklemeyin: tünel yönlendirmesi (adım 2) kayıtları kendisi oluşturur ve proxy'li (turuncu bulut) yapar.
3. Ana makine adları:

| Ana makine adı                     | Hedef (tünel içinden) | Not                                         |
| ---------------------------------- | --------------------- | ------------------------------------------- |
| `argus.com.tr`, `www.argus.com.tr` | `http://web:3000`     | TR market                                   |
| `argus.bg`, `www.argus.bg`         | `http://web:3000`     | BG market                                   |
| `api.argus.com.tr`                 | `http://api:4000`     | Mobil uygulama ve Socket.IO                 |
| `panel.argus.com.tr`               | `http://admin:3000`   | Personel paneli                             |
| `media.argus.com.tr`               | R2 kovası             | Tünel değil: R2 → Settings → Custom Domains |

Alan adları örnektir; gerçek adlar yayına alma (9j) sırasında kesinleşir. `APP_BASE_URL_*`, `REALTIME_PUBLIC_URL`, `MEDIA_PUBLIC_URL` ve `CORS_ORIGINS` bu adlara göre ayarlanır.

## 2. Tünel

1. Zero Trust → Networks → Tunnels → **Create a tunnel** → Cloudflared. Ad: `argus-prod`.
2. Belirteci (token) secret manager'a `CLOUDFLARE_TUNNEL_TOKEN` olarak kaydedin. Belirteç tünelin anahtarıdır: depoya, sohbete veya loga yazılmaz.
3. **Public Hostnames** sekmesinde yukarıdaki tablodaki her ana makine adı için bir satır ekleyin.
4. VPS'te başlatın:

   ```bash
   docker compose -f compose.yaml -f infra/cloudflare/compose.yaml up -d
   ```

   Ek dosya `cloudflared` servisini ekler ve web, panel ve API'de `CLIENT_IP_HEADER=cf-connecting-ip` ayarlar.

5. Tünel panelde **Healthy** görünmelidir. Birden fazla VPS varsa her birinde aynı belirteçle `cloudflared` çalıştırılır; Cloudflare bağlantıları dağıtır.
6. VPS güvenlik duvarı (örnek: `ufw`):

   ```bash
   ufw default deny incoming
   ufw allow OpenSSH        # mümkünse yalnızca yönetici IP'lerinden
   ufw enable
   ```

## 3. SSL/TLS

| Ayar                     | Değer         | Neden                                                         |
| ------------------------ | ------------- | ------------------------------------------------------------- |
| SSL/TLS encryption mode  | Full (strict) | Tünel zaten şifreli; ileride doğrudan köken eklenirse güvenli |
| Always Use HTTPS         | Açık          | HTTP isteği HTTPS'e yönlenir                                  |
| Minimum TLS Version      | 1.2           |                                                               |
| TLS 1.3                  | Açık          |                                                               |
| HSTS (Edge Certificates) | **Kapalı**    | HSTS başlığını uygulama yazar (ADR-0080); iki kaynak çakışır  |
| Automatic HTTPS Rewrites | Açık          |                                                               |

**HSTS preload:** yayında yok. Üç ay sorunsuz HTTPS'ten sonra değerlendirilir. Preload listesinden çıkmak aylar sürer ve tüm alt alan adlarını kalıcı olarak HTTPS'e bağlar.

## 4. Gerçek istemci IP'si

- Cloudflare her isteğe `CF-Connecting-IP` yazar: tek bir IP, ziyaretçinin uyduramayacağı değer.
- Web ve panel bu değeri API'ye `X-Forwarded-For` ile iletir (BFF, ADR-0009). API, Cloudflare'den doğrudan gelen isteklerde (mobil) aynı başlığı okur.
- Rate limit, giriş kilidi, sipariş denetim izi ve dolandırıcılık skoru bu IP'yi kullanır.
- `CLIENT_IP_HEADER` yalnızca köken dışarıya kapalıyken ayarlanır. Köken açıkken başlık uydurulabilir.
- API, üretimde ne `TRUST_PROXY` ne de `CLIENT_IP_HEADER` ayarlıysa açılışta uyarı loglar. Bu durumda tüm istekler aynı IP'den geliyor sayılır.

**Doğrulama (yayından önce):**

1. Bir cihazdan mobil veriyle 11 kez yanlış şifreyle giriş deneyin: 11. denemede `429` gelmeli (giriş sınırı dakikada 10).
2. Aynı anda başka bir ağdan giriş yapın: başarılı olmalı. Başarısızsa IP zinciri yanlıştır ve herkes tek IP sayılıyordur.
3. Cloudflare → Security → Events içinde denemelerin IP'si cihazın IP'siyle aynı olmalı.

**5651 notu:** Cloudflare kaynak portunu kökene iletmez. Taşıyıcı NAT (CGNAT) arkasındaki kullanıcıyı ayırmak için port gerekebilir. Cloudflare logları (Logpush) Enterprise planda. Gerekliliği avukatla netleştirin.

## 5. WAF

### Yönetilen kurallar

- **Cloudflare Free Managed Ruleset**: Free planda varsayılan açık; yüksek etkili açıklara (ör. Log4Shell) karşı. Kapatmayın.
- Pro'da: Cloudflare Managed Ruleset ve OWASP Core Ruleset açılır. OWASP önce **Log** modunda bir hafta çalıştırılır. Yanlış pozitif yoksa **Block** yapılır. Hassasiyet: Medium.

### Özel kurallar (Security → WAF → Custom rules)

Free planda 5 özel kural hakkı var. Sıra önemlidir; ilk eşleşen uygulanır.

| #   | Ad                   | İfade                                                                                                                                                                        | Eylem |
| --- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1   | Tarayıcı gürültüsü   | `(http.request.uri.path contains "/wp-") or (http.request.uri.path contains ".php") or (http.request.uri.path contains "/.env") or (http.request.uri.path contains "/.git")` | Block |
| 2   | Beklenmeyen yöntem   | `not http.request.method in {"GET" "HEAD" "POST" "PUT" "PATCH" "DELETE" "OPTIONS"}`                                                                                          | Block |
| 3   | Panel yalnızca TR/BG | `http.host eq "panel.argus.com.tr" and not ip.src.country in {"TR" "BG"}`                                                                                                    | Block |
| 4   | (boş, acil durum)    | Saldırı anında kullanılır; aşağıya bakın                                                                                                                                     | —     |
| 5   | (boş)                |                                                                                                                                                                              | —     |

Kural 3: yurt dışındaki personel için kural kapatılmaz; kişinin IP'si ifadeye `or ip.src eq …` ile eklenir.

## 6. Hız kuralı (Security → WAF → Rate limiting rules)

Free planda **1 kural**. Sayım yalnızca IP'ye göre, süre 10 saniye; ifade yalnızca yol alanını kullanabilir. Asıl sınır uygulamadadır (giriş 10/dk, genel 120/dk, Redis). Bu kural, sel trafiğini kökene ulaşmadan keser.

- **Ad:** Kimlik sayfaları
- **İfade:**

  ```
  (http.request.uri.path in {"/tr/giris" "/bg/vhod" "/en/login" "/tr/kayit" "/bg/registratsiya" "/en/register" "/tr/sifremi-unuttum" "/bg/zabravena-parola" "/en/forgot-password" "/tr/sifre-sifirla" "/bg/nova-parola" "/en/reset-password"})
  or starts_with(http.request.uri.path, "/v1/auth/")
  or starts_with(http.request.uri.path, "/v1/me/phone")
  ```

- **Eşik:** 10 saniyede 20 istek, IP başına.
- **Eylem:** Block, 10 saniye.

Eşik sayfa görüntülemesini de sayar (Free planda yöntem süzülemez). Normal kullanıcı 10 saniyede 20 isteğe yaklaşmaz.

Pro'da: 2 kural ve 1 dakikalık pencere. İkinci kural `/v1/` altındaki tüm API için 1 dakikada 600 istek olur.

Yollar `packages/config/src/paths.config.ts` tablosundan gelir. Yeni bir kimlik sayfası eklenirse veya yol çevirisi değişirse ifade güncellenir.

## 7. Bot ve DDoS

- **DDoS:** L3/L4 ve HTTP DDoS koruması tüm planlarda otomatik ve sınırsız. HTTP DDoS kural setinin hassasiyeti varsayılan kalır.
- **Bot Fight Mode:** **Kapalı**. Free planda bu mod yol bazında atlanamaz. Ödeme ve kargo webhook'larını (`/v1/payments/webhooks/*`, `/v1/shipping/webhooks/*`) ve mobil uygulamanın API isteklerini engelleyebilir. Bot saldırısı görülürse kayıt ve giriş formlarına Turnstile eklenir (9h kararı: sonraya bırakıldı).
- **Security Level:** Medium.
- **Browser Integrity Check:** Açık. Webhook'lar etkilenirse API ana makine adı için Configuration Rule ile kapatılır.
- **WebSockets** (Network): Açık. Socket.IO için gerekli.

### Saldırı anında

1. Security → Events'te saldırının yolu, ülkesi ve ASN'si belirlenir.
2. Hedefli saldırı: boş özel kurala (#4) ifade yazılır, örneğin `ip.src.asnum eq 12345` veya `http.request.uri.path eq "/tr/arama"`, eylem **Managed Challenge**.
3. Yaygın L7 saldırısı: **Under Attack** modu yalnızca web ana makine adlarında açılır. Configuration Rules → `http.host in {"argus.com.tr" "argus.bg" "www.argus.com.tr" "www.argus.bg"}` → Security Level: I'm Under Attack.
4. API ve panel ana makine adlarında Under Attack açılmaz. Tarayıcı sınaması mobil uygulamayı ve webhook'ları kırar.
5. Saldırı bitince kural ve mod geri alınır. Olay tarih, etki ve alınan önlemle kayda geçirilir.

## 8. Önbellek (Free plan)

- [cdn-ve-onbellek.md](cdn-ve-onbellek.md) kuralları geçerlidir.
- Free plan `Vary` başlığına göre ayrı önbellek tutmaz ve özel önbellek anahtarı sunmaz. Bu yüzden API ana makine adında **Cache Rule → Bypass cache** ayarlanır. Tarayıcı ve uygulama önbelleği yine çalışır.
- Web'de `/_next/static/*` ve medya alan adı Cloudflare'de önbelleğe alınır (Next ve R2 `immutable` başlığı yazar).

## 9. Yayın öncesi kontrol listesi

- [ ] Tünel Healthy; VPS'te 80/443 kapalı (`nmap -Pn <vps-ip>` yalnızca 22'yi gösterir).
- [ ] `curl -sI https://argus.com.tr/tr` → CSP, HSTS, COOP başlıkları var.
- [ ] Gerçek IP doğrulaması (bölüm 4) yapıldı.
- [ ] WAF özel kuralları 1–3 ve hız kuralı açık; Security → Events'te eşleşmeler görünüyor.
- [ ] Ödeme ve kargo firmalarının test webhook'ları `200` aldı (WAF veya bot ayarı engellemiyor).
- [ ] Mobil uygulama giriş, mesaj (Socket.IO) ve ödeme akışları Cloudflare üzerinden çalışıyor.
- [ ] ZAP girişli aktif tarama (9h-2 teknik borcu) yayın öncesi ortamda yapıldı.

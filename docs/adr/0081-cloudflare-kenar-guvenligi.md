# ADR-0081: Cloudflare kenar güvenliği ve gerçek istemci IP'si

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9h-3

## Bağlam

Üretim güçlü bir VPS'te çalışacak; depolama Cloudflare R2'de (9g-2 kararı). 9h planında WAF ve DDoS koruması Cloudflare'a verildi.

Uygulamada hız sınırı, giriş kilidi, sipariş denetim izi ve dolandırıcılık skoru istemci IP'sine dayanır. Vekil arkasında IP yanlış okunursa iki sorun çıkar:

- Herkes aynı IP sayılır; bir kullanıcının hatası herkesi kilitler.
- Saldırgan IP'sini uydurup sınırı atlar.

Proje sahibinin kararları (20.12.2026):

- Cloudflare planı: **Free**.
- Panelin önüne Cloudflare Access konmaz: panelde şifre, 2FA ve hız sınırı yeterli.
- Turnstile (bot sınaması) şimdi eklenmez; bot saldırısı görülürse eklenir.

## Karar

### Köken dışarıya kapalı: Cloudflare Tunnel

- VPS'te `cloudflared` çalışır ve Cloudflare'e dışarıya doğru bağlanır. 80 ve 443 kapalıdır, compose portları yalnızca `127.0.0.1`'e bağlıdır.
- `infra/cloudflare/compose.yaml` ek dosyası `cloudflared` servisini (imaj özetle sabit) ve IP ayarlarını ekler. Ana makine adları Cloudflare panelinde tünele yönlendirilir. Belirteç secret manager'da.
- Alternatif: kökeni açık tutup yalnızca Cloudflare IP aralıklarına izin vermek ve Authenticated Origin Pulls. Reddedildi: IP listesi bakım ister, yanlış bir güvenlik duvarı kuralı kökeni açığa çıkarır.

### İstemci IP'si: `CLIENT_IP_HEADER`

- Yeni ayar API, web ve panelde: `CLIENT_IP_HEADER=cf-connecting-ip`.
- Cloudflare bu başlığa tek bir IP yazar ve ziyaretçinin gönderdiği değeri ezer. Cloudflare'in kendi önerisi de bu başlığı okumaktır. `X-Forwarded-For` ise her vekilde uzar ve istemcinin uydurduğu değerleri taşır.
- Web ve panel (`clientIp`, `@argus/bff`): başlık ayarlıysa ve geçerli tek bir IP ise onu kullanır, değilse eski `X-Forwarded-For` kuralına döner. Bulduğu IP'yi API'ye `X-Forwarded-For` ile iletir (ADR-0009).
- API (`edgeClientIp` ara katmanı): Cloudflare'den doğrudan gelen isteklerde (mobil uygulama) başlığı `req.ip` ve `req.ips` olarak yazar. Web BFF'den gelen iç isteklerde başlık yoktur; `TRUST_PROXY` kuralı geçerli kalır.
- Başlık yalnızca köken dışarıya kapalıyken güvenilirdir. Açık kökende ayarlanmaz.
- API üretimde ne `TRUST_PROXY` ne de `CLIENT_IP_HEADER` ayarlıysa açılışta uyarı loglar.

### Kenar kuralları (Free plan)

Ayrıntı ve hazır ifadeler: `docs/runbook/cloudflare-waf-ddos.md`.

- Cloudflare Free Managed Ruleset açık. Pro'ya geçince OWASP Core Ruleset önce Log, sonra Block.
- 5 özel kuraldan 3'ü kullanılır: tarayıcı gürültüsü (`.php`, `/.env`, `/.git`, `/wp-`), beklenmeyen HTTP yöntemi, panel yalnızca TR/BG'den. 2 kural acil durum için boş.
- Tek hız kuralı kimlik sayfalarını ve `/v1/auth/*`, `/v1/me/phone*` uçlarını korur: 10 saniyede 20 istek, IP başına. Asıl sınır uygulamada (Redis); bu kural sel trafiğini kökene ulaşmadan keser.
- Bot Fight Mode kapalı: Free planda yol bazında atlanamaz; ödeme ve kargo webhook'larını ve mobil API'yi engelleyebilir.
- Under Attack modu yalnızca web ana makine adlarında, Configuration Rule ile açılır. API ve panelde açılmaz.
- Free plan `Vary`'ye göre ayrı önbellek tutmadığı için API Cloudflare'de önbelleğe alınmaz (ADR-0077'nin "anahtar yapılamıyorsa" seçeneği).
- HSTS başlığını uygulama yazar; Cloudflare'in HSTS ayarı kapalı. Preload yayında yok, üç ay sorunsuz HTTPS'ten sonra değerlendirilir.

## Sonuçlar

- Kökene Cloudflare'i atlayarak ulaşılamaz. DDoS ve WAF kökene yük bindirmeden kenarda çalışır.
- Rate limit ve denetim izi ziyaretçinin gerçek IP'sini görür. Yayından önce iki ağdan giriş denemesiyle doğrulanır (runbook bölüm 4).
- Cloudflare kaynak portunu iletmez. 5651 için port gerekip gerekmediği avukatla netleştirilecek.
- Free planın sınırları (tek hız kuralı, OWASP kural seti yok) bilinçli kabul edildi. Trafik veya saldırı artınca Pro'ya geçiş tek ayar değişikliği; runbook'ta Pro notları hazır.

# ADR-0080: Güvenlik başlıkları (nonce'lu CSP) ve OWASP ZAP taraması

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9h-2

## Bağlam

Web ve yönetim panelinde şu başlıklar vardı: `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` ve `Permissions-Policy`. İçerik güvenlik politikası (CSP) ve HSTS yoktu. Bu yüzden bir XSS açığı tarayıcıda hiçbir engele takılmadan betik çalıştırabilirdi.

Plan kararları (9h):

- Sızma testi: CI'da her PR'da ZAP pasif tarama. 9h-2 sonunda bir kez yerelde girişli aktif tarama.
- WAF ve DDoS koruması Cloudflare'da (9h-3).

## Karar

### CSP: istek başına nonce

CSP'yi `@argus/bff` içindeki `contentSecurityPolicy()` üretir. Web ve panel aynı işlevi kullanır; kaynak listeleri ortam değişkenlerinden gelir.

| Yönerge           | Değer                                                                                       | Neden                                                               |
| ----------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `script-src`      | `'self' 'nonce-…' 'strict-dynamic'` (+ eski tarayıcılar için `https:` ve `'unsafe-inline'`) | Yalnızca nonce'lu betik ve onun yüklediği betikler çalışır          |
| `style-src`       | `'self' 'unsafe-inline'`                                                                    | Next.js ve bileşenler satır içi stil üretir; CSS betik çalıştıramaz |
| `img-src`         | `'self' data: blob:` + medya CDN'i + depolama adresi (+ reklam ağı)                         | İlan fotoğrafları CDN'de, imzalı görseller depolamada               |
| `connect-src`     | `'self'` + gerçek zamanlı kanal (`http`/`ws`) + harita stili kökeni (+ reklam ağı)          | Socket.IO ve MapLibre karoları                                      |
| `frame-src`       | `'none'` (AdSense açıksa reklam çerçeveleri)                                                | Sayfa başka siteyi gömmez                                           |
| `frame-ancestors` | `'none'`                                                                                    | Tıklama tuzağı (clickjacking)                                       |
| `form-action`     | `'self'` + `PAYMENT_ORIGINS`                                                                | 3D Secure için ödeme kuruluşu sayfasına form gönderimi              |
| diğer             | `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `worker-src 'self' blob:`     |                                                                     |

Nonce her sayfa isteğinde yeniden üretilir (16 rastgele bayt). Ara katman (`proxy.ts`) nonce'u ve politikayı istek başlığına yazar. Next.js nonce'u buradan okur ve kendi betiklerine ekler. Aynı politika yanıta da yazılır. Statik dosyalar ara katmandan geçmez; onlara CSP gerekmez.

`'strict-dynamic'` yüzünden sayfalar her istekte yeniden üretilir; tam statik HTML önbelleği kullanılamaz. İlan ve arama sayfaları zaten dinamikti (ADR-0077), bu yüzden bir kayıp yok.

Geliştirme modunda Next.js `eval` kullanır. Bu yüzden `'unsafe-eval'` yalnızca `NODE_ENV=development` iken eklenir.

Zod 4, ilk doğrulamada `Function('')` ile JIT desteğini yoklar. Yoklama hatayı yakalar ama her sayfada bir CSP ihlal raporu üretir. Bu yüzden istemcide `instrumentation-client.ts` içinde `z.config({ jitless: true })` çalışır.

Yayına geçişte politika önce `CSP_REPORT_ONLY=true` ile açılabilir: ihlal engellenmez, `CSP_REPORT_URI` adresine raporlanır.

### Diğer başlıklar

- **HSTS:** `max-age=63072000; includeSubDomains`, yalnızca çerezler `Secure` iken (HTTPS). `preload` kararı 9h-3'te (Cloudflare) verilir.
- **COOP:** `same-origin` (web ve panel).
- **CORP:** web `same-site`, panel `same-origin`.
- **COEP:** kullanılmıyor. `require-corp`, CORP başlığı göndermeyen harita karolarını ve reklam görsellerini engeller.

### OWASP ZAP

- `infra/zap/zap.sh baseline|full [çıktı]` çalışan compose yığınını tarar: web TR ve BG, panel girişi, API.
- ZAP imajı sürüm ve özetle (digest) sabitlenir.
- `infra/zap/check.mjs` sonuçları değerlendirir:
  - Orta ve yüksek riskli bulgu, `infra/zap/accepted.tsv` içinde gerekçesiyle yoksa çıkış kodu 1.
  - Gerekçesiz satır kabul edilmez.
  - Düşük ve bilgi düzeyindeki bulgular yalnızca listelenir.
- CI: compose duman testi işinde, Trivy'den önce pasif tarama. HTML ve JSON raporları her koşuda yapıt (artifact) olarak yüklenir.
- Aktif tarama (`full`) yalnızca yerelde çalışır.
  - Süre hedef başına sınırlı (`ZAP_SCAN_MINUTES`, varsayılan 20). ZAP her isteği kendi veritabanına yazar; sınırsız tarama web'in geniş adres uzayında (3 dil, kategori, filtre) 40 dakikada Docker diskini doldurdu.
  - ZAP'ın oturum veritabanı Docker diski yerine çıktı klasöründe tutulur, tarama sonunda silinir.
  - `ZAP_ONLY` hedefleri seçer. `ZAP_COOKIE_WEB` ve `ZAP_COOKIE_ADMIN` sabit `Cookie` başlığı ekler; bu yöntem oturum yenilemesiyle uyumsuz çıktı (aşağıda).

### Pasif tarama sonucu (20.12.2026)

Yüksek riskli bulgu yok. Orta riskli bulgular:

| Kural                             | Hedef      | Karar                                                                                                                                     |
| --------------------------------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| 10202 CSRF jetonu yok             | web, panel | Kabul. Formlar Next.js sunucu eylemi: yalnızca POST, `Origin` başlığı `Host` ile karşılaştırılır. Oturum çerezleri `httpOnly` ve SameSite |
| 10055 `style-src 'unsafe-inline'` | web, panel | Kabul. Yukarıdaki CSP gerekçesi                                                                                                           |
| 10038 CSP başlığı yok             | panel      | Panele `robots.txt` eklendi (tümü kapalı). Nokta içeren bilinmeyen yolların 404 sayfası kabul: kullanıcı girdisi yansıtmaz                |

Düşük riskli bulgular düzeltilmedi:

- `NEXT_LOCALE` çerezi `httpOnly` değil. Dil tercihidir, gizli değildir; next-intl bu çerezi istemcide de okur.
- COEP yok (yukarıda).
- ZAP web için CORP `same-site` değerini zayıf sayar. Web ve CDN aynı sitede olduğu için bilinçli.
- Yönlendirme yanıtlarının gövdesi büyük. Gövde yalnızca hedef adresi içerir.

### Aktif tarama sonucu (20.12.2026)

Girişsiz, hedef başına 5 dakika sınırlı: web TR (4.157 adres), panel (36 adres), API. Web BG aynı kod olduğu için taranmadı.

- Yüksek bulgu yok. SQL ve NoSQL enjeksiyonu, XSS, yol geçişi, komut enjeksiyonu, SSTI ve XXE kuralları geçti.
- Tek yeni orta bulgu 20012 (CSRF jetonu kontrolü): panel giriş formu. 10202 ile aynı gerekçeyle kabul edildi.
- API'de 10106 (site yalnızca HTTP): yerel yığın. Üretimde HTTPS Cloudflare'da (9h-3).

Girişli tarama yapılamadı. Sabit `Cookie` başlığıyla verilen oturum ilk istekte geçersiz sayıldı. Site çerezleri silip aynı adrese yönlendirdi, ZAP da döngüye girdi. Girişli tarama ZAP'ın kimlik doğrulama bağlamıyla (giriş betiği ve oturum yenileme) yayından önce yapılmalı.

## Sonuçlar

- Bir XSS açığı bulunsa bile saldırganın betiği nonce'u bilmediği için çalışmaz.
- Yeni bir dış kaynak (CDN, analitik, ödeme sayfası) eklemek ortam değişkeni veya `csp.ts` değişikliği ister. E2E testi (`e2e/security-headers.spec.ts`) bir CSP ihlalinde kırılır.
- Her PR'da ZAP pasif tarama yaklaşık 4 dakika ekler. Site büyüyünce süre 24 dakikaya çıktı (27.12.2026); CI'daki pasif tarama o günden beri hedefleri aynı anda gezer.
- Yeni bir orta riskli ZAP bulgusu ya düzeltilir ya da `accepted.tsv` dosyasına gerekçesiyle yazılır.

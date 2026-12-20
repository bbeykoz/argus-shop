# ADR-0079: Bağımlılık, gizli anahtar, kod ve imaj taraması

- **Durum:** Kabul edildi
- **Tarih:** 20.12.2026
- **Faz:** 9h-1

## Bağlam

Faz 9 kabul ölçütü: kritik güvenlik bulgusu yok (FAZLAR.md).

9h başında CI'da bağımlılık, gizli anahtar, statik kod veya imaj taraması yoktu. `pnpm audit` 15 bulgu verdi: 2 yüksek, 12 orta, 1 düşük.

Bulguların çoğu geliştirme araçlarındaydı: jest, prisma CLI ve test için socket.io istemcisi.

GitHub deposu herkese açık. CodeQL ve Dependabot bu yüzden ücretsiz.

## Karar

### Bağımlılıklar: yama ve kabul edilen istisnalar

`pnpm-workspace.yaml` içindeki `overrides` geçişli bağımlılıkları yamalı sürüme çıkarır. Üst paket yamayı aldığında ilgili satır silinir.

| Paket            | Kaynak                                  | Bulgu                           | Çözüm                                            |
| ---------------- | --------------------------------------- | ------------------------------- | ------------------------------------------------ |
| `effect` 3.20    | prisma CLI → `@prisma/config`           | yüksek: ReDoS                   | `^3.22.6`                                        |
| `ws` 8.21        | `socket.io-client` → `engine.io-client` | yüksek: pong ile bellek tüketme | `^8.23.4`                                        |
| `minimatch` 9–11 | jest, `@nestjs/cli`                     | orta ve düşük                   | `^11.0.10` (9.x ve 10.x için yama yok, API aynı) |
| `glob` 10 ve 13  | jest kapsam ve raporlayıcı              | orta                            | `^14.0.6` (mobil testler ve kapsam aynı)         |

Kabul edilen bulgular `auditConfig.ignoreGhsas` içinde, gerekçeleriyle:

- **`glob` 7 (GHSA-c6wh-w8c3-cv3g).** Yalnızca jest-expo kapsam aracında var. Bu araç geri çağırmalı API kullanır; 14.x'e çıkarılamaz. Üretim kodunda yok ve araca güvenilmeyen desen verilmez.
- **`css-what` 6 (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff).** Zincir: `react-native-svg` → `css-select` 5. Bu kütüphane yalnızca satır içi CSS'i (`SvgXml`, `SvgCss`) ayrıştırır. Uygulama güvenilmeyen SVG veya CSS işlemez. Yamalı 8.x yalnızca ESM olduğu için Metro paketlemesini kırar.

### CI

- **`security.yml`:** her PR'da, `main`'e her itmede ve haftalık zamanlamayla (pazartesi) çalışır.
  - `pnpm audit --audit-level=moderate`: kilit dosyasındaki tüm bağımlılıklar. Orta ve üstü bulgu CI'ı kırar.
  - gitleaks v8.30.1: git geçmişinin tamamı; bulgu değeri günlüğe yazılmaz (`--redact`).
    - Kurallar `.gitleaks.toml` içinde: varsayılan kurallar ve izin listesi.
    - İzin listesi: testlerdeki sahte değerler, herkese açık `argus-local-dev-only-*` geliştirme anahtarları, CI duman testi hesabı.
    - İlk tarama 56 eşleşme buldu; hepsi bu sahte değerlerdi. Gerçek sızıntı yok.
- **`codeql.yml`:** JavaScript/TypeScript ve iş akışı dosyaları, `security-extended` sorgu seti. Bulgular GitHub'ın Code scanning sekmesine düşer. Üretilmiş kod ve derleme çıktısı analiz dışındadır.
- **Trivy (compose duman testi işi).** `argus-api`, `argus-web` ve `argus-admin` imajlarını tarar. Düzeltmesi yayımlanmış kritik ve yüksek bulgu CI'ı kırar. İstisnalar `.trivyignore` dosyasında, gerekçeyle; şu an boş.
- **Üçüncü parti Action'lar commit hash'iyle sabitlenir** (CodeQL bulgusu: `pnpm/action-setup`). GitHub'ın kendi Action'ları etiketle kalır. Dependabot hash'i yorumdaki sürümle birlikte günceller.
- **Araç imajları sürüm ve özetle (digest) sabitlenir.** 2026'da Trivy'nin GitHub Action etiketleri ele geçirildi. Bu yüzden Action yerine özetle sabitlenmiş resmî imaj çalıştırılır. Etiket değiştirilse de aynı imaj çekilir.

### Dependabot

`.github/dependabot.yml` haftalık PR açar:

- npm, GitHub Actions ve Docker temel imajları için.
- Küçük ve yama sürümleri tek PR'da gruplanır.
- Ana sürümler yok sayılır (Expo SDK, Next.js, NestJS). Bunlar elle ve ADR'yle yükseltilir.
- Güvenlik güncellemeleri bu kısıttan bağımsızdır.

### Yan düzeltme: turbo sırası

Web ve panelde `typecheck` (`next typegen`) ile `build` (`next build`) aynı `.next` klasörünü yazar. İkisi paralel çalışınca tip denetimi ara sıra eksik dosya hatası veriyordu. Bu uygulamalarda `typecheck` artık `build`'den sonra çalışır (`turbo.json`).

## Sonuçlar

- Yeni bir yüksek bulgu, kod değişmese de haftalık taramada görünür.
- İstisnalar görünür ve gerekçelidir. Üst paket güncellenince silinir; Dependabot PR'ı bunu tetikler.
- CI süresi değişmez; yeni işler paralel çalışır. Trivy compose işine ~1–2 dk ekler.

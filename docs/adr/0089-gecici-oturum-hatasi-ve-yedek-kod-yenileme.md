# ADR-0089: Geçici oturum hatası ve yedek kod yenileme

- **Durum:** Kabul edildi
- **Tarih:** 23.12.2026
- **Faz:** Teknik borç T3-2

## Bağlam

- Web ve yönetim panelinde `currentUser` her hatada `null` dönüyordu. `/v1/me` 429 veya 503 döndüğünde, oturum geçerli olduğu hâlde kullanıcı giriş sayfasına gönderiliyordu.
- 2FA yedek kodları yalnızca 2FA açılırken üretiliyordu. Kodları biten veya kaybeden kullanıcı, yeni kod için 2FA'yı kapatıp yeniden açmak zorundaydı.

## Karar

### Oturum durumu

- `/v1/me` yanıtı üç duruma ayrılır (`@argus/types` `sessionState`):
  - kullanıcı;
  - oturum yok: 401 (yenileme de başarısız) veya 403;
  - geçici hata: diğer her durum (429, 503, ağ hatası).
- İki okuma yolu var:
  - `currentUser()`: geçici hatada `null` döner. Başlık, bantlar, herkese açık sayfalar ve isteğe bağlı kişiselleştirme bunu kullanır. API'nin geçici hatası sayfayı düşürmez.
  - `signedInUser()`: geçici hatada `SessionUnavailableError` fırlatır. Giriş gerektiren sayfa kapıları bunu kullanır: web `requireUser`, panel `requireSignedIn`. Kullanıcı giriş sayfasına gönderilmez.
- Web ve panelde `[locale]/error.tsx` hata sayfası: "Bir sorun oluştu", geçici hata metni ve "Yeniden dene" düğmesi (`reset`).

### Yedek kod yenileme

- `GET /v1/me/2fa/totp/recovery-codes`: kullanılmamış kod sayısını döner.
- `POST /v1/me/2fa/totp/recovery-codes`: parola ve ikinci faktör ister (TOTP veya bir yedek kod). Eski kodların hepsi silinir, yeni 10 kod bir kez döner; veritabanında yalnızca özetleri kalır. Denetim kaydı `auth.recovery_codes_regenerated`.
- Uç, kimlik uçlarının hız sınırı altında (`AuthThrottle`).
- Web güvenlik sayfası kalan kod sayısını gösterir. 2 veya daha az kod kalınca uyarır. Yenileme formu da bu sayfada.

## Sonuçlar

- API'nin kısa süreli yoğunluğu veya kesintisi kullanıcıyı oturumdan atmış gibi göstermez.
- Kullanıcı 2FA'yı kapatmadan yeni yedek kod alabilir.
- Mobil uygulamada 2FA yönetimi yok; yenileme webden yapılır.

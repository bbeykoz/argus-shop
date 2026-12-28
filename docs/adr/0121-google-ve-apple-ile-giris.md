# ADR-0121: Google ve Apple ile giriş

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Rakip 3a

## Bağlam

Üye olmanın en uzun adımı form ve e-posta doğrulamasıdır. Rakiplerde Google ve Apple düğmesi vardır. Gerçek hesaplar henüz açılmadı; akış, hesaplar gelince yalnızca bağlanacak biçimde kurulmalı. En büyük risk, aynı e-postayla açılmış bir hesabın başkasına geçmesidir.

## Karar

- **Sağlayıcı bir adaptördür** (`SocialProvider`). Geliştirmede kendi onay sayfamız açılır (`SOCIAL_PROVIDER=dev`); üretimde bu değer kabul edilmez.
- **Akış API'dedir.** Durum anahtarı, `nonce` ve PKCE sunucuda üretilir, Redis'te şifreli ve 10 dakika durur, bir kez kullanılır. Web, akışı başlatan tarayıcıyı ayrıca çerezle denetler: başkasının bağlantısını açan kişi o hesaba girmez.
- **Aynı e-postalı hesap kendiliğinden bağlanmaz.** Bir kez şifre sorulur, sonra bağlanır ve e-postayla haber verilir. Hesabı e-posta adresi değil, sağlayıcının değişmeyen kimliği eşler; kimliğin yalnızca özeti saklanır.
- **Yeni üyelikte** koşullar ve isteğe bağlı kampanya izni yine sorulur. Sağlayıcının doğruladığı e-posta doğrulanmış sayılır.
- **İki adımlı doğrulama ve yaptırımlar** şifreli girişle aynıdır. Satış için telefon doğrulaması değişmez.
- **Son giriş yolu kaldırılamaz.** Şifresi olmayan üye önce şifre belirler, sonra bağlantıyı kaldırır.
- Düğmeler market ayarındadır (`socialLogin.providers`).

## Sonuçlar

- Gerçek bağlamada CSP `form-action`, Apple'ın `form_post` dönüşü ve hesap silinince Apple anahtarının iptali yapılacak (bağlama listesinde).
- Mobil uygulamada düğmeler yoktur. Uygulamaya eklendiğinde Apple düğmesi mağaza kuralı gereği zorunludur.

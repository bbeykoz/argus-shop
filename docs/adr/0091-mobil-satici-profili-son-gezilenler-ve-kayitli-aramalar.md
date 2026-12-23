# ADR-0091: Mobil satıcı profili, son gezilenler ve kayıtlı aramalar

- **Durum:** Kabul edildi
- **Tarih:** 24.12.2026
- **Faz:** Teknik borç T5-1

## Bağlam

- Mobilde satıcı kartı bağlantısızdı. Satıcı profili ve mağaza sayfası yalnızca sitedeydi.
- Son gezilen ilanlar ve kayıtlı aramalar da mobilde yoktu (9c-1 borcu).
- Herkese açık profil mağaza bilgisini taşımıyordu. Mağaza yalnızca arama kartında vardı, bu yüzden ilan sayfasından mağazaya gidilemiyordu.

## Karar

### Profil ve mağaza

- `GET /v1/users/:id`, etkin abonelikli mağazayı döner: `store: { slug, name } | null`.
  - Kural arama kartıyla aynıdır (ADR-0057): iptal edilmemiş, bitişi gelecekte olan abonelik.
  - İlan ayrıntısındaki satıcı da bu profildir. Web ve mobil satıcı kartı mağazaya bağlanır.
- Mobil `user/[id]` ve `store/[slug]` ekranları siteyle aynı uçları kullanır. İlanlar `GET /v1/users/:id/listings` ile imleçli gelir.
- Geçersiz kimlik veya adres API'ye gitmez.
- Mağaza adresi kuralı `@argus/types` `STORE_SLUG` olarak tektir: API, web ve mobil aynı düzenli ifadeyi kullanır.
- Profil ve mağaza adresleri uygulama bağlantısıdır (`APP_LINK_PAGES`). Sitedeki bağlantı uygulamada açılır.

### Son gezilenler

- Faz 3d kararı mobilde de geçerli: liste yalnızca cihazda kalır, sunucuya gitmez.
- Market başına bir liste vardır. Mobilde liste uygulama belgeler klasöründe bir JSON dosyasıdır.
  - SecureStore kullanılmaz: kişisel veri değil ve Android'de boyut sınırı var.
  - Yeni bağımlılık gerekmez; `expo-file-system` zaten projede.
- Ayrıştırma ve ekleme kuralları (`parseRecent`, `addRecent`, en fazla 12) web'den `@argus/types`'a taşındı. Web ve mobil aynı kodu kullanır.
- Yalnızca yayında veya satılmış ilan kaydedilir. Keşfet'te şerit ve "Temizle" vardır.

### Kayıtlı aramalar

- Arama ekranının süzgeçleri API şemasına çevrilir (ADR-0020).
  - Cihaz konumu ve "en yakın" sıralaması kaydedilmez; kullanıcıya not gösterilir.
  - İl/ilçe kaydedilir. Alan süzgeçleri yalnızca kategoriyle kaydedilir.
- Aramaya dönüşte il/ilçe adı `GET /v1/places/:id/chain` ile çözülür. Kategori kapatıldıysa kategori ve alan süzgeçleri düşer.
- Bildirim anahtarı iyimserdir: API reddederse anahtar geri alınır ve hata gösterilir.

## Sonuçlar

- Herkese açık profil iki sorgu fazla yapar (mağaza ve abonelik sayısı). Yanıt `CachePublic` ile önbelleklidir.
- Son gezilenler cihazlar arasında eşitlenmez; bu bilinçli bir karardır.

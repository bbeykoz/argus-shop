# ADR-0106: Arayüz giydirme e1 — oyun kataloğu, afişler ve Tüm Oyunlar

- **Durum:** Kabul edildi
- **Tarih:** 26.12.2026
- **Faz:** Arayüz giydirme, parça e (birinci bölüm)

## Bağlam

Dijital bölümde sekiz tür ve her türün kendi kısa oyun listesi vardı. Proje sahibi itemsatis ve itemci'yi örnek gösterdi: ortak oyun listesi, oyun afişlerinden bir duvar, yazdıkça süzülen arama ve sosyal medya dahil bütün türler. Oyun şirketlerinin görselleri lisanssız kullanılamaz.

## Karar

### Katalog

- Oyunlar ve platformlar dijital kökün tek `game` alanındadır; bütün türler bu listeyi paylaşır. Eski `platform` değerleri ve kayıtlı aramalar veri geçişiyle `game` alanına taşındı.
- On beş dijital tür vardır. Freelancer, yazılım ve "diğer" türlerinde oyun isteğe bağlıdır.
- Metin2 PvP'nin sunucuları `gameServer` alanındadır ve oyuna bağlıdır. Oyun ve sunucu kategori adresinde görünür: `/tr/e-pin-ve-oyun/valorant`.
- Hesap satışı yasak oyunlar random hesapta da geçerlidir.

### Afişler

- Afiş kendi çizimimizdir. Oyunun türü (`gameArt`, `packages/config`) on bir sahneden birini, oyunun değeri rengi ve kadrajı belirler. Sahneler tek SVG dosyasındadır; renkler CSS değişkenidir.
- Katalog yöneticisi oyuna ya da dijital türe 3:4 afiş yükleyebilir (JPEG, PNG, WebP; en az 600×800, en çok 5 MB). Sunucu 600×800 afiş ve 96×96 simge üretir. Görselin kullanım hakkı yükleyendedir; formda yazar.
- Her yükleme yeni bir klasöre yazılır ve eski dosyalar silinmez. Katalog kopyalama afişin anahtarını diğer markete taşır; aynı dosyayı iki market de gösterebilir.
- Sonradan panelden eklenen oyun listede yoksa genel sahneyle görünür.

### Tüm Oyunlar

- `GET /v1/games` oyunları ilan sayısı, en çok ilanlı türler, "yeni" ve "popüler" bilgisiyle verir. Sayılar aramanın kendi sorgusundan gelir. Arama motoru yanıt vermezse oyunlar sayısız listelenir.
- Popüler sayısı ve "yeni" süresi market ayarıdır (`games`). "Yeni" yalnızca panelden eklenen oyunlara verilir; ilk katalog yeni sayılmaz.
- Duvar sunucuda çizilir: JavaScript olmadan her oyun bağlantıdır, harf çubuğu ve arama formu çalışır. Süzgeç, eğilme ve ortam ışığı üstüne eklenir. "Hareketi azalt" tercihinde hareket yoktur.
- Sponsorlu afiş yeni bir reklam yeridir (`GAMES_SPONSORED`, 600×800, doğrudan satış).

## Sonuçlar

- Yeni oyun eklemek için panelden seçenek açmak yeterlidir. Türüne uygun sahne istenirse `games.config.ts` listesine yazılır.
- Sosyal medya hesabı ve etkileşim satışı proje sahibinin kararıyla açıktır; hukuki değerlendirmesi proje sonu listesindedir.

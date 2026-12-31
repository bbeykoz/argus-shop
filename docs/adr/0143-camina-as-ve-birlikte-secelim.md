# ADR-0143: Camına as afişi ve birlikte seçelim

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Şaşırtan dörtlü 2

## Bağlam

Araç ve ev satan kişi cama hâlâ elle yazılmış "SATILIK" ve telefon numarası asar: numara herkese açılır, afiş fiyat değişince eskir. Alıcı ise aracı ya da evi çoğu zaman tek başına seçmez; ilanları tek tek ekran görüntüsüyle eşine, arkadaşına gönderir.

## Karar

### Camına as

- **Afiş sayfada çizilir, tarayıcı basar.** Ayrı PDF üretimi yoktur: önizleme ile baskı aynı HTML'dir, ölçüler afişin genişliğine göredir (`cqw`). Yazdırınca sayfada yalnızca afiş kalır.
- **Afişte telefon numarası yoktur.** Karekod ilanı açar; ilgilenen oradan yazar. Fiyat isteğe bağlıdır, karekodun arkasındaki ilan her zaman günceldir.
- **Kısa adres `/i/<ilan numarası>`** dil ve başlık taşımaz: elle yazılabilir, karekodu seyrek ve uzaktan okunur, başlık değişince bozulmaz. Ziyaretçinin dilindeki ilan sayfasına yönlenir; yayında olmayan ilanda ana sayfa açılır.
- **Okutma sayısı ilanda tutulur** (`posterScans`), kişi kaydı tutulmaz. Sayaç ham SQL ile artar: ilan "güncellenmiş" görünmez.
- Yalnızca vasıta ve emlak ilanlarında vardır (`posterKind`).

### Birlikte seçelim

- **Bağlantıyı bilen açar ve oy verir; üyelik gerekmez.** Bağlantıdaki anahtar 96 bit rastgeledir, sayfa arama motorlarına kapalıdır.
- **Oy veren yalnızca adını yazar.** Oyunu değiştirebilmesi için tarayıcısına HttpOnly çerezde bir anahtar konur; veritabanında yalnızca özeti durur. Ada ve oylama adına telefon, e-posta, bağlantı yazılamaz.
- **Öne çıkan ilan** beğeni 2, "olabilir" 1, "olmaz" -2 puanla bulunur. Eşitlikte öne çıkan yoktur: sayfa kimsenin adına karar vermez.
- **Süresi vardır** (30 gün, market ayarı `boards`): dolunca liste ve oylar bakım işinde silinir. Hesap silinince de silinir. Veri dökümünde kişinin listeleri yer alır, oy verenlerin adları yer almaz.
- Listeyi açana her yeni kişi için bir bildirim gider, sonraki oylar için gitmez.
- Sayfa görünürken 12 saniyede bir yenilenir; sürekli bağlantı (WebSocket) açılmaz.

## Sonuçlar

- Çerezini silen kişi yeniden ad yazar ve ikinci kişi olarak görünür. Oylama bir sayım değil, sohbet aracıdır; kişi sınırı 20'dir.
- Bağlantı önizlemesi yapan uygulamalar da kısa adresi açar, okutma sayısı biraz yüksek çıkabilir.
- Oylama yalnızca kullanıcının kendi marketindeki ilanlarla açılır.

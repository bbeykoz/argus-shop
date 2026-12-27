# ADR-0123: İlan videosu

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Rakip 3b

## Bağlam

Rakiplerde ilan videosu var. Telefon videosu büyüktür, çekildiği yerin konumunu taşır ve fotoğraftan farklı olarak her karesi ayrı içeriktir. Proje sahibi yüklemenin 50 MB ile sınırlanmasını istedi.

## Karar

- **İlan başına bir video:** en fazla 60 saniye ve 50 MB; MP4, MOV veya WebM. Sınırlar ve açma/kapama market ayarındadır (`listing.video`). Boyut ve süre tarayıcıda yüklemeden önce, API'de imzada ve işlerken yeniden denetlenir. Satıcı günde en çok 10 video yükleyebilir.
- **Sunucuda dönüştürme:** ffmpeg ile 720p H.264 ve AAC. Konum, cihaz, bölüm ve veri izleri atılır. ffmpeg ayrı süreçtir, süre sınırını aşınca öldürülür. Dosya biçimini dosya değil sunucu seçer ve yalnızca yerel dosya okunur: hazırlanmış bir video sunucuya ağ isteği yaptıramaz.
- **Sırayla:** dönüştürme işlemciyi yorduğu için aynı anda tek video işlenir. Kuyrukta takılan video 15 dakikada bir aranır.
- **İlandan ayrı onay:** her videoyu moderatör izler, ilan incelemesi otomatik olsa bile. İlan bu sırada videosuz yayında kalır. Altı karede yazı okunur; telefon, IBAN veya e-posta varsa video onaya gitmeden reddedilir.
- **Onaya kadar özel:** işlenen dosyalar özel önektedir, satıcı ve moderatör süreli adresle görür. Onayda herkese açık öneke kopyalanır, sonra durum değişir. Yayındaki video sonradan da kaldırılabilir.
- **Yükleme yolu:** tarayıcı dosyayı sitenin kendi adresine gönderir, site akışla depoya aktarır. Böylece depoda CORS açılmaz ve ilerleme çubuğu gerçek aktarımı gösterir.
- **Galeri:** video kapak fotoğrafından sonraki sıradadır, seçilince sessiz oynar. Kapak görseli ilk sırada kaldığı için sayfa hızı değişmez. Kartta "Video" rozeti vardır.

## Sonuçlar

- API imajına ffmpeg eklendi; imaj büyür ve ffmpeg yamaları imaj taramasında izlenir.
- Cloudflare Free planında istek gövdesi en çok 100 MB olabilir; 50 MB sınırı bunun altındadır.
- Akış yayını (HLS) yok: 60 saniyelik 720p dosya doğrudan oynatılır.
- Mobil uygulamada video yükleme ve oynatma yok; teknik borç olarak yazıldı.

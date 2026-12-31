# ADR-0137: Fotoğraflı yorum

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Mağaza gücü 1

## Bağlam

Alıcı yorumu (ADR-0061) yalnızca yıldız ve metindi, yalnızca satıcının profilinde görünüyordu. Rakiplerin ürün sayfasında alıcıların kendi fotoğrafları var ve satın alma kararını en çok bunlar etkiliyor.

## Karar

- **Alıcı yorumuna en çok 4 fotoğraf ekler** (`reviews.photosMax`, panelden değişir; 0 kapatır). Hak yorumun kendisiyle aynıdır: yalnızca siparişin alıcısı, yazma ya da düzenleme süresi içinde.
- **Görsel yorum kaydedilirken işlenir.** Tarayıcı fotoğrafı küçültüp geçici öneke yükler; API çekim konumunu ve öbür meta veriyi siler, iki WebP boyutu üretir. Kuyruk kullanılmaz: en çok dört küçük görsel vardır ve alıcı sonucu hemen görür. Bütün görseller denetlenmeden hiçbiri yayınlanmaz.
- **Filigran yok.** Fotoğraf alıcınındır ve satış için çekilmemiştir.
- **Fotoğraftaki yazı taranır** (OCR açıksa): telefon, IBAN ve e-posta reddedilir, şüpheli ifade ve bağlantı yorumu moderatör onayına bırakır. İşaret fotoğrafta saklanır; metni düzenlemek onaylanmamış fotoğrafı yayına sokmaz.
- **Moderatör yalnızca fotoğrafları kaldırabilir** (`REMOVE_PHOTOS`); yıldız ve metin kalır.
- **Ürün sayfasında "Bu ürünü alanlar"**: o ilanın puanı, alıcı fotoğrafları ve son yorumlar. Ortalama eşiği (`minCount`) burada uygulanmaz, çünkü yorum sayısı yanında yazar. Yorumu olmayan üründe bölüm yoktur.
- **Silme:** hesabını kapatan alıcının yorum fotoğrafları dosyalarıyla silinir; yıldız kalır. Yorumdan çıkarılan fotoğrafın dosyası hemen, yarıda kalan yükleme bakım işiyle silinir.

## Sonuçlar

- OCR kapalıyken fotoğraftaki iletişim bilgisi yalnızca şikâyetle yakalanır.
- Yorum başına istek, dört görselin işlenmesi kadar uzar.
- Dosya adresleri tahmin edilemez ama herkese açıktır; gizlenen yorumun dosyası depoda durur ve listelenmez.

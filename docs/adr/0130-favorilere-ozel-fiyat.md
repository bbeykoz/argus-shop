# ADR-0130: Favorilere özel fiyat

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Rakip farkı 2

## Bağlam

İlanı favorisine ekleyen alıcı ilgilidir ama çoğu zaman yazmaz. Dolap ve benzeri siteler satıcıya bu kişilere özel teklif verme olanağı tanır. Argus'ta satıcı yalnızca favori sayısını görüyordu; kimlerin favorilediği kişisel veridir ve gösterilmez.

## Karar

- **Tek teklif, çok alıcı:** satıcı ilan için bir tutar verir (`FavoriteOffer`). Alıcı listesi saklanmaz. Teklif anında ilanı favorisinde olan herkes fiyatı görür; sonradan ekleyen görmez.
- **Satıcı kimliği öğrenmez:** ekranda yalnızca kişi sayısı vardır. Alıcı fiyatı kabul edince sohbet açılır.
- **Gerçek indirim:** indirim, güncel fiyat ile son 30 günün en düşük fiyatından küçük olana göre ölçülür. En az %5, en çok %50.
- **Sıklık:** teklif 24 saat geçerlidir, aynı ilana üç günde bir verilir. Süre, sıklık ve oranlar market ayarıdır (`messaging.favoriteOffer`).
- **Kabul, bilinen teklif akışına girer:** sohbette satıcının verdiği, kabul edilmiş bir `Offer` oluşur. Kilitli tutar, ödeme sayfası ve sipariş denetimleri değişmez. Araç ve emlakta (kapora) kabul ödemeye değil sohbete götürür.
- **Bildirim kuyrukta gönderilir** ve en çok bir kez. Fiyat bildirimini kapatan ya da satıcıyla arasında engel olan alıcıya gitmez.

## Sonuçlar

- Kuyruk yazılamazsa teklif geçerli kalır: alıcı favorilerinde ve ilan sayfasında görür, yalnızca bildirim gitmez.
- Süresinde kabul edilen fiyat, kabul edilen her teklif gibi ilan yayında kaldıkça geçerlidir. Satıcı teklifi durdursa da kabul edilmiş fiyat geri alınmaz.
- Tek kişinin favorilediği ilanda satıcı kime teklif verdiğini yine bilemez.

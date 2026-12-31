# ADR-0133: Satıcı takibi

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Rakip farkı 5

## Bağlam

Mağaza takibi vardı (ADR-0099), ama ikinci elde satıcıların çoğunun mağazası yoktur. Dolap ve letgo'da kişiler takip edilir; beğenilen dolabın yeni ürünü alıcıyı geri getirir.

## Karar

- **Ayrı tablo:** `SellerFollow (userId, sellerId)`. `StoreFollow` mağazaya bağlı kalır: mağaza markadır, kapanınca takip de durur. Satıcı takibi kişiyledir ve mağaza açsa da sürer.
- **Tek düğme:** satıcının açık mağazası varsa mağazası, yoksa kendisi takip edilir. Düğme satıcı kartında ve profildedir.
- **Tek özet:** iki takip aynı günlük bildirimde birleşir. Hem mağazası hem kendisi takip edilen satıcı bir kez yazılır. Bildirim türü ve ayarı değişmedi (`storeNewListings`), metni "Takip ettikleriniz" oldu.
- **Akış:** "Takip ettiklerim" sayfasında bütün takip edilenlerin en yeni 24 ilanı. Satıcı başına en çok dört ilan: toplu ilan ekleyen satıcı akışı doldurmaz.
- **Gizlilik:** satıcı yalnızca takipçi sayısını görür. Engelleme iki yönde de akışı ve özeti keser. Engellenene takibin çalışmadığı söylenmez: engelleme belli olmasın.
- **Sınırlar:** yalnızca aynı marketteki satıcı; kişi başına en çok 200 satıcı.
- Takipler veri dışa aktarımında yer alır, hesap silinince iki yönde de silinir.

## Sonuçlar

- Favorileyenlere özel fiyat (ADR-0130) ve takipçi kuponu (ADR-0119) değişmedi; kupon yalnızca mağaza takipçisine verilir.

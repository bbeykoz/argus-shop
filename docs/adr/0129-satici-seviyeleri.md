# ADR-0129: Satıcı seviyeleri ve satış sayısı

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Rakip farkı 1

## Bağlam

Oyun ve e-pin sitelerinde alıcı ilk olarak satıcının kaç satış yaptığına bakar. Argus'ta son 90 günün satışı yalnızca profil sayfasında yazıyordu; ilan ve oyun kartlarında satıcının geçmişi görünmüyordu. Güven puanı doğrulamaları ölçer, satış deneyimini ölçmez.

## Karar

- **Dört seviye:** bronz, gümüş, altın, elmas. Koşullar üç gerçektir: toplam tamamlanan satış, son dönemin başarılı teslim oranı, ortalama puan. Eşikler market yapılandırmasındadır (`sellerLevels`) ve panelden değişir; boş liste seviyeleri kapatır.
- **Seviye saklanmaz,** rozetler gibi kayıtlardan hesaplanır. Oran ya da puan düşünce seviye de düşer.
- **Az veri engel değildir:** yeterli siparişi ya da yorumu olmayan satıcının oranı ve puanı aranmaz.
- **Kural `@argus/config` içindedir** (`sellerLevel`, `nextSellerLevel`): API ve satış özeti aynı hesabı yapar.
- Seviye ve toplam satış; ilan sayfasındaki satıcı kartında, mağaza kutusunda, mağaza ve profil sayfalarında yazar. Oyun kartında ve öne çıkan mağazalarda yalnızca madalya vardır. Satış özeti, bir üst basamağa kalanı gösterir.

## Sonuçlar

- Toplam satış satıcı başına bir sayımdır ve istatistiklerle birlikte önbellektedir (`storeStats.cacheMinutes`).
- Seviye satın alınamaz ve sıralamayı etkilemez.
- Komisyon indirimi gibi seviye avantajları bu kararın dışındadır.

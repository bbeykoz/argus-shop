# ADR-0117: Panel özeti bekleyen işleri gösterir, menü başlıklara ayrılır

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Vitrin 3

## Bağlam

Panelin menüsü başlıksız otuzdan fazla bağlantıydı, özet sayfasında ise yalnızca rol ve market bilgisi vardı. Personel hangi kuyrukta iş beklediğini görmek için bölümleri tek tek açıyordu. Finans kartlarında büyük tutarlar kutudan taşıyordu.

## Karar

- **`GET /v1/admin/:market/work-queues`** personelin rollerine göre kuyruk sayılarını döner. Koşullar kuyruk ekranlarının açık görünümüyle aynıdır. Görülmeyen kuyruk sayılmaz; roller her istekte veritabanından okunur (ADR-0010).
- **Özet sayfası** işi olan kuyrukları çoktan aza sıralar; FINANCE rolü ayrıca son 30 günün dört ölçüsünü ve iki grafiğini görür. Sayılar analitik özet tablosundan gelir (ADR-0063), yeni sayım eklenmez.
- **Menü altı başlıktadır** ve her bölümün simgesi vardır. Başlık, menü öğesinin tanımındadır; yetkisi olmayan bölümün başlığı görünmez. Telefonda düğmeyle açılır.
- **Ölçü kartları** sütun sayısı yerine en küçük genişlikle dizilir: tutar uzadıkça kart sayısı azalır, yazı taşmaz.

## Sonuçlar

- Yeni bir kuyruk ekranı eklenince `WORK_QUEUES` listesine de eklenmelidir.
- Sayılar sayfa açılınca okunur; canlı güncellenmez.

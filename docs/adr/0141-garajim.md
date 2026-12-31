# ADR-0141: Garajım ve Evim

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Garajım

## Bağlam

İlan sitesine çoğu kişi yılda birkaç kez, bir şey alırken ya da satarken gelir. Elindeki aracın ve evin değerini merak eden kullanıcının geri gelmesi için bir neden yoktu. Benzer ilanlardan fiyat hesabı (ADR-0118) zaten vardı ama yalnızca yayındaki ilan için çalışıyordu.

## Karar

- **Değer yeni bir hesap değildir.** Fiyat göstergesinin kapsamları ve en az ilan sayısı ilanı olmayan araca ve eve uygulanır (`PriceInsightService.estimate`). Yeterli ilan yoksa değer yazılmaz; uydurma tahmin verilmez. Sayfa kaç ilandan hesaplandığını, aralığı ve bunun ekspertiz olmadığını söyler.
- **Yalnızca değer için gerekenler sorulur** (`GARAGE_FORMS`): araçta marka, seri, model, yıl, kilometre; evde oda, alan, ilçe. Plaka, şasi numarası ve açık adres sorulmaz (veri minimizasyonu). Kaydı yalnızca sahibi görür; veri dökümünde vardır, hesap silinince silinir.
- **Geçmiş haftalık kayıttır** (`GarageValue`, kayıt ve hafta başına bir satır). Geriye dönük değer üretilmez. Kilometre dışında bir alan değişirse kayıt başka bir araca aittir ve geçmiş baştan başlar.
- **"Bir yıl sonra" bugünden okunur:** aynı aracın bir yaş büyüğünün bugünkü ilan fiyatı. Enflasyon tahmini yapılmaz.
- **Hatırlatma önce işaretlenir, sonra gönderilir** (`GarageDate.sentDays`). İş iki kez çalışırsa aynı basamak ikinci kez gitmez. Gün değişince basamaklar sıfırlanır.
- **İlana çevirme normal ilan taslağıdır.** Taslak kuralları, onay ve doğrulama değişmez; yalnızca alanlar dolu gelir.
- Hatırlatma türleri markete göredir (`GARAGE_REMINDERS_OF`): vinyet BG'de, DASK TR'de.

## Sonuçlar

- Değer istenen fiyatlardandır, satış fiyatlarından değil; gerçek satış fiyatı daha düşük olabilir.
- Haftalık iş kayıt başına birkaç arama sorgusu yapar; aynı anda dört değer hesaplanır.

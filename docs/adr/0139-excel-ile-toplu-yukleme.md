# ADR-0139: Excel ile toplu ürün yükleme

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Mağaza gücü 2

## Bağlam

Yüzlerce ürünü olan mağaza her birini sihirbazdan tek tek giriyordu. Rakiplerde ürünler Excel dosyasıyla yüklenir.

## Karar

- **Dosya bir kategoriyedir.** Şablon o kategorinin alanlarından üretilir: seçimli alanlarda açılır liste, ayrı sayfalarda açıklama ve geçerli değerler. Başlıklar üç dilde de tanınır.
- **Yükleme API'ye dosyanın kendisiyle gider ve saklanmaz.** Önizleme ve oluşturma aynı dosyayı aynı kurallarla okur; tarayıcının değiştirebileceği bir ara sonuç yoktur. En çok 2 MB; açılmış boyut, satır ve sütun sayısı da sınırlıdır.
- **Okuyucu kendi kodumuzdur** (`table-reader.ts`): yazıcı da bizimdir (ADR-0054). Yalnızca hücre değerleri okunur, formül çalıştırılmaz. CSV'de ayraç ve kod sayfası dosyadan anlaşılır.
- **Ürünler taslak olur, yayın ayrı adımdır.** Moderasyon, kota ve fotoğraf kuralları ilanın kendi yayın ucundadır; toplu yükleme hiçbirini atlamaz.
- **Ürün kodu satıcıda tektir** (`Listing.sellerCode`). Aynı dosya ikinci kez yüklenirse duran ürün gösterilir, yenisi oluşmaz. Aynı kodun satırları tek ürünün beden ve renkleridir (ADR-0138).
- **Fotoğraf adı kodla eşleşir** (`KOD-1.jpg`). Fotoğraflar tarayıcıda küçültülür ve ilan sihirbazıyla aynı uçtan yüklenir.
- **Yalnızca etkin mağazanın sahibi** ve yalnızca kargoyla satılan ürün kategorileri. Satır ve taslak sınırları market ayarındadır (`stores.bulkUpload`).

## Sonuçlar

- Tarih ve üst seçime bağlı alanlar şablonda yoktur; zorunluysa taslakta doldurulur.
- Yayındaki ürünün fiyat ve stok güncellemesi bu dosyayla yapılmaz.
- Eski `.xls` biçimi okunmaz; satıcı `.xlsx` olarak kaydeder.

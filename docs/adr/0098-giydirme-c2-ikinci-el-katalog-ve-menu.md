# ADR-0098: Arayüz giydirme c2 — ikinci el kataloğu, dolap mega menüsü, karışık keşif ızgarası

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça c'nin devamı

## Bağlam

Proje sahibi c'yi gördükten sonra dolap referansıyla üç düzeltme istedi (25.12.2026):

- Mega menüde şeritte ilk seviye kategoriler olmalı (Kadın, Erkek, Çocuk …). Üzerine gelince gruplu alt kategoriler (ör. Üst Giyim: Tişört, Gömlek …) açılmalı ve doğrudan seçilebilmeli.
- "İkinci El ve Sıfır" kökünün adı "İkinci El" olmalı.
- Dünya sayfasında kökler ayrı bölüm olmamalı: tek "İlanları Keşfet" ızgarasında moda ve ikinci el ilanları karışık görünmeli.

Proje sahibinin seçimleri: kök adı "İkinci El"; alt kategoriler yalnızca menü süzgeci değil, gerçek katalog kategorisi.

## Karar

- **Katalog** (`catalog.data.ts`, eklemeli tohum):
  - Moda: Kadın, Erkek, Çocuk, Ayakkabı ve Çanta ve Aksesuar altında gruplar (Üst Giyim, Alt Giyim, Elbise ve Tulum, Dış Giyim; Kız Çocuk, Erkek Çocuk, Anne ve Bebek; Kadın/Erkek Ayakkabı; Çanta, Aksesuar) ve yapraklar.
  - İkinci El: Elektronik'e yeni yapraklar; Ev ve Yaşam ile Hobi ve Oyuncak'a yapraklar.
  - Beden ve numara alanları üst kategoride kalır; yapraklar miras alır.
  - Aynı adlı yapraklar (ör. iki "Tişört") için adres parçası tohumlayıcının kuralıyla üst kategori önekini alır.
- **Kök adı:** göç `20270314090000_rename_second_hand_root` çevirileri değiştirir. Yalnızca eski tohum metni olan satır değişir; yönetim panelinden değiştirilmiş ad korunur. Adres parçası değişmez, eski bağlantılar çalışır.
- **Mega menü:** şeritte dünyanın köklerinin ilk seviye kategorileri açılır düğmedir. Panelde alt kategorisi olan her çocuk başlıklı bir sütundur; yapraklar başlıksız sütunlara bölünür (en fazla 6). "Tüm …" bağlantısı ilk seviye kategoriye gider. Fare, tıklama, dokunma ve klavye davranışı ADR-0097'deki gibidir.
- **Dünya sayfası:** şablonu `grid` olan dünyada kökler tek "İlanları Keşfet" ızgarasında sırayla karışır (`interleave`, en fazla 20 ilan). Diğer dünyalar kök başına bölümle kalır.

## Sonuçlar

- Daha önce yaprak olan Ayakkabı, Kadın, Erkek, Çocuk, Çanta ve Aksesuar, Ev ve Yaşam, Hobi ve Oyuncak artık yaprak değil. Bu kategorilerdeki mevcut ilanlar yayında kalır ve listelerde görünür. Yeni ilan yaprak kategoride verilir.
- Entegrasyon testleri ilanları yeni yapraklara koyar (`fashion.shoes.women.sneakers` vb.).
- Demo verisindeki ilanlar üst kategorilerde kalır; zengin demo verisi "son" parçasındadır.

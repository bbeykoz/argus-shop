# ADR-0135: İlk bakış: paylaşım görseli, bütçe bulucu, mağaza rafı

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Göze çarpanlar 6

## Bağlam

Siteye ilk kez bakan birinin gözüne çarpan eksikler toplandı: sekmede site simgesi yoktu, paylaşılan bağlantı görselsiz çıkıyordu, mağaza ürünlerinin arasında ev ve araba vardı, ana sayfada iki arama kutusu üst üste duruyordu, telefonda oyun sayfası 110 afişle uzayıp gidiyordu. Vasıta & Emlak'ta ziyaretçinin ilk sorusu olan "param neye yeter?" sorusunun cevabı da yoktu.

## Karar

- **Paylaşım görseli sitede çizilir:** `/share/<dil>/<konu>.png`. Konu ana sayfa, dünya, kategori, fırsatlar ya da emlak endeksidir. Yazı adresten alınmaz: kimse sitenin adıyla kendi metnini taşıyan görsel üretemez. Yazı tipi Kiril harflidir ve depodadır. Görsel bir gün önbellekte kalır, tasarım değişince adresteki sürüm artar.
- **İlan ve mağaza sayfası kendi fotoğrafıyla paylaşılır;** fotoğrafı yoksa sitenin görseli çıkar.
- **"Bütçene göre bul" sabit duraklıdır:** duraklar market ayarındadır (`budget-finder.config.ts`). Serbest tutar kabul edilmez; böylece yanıt sayısı sınırlıdır ve önbellekte tutulur. Satın alma ve aylık kira ayrı ölçektir: satın alma bütçesiyle bütün kiralıkları "uygun" göstermek yanıltır.
- **Mağaza rafında kargoyla satılmayan kökler yoktur** (`STORE_SHELF_EXCLUDED_ROOTS`): araç, emlak, iş makinesi, hizmet, ders, iş ve hayvan ilanları. Galeri ve emlakçı mağaza olarak öne çıkmaya devam eder; ilanları kendi sayfasında, kategorisinde ve aramada durur.
- **Vitrinde tam tutar küsuratsızdır** (`formatPrice`). Ödeme, sepet, cüzdan ve siparişte kuruş her zaman yazılır.
- **Telefonda oyun duvarı 18 afişle açılır.** Katlama yalnızca CSS'tir: bağlantıların hepsi sayfadadır, arama motoru görür; harfe ya da "Tüm oyunları göster" düğmesine dokununca betiksiz açılır.
- **Dil ve tema tek düğmededir.** Pencere telefon menüsüyle aynı seçenekleri kullanır ve betiksiz de açılır.

## Sonuçlar

- Ana sayfada arama kutusu yalnızca başlıktadır: ana sayfada her türden ilan, öbür sayfalarda mağaza önerir.
- Yeni bir sayfa türü paylaşım görseli isterse `ShareTarget`'a konu eklenir.
- Site simgesi geçici logodan üretildi; gerçek logo gelince `icon.svg`, `favicon.ico`, `apple-icon.png` ve `share-image.tsx` güncellenir.

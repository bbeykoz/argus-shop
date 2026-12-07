# ADR-0011: Dinamik alan şeması ve ilan değerlerinin doğrulanması

- **Durum:** Kabul edildi
- **Tarih:** 07.12.2026
- **Faz:** 2a

## Bağlam

Her kategorinin ilan formu farklıdır: araçta marka/model/km, emlakta m² ve oda sayısı, e-pin'de
oyun ve tutar. Personel yeni alan tanımlayınca form kod değişmeden oluşmalı, ilan değerleri de
aynı tanımla doğrulanmalıdır. Bazı alanlar birbirine bağlıdır: model, seçilen markaya göre
değişir.

## Karar

- **Alan tanımı (`AttributeDefinition`):** her alanın şu özellikleri vardır:
  - anahtar ve tip: `TEXT`, `NUMBER`, `SELECT`, `MULTISELECT`, `DATE`, `BOOLEAN`
  - zorunlu ve filtrelenebilir işaretleri
  - sayı alanında alt ve üst sınır
  - metin alanında en fazla uzunluk (varsayılan 200)
  - sıra
  - bağımlı olduğu alan (`dependsOn`)

  Ad, birim ve açıklama her dilde `Translation` tablosunda durur.

- **Miras:** bir kategoride geçerli alanlar, kökten yaprağa doğru tüm üst kategorilerin
  alanlarıdır. Aynı anahtar alttaki tanımla ezilir; örneğin ayakkabıda `size` 35–46 olur. Sıra
  tüm mirasta ortak `sortOrder` ile belirlenir. Başlangıç verisi `derinlik × 100 + sıra` kullanır,
  böylece üst kategorinin alanları önce gelir.
- **Seçenekler (`AttributeOption`):** dilden bağımsız bir değer saklanır (`renault-clio`); etiketi
  çeviridedir. Bağımlı alanın seçeneği, üst alandaki seçeneğe `parentOptionId` ile bağlıdır.
  Uzun listeler (marka/model) CSV ile yüklenir:
  - başlık `value,parent,tr,bg,en`
  - en fazla 2000 satır, tek işlemde
  - hatalı satırın numarası bildirilir
- **Silme yok, arşiv var:** alan ve seçenekler arşivlenir. Eski ilanların değerleri anlamını
  korur. Aynı anahtar ve aynı tiple yeniden eklenen alan, arşivdeki kaydı canlandırır. Farklı
  tiple eklenmesi reddedilir.
- **Doğrulama (`validateAttributes`) tek yerde yapılır.** İlan kaydı (Faz 2b) ve form şeması aynı
  kaynaktan beslenir. Denetlenenler:
  - bilinmeyen anahtar
  - zorunlu alan
  - tip
  - sınırlar
  - seçeneğin var olması
  - bağımlı seçimin üst seçime ait olması

  Değerler normalleştirilir: metin kırpılır, `"85000"` sayıya, `"true"` boolean'a çevrilir.
  Hata alanları `attributes.<anahtar>` biçimindedir. Kodlar zod kodlarıyla aynıdır, böylece
  istemci mevcut çevirileri kullanır.

- **Personel düzenli ifade (regex) tanımlayamaz.** Kullanıcı girdisine personelin yazdığı regex'i
  uygulamak ReDoS riski taşır. Gerekirse sabit biçimler eklenecek (ör. plaka, VIN), her biri
  kodda ve testli.
- **Herkese açık uçlar:**
  - `GET /v1/categories`: ağaç
  - `GET /v1/categories/slug/:slug`: kategori sayfası; breadcrumb, alt kategoriler, diğer
    dillerdeki adresler
  - `GET /v1/categories/:id/attributes`: form şeması; bağımlı alanların seçenekleri boş gelir
  - `GET /v1/categories/:id/attributes/:key/options?parent=`: bağımlı seçenekler

  Dil sırası: istenen dil, market dili, Türkçe.

## Sonuçlar

- Bir alanın tipini değiştirmek mevcut ilan değerlerini bozabilir. Bu yüzden tip ve anahtar
  oluşturulduktan sonra değiştirilemez; yeni alan açılıp eskisi arşivlenir.
- Bir sınır daraltılırsa eski ilanlar düzenlenirken yeni sınıra uymak zorunda kalır. Yayındaki
  ilan değerleri yeniden doğrulanmaz.
- Faz 3'teki arama dizini filtrelenebilir alanları bu şemadan üretecek.

## Değerlendirilen seçenekler

- **Kategori başına JSON Schema belgesi:** standarttır, ama miras, çeviri ve bağımlı seçim için
  özel uzantılar gerekirdi. Personelin JSON düzenlemesi de hataya açıktır. Reddedildi.
- **Kategori başına ayrı tablo veya sütun:** sorgusu hızlıdır, ama kod değişmeden alan eklenemez.
  Reddedildi. İlan değerleri JSONB'de duracak (Faz 2b).

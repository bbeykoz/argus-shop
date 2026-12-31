# ADR-0128: Örnek ilan, fotoğrafındaki üründür

- **Durum:** Kabul edildi
- **Tarih:** 28.12.2026
- **Faz:** Göze çarpanlar 5

## Bağlam

Deneme sitesinin araç ilanlarında marka ve model rastgele seçiliyor, fotoğraf ortak bir havuzdan geliyordu: "BMW 5 Serisi" ilanında kırmızı bir Mustang duruyordu. Çok ürünlü kategorilerin başlığı da kategorinin adıydı ("Bebek bakım, yeni gibi"). Site görünüşe göre değerlendirildiği için bu uyumsuzluk her sayfada göze çarpıyordu.

## Karar

- **İlan fotoğraftan kurulur.** `demo-models.ts` tablosunda her satır gerçek bir CC0 fotoğraftaki araçtır: marka, seri, model, kasa, renk, yıl aralığı, motor ve fiyat aralığı. Fotoğraflar depoda değildir (ADR-0113); klasör yoksa ilan ortak fotoğrafla kalır.
- **Değerler katalogdan geçer.** Kategoride olmayan alan yazılmaz, markası veya serisi bulunmayan araç atlanır. Test, tablodaki her aracın katalogda karşılığı olduğunu doğrular.
- **Çok ürünlü kategorilerde ürün adları** (`demo-names.ts`) sırayla kullanılır.
- **Hasarlı araç, kiralık araç, arsa, kiralık konut ve iş ilanının** kendi başlık ve açıklama cümleleri vardır.
- **Her kategorinin kendi tohumu vardır:** bir kategoride yapılan değişiklik öbürlerini değiştirmez.
- **Yeniden çalıştırma eski örnek ilanları yeniler.** Açıklaması artık kendi başlığıyla başlamayan ilanı biri elle düzenlemiştir, o kalır. Fiyat geçmişi olan ilanın fiyatı ve kodlu dijital ilanlar da kalır.
- **Örnek görüntülenmeler** (`demo-views.ts`) yayın gününden düne kadar yazılır; Satış özeti boş görünmez. Bugünü gerçek sayaç yazar.

## Sonuçlar

- ADR-0109'daki "var olana dokunmaz" kuralı örnek ilanlar için değişti; hesaplar, siparişler ve yorumlar yine yalnızca eklenir.
- Yeni araç eklemek bir tablo satırı ve bir fotoğraf klasörüdür.
- Özel plakalar fotoğraf sunucuya konmadan önce kapatılır.

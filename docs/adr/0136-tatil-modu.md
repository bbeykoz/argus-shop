# ADR-0136: Satıcının tatil modu

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Mağaza gücü 1

## Bağlam

Birkaç gün siparişe bakamayacak satıcının bugüne kadar iki yolu vardı: ilanlarını tek tek kaldırmak ya da gelen siparişi süresinde göndermeyip ceza ve kötü puan almak. Rakiplerin mağaza panellerinde tatil modu var.

## Karar

- **Satıcı dönüş gününü seçer.** Gün marketin yerel takvimindedir: yarından en çok 60 gün sonrasına kadar (`sellerHoliday.maxDays`, panelden değişir). O günün başında tatil kendiliğinden biter; istenirse erken bitirilir.
- **Yalnızca hesabın sahibi kullanır.** Mağaza çalışanı bütün satışı durduramaz.
- **İlanın durumu değişmez.** Kullanıcıda `awayUntil` tutulur. İlan listelerden ve aramadan çıkar (veritabanı tetikleyicisi dizin kuyruğuna yazar), kendi sayfası açık kalır ve dönüş gününü yazar. Böylece ilanın süresi, sırası ve bağlantısı korunur.
- **Satın alma sunucuda durur:** sipariş, sepet, teklif ve kapora aynı denetimden geçer (`payment.errors.sellerAway`). Dönüş anı geçince bakım işi beklenmez.
- **Anında teslimli kod satılmaya devam eder:** kod kendiliğinden teslim edilir, satıcının bir şey yapması gerekmez.
- **Var olan siparişlerin süresi durmaz.** Alıcı ödemesini yapmıştır; tatil, gönderme süresini uzatmaz. Satıcı tatili başlatırken bekleyen sipariş sayısını görür.
- **Tatilde favoriye ekleyene dönüşte bir kez haber verilir.** Tatilden önce ekleyenlere yazılmaz, engellenen kullanıcıya gitmez, birkaç ilan ekleyen tek bildirim alır (`sellerBack`, "Takip ettiklerim" bildirim ayarı).

## Sonuçlar

- Satıcının profili ve mağazası açıktır; mağaza sayfasının ürün rafı arama dizininden geldiği için tatilde boşalır, yerinde dönüş günü yazar.
- Mobil uygulama satın alma düğmesini göstermeye devam eder; sunucu açıklamalı hata döner.
- Yeni bir satış yolu eklenirse `OrdersService.prepare` üzerinden geçmelidir.

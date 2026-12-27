# ADR-0110: Arayüz giydirme son — geçişler, arama önerileri, telefon menüsü, reklam işaretleri ve ölçüm

- **Durum:** Kabul edildi
- **Tarih:** 27.12.2026
- **Faz:** Arayüz giydirme, son parça (birinci bölüm: web)

## Bağlam

Dört dünya giydirildi. Kalanlar: karttan ilana geçişte görsel bağ yoktu, telefonda başlık iki satıra taşıyordu, boş arama kutusu hiçbir şey önermiyordu, kontrast yalnızca on belirteç çiftinde denetleniyordu ve hız hiç ölçülmüyordu. Proje sahibi ayrıca reklam yerlerini sitede sınırlarıyla görmek istedi.

## Karar

### Kapaktan sayfaya geçiş

- Tıklanan kapak ya da oyun afişi, açılan sayfadaki büyük görselin yerine uçar. React'in `ViewTransition` bileşeni ve tarayıcının View Transitions desteği kullanılır; kitaplık eklenmez.
- Aynı ilan sayfada birkaç kez durabilir, geçiş adı ise tek olmalıdır. Bu yüzden kapaklar adsız durur; adı yalnızca tıklanan alır.
- Değiştirici tuşla tıklama, orta düğme ve "hareketi azalt" tercihi geçiş başlatmaz. Tarayıcının geri düğmesinde geçiş yoktur (React desteklemez).

### Boş arama kutusunun önerileri

- Başlıktaki kutu mağazaları, önerilen ve fiyatı düşen mağaza ürünlerini; ana sayfadaki kutu araba, ev, telefon gibi konuları ve popüler ilanları gösterir.
- Konular `SEARCH_START_TOPICS` listesindedir. Markette ilanı olmayan konu atlanır, en çok dördü görünür.
- "Önerilen", favori ve görüntülenmeye göre popüler olandır; kişiye göre profil çıkarılmaz. Yanıt herkese aynıdır ve önbelleğe alınır.
- Son aramalar yalnızca tarayıcıda durur, oradan silinir.

### Telefonda başlık ve menü

- Birinci satır logo, sepet, bildirim, İlan ver ve menü düğmesi; ikinci satır aramadır. Menü dünyaları, hesabı, dili ve temayı taşır.
- Menü tarayıcının `popover` özelliğidir: JavaScript kapalıyken de açılır.

### Reklam yeri işaretleri

- `AD_PLACEHOLDERS=true` iken boş reklam yerleri sınırı, boyutu ve sahibiyle çizilir: turuncu Argus'un sattığı yer, mavi Google'ın dolduracağı yer. Köşedeki düğme sayfadaki yerleri listeler.
- Varsayılan kapalıdır ve yalnızca deneme sunucusunda açılır. Gerçek ziyaretçi boş kutu görmez.

### Reklam yerlerinin azaltılması ve ana sayfanın yanları

- Proje sahibi yerleri deneme sitesinde görünce oyun bölümünü kalabalık buldu. Vitrinin üstündeki ve altındaki altı kare kapatıldı; bölümde üst bant, iki yan banner ve açılış penceresi kaldı. Kareler panelden (`ads.slots`) yeniden açılabilir.
- Ana sayfaya sol ve sağ dikey banner eklendi (`HOME_LEFT`, `HOME_RIGHT`, 160×600, doğrudan satış). Üst bant sayfanın en üstüne taşındı.
- Ana sayfanın yan bannerları 1400 px'ten itibaren görünür: 1440 ve 1512 px genişliğindeki dizüstü ekranlar da görür. İçerik o genişlikte 1024 px ekrandaki düzene iner.
- İki yan da boşsa yer ayrılmaz, içerik kendi genişliğinde kalır.

### Kontrast ve hız ölçümü

- Belirteç testi genişledi: saydam kart, arkasındaki her zeminle karıştırılıp ölçülür; çipler kendi soluk zemininde denetlenir. Zemin belirtecinin yazı rengi olması testle yasaktır.
- Bu test üç hata buldu: dolu yıldızlar koyu kartta görünmüyordu (1,06:1), turuncu ve kırmızı yazı soluk zeminde eşiğin altındaydı. Turuncu `#fa7a1f`, kırmızı `#f97878` oldu.
- CI'da ayrı bir iş, örnek veriyle dolu sitede Lighthouse çalıştırır. 14 sayfada kontrast hatası, dört sayfada masaüstü LCP ≥ 2,5 sn ya da CLS ≥ 0,1 işi kırar.
- Telefon profili yalnızca raporlanır: paylaşılan CI makinesinde yavaş telefon benzetimi oynaktır.

İlk ölçüm (27.12.2026, CI, örnek veri, üçer ölçümün ortancası). Kontrast ve erişilebilirlik 14 sayfada 100; CLS her yerde 0.

| Sayfa            | Masaüstü LCP | Telefon LCP | Telefon puanı |
| ---------------- | ------------ | ----------- | ------------- |
| Ana sayfa        | 384 ms       | 4 716 ms    | 81            |
| Oyun dünyası     | 325 ms       | 1 439 ms    | 91            |
| Otomobil listesi | 282 ms       | 1 217 ms    | 96            |
| Moda ilanı       | 428 ms       | 1 659 ms    | 87            |

Baloncuklar durunca ana sayfa masaüstünde 304 ms, telefonda 4 687 ms: baloncukların ölçülebilir bir bedeli yoktur, açık kalırlar.

## Sonuçlar

- CI bir iş daha çalıştırır; yığın ikinci kez kurulur. Duman testiyle aynı işe sığmaz: o iş süre sınırına yakındır.
- Geçişi olmayan tarayıcıda sayfa eskisi gibi açılır.
- Dünya sayfalarında yalnızca oyun dünyasının sponsorlu afişi reklam yeridir. Ana sayfa bu sayının dışındadır (yukarıda). Yeni yer açmak proje sahibinin kararıdır.

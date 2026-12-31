# ADR-0142: Haritada çizilen alan ve sohbette hazır sorular

- **Durum:** Kabul edildi
- **Tarih:** 31.12.2026
- **Faz:** Şaşırtan dörtlü 1

## Bağlam

Ev ve araç arayan kişi çoğu zaman idari sınırla değil, "sahilden şu yola kadar" diye düşünür. Sohbette ise ilk iletilerin çoğu aynı birkaç sorudur ve yanıtı çoğunlukla ilanda yazar.

## Karar

### Çizilen alan

- **Alan ilçe seçer, ilan değil.** İlanın kesin yeri saklanmaz ve gösterilmez (ADR-0105). Çizimin içinde merkezi kalan ilçelerin ilanları gelir; sayfa hangi ilçeler olduğunu ve ilanların ilçe merkezinde gösterildiğini yazar. Hiçbir merkez içeride değilse en yakın ilçe seçilir.
- **Alan adreste taşınır** (`draw=41.012_29.034_…`): paylaşılır, geri tuşuyla gelir, kayıtlı aramaya girer. Çizgi en çok 40 noktaya sadeleştirilir, koordinatlar üç basamaktır.
- **Kural tek yerdedir** (`@argus/config` `drawn-area`): tarayıcı çizerken ilan sayısını, API ilçeleri aynı işlevle bulur. Arama motorunda yeni alan ya da coğrafi sorgu yoktur; ilçe listesi süzgece çevrilir.
- Seçilen yer ile çizilen alan birlikte olmaz; sonra yapılan seçim geçerlidir.
- Harita yanıtı bütün ilçeleri döndürür, `area` içeridekileri söyler: yeniden çizerken dışarıdaki ilçeler de sayılır.

### Hazır sorular

- **Sorular kategoriye göre değişir** (`QUICK_REPLIES_OF`, `quickQuestions`): araçta hasar kaydı ve takas, evde aidat ve kredi, giyimde kalıp.
- **Yanıtı ilanda yazan soru satıcıya gitmez.** Orada "İlanda yazıyor" diye yanıtlanır; kişi isterse yine de sorar. İşaretlenmemiş bilgi "yok" sayılmaz, sorulur.
- **Satıcı son sorunun yanıtlarını görür.** İlanında yazanla çelişen hazır yanıt önerilmez.
- **Hazır metin iki dilde görünür:** Türkçe hazır soru, Bulgarca kullanan satıcıya kendi dilinde de yazılır. Kendi çevirilerimizdir; kullanıcı metni çevrilmez (CLAUDE.md 6.2). İleti metinle eşleşir, veritabanında yeni alan yoktur.

## Sonuçlar

- Küçük bir semt çizen kişi ilçenin tamamının ilanlarını görür. Mahalle merkezleri eklenirse aynı kural daha ince çalışır.
- Hazır metin değişirse eski iletiler yalnızca yazıldıkları dilde görünür.
- Mobil uygulama eski genel hazır cevapları kullanmaya devam eder; alanlı kayıtlı aramayı alansız açar.

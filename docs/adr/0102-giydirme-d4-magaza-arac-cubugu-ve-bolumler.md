# ADR-0102: Arayüz giydirme d4 — mağaza araç çubuğu, bölümler ve mağazaya özel kategoriler

- **Durum:** Kabul edildi
- **Tarih:** 25.12.2026
- **Faz:** Arayüz giydirme, parça d (dördüncü bölüm)

## Bağlam

Proje sahibi, Mağazalar sayfasının üstünde trendyol düzeninde bir araç çubuğu istedi: bölümler, üzerine gelince açılan gruplu panel ve "Daha Fazla Gör". Oyun ve e-pin Mağazalar'da yer almaz. Katalog ağacı (Moda, İkinci El) bu bölümlerle birebir örtüşmez; kozmetik ve süpermarket ise hiç yoktu.

## Karar

- **Bölüm kategori değildir:** on bir bölüm `departments.config.ts` içinde var olan kategorileri gruplar. Aynı kategori birden çok bölümde olabilir (saat hem Kadın'da hem Saat & Aksesuar'da). Ağaç, ilanlar ve adresler değişmez.
- **Seçenekler gerçek kategorilerdir:** her seçenek o kategorinin mağaza görünümüne (`store=1`) gider. Eksik kategoriler üç dilde eklendi ve İkinci El ile ortaktır. Markette kapatılan kategori menüden kendiliğinden düşer; seçeneği kalmayan grup ve bölüm çizilmez.
- **Yalnızca mağazaların kategorileri:** Kozmetik, Süpermarket ve iç giyim (hijyen). `STORE_ONLY_CATEGORIES` tek yerdir. Mağazası olmayan satıcı bu kategorilerde ilan açamaz, taşıyamaz, yayınlayamaz ve yenileyemez; kural API'dedir. Moderatör onayı ve satılmış ilanın stokla yeniden açılması da aynı kurala bağlıdır. Karar kategorinin ağaçtaki yerinden verilir: panelden başka anahtarla eklenen alt kategori ve markette kapalı kategori de kapsamdadır. Bu kategoriler İkinci El menüsünde, mağazasız satıcının ilan formunda, mobil ilan formunda ve fotoğraf önerisinde görünmez.
- **Bilinçli olarak yok:** takviye ve sporcu besini, bebek maması, cinsel sağlık, alkol, tütün, ilaç ve dijital kod. Önce hukuki görüş gerekir.
- **Arama:** `department=<id>` yalnızca `store=true` ile kabul edilir. Sonuçlar bölümün kategorileriyle sınırlanır; kategori sayımları bölümün gruplarını verir. Web adresi `dept=<id>`. Kayıtlı arama bölümü tutar.
- **Araç çubuğu** Mağazalar sayfasında, mağaza aramasında ve mağaza görünümündeki kategori sayfalarında durur. Bölüm adları bağlantıdır; betik olmadan da çalışır. Panel farede kısa gecikmeyle, klavye ve dokunmatikte "Kategoriler" düğmesiyle açılır; Esc kapatır ve odağı düğmeye döndürür. 1024 pikselden darda aynı içerik tam ekran penceredir.
- **"Yeni gelenler":** panel, bölümün en yeni dört fotoğraflı mağaza ürününü gösterir. Panel açılınca `/api/departments/[id]` üzerinden bir kez istenir ve bölüm başına saklanır; geç gelen yanıt başka bölümde görünmez.
- **Kategori yolu:** mağaza görünümünde "İkinci El" ve "Moda" kökü yerine "Mağazalar" yazar; sıfır ürün satan mağazada "İkinci El" yanıltıcıdır.

## Sonuçlar

- Yeni bölüm ya da seçenek yapılandırma ve çeviri işidir; kod değişmez.
- Mağazası biten satıcının yayındaki ilanı süresi dolana kadar kalır, sonra yenilenemez.
- Mağaza ürünü web'den girilir; mobil ilan formunda mağazaya özel kategori yoktur.
- Kural hangi mağaza paketi olduğuna bakmaz; etkin herhangi bir mağaza yeterlidir. Perakende mağazaya uygun paket henüz yok (paketler vasıta, emlak ve e-pin); paketin içeriği ve fiyatı proje sahibinin kararını bekler.
- Sütyen ve çorap harfli giyim bedeni yerine kendi ölçüsünü kullanır.
- Kozmetik ve gıda satışının bildirim yükümlülükleri hukukçuyla netleşmeden bu iki kök üretimde açılmamalıdır; yönetim panelinden market bazında kapatılabilir.

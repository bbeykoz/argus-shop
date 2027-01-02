# Mimari karar kayıtları (ADR)

Her önemli teknik karar burada numaralı bir dosya olarak kaydedilir. Karar değişirse eski kayıt
silinmez; durumu "Yerini aldı: ADR-XXXX" olarak güncellenir ve yeni bir kayıt yazılır.

Yeni kayıt için `0000-sablon.md` dosyasını kopyalayın.

| No                                                                            | Başlık                                                                                      | Durum        |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------ |
| [0001](0001-monorepo-ve-arac-zinciri.md)                                      | Monorepo ve araç zinciri                                                                    | Kabul edildi |
| [0002](0002-market-ve-locale-modeli.md)                                       | Market ve locale modeli                                                                     | Kabul edildi |
| [0003](0003-arama-motoru-elasticsearch.md)                                    | Arama motoru: Elasticsearch                                                                 | Kabul edildi |
| [0004](0004-s3-uyumlu-yerel-depolama.md)                                      | Yerel S3 uyumlu depolama: RustFS                                                            | Kabul edildi |
| [0005](0005-market-basina-ayri-veritabani.md)                                 | Market başına ayrı veritabanı                                                               | Kabul edildi |
| [0006](0006-kimlik-dogrulama.md)                                              | Kimlik doğrulama ve oturumlar                                                               | Kabul edildi |
| [0007](0007-kyc-ve-dogrulama-saglayicilari.md)                                | KYC seviyeleri ve doğrulama sağlayıcıları                                                   | Kabul edildi |
| [0008](0008-kisisel-veri-haklari-ve-arka-plan-isleri.md)                      | Kişisel veri hakları ve arka plan işleri                                                    | Kabul edildi |
| [0009](0009-web-bff-ve-oturum-cerezleri.md)                                   | Web BFF, oturum çerezleri ve yükleme                                                        | Kabul edildi |
| [0010](0010-katalog-ve-personel-yetkileri.md)                                 | Katalog, market kopyası, personel yetkisi                                                   | Kabul edildi |
| [0011](0011-dinamik-alan-semasi.md)                                           | Dinamik alan şeması ve doğrulama                                                            | Kabul edildi |
| [0012](0012-ilan-modeli-ve-adres-birimleri.md)                                | İlan modeli, durumlar ve adres birimleri                                                    | Kabul edildi |
| [0013](0013-ilan-fotograflari.md)                                             | İlan fotoğrafları: yükleme, işleme, sunum                                                   | Kabul edildi |
| [0014](0014-otomatik-moderasyon.md)                                           | Otomatik moderasyon: metin, OCR, kopya                                                      | Kabul edildi |
| [0015](0015-web-ilan-sihirbazi.md)                                            | Web ilan sihirbazı, fotoğraf hazırlığı                                                      | Kabul edildi |
| [0016](0016-ilan-sayfasi-favoriler-sikayet.md)                                | İlan sayfası, favoriler, kayıtlı arama, şikâyet                                             | Kabul edildi |
| [0017](0017-yonetim-paneli-oturumu.md)                                        | Yönetim paneli oturumu ve katalog ekranları                                                 | Kabul edildi |
| [0018](0018-moderasyon-ekranlari.md)                                          | İnceleme, şikâyet, kural ekranları; sayı girişi                                             | Kabul edildi |
| [0019](0019-arama-dizini-ve-senkron.md)                                       | Arama dizini, analizörler ve outbox senkronu                                                | Kabul edildi |
| [0020](0020-arama-api.md)                                                     | Arama API'si, sorgu yorumu ve süzgeç sayımları                                              | Kabul edildi |
| [0021](0021-arama-sayfalari-ve-adresler.md)                                   | Arama ve kategori sayfaları, adres yapısı                                                   | Kabul edildi |
| [0022](0022-ana-sayfa-site-haritasi-kayitli-arama-ozeti.md)                   | Ana sayfa, site haritaları, kayıtlı arama özeti                                             | Kabul edildi |
| [0023](0023-arama-performans-olcumu.md)                                       | Arama performans ölçümü (1 milyon ilan)                                                     | Kabul edildi |
| [0024](0024-mesajlasma-modeli.md)                                             | Mesajlaşma modeli, teklifler ve engelleme                                                   | Kabul edildi |
| [0025](0025-mesaj-dolandiricilik-onleme.md)                                   | Mesajlarda dolandırıcılık önleme                                                            | Kabul edildi |
| [0026](0026-gercek-zamanli-kanal.md)                                          | Gerçek zamanlı kanal: Socket.IO, bilet, çevrimiçi                                           | Kabul edildi |
| [0027](0027-mesaj-fotograflari-ve-web-mesajlasma.md)                          | Mesaj fotoğrafları ve web mesajlaşma arayüzü                                                | Kabul edildi |
| [0028](0028-bildirim-merkezi.md)                                              | Bildirim merkezi: kanallar, outbox, tercihler                                               | Kabul edildi |
| [0029](0029-mesaj-moderasyonu-ve-kvkk.md)                                     | Mesaj şikâyeti moderasyonu, mesajlarda KVKK                                                 | Kabul edildi |
| [0030](0030-siparis-durum-makinesi-ve-defter.md)                              | Sipariş durum makinesi, çift kayıtlı defter                                                 | Kabul edildi |
| [0031](0031-odeme-saglayici-adapteri.md)                                      | Ödeme sağlayıcı adapter'ı, imzalı webhook                                                   | Kabul edildi |
| [0032](0032-siparis-akisi-kargo-ve-zamanlayicilar.md)                         | Sipariş akışı, rezervasyon, kargo, zamanlayıcılar                                           | Kabul edildi |
| [0033](0033-elden-teslim-kodu-ve-kapida-odeme.md)                             | Elden teslim kodu, BG kapıda ödeme                                                          | Kabul edildi |
| [0034](0034-satici-cuzdani-para-cekme-ve-mutabakat.md)                        | Satıcı cüzdanı, para çekme, günlük mutabakat                                                | Kabul edildi |
| [0035](0035-web-guvenli-ode-ve-siparis-ekranlari.md)                          | Web Güvenli Öde, sipariş ekranları, teslim kodu                                             | Kabul edildi |
| [0036](0036-siparis-bildirimleri-hatirlatmalar-ve-cuzdan-sayfasi.md)          | Sipariş bildirimleri, hatırlatmalar, cüzdan sayfası                                         | Kabul edildi |
| [0037](0037-dijital-kod-deposu-ve-sifreleme.md)                               | Dijital kod deposu ve şifreleme                                                             | Kabul edildi |
| [0038](0038-aninda-dijital-teslim-ve-kod-ayirma.md)                           | Anında dijital teslim ve kod ayırma                                                         | Kabul edildi |
| [0039](0039-elle-dijital-teslim-ve-stok.md)                                   | Elle dijital teslim ve stok                                                                 | Kabul edildi |
| [0040](0040-hesap-satisi-ve-kazanc-bekletme.md)                               | Hesap satışı ve kazanç bekletme                                                             | Kabul edildi |
| [0041](0041-aracili-devir-ve-siparis-sohbeti.md)                              | Aracılı devir ve sipariş sohbeti                                                            | Kabul edildi |
| [0042](0042-panelden-komisyon-yonetimi.md)                                    | Panelden komisyon yönetimi                                                                  | Kabul edildi |
| [0043](0043-magaza-istatistikleri-ve-cevrimici-gizliligi.md)                  | Mağaza istatistikleri ve çevrimiçi gizliliği                                                | Kabul edildi |
| [0044](0044-uyusmazlik-acma-ve-satici-yaniti.md)                              | Uyuşmazlık açma, kanıt ve satıcı yanıtı                                                     | Kabul edildi |
| [0045](0045-uyusmazlikta-iade-kargosu.md)                                     | Uyuşmazlıkta iade kargosu ve satıcının kontrolü                                             | Kabul edildi |
| [0046](0046-hakem-karar-ve-itiraz.md)                                         | Hakem paneli, karar, kısmi iade ve itiraz                                                   | Kabul edildi |
| [0047](0047-dolandiricilik-skoru.md)                                          | Dolandırıcılık skoru ve risk incelemesi                                                     | Kabul edildi |
| [0048](0048-yaptirim-ve-dsa-bildirimi.md)                                     | Yaptırım sistemi, itiraz ve DSA bildirimi                                                   | Kabul edildi |
| [0049](0049-oltalama-korumasi.md)                                             | Oltalama koruması ve sahte alan adı izleme                                                  | Kabul edildi |
| [0050](0050-uyusmazlik-ekranlari.md)                                          | Uyuşmazlık ekranları (web)                                                                  | Kabul edildi |
| [0051](0051-yaptirim-ekranlari-ve-dsa-formu.md)                               | Yaptırım ekranları, yaptırım altındaki hesap ve DSA formu                                   | Kabul edildi |
| [0052](0052-personel-ve-kullanici-yonetimi.md)                                | Personel ve kullanıcı yönetimi                                                              | Kabul edildi |
| [0053](0053-finans-ekranlari.md)                                              | Finans ekranları                                                                            | Kabul edildi |
| [0054](0054-finans-raporlari-ve-dac7.md)                                      | Finans raporları ve DAC7                                                                    | Kabul edildi |
| [0055](0055-komisyon-faturasi-ve-e-fatura.md)                                 | Komisyon faturası ve e-fatura adapter'ı                                                     | Kabul edildi |
| [0056](0056-doping-ve-vitrin.md)                                              | Doping ve vitrin paketleri                                                                  | Kabul edildi |
| [0057](0057-kurumsal-magaza-abonelikleri.md)                                  | Kurumsal mağaza abonelikleri                                                                | Kabul edildi |
| [0058](0058-magaza-kredisi-ve-calisanlar.md)                                  | Mağaza kredisi ve çalışanlar                                                                | Kabul edildi |
| [0059](0059-reklam-alanlari.md)                                               | Reklam alanları                                                                             | Kabul edildi |
| [0060](0060-arac-ve-emlak-kaporasi.md)                                        | Araç ve emlak kaporası                                                                      | Kabul edildi |
| [0061](0061-puan-ve-yorumlar.md)                                              | Puan ve yorumlar                                                                            | Kabul edildi |
| [0062](0062-destek-talepleri-ve-canli-destek.md)                              | Destek talepleri ve canlı destek                                                            | Kabul edildi |
| [0063](0063-analitik-panosu.md)                                               | Analitik panosu                                                                             | Kabul edildi |
| [0064](0064-panelden-market-ayarlari.md)                                      | Panelden düzenlenen market ayarları                                                         | Kabul edildi |
| [0065](0065-dsa-seffaflik-raporu-ve-ceza-bagi.md)                             | DSA şeffaflık raporu, bildirim–yaptırım bağı ve yorum gizleme gerekçesi                     | Kabul edildi |
| [0066](0066-yasal-metinler-ve-yeniden-onay.md)                                | Yasal metinler, sürüm yayımı ve yeniden onay                                                | Kabul edildi |
| [0067](0067-mobil-temel.md)                                                   | Mobil temel: gezinme, oturum, market ve biyometrik kilit                                    | Kabul edildi |
| [0068](0068-mobil-kesif.md)                                                   | Mobil keşif: ana sayfa, arama, ilan ayrıntısı ve favoriler                                  | Kabul edildi |
| [0069](0069-mobil-suzgec-ve-konum.md)                                         | Mobil özellik süzgeçleri ve yakındakiler                                                    | Kabul edildi |
| [0070](0070-fotograftan-ilan-onerisi.md)                                      | Fotoğraftan ilan önerisi                                                                    | Kabul edildi |
| [0071](0071-mobil-hizli-ilan.md)                                              | Mobil hızlı ilan                                                                            | Kabul edildi |
| [0072](0072-expo-push-ve-uygulama-baglantilari.md)                            | Expo push ve uygulama bağlantıları                                                          | Kabul edildi |
| [0073](0073-mobil-mesajlasma-ve-gercek-zamanli-kanal.md)                      | Mobil mesajlaşma ve gerçek zamanlı kanal                                                    | Kabul edildi |
| [0074](0074-mobil-push-bildirim-ve-derin-baglanti.md)                         | Mobil push, bildirim ekranları ve derin bağlantılar                                         | Kabul edildi |
| [0075](0075-mobil-siparisler-ve-elden-teslim.md)                              | Mobil siparişler, elden teslim ve yaptırım bandı                                            | Kabul edildi |
| [0076](0076-mobil-guvenli-ode.md)                                             | Mobilde Güvenli Öde ile satın alma                                                          | Kabul edildi |
| [0077](0077-onbellek-metrik-ve-sorgu-analizi.md)                              | Önbellek başlıkları, metrikler ve sorgu analizi                                             | Kabul edildi |
| [0078](0078-yuk-testi-ve-darbogazlar.md)                                      | Yük testi araçları ve ilk darboğazlar                                                       | Kabul edildi |
| [0079](0079-bagimlilik-ve-kod-taramasi.md)                                    | Bağımlılık, gizli anahtar, kod ve imaj taraması                                             | Kabul edildi |
| [0080](0080-guvenlik-basliklari-ve-zap.md)                                    | Güvenlik başlıkları (nonce'lu CSP) ve OWASP ZAP taraması                                    | Kabul edildi |
| [0081](0081-cloudflare-kenar-guvenligi.md)                                    | Cloudflare kenar güvenliği ve gerçek istemci IP'si                                          | Kabul edildi |
| [0082](0082-veritabani-yedegi-pgbackrest.md)                                  | Veritabanı yedeği: pgBackRest ve geri yükleme tatbikatı                                     | Kabul edildi |
| [0083](0083-kilitli-kasa-ve-felaket-kurtarma.md)                              | Kilitli kasa dökümü ve felaket kurtarma                                                     | Kabul edildi |
| [0084](0084-magaza-hazirligi.md)                                              | Mağaza hazırlığı ve uygulama içi hesap silme                                                | Kabul edildi |
| [0085](0085-ortak-is-kurallari.md)                                            | Web ve mobilin ortak iş kuralları                                                           | Kabul edildi |
| [0086](0086-arka-plan-bakim-isleri.md)                                        | Arka plan bakım işleri                                                                      | Kabul edildi |
| [0087](0087-anahtar-dondurme-ve-tatil-takvimi.md)                             | Dijital kod anahtarı döndürme ve resmî tatil takvimi                                        | Kabul edildi |
| [0088](0088-iban-tekilligi-video-meta-verisi-ve-uyusmazlik-disa-aktarimi.md)  | IBAN tekilliği, video meta verisi ve uyuşmazlık dışa aktarımı                               | Kabul edildi |
| [0089](0089-gecici-oturum-hatasi-ve-yedek-kod-yenileme.md)                    | Geçici oturum hatası ve yedek kod yenileme                                                  | Kabul edildi |
| [0090](0090-ilk-baglanista-esitleme-ve-hidrasyon-oncesi-gonderim.md)          | Canlı sohbette ilk bağlanışta eşitleme ve hidrasyon öncesi gönderim                         | Kabul edildi |
| [0091](0091-mobil-satici-profili-son-gezilenler-ve-kayitli-aramalar.md)       | Mobil satıcı profili, son gezilenler ve kayıtlı aramalar                                    | Kabul edildi |
| [0092](0092-mobil-ilanlarim-ve-taslaga-devam.md)                              | Mobil İlanlarım ve taslağa devam                                                            | Kabul edildi |
| [0093](0093-mobil-baglantilar-tam-ekran-gorsel-ve-pazarlar-arasi-baglanti.md) | Mobil bağlantılar, tam ekran görsel ve pazarlar arası bağlantı                              | Kabul edildi |
| [0094](0094-arayuz-giydirme-kabuk-ve-dunyalar.md)                             | Arayüz giydirme: tek kabuk, dört dünya ve dünya seçimi                                      | Kabul edildi |
| [0095](0095-giydirme-b1-vasita-emlak-liste.md)                                | Arayüz giydirme: vasıta ve emlak listesi (tablo, önizleme, karşılaştırma)                   | Kabul edildi |
| [0096](0096-giydirme-b2-vasita-emlak-detay.md)                                | Arayüz giydirme: vasıta ve emlak ilan sayfası (üç sütun, şema, donanım, fiyat geçmişi)      | Kabul edildi |
| [0097](0097-giydirme-c-ikinci-el.md)                                          | Arayüz giydirme: ikinci el dünyası (ürün kartı, Hızlı bak, mega menü, ürün sayfası)         | Kabul edildi |
| [0098](0098-giydirme-c2-ikinci-el-katalog-ve-menu.md)                         | Arayüz giydirme c2: ikinci el kataloğu, dolap mega menüsü, karışık keşif ızgarası           | Kabul edildi |
| [0099](0099-giydirme-d1-magazalar-ve-takip.md)                                | Arayüz giydirme d1: mağaza dünyası, mağaza sinyalleri ve takip                              | Kabul edildi |
| [0100](0100-giydirme-d2-sepet-ve-tek-odeme.md)                                | Arayüz giydirme d2: sepet ve tek ödemeyle çok sipariş                                       | Kabul edildi |
| [0101](0101-giydirme-d3-magaza-stok-ve-raflar.md)                             | Arayüz giydirme d3: mağaza stoğu, Çok Satanlar ve Fiyatı Düşenler                           | Kabul edildi |
| [0102](0102-giydirme-d4-magaza-arac-cubugu-ve-bolumler.md)                    | Arayüz giydirme d4: mağaza araç çubuğu, bölümler ve mağazaya özel kategoriler               | Kabul edildi |
| [0103](0103-giydirme-d5-ziyaretci-sepeti-ve-perakende.md)                     | Arayüz giydirme d5: ziyaretçi sepeti, mobil sepet ve perakende mağaza paketi                | Kabul edildi |
| [0104](0104-giydirme-b3-vasita-secim-ve-arac-cubugu.md)                       | Arayüz giydirme b3: vasıta listesi, marka/seri/model seçimi ve araç çubuğu                  | Kabul edildi |
| [0105](0105-giydirme-b4-emlak-paneli-ve-harita.md)                            | Arayüz giydirme b4: emlak türleri, arama paneli ve harita                                   | Kabul edildi |
| [0106](0106-giydirme-e1-oyun-katalogu-ve-afisler.md)                          | Arayüz giydirme e1: oyun kataloğu, afişler ve Tüm Oyunlar                                   | Kabul edildi |
| [0107](0107-giydirme-e2-oyun-karti-ve-oyun-sayfasi.md)                        | Arayüz giydirme e2: teslim süresi, oyun kartı ve oyun sayfası                               | Kabul edildi |
| [0108](0108-giydirme-e3-oyun-ilani-ve-soru-cevap.md)                          | Arayüz giydirme e3: oyun ilanı sayfası ve herkese açık Soru-Cevap                           | Kabul edildi |
| [0109](0109-deneme-sunucusu.md)                                               | Deneme sunucusu ve GitHub'da derlenen imajlar                                               | Kabul edildi |
| [0110](0110-giydirme-son.md)                                                  | Arayüz giydirme son: geçişler, öneriler, telefon menüsü, reklam işaretleri, ölçüm           | Kabul edildi |
| [0111](0111-gorsel-duzeltmeler.md)                                            | Görsel düzeltmeler: renkli kategoriler, telefonda süzgeç, bulunamayan sayfa                 | Kabul edildi |
| [0112](0112-gorsel-dolu-sayfalar.md)                                          | Dolu sayfalar: ilan sayfası düzeni, koyu dijital kategori, giriş panosu, alt bilgi          | Kabul edildi |
| [0113](0113-gercek-fotograflar-ve-hesap-ozeti.md)                             | Örnek ilanlarda gerçek fotoğraf, hesap özeti ve kapak görselleri                            | Kabul edildi |
| [0114](0114-magazalar-yazi-cubugu.md)                                         | Mağazalar çubuğu yazıyla, kısayollar yuvarlak                                               | Kabul edildi |
| [0115](0115-ana-sayfa-afisi.md)                                               | Ana sayfanın kayan afişi market ayarıdır                                                    | Kabul edildi |
| [0116](0116-acik-tema.md)                                                     | Gerçek açık tema, uzay grisi varsayılan kalır                                               | Kabul edildi |
| [0117](0117-panel-ozeti.md)                                                   | Panel özeti bekleyen işleri gösterir, menü başlıklara ayrılır                               | Kabul edildi |
| [0118](0118-fiyat-gostergesi-kredi-ve-beden.md)                               | Fiyat göstergesi, kredi hesaplama ve beden tablosu                                          | Kabul edildi |
| [0119](0119-indirim-kuponlari.md)                                             | Mağaza ve Argus kuponları, indirimi kimin karşıladığı                                       | Kabul edildi |
| [0120](0120-arkadas-daveti.md)                                                | Arkadaş daveti: iki tarafa komisyondan karşılanan kupon                                     | Kabul edildi |
| [0121](0121-google-ve-apple-ile-giris.md)                                     | Google ve Apple ile giriş: hesap şifre sorulmadan bağlanmaz                                 | Kabul edildi |
| [0122](0122-haftalik-bulten.md)                                               | Haftalık bülten: yalnızca izinli üyelere, tek dokunuşla çıkış                               | Kabul edildi |
| [0123](0123-ilan-videosu.md)                                                  | İlan videosu: sunucuda dönüştürme, ilandan ayrı onay                                        | Kabul edildi |
| [0124](0124-fotografla-arama.md)                                              | Fotoğrafla arama: kendi sunucumuzda küçük görsel model                                      | Kabul edildi |
| [0125](0125-satis-ozeti.md)                                                   | Satış özeti: ilan başına günlük görüntüleme ve satıcının sayıları                           | Kabul edildi |
| [0126](0126-adres-defteri.md)                                                 | Adres defteri: şifreli kayıtlı adresler, sipariş kendi kopyasını taşır                      | Kabul edildi |
| [0127](0127-kurumsal-sayfalar.md)                                             | Kurumsal sayfalar; şirket bilgisi panelden, boş alan gösterilmez                            | Kabul edildi |
| [0128](0128-ornek-arac-ilanlari.md)                                           | Örnek ilan fotoğrafındaki üründür; yeniden çalıştırma eski örnekleri yeniler                | Kabul edildi |
| [0129](0129-satici-seviyeleri.md)                                             | Satıcı seviyeleri satış, teslim oranı ve puandan hesaplanır; saklanmaz                      | Kabul edildi |
| [0130](0130-favorilere-ozel-fiyat.md)                                         | Satıcı favorileyenlere süreli fiyat verir; kimlikleri görmez, kabul bilinen tekliftir       | Kabul edildi |
| [0131](0131-haftanin-firsatlari.md)                                           | Bütün dünyalarda bu hafta fiyatı gerçekten düşen ilanlar; geri sayım ve ücretli yer yok     | Kabul edildi |
| [0132](0132-emlak-endeksi.md)                                                 | Konutun ortanca m² fiyatı il ve ilçe bazında; istenen fiyattır, dış harita ve veri yok      | Kabul edildi |
| [0133](0133-satici-takibi.md)                                                 | Mağazası olmayan satıcı da takip edilir; tek özet, sınırlı akış, takip edenler gizli        | Kabul edildi |
| [0134](0134-alim-ilani.md)                                                    | Alıcı aradığını yazar, satıcı ilanını önerir; serbest metinli teklif yok                    | Kabul edildi |
| [0135](0135-ilk-bakis.md)                                                     | Paylaşım görseli sitede çizilir, bütçe sabit duraklıdır, mağaza rafında ev ve araç yok      | Kabul edildi |
| [0136](0136-tatil-modu.md)                                                    | Satıcı dönüş gününü seçer; ilan listeden çıkar, satılmaz, dönünce haber verilir             | Kabul edildi |
| [0137](0137-fotografli-yorum.md)                                              | Yoruma en çok 4 fotoğraf; yazısı taranır, ürün sayfasında alıcı fotoğrafları görünür        | Kabul edildi |
| [0138](0138-beden-renk-secenekleri.md)                                        | Seçenek ilanın altında; ilan stoğu toplamı; sepette ve siparişte seçenek ayrı satır         | Kabul edildi |
| [0139](0139-excel-ile-toplu-yukleme.md)                                       | Şablon kategoriden; dosya saklanmaz, ürünler taslak olur; ürün kodu satıcıda tek            | Kabul edildi |
| [0140](0140-ilan-numarasi-ve-teslim-suresi.md)                                | İlan numarası diziden; aramada numara en üstte; oyunda teslim süresine göre sıralama        | Kabul edildi |
| [0141](0141-garajim.md)                                                       | Değer benzer ilanlardan, haftada bir kayıt; plaka ve adres sorulmaz; ilana tek dokunuş      | Kabul edildi |
| [0142](0142-haritada-ciz-ve-hazir-sorular.md)                                 | Çizilen alan ilçe merkezleriyle; yanıtı ilanda olan hazır soru satıcıya gitmez              | Kabul edildi |
| [0143](0143-camina-as-ve-birlikte-secelim.md)                                 | Afiş tarayıcıdan basılır, karekod kısa adres; oylama üyeliksiz, süreli, anahtar çerezde     | Kabul edildi |
| [0144](0144-coklu-alim-indirimi.md)                                           | Kod yok, sepette kendiliğinden; bedava ürünün tutarı gruba bölünür, sipariş sıfır olmaz     | Kabul edildi |
| [0145](0145-kombin-yap.md)                                                    | Yalnızca mağaza ürünleri, kombin adreste saklanır; kayıt ve yeni API yok                    | Kabul edildi |
| [0146](0146-ilan-notu-ve-trend-aramalar.md)                                   | Not favorinin alanı; trend kelime kişi sayısıyla; hesap listelerinde bellekte arama         | Kabul edildi |
| [0147](0147-aylik-arac-masrafi.md)                                            | Tarayıcıda hesap; yakıt, vergi ve sigorta tutarları market ayarı, sonuç tahminidir          | Kabul edildi |
| [0148](0148-takas-masasi.md)                                                  | Takas bir teklif türü; kabul ödeme açmaz, tutar fiyat değil farktır                         | Kabul edildi |
| [0149](0149-ev-gezme-randevusu.md)                                            | Satıcı saat açar, alıcı seçer, anında kesinleşir; adres yalnızca randevu alana              | Kabul edildi |
| [0150](0150-bedenim-gizleme-hikaye-ve-skin-asinmasi.md)                       | Beden ve gizlenenler çerezde; hikâye kartını sunucu çizer; skin aşınması ilan alanı         | Kabul edildi |
| [0151](0151-excel-ile-fiyat-ve-stok.md)                                       | Ürünler dosyayla iner, yeni değerler yüklenir; eski adet satış kilididir, geri alma dosyası | Kabul edildi |
| [0152](0152-bedene-fiyat-renge-fotograf.md)                                   | İlanın fiyatı en ucuz seçeneğindir, ötekiler fark ekler; fotoğraf bir renge bağlanır        | Kabul edildi |
| [0153](0153-sss-panelden.md)                                                  | Hazır sorular dosyada kalır, panel farkı saklar; değerler metne adıyla yazılır              | Kabul edildi |

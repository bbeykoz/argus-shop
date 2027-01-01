# ADR-0145: Kombin yap

- **Durum:** Kabul edildi
- **Tarih:** 01.01.2027
- **Faz:** Yeni paket (çoklu alım ve kombin)

## Bağlam

Modada alıcı tek parçaya değil, birlikte duran parçalara bakar. Rakiplerde kombin, mağazanın hazırladığı sabit bir listedir. Argus'ta alıcının kendi kombinini kurması ve tek seferde sepete atması istendi.

## Karar

- **Yalnızca mağaza ürünleri.** Kombin sepete gider; sepet de yalnızca mağaza ürünü alır. Parçalar ve kategorileri `outfits.config.ts` dosyasındadır.
- **Kayıt yok, kombin adreste.** Parçaların ilan kimlikleri sorguda durur. Paylaşılan bağlantı üyelik gerektirmeden aynı kombini açar; satıştan kalkan parçanın yerine en beğenilen ürün gelir. Yeni tablo ve API yoktur.
- **Karıştırma tarayıcıdadır.** Bütçeye sığan rastgele kombin aranır; yoksa en ucuz kombin gelir ve bütçeyi ne kadar aştığı yazar. Öneri yapay zekâ gibi sunulmaz.
- **Kampanya kazancı** sepetin kullandığı hesapla (`splitMultiBuy`) gösterilir; kesin tutar sepettedir.
- **Arkadaşa sorma** var olan oylamayı (ADR-0143) kullanır.

## Sonuçlar

- Renk uyumu önerilmez: renk ilanda zorunlu alan değildir.
- Elbise kombine girmez, çünkü iki parçanın yerini tutar.
- Her rafta en beğenilen 16 ürün vardır; listede olmayan ürün, sayfasındaki "Bununla kombin yap" ile rafa girer.

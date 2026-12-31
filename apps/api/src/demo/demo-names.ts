/**
 * Örnek ilanların ürün adları: "Ampul ve LED" gibi kategori adı bir ilan başlığı olamaz. İlanlar
 * adları sırayla kullanır; ad, o kategorinin fotoğraf konusuyla aynı ürünü anlatır.
 */
const NAMES: readonly (readonly [key: string, tr: readonly string[], bg: readonly string[]])[] = [
  [
    'secondHand.electronics.accessories.cases',
    ['Deri kapaklı telefon kılıfı', 'Şeffaf telefon kılıfı', 'Temperli cam ekran koruyucu'],
    ['Кожен калъф за телефон', 'Прозрачен калъф за телефон', 'Протектор от закалено стъкло'],
  ],
  [
    'secondHand.electronics.accessories.chargers',
    ['USB-C hızlı şarj kablosu', '65 W şarj adaptörü', 'Örgülü şarj kablosu 2 m'],
    ['USB-C кабел за бързо зареждане', 'Зарядно 65 W', 'Плетен кабел 2 м'],
  ],
  [
    'secondHand.electronics.accessories.input',
    ['Kablosuz klavye', 'Mekanik klavye', 'Klavye ve fare seti'],
    ['Безжична клавиатура', 'Механична клавиатура', 'Комплект клавиатура и мишка'],
  ],
  [
    'secondHand.electronics.accessories.powerbanks',
    ['Powerbank 20.000 mAh', 'İnce powerbank 10.000 mAh', 'Hızlı şarjlı powerbank'],
    [
      'Външна батерия 20 000 mAh',
      'Тънка външна батерия 10 000 mAh',
      'Външна батерия с бързо зареждане',
    ],
  ],
  [
    'secondHand.electronics.accessories.storage',
    ['Taşınabilir disk 1 TB', 'Harici SSD 500 GB', 'Masaüstü sabit disk 2 TB'],
    ['Външен диск 1 TB', 'Външен SSD 500 GB', 'Твърд диск 2 TB'],
  ],
  [
    'secondHand.electronics.audio',
    ['Kulak üstü kulaklık', 'Gürültü engelleyen kulaklık', 'Stüdyo kulaklığı'],
    ['Слушалки с микрофон', 'Слушалки с шумопотискане', 'Студийни слушалки'],
  ],
  [
    'secondHand.electronics.cameras',
    ['Aynasız fotoğraf makinesi', 'DSLR fotoğraf makinesi', 'Filmli fotoğraf makinesi'],
    ['Безогледален фотоапарат', 'Огледален фотоапарат', 'Лентов фотоапарат'],
  ],
  [
    'secondHand.electronics.climate.airConditioners',
    ['Inverter klima 12.000 BTU', 'Salon tipi klima', 'Klima 9.000 BTU'],
    ['Инверторен климатик 12 000 BTU', 'Колонен климатик', 'Климатик 9 000 BTU'],
  ],
  [
    'secondHand.electronics.climate.fans',
    ['Ayaklı vantilatör', 'Masa vantilatörü', 'Metal gövdeli vantilatör'],
    ['Вентилатор на стойка', 'Настолен вентилатор', 'Метален вентилатор'],
  ],
  [
    'secondHand.electronics.climate.heaters',
    ['Yağlı radyatör', 'Elektrikli ısıtıcı 2000 W', 'Döküm radyatör'],
    ['Маслен радиатор', 'Електрическа печка 2000 W', 'Чугунен радиатор'],
  ],
  [
    'secondHand.electronics.computers',
    ['dizüstü bilgisayar 15,6 inç', 'ultrabook 14 inç', 'iş bilgisayarı 16 GB'],
    ['лаптоп 15,6 инча', 'ултрабук 14 инча', 'бизнес лаптоп 16 GB'],
  ],
  [
    'secondHand.electronics.consoles',
    ['Oyun konsolu ve iki kol', 'Oyun kolu', 'Retro oyun konsolu'],
    ['Игрова конзола с два джойстика', 'Джойстик', 'Ретро конзола'],
  ],
  [
    'secondHand.electronics.gaming',
    ['Kablosuz oyun kolu', 'Oyuncu kolu seti', 'Titreşimli oyun kolu'],
    ['Безжичен геймпад', 'Комплект геймпади', 'Геймпад с вибрация'],
  ],
  [
    'secondHand.electronics.monitors',
    ['27 inç monitör', '24 inç IPS monitör', 'Kavisli monitör 32 inç'],
    ['Монитор 27 инча', 'IPS монитор 24 инча', 'Извит монитор 32 инча'],
  ],
  [
    'secondHand.electronics.personalCare.epilators',
    ['Kablosuz epilasyon aleti', 'Epilasyon aleti seti', 'Islak kuru epilatör'],
    ['Безжичен епилатор', 'Комплект епилатор', 'Епилатор за мокро и сухо'],
  ],
  [
    'secondHand.electronics.personalCare.hairDryers',
    [
      'Saç kurutma makinesi 2200 W',
      'Seyahat boyu saç kurutma makinesi',
      'İyonik saç kurutma makinesi',
    ],
    ['Сешоар 2200 W', 'Сешоар за път', 'Йонен сешоар'],
  ],
  [
    'secondHand.electronics.personalCare.shavers',
    ['Şarjlı tıraş makinesi', 'Sakal düzeltici', 'Döner başlıklı tıraş makinesi'],
    ['Акумулаторна самобръсначка', 'Тример за брада', 'Ротационна самобръсначка'],
  ],
  [
    'secondHand.electronics.personalCare.stylers',
    ['Saç düzleştirici', 'Saç maşası 25 mm', 'Seramik düzleştirici'],
    ['Преса за коса', 'Маша за коса 25 мм', 'Керамична преса'],
  ],
  [
    'secondHand.electronics.printers',
    ['Tanklı yazıcı', 'Lazer yazıcı', 'Çok işlevli yazıcı'],
    ['Принтер с резервоари', 'Лазерен принтер', 'Многофункционален принтер'],
  ],
  [
    'secondHand.electronics.smallAppliances.blenders',
    ['Sürahi blender', 'El blenderı', 'Hamur mikseri'],
    ['Блендер с кана', 'Ръчен блендер', 'Планетарен миксер'],
  ],
  [
    'secondHand.electronics.smallAppliances.coffee',
    ['Espresso makinesi', 'Filtre kahve makinesi', 'Türk kahvesi makinesi'],
    ['Еспресо машина', 'Кафемашина с филтър', 'Машина за турско кафе'],
  ],
  [
    'secondHand.electronics.smallAppliances.fryers',
    ['Hava fritözü 5 litre', 'Elektrikli ızgara', 'Tost makinesi'],
    ['Еър фрайър 5 литра', 'Електрически грил', 'Тостер'],
  ],
  [
    'secondHand.electronics.smallAppliances.irons',
    ['Buharlı ütü 2400 W', 'Seyahat ütüsü', 'Buhar kazanlı ütü'],
    ['Парна ютия 2400 W', 'Ютия за път', 'Парогенератор'],
  ],
  [
    'secondHand.electronics.smallAppliances.vacuums',
    ['Torbasız süpürge', 'Dikey şarjlı süpürge', 'Elektrikli süpürge 800 W'],
    ['Прахосмукачка без торба', 'Вертикална прахосмукачка', 'Прахосмукачка 800 W'],
  ],
  [
    'secondHand.electronics.tablets',
    ['10 inç tablet 64 GB', 'Kalemli tablet', '11 inç tablet 128 GB'],
    ['Таблет 10 инча 64 GB', 'Таблет с писалка', 'Таблет 11 инча 128 GB'],
  ],
  [
    'secondHand.electronics.tv',
    ['55 inç 4K televizyon', '43 inç akıllı televizyon', '50 inç televizyon'],
    ['Телевизор 55 инча 4K', 'Смарт телевизор 43 инча', 'Телевизор 50 инча'],
  ],
  [
    'secondHand.electronics.wearables',
    ['Akıllı saat', "GPS'li spor saati", 'Çelik kordonlu akıllı saat'],
    ['Смарт часовник', 'Спортен часовник с GPS', 'Смарт часовник със стоманена каишка'],
  ],
  [
    'secondHand.hobby.art.canvas',
    ['Tuval seti 5 parça', 'Suluboya kâğıdı', 'Şövale ve tuval'],
    ['Комплект платна 5 броя', 'Хартия за акварел', 'Статив и платно'],
  ],
  [
    'secondHand.hobby.art.knitting',
    ['El örgüsü yün', 'Örgü şişi ve yumak seti', 'Kalın örgü ipi'],
    ['Ръчно плетена вълна', 'Куки и прежда', 'Дебела прежда'],
  ],
  [
    'secondHand.hobby.art.paints',
    ['Suluboya seti', 'Akrilik boya 12 renk', 'Fırça seti'],
    ['Комплект акварелни бои', 'Акрилни бои 12 цвята', 'Комплект четки'],
  ],
  [
    'secondHand.hobby.ballSports.basketball',
    ['Basketbol topu 7 numara', 'Basketbol potası', 'Deri basketbol topu'],
    ['Баскетболна топка №7', 'Баскетболен кош', 'Кожена баскетболна топка'],
  ],
  [
    'secondHand.hobby.ballSports.football',
    ['Maç topu 5 numara', 'Halı saha topu', 'Antrenman topu'],
    ['Футболна топка №5', 'Топка за мини футбол', 'Тренировъчна топка'],
  ],
  [
    'secondHand.hobby.ballSports.rackets',
    ['Tenis raketi', "Tenis topu 4'lü", 'Raket ve çanta'],
    ['Тенис ракета', 'Тенис топки 4 броя', 'Ракета с калъф'],
  ],
  [
    'secondHand.hobby.ballSports.volleyball',
    ['Voleybol topu', 'Plaj voleybolu topu', 'Voleybol filesi'],
    ['Волейболна топка', 'Топка за плажен волейбол', 'Волейболна мрежа'],
  ],
  [
    'secondHand.hobby.bikes',
    ['Şehir bisikleti 28 jant', 'Dağ bisikleti 21 vites', 'Katlanır bisiklet'],
    ['Градски велосипед 28 цола', 'Планински велосипед 21 скорости', 'Сгъваем велосипед'],
  ],
  [
    'secondHand.hobby.boardGames',
    ['Ahşap satranç takımı', 'Kutu oyunu', '1000 parça puzzle'],
    ['Дървен шах', 'Настолна игра', 'Пъзел 1000 части'],
  ],
  [
    'secondHand.hobby.bookTypes.children',
    ['Resimli masal kitabı', 'Çocuk kitabı seti', 'Boyama kitabı'],
    ['Илюстрована книга с приказки', 'Комплект детски книги', 'Книжка за оцветяване'],
  ],
  [
    'secondHand.hobby.bookTypes.comics',
    ['Çizgi roman cildi', 'Manga seti', 'Eski çizgi roman sayıları'],
    ['Том комикси', 'Комплект манга', 'Стари броеве комикси'],
  ],
  [
    'secondHand.hobby.bookTypes.exam',
    ['Matematik soru bankası', 'Deneme sınavı seti', 'Ders kitabı takımı'],
    ['Сборник по математика', 'Пробни изпити', 'Комплект учебници'],
  ],
  [
    'secondHand.hobby.bookTypes.fiction',
    ['Klasik roman seti', 'Polisiye roman', 'Dünya edebiyatı seçkisi'],
    ['Комплект класически романи', 'Криминален роман', 'Световна литература'],
  ],
  [
    'secondHand.hobby.bookTypes.foreign',
    ['İngilizce roman', 'Almanca hikâye kitabı', 'İngilizce klasikler'],
    ['Роман на английски', 'Книга с разкази на немски', 'Английска класика'],
  ],
  [
    'secondHand.hobby.books',
    ['Kitap kolisi 20 adet', 'Ciltli ansiklopedi', 'Tarih kitapları'],
    ['Кашон книги 20 броя', 'Енциклопедия с твърди корици', 'Книги по история'],
  ],
  [
    'secondHand.hobby.camping.gear',
    ['Kamp ocağı', 'Kamp sandalyesi', 'Kamp feneri'],
    ['Туристически котлон', 'Къмпинг стол', 'Къмпинг фенер'],
  ],
  [
    'secondHand.hobby.camping.sleeping',
    ['Uyku tulumu -5 °C', 'Şişme mat', 'Kamp matı'],
    ['Спален чувал -5 °C', 'Надуваема постелка', 'Къмпинг постелка'],
  ],
  [
    'secondHand.hobby.camping.tents',
    ['4 kişilik çadır', '2 kişilik dağcı çadırı', 'Otomatik çadır'],
    ['Палатка за 4 души', 'Планинска палатка за 2 души', 'Саморазгъваща се палатка'],
  ],
  [
    'secondHand.hobby.collectibles',
    ['Eski para koleksiyonu', 'Pul koleksiyonu', 'Antika cep saati'],
    ['Колекция стари монети', 'Колекция марки', 'Стар джобен часовник'],
  ],
  [
    'secondHand.hobby.fitness.accessories',
    ['Direnç bandı seti', 'Atlama ipi', 'Ağırlık eldiveni'],
    ['Комплект ластици', 'Въже за скачане', 'Ръкавици за тежести'],
  ],
  [
    'secondHand.hobby.fitness.cardio',
    ['Koşu bandı', 'Kondisyon bisikleti', 'Katlanır koşu bandı'],
    ['Бягаща пътека', 'Велоергометър', 'Сгъваема бягаща пътека'],
  ],
  [
    'secondHand.hobby.fitness.weights',
    ['Dambıl seti 20 kg', 'Halter ve plaka seti', 'Ayarlı dambıl'],
    ['Комплект дъмбели 20 кг', 'Лост с дискове', 'Регулируем дъмбел'],
  ],
  [
    'secondHand.hobby.fitness.yoga',
    ['Yoga matı 6 mm', 'Pilates topu', 'Kaymaz yoga matı'],
    ['Постелка за йога 6 мм', 'Топка за пилатес', 'Нехлъзгаща се постелка'],
  ],
  [
    'secondHand.hobby.gifts',
    ['Kurdeleli hediye kutusu', 'Doğum günü hediyesi', 'Hediye paketi'],
    ['Подаръчна кутия с панделка', 'Подарък за рожден ден', 'Подаръчен пакет'],
  ],
  [
    'secondHand.hobby.instruments',
    ['Akustik gitar', 'Elektro gitar', 'Dijital piyano'],
    ['Акустична китара', 'Електрическа китара', 'Дигитално пиано'],
  ],
  [
    'secondHand.hobby.party',
    ['Balon seti 50 adet', 'Doğum günü süsleri', 'Parti hediyelikleri'],
    ['Комплект балони 50 броя', 'Украса за рожден ден', 'Парти подаръци'],
  ],
  [
    'secondHand.hobby.sports',
    ['Kayak takımı', 'Kaykay', 'Tırmanış ipi'],
    ['Комплект ски', 'Скейтборд', 'Въже за катерене'],
  ],
  [
    'secondHand.hobby.stationery.notebooks',
    ['Deri kapaklı defter', 'Haftalık ajanda', 'Çizgisiz defter'],
    ['Тефтер с кожена корица', 'Седмичен органайзер', 'Тетрадка без линии'],
  ],
  [
    'secondHand.hobby.stationery.office',
    ['Masa düzenleyici', 'Zımba ve delgeç', 'Dosya seti'],
    ['Органайзер за бюро', 'Телбод и перфоратор', 'Комплект папки'],
  ],
  [
    'secondHand.hobby.stationery.pens',
    ['Dolma kalem', 'Kuru boya 24 renk', 'Çizim kalemi seti'],
    ['Писалка', 'Цветни моливи 24 цвята', 'Комплект моливи за рисуване'],
  ],
  [
    'secondHand.hobby.stationery.school',
    ['Okul kırtasiye seti', 'Kalem kutusu', 'Boya kalemi seti'],
    ['Комплект за училище', 'Несесер', 'Комплект цветни моливи'],
  ],
  [
    'secondHand.hobby.toyTypes.building',
    ['Ahşap blok seti', 'Yapı blokları 200 parça', 'Renkli bloklar'],
    ['Дървени блокчета', 'Конструктор 200 части', 'Цветни блокчета'],
  ],
  [
    'secondHand.hobby.toyTypes.dolls',
    ['Bez bebek', 'Porselen bebek', 'Oyuncak bebek ve kıyafetleri'],
    ['Парцалена кукла', 'Порцеланова кукла', 'Кукла с дрешки'],
  ],
  [
    'secondHand.hobby.toyTypes.educational',
    ['Ahşap eğitici oyuncak', 'Sayı ve harf seti', 'Zekâ küpü'],
    ['Дървена образователна играчка', 'Комплект букви и цифри', 'Логически куб'],
  ],
  [
    'secondHand.hobby.toyTypes.plush',
    ['Peluş ayı', 'Büyük boy ayıcık', 'Peluş oyuncak seti'],
    ['Плюшено мече', 'Голямо мече', 'Комплект плюшени играчки'],
  ],
  [
    'secondHand.hobby.toyTypes.vehicles',
    ['Metal model araba', 'Oyuncak araba seti', 'Koleksiyon model araba'],
    ['Метална количка', 'Комплект колички', 'Колекционерски модел кола'],
  ],
  [
    'secondHand.hobby.toys',
    ['Oyuncak kutusu', 'Ahşap oyuncak seti', 'Karışık oyuncaklar'],
    ['Кутия с играчки', 'Комплект дървени играчки', 'Разни играчки'],
  ],
  [
    'secondHand.home.appliances',
    ['Ankastre fırın', 'Çamaşır makinesi 9 kg', 'Buzdolabı No-Frost'],
    ['Фурна за вграждане', 'Пералня 9 кг', 'Хладилник No-Frost'],
  ],
  [
    'secondHand.home.decor',
    ['Duvar rafı ve bitki', 'Seramik vazo', 'Dekoratif obje seti'],
    ['Стенен рафт с растения', 'Керамична ваза', 'Комплект декорации'],
  ],
  [
    'secondHand.home.diy.handTools',
    ['Tamir çantası', 'Çekiç ve pense seti', 'Tornavida takımı'],
    ['Куфар с инструменти', 'Чук и клещи', 'Комплект отвертки'],
  ],
  [
    'secondHand.home.diy.hardware',
    ['Vida ve dübel seti', 'Anahtar takımı', 'Cıvata kutusu'],
    ['Комплект винтове и дюбели', 'Комплект ключове', 'Кутия с болтове'],
  ],
  [
    'secondHand.home.diy.paint',
    ['Boya fırçası seti', 'Duvar boyası 15 litre', 'Rulo ve boya küveti'],
    ['Комплект четки', 'Боя за стени 15 литра', 'Валяк и вана за боя'],
  ],
  [
    'secondHand.home.diy.powerTools',
    ['Darbeli matkap', 'Şarjlı vidalama', 'Avuç taşlama'],
    ['Ударна бормашина', 'Акумулаторен винтоверт', 'Ъглошлайф'],
  ],
  [
    'secondHand.home.furniture',
    ['Üçlü koltuk', 'Ahşap sandalye', 'Yemek masası'],
    ['Триместен диван', 'Дървен стол', 'Маса за хранене'],
  ],
  [
    'secondHand.home.garden',
    ['Bahçe masası ve sandalyesi', 'Saksı seti', 'Bahçe el aletleri'],
    ['Градинска маса със столове', 'Комплект саксии', 'Градински инструменти'],
  ],
  [
    'secondHand.home.household.bathroom',
    ['Banyo sabunluğu', 'Banyo rafı', 'Diş fırçalığı seti'],
    ['Сапунерка', 'Рафт за баня', 'Комплект за четки за зъби'],
  ],
  [
    'secondHand.home.household.cleaning',
    ['Temizlik kovası ve mop', 'Sprey şişesi seti', 'Cam silme seti'],
    ['Кофа и моп', 'Комплект спрей бутилки', 'Комплект за прозорци'],
  ],
  [
    'secondHand.home.household.laundry',
    ['Çamaşır sepeti', 'Hasır çamaşır sepeti', 'Kapaklı çamaşır sepeti'],
    ['Кош за пране', 'Плетен кош за пране', 'Кош за пране с капак'],
  ],
  [
    'secondHand.home.household.organizers',
    ['Saklama sepeti seti', 'Örgü sepet', 'Hasır sepet'],
    ['Комплект кошници', 'Кошница за съхранение', 'Плетена кошница'],
  ],
  [
    'secondHand.home.kitchen',
    ['Döküm tava', 'Tencere seti', 'Mutfak gereçleri'],
    ['Чугунен тиган', 'Комплект тенджери', 'Кухненски прибори'],
  ],
  [
    'secondHand.home.lighting.bulbs',
    ['Filamanlı ampul', "Edison ampul 4'lü", 'LED ampul seti'],
    ['Крушка с нажежаема жичка', 'Крушки Едисон 4 броя', 'Комплект LED крушки'],
  ],
  [
    'secondHand.home.lighting.ceiling',
    ['Sarkıt lamba', 'Kristal avize', 'Üçlü sarkıt'],
    ['Висяща лампа', 'Кристален полилей', 'Троен пендел'],
  ],
  [
    'secondHand.home.lighting.lamps',
    ['Masa lambası', 'Lambader', 'Okuma lambası'],
    ['Настолна лампа', 'Лампион', 'Лампа за четене'],
  ],
  [
    'secondHand.home.tableware.cookware',
    ['Çelik tencere takımı', 'Döküm tencere', 'Granit tava seti'],
    ['Комплект стоманени тенджери', 'Чугунена тенджера', 'Комплект гранитни тигани'],
  ],
  [
    'secondHand.home.tableware.cutlery',
    ['24 parça çatal bıçak takımı', 'Bıçak seti', 'Ahşap servis kaşığı'],
    ['Комплект прибори 24 части', 'Комплект ножове', 'Дървена лъжица'],
  ],
  [
    'secondHand.home.tableware.dinnerware',
    ['Porselen yemek takımı', "Seramik tabak 6'lı", 'Servis tabağı'],
    ['Порцеланов сервиз', 'Керамични чинии 6 броя', 'Плато за сервиране'],
  ],
  [
    'secondHand.home.tableware.glasses',
    ['Çay bardağı takımı', 'Kahve fincanı seti', 'Seramik kupa'],
    ['Комплект чаши за чай', 'Комплект чаши за кафе', 'Керамична чаша'],
  ],
  [
    'secondHand.home.tableware.storage',
    ['Cam saklama kabı', 'Kavanoz seti', 'Kapaklı kap takımı'],
    ['Стъклена кутия за храна', 'Комплект буркани', 'Комплект кутии с капак'],
  ],
  [
    'secondHand.home.textiles.bedding',
    ['Çift kişilik nevresim takımı', 'Pamuklu çarşaf', 'Yatak örtüsü'],
    ['Двоен спален комплект', 'Памучен чаршаф', 'Покривка за легло'],
  ],
  [
    'secondHand.home.textiles.blankets',
    ['Yün battaniye', 'Pamuk yorgan', 'Örgü battaniye'],
    ['Вълнено одеяло', 'Памучна завивка', 'Плетено одеяло'],
  ],
  [
    'secondHand.home.textiles.carpets',
    ['El dokuma kilim', 'Salon halısı 160×230', 'Yolluk halı'],
    ['Ръчно тъкан килим', 'Килим 160×230', 'Пътека'],
  ],
  [
    'secondHand.home.textiles.curtains',
    ['Tül perde', 'Fon perde', 'Keten perde'],
    ['Тънко перде', 'Плътна завеса', 'Ленено перде'],
  ],
  [
    'secondHand.home.textiles.pillows',
    ['Dekoratif kırlent', "Yastık 2'li", 'Kadife kırlent'],
    ['Декоративна възглавница', 'Възглавници 2 броя', 'Кадифена възглавница'],
  ],
  [
    'secondHand.home.textiles.towels',
    ['Banyo havlusu seti', "Pamuklu havlu 4'lü", 'Bornoz'],
    ['Комплект хавлии', 'Памучни кърпи 4 броя', 'Халат за баня'],
  ],
  [
    'fashion.kids.baby.maternity',
    ['hamile elbisesi', 'hamile pantolonu', 'emzirme tişörtü'],
    ['рокля за бременни', 'панталон за бременни', 'блуза за кърмене'],
  ],
  [
    'fashion.kids.baby.strollers',
    ['bebek arabası', 'baston puset', 'çift yönlü bebek arabası'],
    ['бебешка количка', 'лятна количка', 'комбинирана количка'],
  ],
  [
    'fashion.kids.feeding.bibs',
    ['silikon mama önlüğü', "mama önlüğü 3'lü", 'mama tabağı seti'],
    ['силиконов лигавник', 'лигавници 3 броя', 'комплект за хранене'],
  ],
  [
    'fashion.kids.feeding.bottles',
    ['cam biberon 240 ml', 'biberon seti', 'silikon emzik'],
    ['стъклено шише 240 мл', 'комплект шишета', 'силиконов биберон'],
  ],
  [
    'fashion.kids.nursery.carriers',
    ['bebek kanguru', 'ana kucağı', 'sling'],
    ['кенгуру за бебе', 'шезлонг за бебе', 'слинг'],
  ],
  [
    'fashion.kids.nursery.cribs',
    ['ahşap beşik', 'park yatak', 'anne yanı beşik'],
    ['дървено креватче', 'кошара', 'креватче до леглото'],
  ],
  [
    'cosmetics.hair.conditioner',
    ['saç kremi 400 ml', 'onarıcı saç maskesi', 'durulanmayan saç kremi'],
    ['балсам за коса 400 мл', 'възстановяваща маска за коса', 'балсам без отмиване'],
  ],
  [
    'cosmetics.makeup.eyes',
    ['far paleti', 'maskara', 'göz kalemi'],
    ['палитра сенки', 'спирала', 'молив за очи'],
  ],
  [
    'cosmetics.makeup.face',
    ['likit fondöten', 'allık', 'kompakt pudra'],
    ['течен фон дьо тен', 'руж', 'компактна пудра'],
  ],
  [
    'cosmetics.makeup.lips',
    ['mat ruj', 'dudak parlatıcısı', 'likit ruj'],
    ['матово червило', 'гланц за устни', 'течно червило'],
  ],
  [
    'cosmetics.makeup.nails',
    ['kırmızı oje', "oje seti 6'lı", 'tırnak bakım seti'],
    ['червен лак', 'комплект лакове 6 броя', 'комплект за маникюр'],
  ],
  [
    'cosmetics.makeup.tools',
    ['makyaj fırçası seti', 'makyaj süngeri', 'fırça çantası'],
    ['комплект четки за грим', 'гъба за грим', 'чанта за четки'],
  ],
  [
    'cosmetics.personalCare.body',
    ['el kremi 75 ml', 'vücut losyonu', 'shea vücut kremi'],
    ['крем за ръце 75 мл', 'лосион за тяло', 'крем с масло от ший'],
  ],
  [
    'cosmetics.personalCare.hygiene',
    ['günlük ped', 'pamuk 100 adet', 'ıslak bakım mendili'],
    ['ежедневни превръзки', 'памучни тампони 100 броя', 'мокри кърпички'],
  ],
  [
    'cosmetics.personalCare.oral',
    ["diş fırçası 2'li", 'diş macunu', 'ağız suyu'],
    ['четки за зъби 2 броя', 'паста за зъби', 'вода за уста'],
  ],
  [
    'cosmetics.personalCare.shower',
    ['zeytinyağlı sabun', 'duş jeli 500 ml', 'doğal sabun seti'],
    ['сапун със зехтин', 'душ гел 500 мл', 'комплект натурални сапуни'],
  ],
  [
    'cosmetics.shaving.creams',
    ['tıraş köpüğü', 'tıraş losyonu', 'tıraş sabunu'],
    ['пяна за бръснене', 'афтършейв', 'сапун за бръснене'],
  ],
  [
    'cosmetics.shaving.wax',
    ['ağda bandı', 'roll-on ağda', 'tüy dökücü krem'],
    ['депилиращи ленти', 'кола маска рол-он', 'депилиращ крем'],
  ],
  [
    'cosmetics.skincare.masks',
    ['kil maskesi', 'yüz peelingi', "kâğıt maske 5'li"],
    ['маска с глина', 'пилинг за лице', 'лист маски 5 броя'],
  ],
  [
    'supermarket.babyCare.bath',
    ['bebek şampuanı', 'bebek sabunu', 'bebek banyo köpüğü'],
    ['бебешки шампоан', 'бебешки сапун', 'пяна за бебешка вана'],
  ],
  [
    'supermarket.babyCare.creams',
    ['bebek kremi', 'bebek yağı', 'pişik kremi'],
    ['бебешки крем', 'бебешко олио', 'крем против подсичане'],
  ],
  [
    'supermarket.cleaning.paper',
    ["tuvalet kâğıdı 24'lü", "kâğıt havlu 8'li", "peçete 100'lü"],
    ['тоалетна хартия 24 ролки', 'кухненска ролка 8 броя', 'салфетки 100 броя'],
  ],
  [
    'supermarket.drinks.coffee',
    ['çekirdek kahve 1 kg', 'filtre kahve 250 g', 'Türk kahvesi 100 g'],
    ['кафе на зърна 1 кг', 'мляно кафе 250 г', 'турско кафе 100 г'],
  ],
  [
    'supermarket.drinks.soft',
    ['portakal suyu 1 L', "maden suyu 6'lı", 'limonata 1 L'],
    ['портокалов сок 1 л', 'минерална вода 6 броя', 'лимонада 1 л'],
  ],
  [
    'supermarket.food.baking',
    ['un 5 kg', 'kakao 250 g', "kabartma tozu 10'lu"],
    ['брашно 5 кг', 'какао 250 г', 'бакпулвер 10 броя'],
  ],
  [
    'supermarket.food.breakfast',
    ['çiçek balı 850 g', 'yulaf ezmesi 500 g', 'çilek reçeli 380 g'],
    ['пчелен мед 850 г', 'овесени ядки 500 г', 'сладко от ягоди 380 г'],
  ],
  [
    'supermarket.food.canned',
    ['domates konservesi', 'haşlanmış nohut', 'zeytin 1 kg'],
    ['консерва домати', 'варен нахут', 'маслини 1 кг'],
  ],
  [
    'supermarket.food.oils',
    ['sızma zeytinyağı 1 L', 'ayçiçek yağı 5 L', 'elma sirkesi'],
    ['зехтин екстра върджин 1 л', 'слънчогледово олио 5 л', 'ябълков оцет'],
  ],
  [
    'supermarket.food.pantry',
    ['makarna 500 g', 'kırmızı mercimek 1 kg', 'pirinç 2 kg'],
    ['паста 500 г', 'червена леща 1 кг', 'ориз 2 кг'],
  ],
  [
    'supermarket.snacks.biscuits',
    ['yulaflı bisküvi', 'kakaolu kek', 'tereyağlı kurabiye'],
    ['овесени бисквити', 'какаов кейк', 'маслени бисквити'],
  ],
  [
    'supermarket.snacks.chips',
    ['patates cipsi', 'tuzlu kraker', 'mısır cipsi'],
    ['чипс', 'солени крекери', 'царевичен чипс'],
  ],
  [
    'supermarket.snacks.chocolate',
    ['sütlü çikolata', 'bitter çikolata %70', 'karışık şekerleme'],
    ['млечен шоколад', 'черен шоколад 70 %', 'смесени бонбони'],
  ],
  [
    'supermarket.snacks.nuts',
    ['kavrulmuş badem 500 g', 'ceviz içi 1 kg', 'karışık kuruyemiş'],
    ['печени бадеми 500 г', 'орехови ядки 1 кг', 'микс ядки'],
  ],
];

export const PRODUCT_NAMES = {
  tr: Object.fromEntries(NAMES.map(([key, tr]) => [key, tr])),
  bg: Object.fromEntries(NAMES.map(([key, , bg]) => [key, bg])),
} as const;

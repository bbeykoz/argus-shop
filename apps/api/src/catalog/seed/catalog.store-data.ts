import type { SeedAttribute, SeedCategory } from './catalog.data.js';

/**
 * Mağazalar dünyasının katalog eklemeleri (giydirme d4, ADR-0102). Var olan üst kategorilere kardeş
 * ve yeni grup eklenir; ilanı olabilecek var olan yaprağa alt kategori eklenmez. `cosmetics`,
 * `supermarket` ve iç giyim yalnızca mağazalarda satılır (`STORE_ONLY_CATEGORIES`).
 *
 * Bilinçli olarak yok: takviye ve sporcu besini, bebek maması, cinsel sağlık, alkol, tütün, ilaç.
 */
const node = (
  key: string,
  tr: string,
  bg: string,
  en: string,
  children?: readonly SeedCategory[],
): SeedCategory => ({ key, name: { tr, bg, en }, ...(children ? { children } : {}) });

const brand: SeedAttribute = {
  key: 'brand',
  type: 'TEXT',
  name: { tr: 'Marka', bg: 'Марка', en: 'Brand' },
  filterable: true,
  maxLength: 60,
};
const content: SeedAttribute = {
  key: 'content',
  type: 'TEXT',
  name: { tr: 'Miktar', bg: 'Количество', en: 'Size' },
  maxLength: 40,
};

/** Harfli giyim bedeninin yerine geçen kendi ölçüsü (aynı anahtar üst kategoridekini ezer). */
const size = (
  name: SeedAttribute['name'],
  options: readonly (readonly [value: string, label: SeedAttribute['name']])[],
): SeedAttribute => ({
  key: 'size',
  type: 'SELECT',
  name,
  required: true,
  filterable: true,
  options: options.map(([value, label]) => ({ value, label })),
});
const same = (label: string) => ({ tr: label, bg: label, en: label });
const plain = (...labels: string[]) =>
  labels.map((label) => [label.toLowerCase(), same(label)] as const);
const SIZE_NAME = { tr: 'Beden', bg: 'Размер', en: 'Size' };
const ONE_SIZE = ['standard', { tr: 'Standart', bg: 'Универсален', en: 'One size' }] as const;

const braSize = size(
  SIZE_NAME,
  plain(
    ...['70', '75', '80', '85', '90', '95'].flatMap((band) =>
      ['A', 'B', 'C', 'D', 'E'].map((cup) => `${band}${cup}`),
    ),
  ),
);
/** Kadın çorabında külotlu çorap da var: numara ve harfli beden birlikte. */
const womenSocks = size(SIZE_NAME, [ONE_SIZE, ...plain('35-38', '39-42', 'S', 'M', 'L', 'XL')]);
const menSocks = size(SIZE_NAME, [ONE_SIZE, ...plain('39-42', '43-46')]);

/** Üst kategori anahtarı → sonuna eklenen kategoriler. */
export const STORE_ADDITIONS: Readonly<Record<string, readonly SeedCategory[]>> = {
  // --- Elektronik
  'secondHand.electronics': [
    node(
      'secondHand.electronics.wearables',
      'Akıllı saat ve bileklik',
      'Смарт часовници и гривни',
      'Smartwatches & bands',
    ),
    node('secondHand.electronics.monitors', 'Monitör', 'Монитори', 'Monitors'),
    node('secondHand.electronics.printers', 'Yazıcı', 'Принтери', 'Printers'),
    node('secondHand.electronics.gaming', 'Oyuncu ekipmanı', 'Гейминг аксесоари', 'Gaming gear'),
    node(
      'secondHand.electronics.accessories',
      'Elektronik Aksesuar',
      'Аксесоари за електроника',
      'Electronics accessories',
      [
        node(
          'secondHand.electronics.accessories.cases',
          'Kılıf ve ekran koruyucu',
          'Калъфи и протектори',
          'Cases & screen protectors',
        ),
        node(
          'secondHand.electronics.accessories.chargers',
          'Şarj aleti ve kablo',
          'Зарядни и кабели',
          'Chargers & cables',
        ),
        node(
          'secondHand.electronics.accessories.powerbanks',
          'Powerbank',
          'Външни батерии',
          'Power banks',
        ),
        node(
          'secondHand.electronics.accessories.input',
          'Klavye ve fare',
          'Клавиатури и мишки',
          'Keyboards & mice',
        ),
        node(
          'secondHand.electronics.accessories.storage',
          'Bellek ve disk',
          'Памети и дискове',
          'Storage',
        ),
      ],
    ),
    node(
      'secondHand.electronics.smallAppliances',
      'Küçük Ev Aletleri',
      'Малки домакински уреди',
      'Small appliances',
      [
        node(
          'secondHand.electronics.smallAppliances.vacuums',
          'Süpürge',
          'Прахосмукачки',
          'Vacuum cleaners',
        ),
        node(
          'secondHand.electronics.smallAppliances.coffee',
          'Çay ve kahve makinesi',
          'Кафемашини и чайници',
          'Coffee & tea makers',
        ),
        node(
          'secondHand.electronics.smallAppliances.fryers',
          'Fritöz ve ızgara',
          'Фритюрници и грилове',
          'Fryers & grills',
        ),
        node(
          'secondHand.electronics.smallAppliances.blenders',
          'Blender ve mikser',
          'Блендери и миксери',
          'Blenders & mixers',
        ),
        node('secondHand.electronics.smallAppliances.irons', 'Ütü', 'Ютии', 'Irons'),
      ],
    ),
    node(
      'secondHand.electronics.climate',
      'Klima ve Isıtıcı',
      'Климатизация и отопление',
      'Cooling & heating',
      [
        node(
          'secondHand.electronics.climate.airConditioners',
          'Klima',
          'Климатици',
          'Air conditioners',
        ),
        node('secondHand.electronics.climate.heaters', 'Isıtıcı', 'Отоплителни уреди', 'Heaters'),
        node('secondHand.electronics.climate.fans', 'Vantilatör', 'Вентилатори', 'Fans'),
      ],
    ),
    node(
      'secondHand.electronics.personalCare',
      'Kişisel Bakım Aletleri',
      'Уреди за лична грижа',
      'Personal care devices',
      [
        node(
          'secondHand.electronics.personalCare.hairDryers',
          'Saç kurutma makinesi',
          'Сешоари',
          'Hair dryers',
        ),
        node(
          'secondHand.electronics.personalCare.stylers',
          'Saç düzleştirici ve maşa',
          'Преси и маши за коса',
          'Hair straighteners & curlers',
        ),
        node(
          'secondHand.electronics.personalCare.shavers',
          'Tıraş makinesi',
          'Самобръсначки',
          'Shavers',
        ),
        node(
          'secondHand.electronics.personalCare.epilators',
          'Epilasyon aleti',
          'Епилатори',
          'Epilators',
        ),
      ],
    ),
  ],
  // --- Ev
  'secondHand.home': [
    node('secondHand.home.textiles', 'Ev Tekstili', 'Домашен текстил', 'Home textiles', [
      node('secondHand.home.textiles.bedding', 'Nevresim ve çarşaf', 'Спално бельо', 'Bed linen'),
      node(
        'secondHand.home.textiles.blankets',
        'Yorgan ve battaniye',
        'Завивки и одеяла',
        'Duvets & blankets',
      ),
      node(
        'secondHand.home.textiles.towels',
        'Havlu ve bornoz',
        'Хавлии и халати',
        'Towels & robes',
      ),
      node('secondHand.home.textiles.curtains', 'Perde', 'Пердета', 'Curtains'),
      node('secondHand.home.textiles.carpets', 'Halı ve kilim', 'Килими', 'Carpets & rugs'),
      node(
        'secondHand.home.textiles.pillows',
        'Yastık ve kırlent',
        'Възглавници',
        'Pillows & cushions',
      ),
    ]),
    node(
      'secondHand.home.tableware',
      'Sofra ve Pişirme',
      'Сервиране и готвене',
      'Dining & cookware',
      [
        node(
          'secondHand.home.tableware.cookware',
          'Tencere ve tava',
          'Тенджери и тигани',
          'Pots & pans',
        ),
        node(
          'secondHand.home.tableware.dinnerware',
          'Yemek takımı ve tabak',
          'Сервизи и чинии',
          'Dinnerware & plates',
        ),
        node('secondHand.home.tableware.glasses', 'Bardak ve fincan', 'Чаши', 'Glasses & cups'),
        node(
          'secondHand.home.tableware.cutlery',
          'Çatal, kaşık, bıçak',
          'Прибори за хранене',
          'Cutlery',
        ),
        node(
          'secondHand.home.tableware.storage',
          'Saklama kabı',
          'Кутии за съхранение',
          'Food storage',
        ),
      ],
    ),
    node('secondHand.home.lighting', 'Aydınlatma', 'Осветление', 'Lighting', [
      node(
        'secondHand.home.lighting.ceiling',
        'Avize ve tavan lambası',
        'Полилеи и плафони',
        'Ceiling lights',
      ),
      node(
        'secondHand.home.lighting.lamps',
        'Lambader ve masa lambası',
        'Лампиони и настолни лампи',
        'Floor & table lamps',
      ),
      node('secondHand.home.lighting.bulbs', 'Ampul ve LED', 'Крушки и LED', 'Bulbs & LEDs'),
    ]),
    node('secondHand.home.household', 'Ev Gereçleri', 'Домакински принадлежности', 'Household', [
      node(
        'secondHand.home.household.organizers',
        'Düzenleyici ve kutu',
        'Органайзери и кутии',
        'Organisers & boxes',
      ),
      node(
        'secondHand.home.household.laundry',
        'Çamaşırlık ve ütü masası',
        'Сушилници и дъски за гладене',
        'Laundry & ironing boards',
      ),
      node('secondHand.home.household.bathroom', 'Banyo gereçleri', 'За банята', 'Bathroom'),
      node(
        'secondHand.home.household.cleaning',
        'Temizlik gereçleri',
        'Принадлежности за почистване',
        'Cleaning tools',
      ),
    ]),
    node('secondHand.home.diy', 'Yapı Market', 'Строителен маркет', 'DIY', [
      node('secondHand.home.diy.handTools', 'El aletleri', 'Ръчни инструменти', 'Hand tools'),
      node(
        'secondHand.home.diy.powerTools',
        'Elektrikli aletler',
        'Електроинструменти',
        'Power tools',
      ),
      node(
        'secondHand.home.diy.paint',
        'Boya ve malzemeleri',
        'Бои и материали',
        'Paint & supplies',
      ),
      node('secondHand.home.diy.hardware', 'Hırdavat', 'Железария', 'Hardware'),
    ]),
  ],
  // --- Hobi, spor, kitap, kırtasiye
  'secondHand.hobby': [
    node('secondHand.hobby.bikes', 'Bisiklet', 'Велосипеди', 'Bicycles'),
    node(
      'secondHand.hobby.boardGames',
      'Kutu oyunu ve puzzle',
      'Настолни игри и пъзели',
      'Board games & puzzles',
    ),
    node('secondHand.hobby.party', 'Parti malzemeleri', 'Парти артикули', 'Party supplies'),
    node('secondHand.hobby.gifts', 'Hediyelik eşya', 'Подаръци и сувенири', 'Gifts & souvenirs'),
    node('secondHand.hobby.toyTypes', 'Oyuncak Çeşitleri', 'Видове играчки', 'Toys by type', [
      node(
        'secondHand.hobby.toyTypes.educational',
        'Eğitici oyuncak',
        'Образователни играчки',
        'Educational toys',
      ),
      node(
        'secondHand.hobby.toyTypes.vehicles',
        'Oyuncak araba ve kumandalı',
        'Колички и играчки с дистанционно',
        'Toy cars & remote control',
      ),
      node('secondHand.hobby.toyTypes.dolls', 'Oyuncak bebek', 'Кукли', 'Dolls'),
      node('secondHand.hobby.toyTypes.plush', 'Peluş', 'Плюшени играчки', 'Plush toys'),
      node('secondHand.hobby.toyTypes.building', 'Yapı ve blok', 'Конструктори', 'Building toys'),
    ]),
    node('secondHand.hobby.bookTypes', 'Kitap Türleri', 'Видове книги', 'Books by type', [
      node(
        'secondHand.hobby.bookTypes.fiction',
        'Roman ve edebiyat',
        'Романи и литература',
        'Fiction & literature',
      ),
      node(
        'secondHand.hobby.bookTypes.children',
        'Çocuk kitabı',
        'Детски книги',
        'Children’s books',
      ),
      node(
        'secondHand.hobby.bookTypes.exam',
        'Sınav ve ders kitabı',
        'Учебници и помагала',
        'Textbooks & exam prep',
      ),
      node('secondHand.hobby.bookTypes.comics', 'Çizgi roman', 'Комикси', 'Comics'),
      node(
        'secondHand.hobby.bookTypes.foreign',
        'Yabancı dilde kitap',
        'Чуждоезични книги',
        'Foreign-language books',
      ),
    ]),
    node('secondHand.hobby.stationery', 'Kırtasiye', 'Канцеларски материали', 'Stationery', [
      node('secondHand.hobby.stationery.pens', 'Kalem', 'Химикалки и моливи', 'Pens & pencils'),
      node(
        'secondHand.hobby.stationery.notebooks',
        'Defter ve ajanda',
        'Тетрадки и бележници',
        'Notebooks & planners',
      ),
      node(
        'secondHand.hobby.stationery.school',
        'Okul malzemeleri',
        'Училищни пособия',
        'School supplies',
      ),
      node(
        'secondHand.hobby.stationery.office',
        'Ofis malzemeleri',
        'Офис консумативи',
        'Office supplies',
      ),
    ]),
    node('secondHand.hobby.art', 'Boya ve Sanat', 'Рисуване и изкуство', 'Art supplies', [
      node('secondHand.hobby.art.paints', 'Boya ve fırça', 'Бои и четки', 'Paints & brushes'),
      node('secondHand.hobby.art.canvas', 'Tuval ve kâğıt', 'Платна и хартия', 'Canvas & paper'),
      node(
        'secondHand.hobby.art.knitting',
        'Örgü ve dikiş',
        'Плетене и шиене',
        'Knitting & sewing',
      ),
    ]),
    node('secondHand.hobby.fitness', 'Fitness ve Kondisyon', 'Фитнес', 'Fitness', [
      node(
        'secondHand.hobby.fitness.weights',
        'Dambıl ve ağırlık',
        'Дъмбели и тежести',
        'Dumbbells & weights',
      ),
      node(
        'secondHand.hobby.fitness.cardio',
        'Koşu bandı ve kondisyon bisikleti',
        'Бягащи пътеки и велоергометри',
        'Treadmills & exercise bikes',
      ),
      node('secondHand.hobby.fitness.yoga', 'Yoga ve pilates', 'Йога и пилатес', 'Yoga & pilates'),
      node(
        'secondHand.hobby.fitness.accessories',
        'Fitness aksesuarı',
        'Фитнес аксесоари',
        'Fitness accessories',
      ),
    ]),
    node('secondHand.hobby.camping', 'Kamp ve Doğa', 'Къмпинг и природа', 'Camping & outdoors', [
      node('secondHand.hobby.camping.tents', 'Çadır', 'Палатки', 'Tents'),
      node(
        'secondHand.hobby.camping.sleeping',
        'Uyku tulumu ve mat',
        'Спални чували и постелки',
        'Sleeping bags & mats',
      ),
      node(
        'secondHand.hobby.camping.gear',
        'Kamp malzemeleri',
        'Къмпинг оборудване',
        'Camping gear',
      ),
    ]),
    node(
      'secondHand.hobby.ballSports',
      'Top ve Raket Sporları',
      'Спортове с топка и ракета',
      'Ball & racket sports',
      [
        node('secondHand.hobby.ballSports.football', 'Futbol', 'Футбол', 'Football'),
        node('secondHand.hobby.ballSports.basketball', 'Basketbol', 'Баскетбол', 'Basketball'),
        node('secondHand.hobby.ballSports.volleyball', 'Voleybol', 'Волейбол', 'Volleyball'),
        node(
          'secondHand.hobby.ballSports.rackets',
          'Tenis ve raket sporları',
          'Тенис и ракети',
          'Tennis & rackets',
        ),
      ],
    ),
  ],
  // --- Moda
  'fashion.women.tops': [node('fashion.women.tops.cardigans', 'Hırka', 'Жилетки', 'Cardigans')],
  'fashion.women.bottoms': [node('fashion.women.bottoms.leggings', 'Tayt', 'Клинове', 'Leggings')],
  'fashion.women.outerwear': [
    node('fashion.women.outerwear.denim', 'Kot ceket', 'Дънкови якета', 'Denim jackets'),
  ],
  'fashion.women': [
    node('fashion.women.sportswear', 'Spor Giyim', 'Спортно облекло', 'Sportswear', [
      node('fashion.women.sportswear.tops', 'Spor üst', 'Спортни горнища', 'Sports tops'),
      node('fashion.women.sportswear.tracksuits', 'Eşofman', 'Анцузи', 'Tracksuits'),
      node('fashion.women.sportswear.swimwear', 'Mayo ve bikini', 'Бански', 'Swimwear'),
    ]),
    node(
      'fashion.women.underwear',
      'Ev ve İç Giyim',
      'Бельо и домашно облекло',
      'Underwear & loungewear',
      [
        node('fashion.women.underwear.pajamas', 'Pijama takımı', 'Пижами', 'Pyjamas'),
        node('fashion.women.underwear.nightgowns', 'Gecelik', 'Нощници', 'Nightgowns'),
        {
          ...node('fashion.women.underwear.bras', 'Sütyen', 'Сутиени', 'Bras'),
          attributes: [braSize],
        },
        node('fashion.women.underwear.briefs', 'Külot', 'Бикини', 'Briefs'),
        {
          ...node('fashion.women.underwear.socks', 'Çorap', 'Чорапи', 'Socks & tights'),
          attributes: [womenSocks],
        },
      ],
    ),
  ],
  'fashion.men.tops': [
    node('fashion.men.tops.polos', 'Polo yaka tişört', 'Поло тениски', 'Polo shirts'),
    node('fashion.men.tops.cardigans', 'Hırka', 'Жилетки', 'Cardigans'),
  ],
  'fashion.men.outerwear': [
    node('fashion.men.outerwear.denim', 'Kot ceket', 'Дънкови якета', 'Denim jackets'),
    node('fashion.men.outerwear.suits', 'Takım elbise', 'Костюми', 'Suits'),
  ],
  'fashion.men': [
    node('fashion.men.sportswear', 'Spor Giyim', 'Спортно облекло', 'Sportswear', [
      node('fashion.men.sportswear.tops', 'Spor üst', 'Спортни горнища', 'Sports tops'),
      node('fashion.men.sportswear.tracksuits', 'Eşofman', 'Анцузи', 'Tracksuits'),
      node('fashion.men.sportswear.swimwear', 'Deniz şortu', 'Бански шорти', 'Swim shorts'),
    ]),
    node(
      'fashion.men.underwear',
      'Ev ve İç Giyim',
      'Бельо и домашно облекло',
      'Underwear & loungewear',
      [
        node('fashion.men.underwear.pajamas', 'Pijama takımı', 'Пижами', 'Pyjamas'),
        node('fashion.men.underwear.boxers', 'Boxer', 'Боксерки', 'Boxers'),
        node('fashion.men.underwear.undershirts', 'Atlet ve fanila', 'Потници', 'Undershirts'),
        {
          ...node('fashion.men.underwear.socks', 'Çorap', 'Чорапи', 'Socks'),
          attributes: [menSocks],
        },
      ],
    ),
  ],
  'fashion.kids.girls': [
    node('fashion.kids.girls.tshirts', 'Tişört', 'Тениски', 'T-shirts'),
    node('fashion.kids.girls.outerwear', 'Mont ve kaban', 'Якета и палта', 'Coats'),
    node('fashion.kids.girls.tracksuits', 'Eşofman', 'Анцузи', 'Tracksuits'),
  ],
  'fashion.kids.boys': [
    node('fashion.kids.boys.trousers', 'Pantolon', 'Панталони', 'Trousers'),
    node('fashion.kids.boys.outerwear', 'Mont ve kaban', 'Якета и палта', 'Coats'),
    node('fashion.kids.boys.tracksuits', 'Eşofman', 'Анцузи', 'Tracksuits'),
  ],
  'fashion.kids': [
    node('fashion.kids.feeding', 'Beslenme ve Emzirme', 'Хранене и кърмене', 'Feeding & nursing', [
      node(
        'fashion.kids.feeding.bottles',
        'Biberon ve emzik',
        'Шишета и биберони',
        'Bottles & dummies',
      ),
      node('fashion.kids.feeding.pumps', 'Göğüs pompası', 'Помпи за кърма', 'Breast pumps'),
      node(
        'fashion.kids.feeding.highChairs',
        'Mama sandalyesi',
        'Столчета за хранене',
        'High chairs',
      ),
      node(
        'fashion.kids.feeding.bibs',
        'Mama önlüğü ve seti',
        'Лигавници и комплекти',
        'Bibs & feeding sets',
      ),
    ]),
    node('fashion.kids.nursery', 'Bebek Odası', 'Бебешка стая', 'Nursery', [
      node(
        'fashion.kids.nursery.cribs',
        'Beşik ve bebek yatağı',
        'Бебешки легла и люлки',
        'Cribs & cots',
      ),
      node(
        'fashion.kids.nursery.bedding',
        'Bebek nevresimi',
        'Бебешко спално бельо',
        'Baby bedding',
      ),
      node(
        'fashion.kids.nursery.carriers',
        'Kanguru ve ana kucağı',
        'Кенгура и шезлонги',
        'Carriers & bouncers',
      ),
      node('fashion.kids.nursery.walkers', 'Yürüteç', 'Проходилки', 'Baby walkers'),
    ]),
  ],
  'fashion.shoes.women': [
    node('fashion.shoes.women.casual', 'Günlük ayakkabı', 'Ежедневни обувки', 'Casual shoes'),
    node('fashion.shoes.women.flats', 'Babet', 'Балеринки', 'Flats'),
    node('fashion.shoes.women.slippers', 'Terlik', 'Чехли', 'Slippers'),
  ],
  'fashion.shoes.men': [
    node('fashion.shoes.men.casual', 'Günlük ayakkabı', 'Ежедневни обувки', 'Casual shoes'),
    node(
      'fashion.shoes.men.sandals',
      'Sandalet ve terlik',
      'Сандали и чехли',
      'Sandals & slippers',
    ),
  ],
  'fashion.bags.bags': [
    node('fashion.bags.bags.crossbody', 'Çapraz çanta', 'Чанти през рамо', 'Crossbody bags'),
    node('fashion.bags.bags.laptop', 'Laptop çantası', 'Чанти за лаптоп', 'Laptop bags'),
    node('fashion.bags.bags.suitcases', 'Valiz', 'Куфари', 'Suitcases'),
    node('fashion.bags.bags.school', 'Okul çantası', 'Ученически раници', 'School bags'),
  ],
  'fashion.bags.accessories': [
    node('fashion.bags.accessories.belts', 'Kemer', 'Колани', 'Belts'),
    node('fashion.bags.accessories.scarves', 'Atkı ve şal', 'Шалове', 'Scarves & shawls'),
    node('fashion.bags.accessories.gloves', 'Eldiven', 'Ръкавици', 'Gloves'),
    node('fashion.bags.accessories.ties', 'Kravat', 'Вратовръзки', 'Ties'),
    node('fashion.bags.accessories.hair', 'Saç aksesuarı', 'Аксесоари за коса', 'Hair accessories'),
  ],
};

/** Yalnızca mağazaların ilan verdiği kökler; market bazında yönetim panelinden kapatılır. */
export const STORE_ROOTS: readonly SeedCategory[] = [
  {
    key: 'cosmetics',
    name: { tr: 'Kozmetik', bg: 'Козметика', en: 'Cosmetics' },
    listingType: 'PHYSICAL',
    icon: 'sparkles',
    attributes: [brand, content],
    children: [
      node('cosmetics.makeup', 'Makyaj', 'Грим', 'Make-up', [
        node('cosmetics.makeup.eyes', 'Göz makyajı', 'Грим за очи', 'Eye make-up'),
        node('cosmetics.makeup.face', 'Yüz makyajı', 'Грим за лице', 'Face make-up'),
        node('cosmetics.makeup.lips', 'Ruj ve dudak', 'Червила и грим за устни', 'Lipstick & lips'),
        node('cosmetics.makeup.nails', 'Oje ve tırnak', 'Лакове и маникюр', 'Nail polish & nails'),
        node(
          'cosmetics.makeup.tools',
          'Fırça ve makyaj aksesuarı',
          'Четки и аксесоари за грим',
          'Brushes & tools',
        ),
      ]),
      node('cosmetics.skincare', 'Cilt Bakımı', 'Грижа за кожата', 'Skincare', [
        node(
          'cosmetics.skincare.moisturizers',
          'Nemlendirici',
          'Хидратиращи кремове',
          'Moisturisers',
        ),
        node('cosmetics.skincare.cleansers', 'Yüz temizleme', 'Почистване на лице', 'Cleansers'),
        node('cosmetics.skincare.serums', 'Serum', 'Серуми', 'Serums'),
        node('cosmetics.skincare.sunscreen', 'Güneş kremi', 'Слънцезащита', 'Sunscreen'),
        node('cosmetics.skincare.masks', 'Maske ve peeling', 'Маски и пилинг', 'Masks & scrubs'),
      ]),
      node('cosmetics.hair', 'Saç Bakımı', 'Грижа за косата', 'Hair care', [
        node('cosmetics.hair.shampoo', 'Şampuan', 'Шампоани', 'Shampoo'),
        node(
          'cosmetics.hair.conditioner',
          'Saç kremi ve maskesi',
          'Балсами и маски за коса',
          'Conditioners & hair masks',
        ),
        node('cosmetics.hair.dye', 'Saç boyası', 'Бои за коса', 'Hair dye'),
        node('cosmetics.hair.styling', 'Saç şekillendirici', 'Стилизиране на коса', 'Hair styling'),
      ]),
      node(
        'cosmetics.fragrance',
        'Parfüm ve Deodorant',
        'Парфюми и дезодоранти',
        'Fragrance & deodorant',
        [
          node('cosmetics.fragrance.women', 'Kadın parfümü', 'Дамски парфюми', 'Women’s perfume'),
          node('cosmetics.fragrance.men', 'Erkek parfümü', 'Мъжки парфюми', 'Men’s fragrance'),
          node('cosmetics.fragrance.deodorant', 'Deodorant', 'Дезодоранти', 'Deodorant'),
        ],
      ),
      node('cosmetics.personalCare', 'Kişisel Bakım', 'Лична хигиена', 'Personal care', [
        node(
          'cosmetics.personalCare.shower',
          'Duş jeli ve sabun',
          'Душ гелове и сапуни',
          'Shower gel & soap',
        ),
        node('cosmetics.personalCare.oral', 'Ağız bakımı', 'Устна хигиена', 'Oral care'),
        node(
          'cosmetics.personalCare.body',
          'El ve vücut kremi',
          'Кремове за ръце и тяло',
          'Hand & body cream',
        ),
        node(
          'cosmetics.personalCare.hygiene',
          'Ped ve hijyen',
          'Дамски превръзки и хигиена',
          'Sanitary care',
        ),
      ]),
      node(
        'cosmetics.shaving',
        'Tıraş ve Epilasyon',
        'Бръснене и епилация',
        'Shaving & hair removal',
        [
          node(
            'cosmetics.shaving.razors',
            'Tıraş bıçağı',
            'Самобръсначки и ножчета',
            'Razors & blades',
          ),
          node(
            'cosmetics.shaving.creams',
            'Tıraş köpüğü ve losyonu',
            'Пяна и лосион за бръснене',
            'Shaving foam & lotion',
          ),
          node(
            'cosmetics.shaving.wax',
            'Ağda ve tüy dökücü',
            'Кола маска и депилатоари',
            'Wax & hair removal',
          ),
          node('cosmetics.shaving.beard', 'Sakal bakımı', 'Грижа за брада', 'Beard care'),
        ],
      ),
    ],
  },
  {
    key: 'supermarket',
    name: { tr: 'Süpermarket', bg: 'Супермаркет', en: 'Supermarket' },
    listingType: 'PHYSICAL',
    icon: 'basket',
    attributes: [
      brand,
      content,
      {
        key: 'bestBefore',
        type: 'TEXT',
        name: { tr: 'Son tüketim tarihi', bg: 'Срок на годност', en: 'Best before' },
        maxLength: 20,
      },
    ],
    children: [
      node('supermarket.cleaning', 'Ev ve Temizlik', 'Почистване', 'Household cleaning', [
        node(
          'supermarket.cleaning.laundry',
          'Çamaşır deterjanı',
          'Перилни препарати',
          'Laundry detergent',
        ),
        node(
          'supermarket.cleaning.dishes',
          'Bulaşık deterjanı',
          'Препарати за съдове',
          'Dishwashing',
        ),
        node(
          'supermarket.cleaning.surface',
          'Yüzey temizleyici',
          'Почистващи препарати',
          'Surface cleaners',
        ),
        node('supermarket.cleaning.paper', 'Kâğıt ürünleri', 'Хартиени продукти', 'Paper products'),
      ]),
      node('supermarket.food', 'Gıda', 'Храни', 'Food', [
        node('supermarket.food.pantry', 'Bakliyat ve makarna', 'Варива и паста', 'Pulses & pasta'),
        node('supermarket.food.breakfast', 'Kahvaltılık', 'За закуска', 'Breakfast'),
        node('supermarket.food.oils', 'Yağ ve sos', 'Олио и сосове', 'Oils & sauces'),
        node(
          'supermarket.food.canned',
          'Konserve ve hazır yemek',
          'Консерви и готови храни',
          'Canned & ready meals',
        ),
        node(
          'supermarket.food.baking',
          'Un ve pasta malzemesi',
          'Брашно и продукти за печене',
          'Flour & baking',
        ),
      ]),
      node('supermarket.drinks', 'İçecek', 'Напитки', 'Drinks', [
        node('supermarket.drinks.coffee', 'Kahve', 'Кафе', 'Coffee'),
        node('supermarket.drinks.tea', 'Çay', 'Чай', 'Tea'),
        node(
          'supermarket.drinks.soft',
          'Soğuk içecek ve su',
          'Безалкохолни напитки и вода',
          'Soft drinks & water',
        ),
      ]),
      node('supermarket.snacks', 'Atıştırmalık', 'Снаксове', 'Snacks', [
        node(
          'supermarket.snacks.chocolate',
          'Çikolata ve şekerleme',
          'Шоколад и бонбони',
          'Chocolate & sweets',
        ),
        node(
          'supermarket.snacks.biscuits',
          'Bisküvi ve kek',
          'Бисквити и кексове',
          'Biscuits & cakes',
        ),
        node('supermarket.snacks.nuts', 'Kuruyemiş', 'Ядки', 'Nuts & dried fruit'),
        node('supermarket.snacks.chips', 'Cips ve kraker', 'Чипс и крекери', 'Crisps & crackers'),
      ]),
      node('supermarket.babyCare', 'Bebek Bakım', 'Грижа за бебето', 'Baby care', [
        node('supermarket.babyCare.diapers', 'Bebek bezi', 'Памперси', 'Nappies'),
        node('supermarket.babyCare.wipes', 'Islak mendil', 'Мокри кърпички', 'Wet wipes'),
        node(
          'supermarket.babyCare.bath',
          'Bebek şampuanı ve sabunu',
          'Бебешки шампоани и сапуни',
          'Baby shampoo & soap',
        ),
        node(
          'supermarket.babyCare.creams',
          'Bebek kremi ve yağı',
          'Бебешки кремове и олио',
          'Baby cream & oil',
        ),
      ]),
      node('supermarket.pets', 'Petshop', 'Зоомагазин', 'Pet shop', [
        node('supermarket.pets.catFood', 'Kedi maması', 'Храна за котки', 'Cat food'),
        node('supermarket.pets.dogFood', 'Köpek maması', 'Храна за кучета', 'Dog food'),
        node('supermarket.pets.litter', 'Kedi kumu', 'Котешка тоалетна', 'Cat litter'),
        node(
          'supermarket.pets.accessories',
          'Evcil hayvan aksesuarı',
          'Аксесоари за домашни любимци',
          'Pet accessories',
        ),
      ]),
    ],
  },
];

/** Eklemeleri ağaca yerleştirir: var olan sıra ve kategoriler değişmez, yeniler sona gelir. */
export function withStoreCatalog(base: readonly SeedCategory[]): SeedCategory[] {
  const extend = (category: SeedCategory): SeedCategory => {
    const added = STORE_ADDITIONS[category.key] ?? [];
    const children = [...(category.children ?? []).map(extend), ...added];
    return children.length > 0 ? { ...category, children } : category;
  };
  return [...base.map(extend), ...STORE_ROOTS];
}

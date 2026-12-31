import type { Currency, Locale } from '@argus/types';
import { PRODUCT_NAMES } from './demo-names.js';
import type { SceneKey } from './demo-scenes.js';

/** Örnek ilanların metni, fiyatı ve görsel eşlemesi. Anahtarlar kategori yolunun başlangıcıdır. */
export type ByPrefix<T> = readonly (readonly [prefix: string, value: T])[];

/** En uzun eşleşen önek. */
export function byPrefix<T>(table: ByPrefix<T>, key: string): T | undefined {
  let best: readonly [string, T] | undefined;
  for (const row of table) {
    const matches = key === row[0] || key.startsWith(`${row[0]}.`);
    if (matches && (!best || row[0].length > best[0].length)) best = row;
  }
  return best?.[1];
}

const COUNTS: ByPrefix<number> = [
  ['vehicles', 6],
  ['vehicles.cars', 60],
  ['vehicles.suv', 24],
  ['vehicles.motorcycles', 14],
  ['realEstate', 6],
  ['realEstate.housing.sale', 40],
  ['realEstate.housing.rent', 34],
  ['realEstate.land.sale', 12],
  ['digital', 20],
  ['secondHand.electronics.phones', 18],
  ['parts', 10],
  ['machinery', 8],
  ['services', 10],
  ['lessons', 10],
  ['jobs', 10],
  ['animals', 8],
];
/** Yaprak kategorideki ilan sayısı. */
export const listingCount = (key: string) => byPrefix(COUNTS, key) ?? 3;

const PRICES: ByPrefix<readonly [number, number]> = [
  ['vehicles', [350_000, 2_800_000]],
  ['vehicles.cars', [480_000, 3_200_000]],
  ['vehicles.suv', [900_000, 4_500_000]],
  ['vehicles.motorcycles', [65_000, 620_000]],
  ['vehicles.atv', [140_000, 650_000]],
  ['vehicles.utv', [300_000, 1_200_000]],
  ['vehicles.marine', [350_000, 9_000_000]],
  ['vehicles.air', [1_500_000, 22_000_000]],
  ['vehicles.damaged', [120_000, 850_000]],
  ['vehicles.rental', [1_400, 6_500]],
  ['realEstate.timeshare', [60_000, 650_000]],
  ['digital.epin', [50, 2_500]],
  ['digital.gameCurrency', [25, 900]],
  ['digital.gameAccount', [150, 14_000]],
  ['digital.items', [30, 6_000]],
  ['digital.cdKey', [80, 1_800]],
  ['digital.giftCards', [50, 3_000]],
  ['digital.subscriptions', [40, 900]],
  ['digital.randomAccounts', [15, 250]],
  ['digital.software', [60, 2_500]],
  ['digital.freelance', [200, 5_000]],
  ['digital.socialMedia', [25, 900]],
  ['digital.adSales', [150, 4_000]],
  ['digital', [40, 1_800]],
  ['fashion', [150, 1_900]],
  ['fashion.shoes', [450, 4_500]],
  ['fashion.men.outerwear', [700, 5_500]],
  ['fashion.women.outerwear', [700, 5_500]],
  ['fashion.bags', [250, 4_200]],
  ['cosmetics', [80, 1_200]],
  ['supermarket', [25, 420]],
  ['secondHand', [90, 2_600]],
  ['secondHand.electronics', [500, 8_500]],
  ['secondHand.electronics.phones', [6_500, 62_000]],
  ['secondHand.electronics.computers', [9_000, 72_000]],
  ['secondHand.electronics.tablets', [4_000, 32_000]],
  ['secondHand.electronics.tv', [7_000, 45_000]],
  ['secondHand.electronics.consoles', [7_500, 28_000]],
  ['secondHand.electronics.cameras', [6_000, 55_000]],
  ['secondHand.electronics.accessories', [120, 1_800]],
  ['secondHand.home.furniture', [900, 28_000]],
  ['secondHand.home.appliances', [3_000, 34_000]],
  ['secondHand.hobby.bikes', [2_500, 34_000]],
  ['secondHand.hobby.instruments', [1_200, 30_000]],
  ['parts', [250, 14_000]],
  ['machinery', [450_000, 5_800_000]],
  ['services', [500, 12_000]],
  ['lessons', [350, 1_500]],
  ['jobs', [28_000, 80_000]],
  ['animals', [60, 2_400]],
];

/** Metrekare fiyatı (TRY). */
const AREA_PRICES: ByPrefix<readonly [number, number]> = [
  ['realEstate.housing.sale', [28_000, 78_000]],
  ['realEstate.housing.rent', [180, 420]],
  ['realEstate.commercial.sale', [32_000, 95_000]],
  ['realEstate.commercial.rent', [200, 650]],
  ['realEstate.building.sale', [22_000, 55_000]],
  ['realEstate.building.rent', [120, 280]],
  ['realEstate.land.sale', [900, 8_500]],
  ['realEstate.land.rent', [5, 40]],
  ['realEstate.land.flatForLand', [2_000, 9_000]],
  ['realEstate.projects', [35_000, 90_000]],
  ['realEstate.tourism.sale', [25_000, 70_000]],
  ['realEstate.tourism.rent', [90, 260]],
];

/** Fiyatlar TRY yazılır; başka para birimi yaklaşık oranla çevrilir (yalnızca örnek veri). */
const SCALE: Readonly<Record<Currency, number>> = { TRY: 1, EUR: 0.02 };

/** İki anlamlı basamağa yuvarlar: 1.247.311 → 1.250.000. */
export function roundPrice(value: number): number {
  if (value < 20) return Math.max(1, Math.round(value));
  const step = 10 ** Math.max(0, Math.floor(Math.log10(value)) - 1);
  return (Math.round((value / step) * 2) / 2) * step;
}

/** Metnin 0–1 arası sabit değeri: aynı seri ya da semt hep aynı fiyat düzeyindedir. */
export function levelOf(text: string): number {
  let hash = 2_166_136_261;
  for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0)!, 16_777_619) >>> 0;
  return hash / 4_294_967_296;
}

/**
 * Fiyatın kategori aralığındaki yeri (0–1). Aracın düzeyini serisi ve yaşı, konutunkini şehri
 * belirler; kalan küçük oynama rastgeledir. Böylece benzer ilanların fiyatı birbirine yakındır.
 */
export function priceLevel(
  about: { readonly group: string; readonly age?: number },
  random: () => number,
): number {
  const noise = (random() - 0.5) * 0.2;
  const level = 0.4 + 0.5 * levelOf(about.group) - 0.045 * (about.age ?? 0) + noise;
  return Math.min(1, Math.max(0.05 * random(), level));
}

/** TRY tutarını yuvarlar, para birimine çevirir. */
export const scalePrice = (value: number, currency: Currency): number =>
  Math.max(1, Math.round(roundPrice(value * SCALE[currency])));

/** Fiyat, para biriminin tam biriminde. */
export function demoPrice(
  key: string,
  area: number | undefined,
  currency: Currency,
  random: () => number,
): number {
  const perArea = byPrefix(AREA_PRICES, key);
  const [low, high] = perArea ?? byPrefix(PRICES, key) ?? [100, 2_000];
  const base = low * (high / low) ** random() * (perArea && area ? area : 1);
  return scalePrice(base, currency);
}

const SCENE_OF: ByPrefix<readonly SceneKey[]> = [
  ['vehicles', ['car']],
  ['vehicles.suv', ['suv']],
  ['vehicles.vans', ['van']],
  ['vehicles.commercial', ['truck', 'van']],
  ['vehicles.motorcycles', ['motorcycle']],
  ['vehicles.atv', ['motorcycle']],
  ['vehicles.utv', ['suv']],
  ['vehicles.marine', ['boat']],
  ['vehicles.air', ['plane']],
  ['vehicles.caravans', ['caravan']],
  ['machinery', ['digger']],
  ['parts', ['gear', 'tools']],
  ['realEstate', ['apartment']],
  ['realEstate.housing', ['apartment', 'house', 'apartment']],
  ['realEstate.commercial', ['shop', 'office']],
  ['realEstate.building', ['office', 'apartment']],
  ['realEstate.land', ['land']],
  ['realEstate.projects', ['apartment', 'office']],
  ['realEstate.tourism', ['hotel']],
  ['realEstate.timeshare', ['hotel']],
  ['digital', ['epin']],
  ['digital.gameCurrency', ['coins']],
  ['digital.topUp', ['coins']],
  ['digital.gameAccount', ['avatar']],
  ['digital.randomAccounts', ['avatar']],
  ['digital.items', ['sword']],
  ['digital.boosting', ['gamepad']],
  ['digital.cdKey', ['gamepad']],
  ['digital.software', ['code']],
  ['digital.freelance', ['code']],
  ['digital.socialMedia', ['social']],
  ['digital.adSales', ['social']],
  ['fashion', ['tshirt']],
  ['fashion.women.dresses', ['dress']],
  ['fashion.women.bottoms', ['trousers']],
  ['fashion.women.bottoms.skirts', ['dress']],
  ['fashion.women.outerwear', ['jacket']],
  ['fashion.women.tops.shirts', ['jacket']],
  ['fashion.women.tops.cardigans', ['jacket']],
  ['fashion.men.bottoms', ['trousers']],
  ['fashion.men.outerwear', ['jacket']],
  ['fashion.men.tops.shirts', ['jacket']],
  ['fashion.men.tops.cardigans', ['jacket']],
  ['fashion.shoes', ['shoe']],
  ['fashion.bags', ['bag']],
  ['fashion.bags.accessories.watches', ['watch']],
  ['fashion.kids.girls.dresses', ['dress']],
  ['fashion.kids.girls.outerwear', ['jacket']],
  ['fashion.kids.boys.outerwear', ['jacket']],
  ['fashion.kids.boys.trousers', ['trousers']],
  ['fashion.kids.girls.shoes', ['shoe']],
  ['fashion.kids.boys.shoes', ['shoe']],
  ['fashion.kids.baby', ['stroller']],
  ['fashion.kids.baby.clothing', ['tshirt']],
  ['fashion.kids.feeding', ['bottle']],
  ['fashion.kids.nursery', ['bed', 'toy']],
  ['cosmetics', ['bottle']],
  ['supermarket', ['grocery']],
  ['supermarket.babyCare', ['bottle']],
  ['supermarket.cleaning', ['bottle']],
  ['supermarket.pets', ['paw']],
  ['secondHand', ['plant']],
  ['secondHand.electronics', ['appliance']],
  ['secondHand.electronics.phones', ['phone']],
  ['secondHand.electronics.tablets', ['phone']],
  ['secondHand.electronics.computers', ['laptop']],
  ['secondHand.electronics.printers', ['laptop']],
  ['secondHand.electronics.monitors', ['tv']],
  ['secondHand.electronics.tv', ['tv']],
  ['secondHand.electronics.audio', ['headphones']],
  ['secondHand.electronics.cameras', ['camera']],
  ['secondHand.electronics.consoles', ['gamepad']],
  ['secondHand.electronics.gaming', ['gamepad']],
  ['secondHand.electronics.wearables', ['watch']],
  ['secondHand.electronics.accessories', ['phone', 'headphones']],
  ['secondHand.electronics.smallAppliances', ['kitchen', 'appliance']],
  ['secondHand.electronics.personalCare', ['bottle']],
  ['secondHand.home.furniture', ['sofa']],
  ['secondHand.home.appliances', ['appliance']],
  ['secondHand.home.kitchen', ['kitchen']],
  ['secondHand.home.tableware', ['kitchen']],
  ['secondHand.home.lighting', ['lamp']],
  ['secondHand.home.textiles', ['bed']],
  ['secondHand.home.diy', ['tools']],
  ['secondHand.home.household', ['bottle']],
  ['secondHand.hobby', ['ball']],
  ['secondHand.hobby.art', ['book']],
  ['secondHand.hobby.books', ['book']],
  ['secondHand.hobby.bookTypes', ['book']],
  ['secondHand.hobby.stationery', ['book']],
  ['secondHand.hobby.bikes', ['bicycle']],
  ['secondHand.hobby.instruments', ['guitar']],
  ['secondHand.hobby.toys', ['toy']],
  ['secondHand.hobby.toyTypes', ['toy']],
  ['secondHand.hobby.boardGames', ['toy']],
  ['secondHand.hobby.gifts', ['toy']],
  ['animals', ['paw']],
  ['services', ['tools', 'briefcase']],
  ['lessons', ['book']],
  ['jobs', ['briefcase']],
];
export const scenesOf = (key: string): readonly SceneKey[] =>
  byPrefix(SCENE_OF, key) ?? ['briefcase'];

/** Yalnızca örnek veride geçen uydurma markalar (serbest metin marka alanı). */
export const DEMO_BRANDS = [
  'Lunara',
  'Nordika',
  'Mavera',
  'Petek & Co',
  'Vento',
  'Alba Studio',
  'Kordon',
  'Ferah',
] as const;

export type DemoLocale = Extract<Locale, 'tr' | 'bg'>;
export type Tone = 'vehicle' | 'property' | 'digital' | 'item' | 'unused' | 'service';

const TONES: ByPrefix<Tone> = [
  ['vehicles', 'vehicle'],
  ['machinery', 'vehicle'],
  ['realEstate', 'property'],
  ['digital', 'digital'],
  // Kozmetik ve market ürünü ikinci el satılmaz.
  ['cosmetics', 'unused'],
  ['supermarket', 'unused'],
  ['fashion.women.underwear', 'unused'],
  ['fashion.men.underwear', 'unused'],
  ['services', 'service'],
  ['lessons', 'service'],
  ['jobs', 'service'],
];
export const toneOf = (key: string): Tone => byPrefix(TONES, key) ?? 'item';

/** Başlığın sonundaki kısa ek ve açıklama cümleleri. */
const PHRASES: Readonly<
  Record<
    DemoLocale,
    Readonly<Record<Tone, { readonly title: readonly string[]; readonly body: readonly string[] }>>
  >
> = {
  tr: {
    vehicle: {
      title: [
        'masrafsız',
        'bakımları yeni yapıldı',
        'ilk sahibinden',
        'garaj arabası',
        'ekspertiz raporlu',
        'acil satılık',
      ],
      body: [
        'Tüm bakımları zamanında yapıldı, faturaları mevcuttur.',
        'Araç başında küçük bir pazarlık payı vardır.',
        'İstediğiniz yerde ekspertize götürebiliriz.',
        'İç ve dış temizliği yapılmış, kullanıma hazırdır.',
      ],
    },
    property: {
      title: [
        'ferah ve aydınlık',
        'ulaşıma yakın',
        'manzaralı',
        'yatırımlık',
        'boş ve hazır',
        'krediye uygun',
      ],
      body: [
        'Okul, market ve toplu taşımaya yürüme mesafesindedir.',
        'Güneş alan, ferah bir konumdadır.',
        'Yerinde görmek için uygulama içinden mesaj atabilirsiniz.',
        'Tapusu hazır, hemen devir yapılabilir.',
      ],
    },
    digital: {
      title: ['anında teslim', 'güvenilir satıcı', 'uygun fiyat', '7/24 teslimat', 'garantili'],
      body: [
        'Ödemeniz onaylandıktan sonra teslim edilir.',
        'Sorun olursa Güvenli Öde kapsamında iade alırsınız.',
        'Almadan önce oyun ve sunucu bilgisini kontrol edin.',
      ],
    },
    item: {
      title: [
        'tertemiz',
        'yeni gibi',
        'orijinal kutusunda',
        'hızlı kargo',
        'uygun fiyat',
        'az kullanıldı',
        'fırsat ürünü',
      ],
      body: [
        'Aynı gün kargoya verilir.',
        'Ürünün kusuru yoktur, fotoğraflardaki gibidir.',
        'Güvenli Öde ile gönül rahatlığıyla alabilirsiniz.',
        'Sorularınızı mesajla iletebilirsiniz.',
      ],
    },
    unused: {
      title: ['yeni ürün', 'orijinal ambalajında', 'aynı gün kargo', 'uygun fiyat', 'stokta'],
      body: [
        'Açılmamış, orijinal ambalajında gönderilir.',
        'Aynı gün kargoya verilir.',
        'Güvenli Öde ile gönül rahatlığıyla alabilirsiniz.',
      ],
    },
    service: {
      title: ['deneyimli ekip', 'esnek saatler', 'referanslı', 'uygun fiyat', 'hemen başlayabilir'],
      body: [
        'Ayrıntıları mesajla konuşabiliriz.',
        'Hafta içi ve hafta sonu uygun saatlerimiz vardır.',
        'Referans gösterilebilir.',
      ],
    },
  },
  bg: {
    vehicle: {
      title: [
        'обслужен',
        'първи собственик',
        'с експертиза',
        'отлично състояние',
        'без забележки',
        'спешно',
      ],
      body: [
        'Обслужван редовно, фактурите са налични.',
        'Възможен е малък коментар на цената при оглед.',
        'Можем да направим проверка в избран от вас сервиз.',
        'Почистен отвътре и отвън, готов за каране.',
      ],
    },
    property: {
      title: [
        'светъл и просторен имот',
        'близо до транспорт',
        'с хубава гледка',
        'за инвестиция',
        'готов за нанасяне',
      ],
      body: [
        'Училище, магазини и градски транспорт са на пешеходно разстояние.',
        'Слънчево и тихо място.',
        'За оглед пишете ни през приложението.',
        'Документите са готови за сделка.',
      ],
    },
    digital: {
      title: [
        'незабавна доставка',
        'надежден продавач',
        'изгодна цена',
        'доставка 24/7',
        'с гаранция',
      ],
      body: [
        'Доставя се след потвърждаване на плащането.',
        'При проблем получавате парите си обратно чрез сигурно плащане.',
        'Проверете играта и сървъра преди покупка.',
      ],
    },
    item: {
      title: [
        'отлично състояние',
        'като ново',
        'в оригинална кутия',
        'бърза доставка',
        'изгодна цена',
        'малко използвано',
      ],
      body: [
        'Изпраща се в същия ден.',
        'Без забележки, както е на снимките.',
        'Купете спокойно чрез сигурно плащане.',
        'Пишете ни, ако имате въпроси.',
      ],
    },
    unused: {
      title: [
        'нов продукт',
        'в оригинална опаковка',
        'изпращане в същия ден',
        'изгодна цена',
        'налично',
      ],
      body: [
        'Неотворено, изпраща се в оригинална опаковка.',
        'Изпраща се в същия ден.',
        'Купете спокойно чрез сигурно плащане.',
      ],
    },
    service: {
      title: [
        'опитен екип',
        'гъвкаво работно време',
        'с препоръки',
        'изгодна цена',
        'свободни веднага',
      ],
      body: [
        'Можем да уточним подробностите със съобщение.',
        'Свободни часове през седмицата и през уикенда.',
        'Можем да покажем препоръки.',
      ],
    },
  },
};

/** Çok ürünlü kategorilerde ürün adları (kategori adı ilan başlığı olamayacak kadar genel). */
export const ITEM_NAMES: Readonly<Record<DemoLocale, Readonly<Record<string, readonly string[]>>>> =
  {
    tr: {
      ...PRODUCT_NAMES.tr,
      animals: [
        'Kedi tırmalama evi',
        'Köpek tasması ve kayışı',
        'Akvaryum seti 60 litre',
        'Kuş kafesi',
        'Kedi taşıma çantası',
        'Köpek yatağı',
      ],
      services: [
        'Evden eve nakliyat',
        'Boya ve badana',
        'Klima montajı',
        'Ev temizliği',
        'Düğün fotoğrafçılığı',
        'Mobil oto yıkama',
      ],
      lessons: [
        'İngilizce konuşma dersi',
        'Lise matematik özel ders',
        'Gitar dersi',
        'Yazılıma giriş dersi',
        'Yüzme dersi',
        'Piyano dersi',
      ],
      jobs: [
        'Garson',
        'Ön muhasebe elemanı',
        'Kurye',
        'Mağaza satış danışmanı',
        'Web geliştirici',
        'Depo görevlisi',
      ],
      parts: [
        'Ön fren balatası takımı',
        'LED far seti',
        '16 inç çelik jant takımı',
        'Akü 72 Ah',
        'Yan ayna camı',
        'Motor yağı filtresi',
      ],
      machinery: [
        'Paletli ekskavatör',
        'Bekolu yükleyici',
        'Forklift 3 ton',
        'Tarla traktörü',
        'Silindir',
        'Teleskopik yükleyici',
      ],
    },
    bg: {
      ...PRODUCT_NAMES.bg,
      animals: [
        'Катерушка за котки',
        'Нашийник и повод за куче',
        'Аквариум 60 литра',
        'Клетка за птици',
        'Транспортна чанта за котка',
        'Легло за куче',
      ],
      services: [
        'Преместване на дома',
        'Боядисване',
        'Монтаж на климатик',
        'Почистване на дома',
        'Сватбена фотография',
        'Мобилна автомивка',
      ],
      lessons: [
        'Разговорен английски',
        'Частни уроци по математика',
        'Уроци по китара',
        'Въведение в програмирането',
        'Уроци по плуване',
        'Уроци по пиано',
      ],
      jobs: [
        'Сервитьор',
        'Счетоводител',
        'Куриер',
        'Продавач-консултант',
        'Уеб разработчик',
        'Складов работник',
      ],
      parts: [
        'Комплект предни накладки',
        'LED фарове',
        'Комплект джанти 16 цола',
        'Акумулатор 72 Ah',
        'Стъкло за огледало',
        'Маслен филтър',
      ],
      machinery: [
        'Верижен багер',
        'Комбиниран багер',
        'Мотокар 3 тона',
        'Трактор',
        'Валяк',
        'Телескопичен товарач',
      ],
    },
  };

/** Zorunlu serbest metin alanları. */
export const TEXT_VALUES: Readonly<Record<string, readonly string[]>> = {
  brand: DEMO_BRANDS,
  server: ['EU-1', 'EU-2', 'TR-1', 'Global'],
  denomination: ['100', '250', '500', '1000', '2500'],
};

export type StorePlan = 'gallery' | 'realEstateOffice' | 'epinDealer' | 'retail';
export interface DemoSeller {
  /** E-postanın, kimliğin ve mağaza adresinin kökü. */
  readonly handle: string;
  readonly name: Readonly<Record<DemoLocale, string>>;
  /** Mağazaysa paketi ve ürün sattığı kategoriler. */
  readonly store?: { readonly plan: StorePlan; readonly sells: readonly string[] };
}

export const DEMO_SELLERS: readonly DemoSeller[] = [
  {
    handle: 'akasya',
    store: { plan: 'gallery', sells: ['vehicles', 'machinery'] },
    name: { tr: 'Akasya Oto Galeri', bg: 'Автокъща Акация' },
  },
  {
    handle: 'kuzey',
    store: { plan: 'gallery', sells: ['vehicles', 'parts'] },
    name: { tr: 'Kuzey Motors', bg: 'Север Моторс' },
  },
  {
    handle: 'mavikapi',
    store: { plan: 'realEstateOffice', sells: ['realEstate'] },
    name: { tr: 'Mavi Kapı Emlak', bg: 'Имоти Синята врата' },
  },
  {
    handle: 'teras',
    store: { plan: 'realEstateOffice', sells: ['realEstate'] },
    name: { tr: 'Teras Gayrimenkul', bg: 'Тераса Имоти' },
  },
  {
    handle: 'piksel',
    store: { plan: 'epinDealer', sells: ['digital'] },
    name: { tr: 'Piksel Pin', bg: 'Пиксел Пин' },
  },
  {
    handle: 'seviye',
    store: { plan: 'epinDealer', sells: ['digital'] },
    name: { tr: 'Seviye Oyun Dükkânı', bg: 'Ниво Гейм Шоп' },
  },
  {
    handle: 'lodos',
    store: { plan: 'retail', sells: ['fashion'] },
    name: { tr: 'Lodos Butik', bg: 'Бутик Лодос' },
  },
  {
    handle: 'findik',
    store: { plan: 'retail', sells: ['cosmetics', 'fashion.bags', 'supermarket.babyCare'] },
    name: { tr: 'Fındık Kozmetik', bg: 'Козметика Лешник' },
  },
  {
    handle: 'mahalle',
    store: { plan: 'retail', sells: ['supermarket', 'secondHand.home.household'] },
    name: { tr: 'Mahalle Market', bg: 'Квартален магазин' },
  },
  {
    handle: 'volt',
    store: { plan: 'retail', sells: ['secondHand.electronics'] },
    name: { tr: 'Volt Elektronik', bg: 'Волт Електроникс' },
  },
  {
    handle: 'yuva',
    store: { plan: 'retail', sells: ['secondHand.home', 'secondHand.hobby'] },
    name: { tr: 'Yuva Ev ve Hobi', bg: 'Дом и Хоби' },
  },
  { handle: 'ayse', name: { tr: 'Ayşe K.', bg: 'Мария К.' } },
  { handle: 'mehmet', name: { tr: 'Mehmet T.', bg: 'Иван Т.' } },
  { handle: 'zeynep', name: { tr: 'Zeynep A.', bg: 'Елена А.' } },
  { handle: 'emre', name: { tr: 'Emre D.', bg: 'Георги Д.' } },
  { handle: 'selin', name: { tr: 'Selin Ö.', bg: 'Петя О.' } },
  { handle: 'burak', name: { tr: 'Burak Y.', bg: 'Николай Й.' } },
];

/** İlan vermeyen hesaplar: alışveriş yapar, yorum yazar, soru sorar (giydirme son2). */
export const DEMO_BUYERS: readonly DemoSeller[] = [
  { handle: 'alici-01', name: { tr: 'Deniz A.', bg: 'Десислава А.' } },
  { handle: 'alici-02', name: { tr: 'Cem B.', bg: 'Борис Б.' } },
  { handle: 'alici-03', name: { tr: 'Elif Ç.', bg: 'Виктория В.' } },
  { handle: 'alici-04', name: { tr: 'Kerem D.', bg: 'Калоян Г.' } },
  { handle: 'alici-05', name: { tr: 'Derya E.', bg: 'Радост Д.' } },
  { handle: 'alici-06', name: { tr: 'Onur F.', bg: 'Стефан Е.' } },
  { handle: 'alici-07', name: { tr: 'Gizem G.', bg: 'Габриела Ж.' } },
  { handle: 'alici-08', name: { tr: 'Hakan H.', bg: 'Христо З.' } },
  { handle: 'alici-09', name: { tr: 'İpek I.', bg: 'Ивана И.' } },
  { handle: 'alici-10', name: { tr: 'Volkan K.', bg: 'Пламен К.' } },
  { handle: 'alici-11', name: { tr: 'Leyla L.', bg: 'Лилия Л.' } },
  { handle: 'alici-12', name: { tr: 'Mert M.', bg: 'Мартин М.' } },
  { handle: 'alici-13', name: { tr: 'Nil N.', bg: 'Невена Н.' } },
  { handle: 'alici-14', name: { tr: 'Oğuz Ö.', bg: 'Огнян О.' } },
  { handle: 'alici-15', name: { tr: 'Pınar P.', bg: 'Полина П.' } },
  { handle: 'alici-16', name: { tr: 'Sinan S.', bg: 'Симеон С.' } },
  { handle: 'alici-17', name: { tr: 'Tuğçe T.', bg: 'Теодора Т.' } },
  { handle: 'alici-18', name: { tr: 'Umut Ü.', bg: 'Явор Ю.' } },
];

/** Yalnızca mağazaların satabildiği kategoriler (ADR-0102). */
export const storeOnly = (key: string) =>
  ['cosmetics', 'supermarket', 'fashion.women.underwear', 'fashion.men.underwear'].some(
    (prefix) => key === prefix || key.startsWith(`${prefix}.`),
  );

/** İlanların dörtte üçü bu şehirlerden (yerel yazım). */
export const BIG_CITIES: ReadonlySet<string> = new Set([
  'İstanbul',
  'Ankara',
  'İzmir',
  'Bursa',
  'Antalya',
  'Muğla',
  'София',
  'Пловдив',
  'Варна',
  'Бургас',
  'Русе',
  'Стара Загора',
]);

/**
 * Emlak endeksinin (ADR-0132) örnek yerleri: il, ilçe ve konut fiyatının kategori aralığındaki yeri
 * (0–1). Her yere aynı sayıda satılık ve kiralık ilan eklenir; harita ve sıralama boş kalmaz.
 */
export const HOME_SPOTS: readonly (readonly [city: string, district: string, level: number])[] = [
  ['İstanbul', 'Beşiktaş', 0.97],
  ['İstanbul', 'Kadıköy', 0.92],
  ['İstanbul', 'Sarıyer', 0.88],
  ['İstanbul', 'Şişli', 0.8],
  ['İstanbul', 'Üsküdar', 0.74],
  ['İstanbul', 'Ataşehir', 0.66],
  ['İstanbul', 'Maltepe', 0.56],
  ['İstanbul', 'Beylikdüzü', 0.34],
  ['Ankara', 'Çankaya', 0.55],
  ['Ankara', 'Yenimahalle', 0.36],
  ['Ankara', 'Keçiören', 0.2],
  ['İzmir', 'Karşıyaka', 0.68],
  ['İzmir', 'Konak', 0.6],
  ['İzmir', 'Bornova', 0.5],
  ['Muğla', 'Bodrum', 0.95],
  ['Antalya', 'Konyaaltı', 0.72],
  ['Antalya', 'Muratpaşa', 0.58],
  ['Bursa', 'Nilüfer', 0.44],
  ['Mersin', 'Yenişehir', 0.38],
  ['Eskişehir', 'Tepebaşı', 0.33],
  ['Trabzon', 'Ortahisar', 0.31],
  ['Samsun', 'Atakum', 0.27],
  ['Kayseri', 'Melikgazi', 0.18],
  ['Gaziantep', 'Şehitkâmil', 0.22],
  ['Diyarbakır', 'Kayapınar', 0.12],
  ['София (столица)', 'Столична', 0.95],
  ['Пловдив', 'Пловдив', 0.66],
  ['Варна', 'Варна', 0.78],
  ['Варна', 'Аксаково', 0.5],
  ['Бургас', 'Бургас', 0.64],
  ['Бургас', 'Созопол', 0.72],
  ['Бургас', 'Несебър', 0.56],
  ['Благоевград', 'Банско', 0.6],
  ['Благоевград', 'Благоевград', 0.42],
  ['Русе', 'Русе', 0.4],
  ['Стара Загора', 'Стара Загора', 0.46],
  ['Велико Търново', 'Велико Търново', 0.38],
  ['Плевен', 'Плевен', 0.26],
  ['Шумен', 'Шумен', 0.22],
  ['Хасково', 'Хасково', 0.24],
  ['Добрич', 'Добрич', 0.18],
  ['Перник', 'Перник', 0.3],
  ['Сливен', 'Сливен', 0.12],
];
/** Yer başına satılık ve kiralık ilan. */
export const HOMES_PER_SPOT = 7;

interface Phrases {
  readonly title: readonly string[];
  readonly body: readonly string[];
}

const RENT: Readonly<Record<DemoLocale, Phrases>> = {
  tr: {
    title: ['ferah ve aydınlık', 'ulaşıma yakın', 'manzaralı', 'hemen taşınmaya hazır'],
    body: [
      'Okul, market ve toplu taşımaya yürüme mesafesindedir.',
      'Güneş alan, ferah bir konumdadır.',
      'Yerinde görmek için uygulama içinden mesaj atabilirsiniz.',
    ],
  },
  bg: {
    title: ['светъл и просторен', 'близо до транспорт', 'с хубава гледка', 'свободен веднага'],
    body: [
      'Училище, магазини и градски транспорт са на пешеходно разстояние.',
      'Слънчево и тихо място.',
      'За оглед пишете ни през приложението.',
    ],
  },
};
const LAND: Readonly<Record<DemoLocale, Phrases>> = {
  tr: {
    title: ['yola cepheli', 'imarlı', 'yatırımlık', 'köşe parsel', 'tapusu hazır'],
    body: [
      'Elektrik ve su hattı parselin önünden geçer.',
      'İmar durumunu belediyeden sorgulayabilirsiniz.',
      'Yerinde göstermek için uygun gününüzü yazın.',
    ],
  },
  bg: {
    title: ['с лице към път', 'в регулация', 'за инвестиция', 'ъглов парцел', 'готови документи'],
    body: [
      'Ток и вода има до границата на имота.',
      'Статутът може да се провери в общината.',
      'За оглед напишете кога ви е удобно.',
    ],
  },
};

/** Türün genel cümlelerinin uymadığı kategoriler: hasarlı araç "masrafsız", arsa "aydınlık" olmaz. */
const OWN_PHRASES: Readonly<Record<DemoLocale, ByPrefix<Phrases>>> = {
  tr: [
    [
      'vehicles.damaged',
      {
        title: ['onarıma uygun', 'parça için ideal', 'olduğu gibi satılık', 'evrakları tam'],
        body: [
          'Hasarı fotoğraflarda görünür, gizlenen bir kusur yoktur.',
          'Araç kendi yürümez, çekiciyle alınmalıdır.',
          'Parça parça satılmaz, bütün olarak verilir.',
        ],
      },
    ],
    [
      'vehicles.rental',
      {
        title: ['kasko dahil', 'havalimanına teslim', 'sınırsız kilometre', 'depozitosuz'],
        body: [
          'Teslimden önce iç ve dış temizliği yapılır.',
          'Fiyat, seçilen kira dönemi içindir.',
          'En az iki yıllık ehliyet gerekir.',
        ],
      },
    ],
    ['realEstate.housing.rent', RENT.tr],
    ['realEstate.commercial.rent', RENT.tr],
    ['realEstate.building.rent', RENT.tr],
    ['realEstate.tourism.rent', RENT.tr],
    ['realEstate.land', LAND.tr],
    [
      'jobs',
      {
        title: ['tam zamanlı', 'yarı zamanlı', 'sigortalı', 'hemen başlayacak'],
        body: [
          'Deneyim tercih sebebidir, şart değildir.',
          'Yemek ve yol ücreti karşılanır.',
          'Özgeçmişinizi mesajla iletebilirsiniz.',
        ],
      },
    ],
  ],
  bg: [
    [
      'vehicles.damaged',
      {
        title: ['подходящ за ремонт', 'идеален за части', 'продава се както е', 'с документи'],
        body: [
          'Щетите се виждат на снимките, няма скрити дефекти.',
          'Не се движи на собствен ход, нужна е пътна помощ.',
          'Не се продава на части, само цял.',
        ],
      },
    ],
    [
      'vehicles.rental',
      {
        title: ['с автокаско', 'доставка до летището', 'без лимит на километрите', 'без депозит'],
        body: [
          'Почиства се отвътре и отвън преди предаване.',
          'Цената е за избрания период на наем.',
          'Нужна е шофьорска книжка от поне две години.',
        ],
      },
    ],
    ['realEstate.housing.rent', RENT.bg],
    ['realEstate.commercial.rent', RENT.bg],
    ['realEstate.building.rent', RENT.bg],
    ['realEstate.tourism.rent', RENT.bg],
    ['realEstate.land', LAND.bg],
    [
      'jobs',
      {
        title: ['пълен работен ден', 'непълен работен ден', 'с осигуровки', 'започване веднага'],
        body: [
          'Опитът е предимство, но не е задължителен.',
          'Осигуряваме храна и пътни разходи.',
          'Изпратете автобиография със съобщение.',
        ],
      },
    ],
  ],
};

/** Kategorinin başlık eki ve açıklama cümleleri. */
export const phrasesOf = (locale: DemoLocale, key: string): Phrases =>
  byPrefix(OWN_PHRASES[locale], key) ?? PHRASES[locale][toneOf(key)];

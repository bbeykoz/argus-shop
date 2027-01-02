import { SKIN_EXTERIOR, SKIN_FLOAT } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import type { AttributeType } from '../attribute-schema.js';
import type { ListingType } from '../catalog-admin.service.js';
import { GAMES, GAME_SERVERS, SKIN_EXTERIOR_OPTIONS } from './games.data.js';
import { withStoreCatalog } from './catalog.store-data.js';
import { REAL_ESTATE } from './real-estate.data.js';
import { option, same, t } from './seed-text.js';
import { VEHICLE_BRANDS, VEHICLE_MODELS, VEHICLE_SERIES } from './vehicles.data.js';

/**
 * Başlangıç kataloğu (Faz 2a). Yalnızca eksik kayıtlar eklenir; yönetim panelindeki
 * değişikliklerin üzerine yazılmaz. Araç marka, seri ve model listesi `vehicles.data.ts`'te.
 */
export type Text = Readonly<Record<Locale, string>>;

export interface SeedOption {
  readonly value: string;
  readonly label: Text;
  /** Bağımlı alanda üst seçeneğin değeri */
  readonly parent?: string;
}

export interface SeedAttribute {
  readonly key: string;
  readonly type: AttributeType;
  readonly name: Text;
  readonly required?: boolean;
  readonly filterable?: boolean;
  readonly dependsOn?: string;
  readonly min?: number;
  readonly max?: number;
  readonly maxLength?: number;
  readonly unit?: Text;
  /** Tutar alanı: birimi marketin para birimi simgesidir (`unit` yazılmaz). */
  readonly currencyUnit?: true;
  readonly options?: readonly SeedOption[];
  /** Seçenekler bu kategorinin aynı anahtarlı alanından gelir (kopyalanmaz); `options` boştur. */
  readonly optionsFrom?: string;
  /** Yalnızca bu marketlerde (ör. BG'ye özgü винетка) */
  readonly markets?: readonly Market[];
}

export interface SeedCategory {
  readonly key: string;
  readonly name: Text;
  readonly listingType?: ListingType;
  readonly icon?: string;
  readonly attributes?: readonly SeedAttribute[];
  readonly children?: readonly SeedCategory[];
  readonly markets?: readonly Market[];
  /** Başlangıçta kapalı (ör. hukuki inceleme bekleyen kategori) */
  readonly disabled?: boolean;
}

/** Boya/değişen parça durumları (giydirme b2; sıra `BODY_STATES` ile aynı). */
const BODY_STATE_OPTIONS: SeedOption[] = [
  option('original', t('Orijinal', 'Оригинал', 'Original')),
  option('localPaint', t('Lokal boyalı', 'Частично боядисан', 'Partly painted')),
  option('painted', t('Boyalı', 'Боядисан', 'Painted')),
  option('replaced', t('Değişen', 'Сменен', 'Replaced')),
];

/** Otomobil parça alanları: anahtarlar `@argus/config` `BODY_PARTS` ile aynı. */
const BODY_PART_ATTRIBUTES: SeedAttribute[] = (
  [
    ['bodyFrontBumper', t('Ön tampon', 'Предна броня', 'Front bumper')],
    ['bodyHood', t('Motor kaputu', 'Преден капак', 'Bonnet')],
    ['bodyRoof', t('Tavan', 'Покрив', 'Roof')],
    ['bodyTrunk', t('Bagaj kapağı', 'Заден капак', 'Boot lid')],
    ['bodyRearBumper', t('Arka tampon', 'Задна броня', 'Rear bumper')],
    ['bodyFrontLeftFender', t('Sol ön çamurluk', 'Ляв преден калник', 'Front left wing')],
    ['bodyFrontLeftDoor', t('Sol ön kapı', 'Лява предна врата', 'Front left door')],
    ['bodyRearLeftDoor', t('Sol arka kapı', 'Лява задна врата', 'Rear left door')],
    ['bodyRearLeftFender', t('Sol arka çamurluk', 'Ляв заден калник', 'Rear left wing')],
    ['bodyFrontRightFender', t('Sağ ön çamurluk', 'Десен преден калник', 'Front right wing')],
    ['bodyFrontRightDoor', t('Sağ ön kapı', 'Дясна предна врата', 'Front right door')],
    ['bodyRearRightDoor', t('Sağ arka kapı', 'Дясна задна врата', 'Rear right door')],
    ['bodyRearRightFender', t('Sağ arka çamurluk', 'Десен заден калник', 'Rear right wing')],
  ] as const
).map(([key, name]) => ({ key, type: 'SELECT', name, options: BODY_STATE_OPTIONS }));

const EQUIPMENT: SeedOption[] = [
  option('abs', same('ABS')),
  option('esp', same('ESP')),
  option('airbags', t('Hava yastıkları', 'Въздушни възглавници', 'Airbags')),
  option('cruiseControl', t('Hız sabitleyici', 'Автопилот', 'Cruise control')),
  option('climate', t('Klima', 'Климатик', 'Air conditioning')),
  option('navigation', t('Navigasyon', 'Навигация', 'Navigation')),
  option('parkingSensors', t('Park sensörü', 'Парктроник', 'Parking sensors')),
  option('rearCamera', t('Geri görüş kamerası', 'Камера за задно виждане', 'Rear camera')),
  option('sunroof', t('Sunroof', 'Шибидах', 'Sunroof')),
  option('leather', t('Deri koltuk', 'Кожен салон', 'Leather seats')),
  option('heatedSeats', t('Isıtmalı koltuk', 'Подгрев на седалките', 'Heated seats')),
  option('keyless', t('Anahtarsız giriş', 'Безключов достъп', 'Keyless entry')),
  option('ledHeadlights', t('LED far', 'LED фарове', 'LED headlights')),
  option('bluetooth', same('Bluetooth')),
  option('carplay', same('Apple CarPlay / Android Auto')),
  option('alloyWheels', t('Alaşım jant', 'Алуминиеви джанти', 'Alloy wheels')),
];

const COLORS: SeedOption[] = [
  option('black', t('Siyah', 'Черен', 'Black')),
  option('white', t('Beyaz', 'Бял', 'White')),
  option('gray', t('Gri', 'Сив', 'Gray')),
  option('silver', t('Gümüş', 'Сребрист', 'Silver')),
  option('red', t('Kırmızı', 'Червен', 'Red')),
  option('blue', t('Mavi', 'Син', 'Blue')),
  option('green', t('Yeşil', 'Зелен', 'Green')),
  option('yellow', t('Sarı', 'Жълт', 'Yellow')),
  option('brown', t('Kahverengi', 'Кафяв', 'Brown')),
  option('beige', t('Bej', 'Бежов', 'Beige')),
  option('other', t('Diğer', 'Друг', 'Other')),
];

const color: SeedAttribute = {
  key: 'color',
  type: 'SELECT',
  name: t('Renk', 'Цвят', 'Colour'),
  filterable: true,
  options: COLORS,
};

const condition: SeedAttribute = {
  key: 'condition',
  type: 'SELECT',
  name: t('Durumu', 'Състояние', 'Condition'),
  required: true,
  filterable: true,
  options: [
    option('new', t('Sıfır', 'Нов', 'New')),
    option('like-new', t('Sıfır ayarında', 'Като нов', 'Like new')),
    option('good', t('İyi', 'Добро', 'Good')),
    option('fair', t('Orta', 'Задоволително', 'Fair')),
    option('for-parts', t('Parça için', 'За части', 'For parts')),
  ],
};

const year = (min: number): SeedAttribute => ({
  key: 'year',
  type: 'NUMBER',
  name: t('Yıl', 'Година', 'Year'),
  required: true,
  filterable: true,
  min,
  max: 2027,
});

const FUELS = {
  petrol: option('petrol', t('Benzin', 'Бензин', 'Petrol')),
  diesel: option('diesel', t('Dizel', 'Дизел', 'Diesel')),
  lpg: option('lpg', t('LPG ve benzin', 'Газ и бензин', 'LPG and petrol')),
  hybrid: option('hybrid', t('Hibrit', 'Хибрид', 'Hybrid')),
  electric: option('electric', t('Elektrik', 'Електрически', 'Electric')),
};

const km = (required: boolean): SeedAttribute => ({
  key: 'km',
  type: 'NUMBER',
  name: t('Kilometre', 'Пробег', 'Mileage'),
  required,
  filterable: true,
  min: 0,
  max: 2_000_000,
  unit: same('km'),
});

const fuel = (required: boolean, options: readonly SeedOption[]): SeedAttribute => ({
  key: 'fuel',
  type: 'SELECT',
  name: t('Yakıt', 'Гориво', 'Fuel'),
  required,
  filterable: true,
  options,
});

/** Marka → seri → model zinciri. Listeler otomobilde durur; diğer kategoriler onu kullanır. */
const CAR_LISTS = 'vehicles.cars';
function vehicleChain(shared: boolean): SeedAttribute[] {
  const list = (options: readonly SeedOption[]) =>
    shared ? { optionsFrom: CAR_LISTS } : { options };
  return [
    {
      key: 'brand',
      type: 'SELECT',
      name: t('Marka', 'Марка', 'Make'),
      required: true,
      filterable: true,
      ...list(VEHICLE_BRANDS),
    },
    {
      key: 'series',
      type: 'SELECT',
      name: t('Seri', 'Серия', 'Series'),
      required: true,
      filterable: true,
      dependsOn: 'brand',
      ...list(VEHICLE_SERIES),
    },
    {
      key: 'model',
      type: 'SELECT',
      name: t('Model', 'Модел', 'Model'),
      filterable: true,
      dependsOn: 'series',
      ...list(VEHICLE_MODELS),
    },
  ];
}

const gear: SeedAttribute = {
  key: 'gear',
  type: 'SELECT',
  name: t('Vites', 'Скоростна кутия', 'Gearbox'),
  required: true,
  filterable: true,
  options: [
    option('manual', t('Manuel', 'Ръчна', 'Manual')),
    option('automatic', t('Otomatik', 'Автоматична', 'Automatic')),
    option('semi-automatic', t('Yarı otomatik', 'Полуавтоматична', 'Semi-automatic')),
  ],
};

/** Otomobildeki alanın aynısı; seçenekleri kopyalanmaz. */
const asInCars = ({ options: _options, ...attribute }: SeedAttribute): SeedAttribute => ({
  ...attribute,
  optionsFrom: CAR_LISTS,
});

const powerHp: SeedAttribute = {
  key: 'powerHp',
  type: 'NUMBER',
  name: t('Motor gücü', 'Мощност', 'Power'),
  filterable: true,
  min: 1,
  max: 2_000,
  unit: t('hp', 'к.с.', 'hp'),
};

const engineCc = (min: number, max: number): SeedAttribute => ({
  key: 'engineCc',
  type: 'NUMBER',
  name: t('Motor hacmi', 'Кубатура', 'Engine size'),
  filterable: true,
  min,
  max,
  unit: t('cc', 'куб. см', 'cc'),
});

const drive: SeedAttribute = {
  key: 'drive',
  type: 'SELECT',
  name: t('Çekiş', 'Задвижване', 'Drivetrain'),
  filterable: true,
  options: [
    option('front', t('Önden çekiş', 'Предно', 'Front-wheel drive')),
    option('rear', t('Arkadan itiş', 'Задно', 'Rear-wheel drive')),
    option('all', t('4x4', '4x4', 'Four-wheel drive')),
  ],
};

const equipment: SeedAttribute = {
  key: 'equipment',
  type: 'MULTISELECT',
  name: t('Donanım', 'Оборудване', 'Equipment'),
  options: EQUIPMENT,
};

const text = (key: string, name: Text, maxLength = 60): SeedAttribute => ({
  key,
  type: 'TEXT',
  name,
  maxLength,
});
const makeText = text('brand', t('Marka', 'Марка', 'Make'));
const modelText = text('model', t('Model', 'Модел', 'Model'));

const select = (
  key: string,
  name: Text,
  options: readonly SeedOption[],
  required = false,
): SeedAttribute => ({
  key,
  type: 'SELECT',
  name,
  required,
  filterable: true,
  options,
});
const count = (key: string, name: Text, min: number, max: number, unit?: Text): SeedAttribute => ({
  key,
  type: 'NUMBER',
  name,
  filterable: true,
  min,
  max,
  ...(unit ? { unit } : {}),
});

const MOTORCYCLE_BRANDS = [
  'Aprilia',
  'Arora',
  'Bajaj',
  'Benelli',
  'Beta',
  'BMW',
  'Brixton',
  'BSA',
  'Cagiva',
  'CFMOTO',
  'CZ',
  'Daelim',
  'Derbi',
  'Ducati',
  'Falcon',
  'Fantic',
  'GasGas',
  'Gilera',
  'Harley-Davidson',
  'Hero',
  'Honda',
  'Husqvarna',
  'Hyosung',
  'Indian',
  'Jawa',
  'Kanuni',
  'Kawasaki',
  'Keeway',
  'KTM',
  'Kuba',
  'Kymco',
  'Lifan',
  'Malaguti',
  'Mash',
  'Mondial',
  'Moto Guzzi',
  'Moto Morini',
  'MV Agusta',
  'MZ',
  'Peugeot',
  'Piaggio',
  'QJMotor',
  'Ramzey',
  'RKS',
  'Royal Enfield',
  'Sherco',
  'Simson',
  'Stels',
  'Suzuki',
  'SWM',
  'SYM',
  'Triumph',
  'TVS',
  'Ural',
  'Vespa',
  'Victory',
  'Voge',
  'Volta',
  'Yamaha',
  'Yuki',
  'Zero',
  'Zontes',
];

const OTHER_VEHICLE = option('other', t('Diğer', 'Друг', 'Other'));

/** ATV ve UTV: marka listesi küçük, elle yazılır. */
const OFFROAD_ATTRIBUTES: readonly SeedAttribute[] = [
  makeText,
  modelText,
  engineCc(49, 3_000),
  powerHp,
];

/** Oyun ya da platform (giydirme e1): tek liste, `digital` kökünden bütün türlere miras kalır. */
const game: SeedAttribute = {
  key: 'game',
  type: 'SELECT',
  name: t('Oyun / platform', 'Игра / платформа', 'Game / platform'),
  required: true,
  filterable: true,
  options: GAMES,
};
/** Türün ilanı oyuna bağlı olmayabilir (tasarım, yazılım): aynı liste, isteğe bağlı. */
const optionalGame: SeedAttribute = {
  key: 'game',
  type: 'SELECT',
  name: t('Oyun / platform', 'Игра / платформа', 'Game / platform'),
  required: false,
  filterable: true,
  optionsFrom: 'digital',
};
const manualDelivery: SeedAttribute = {
  key: 'deliveryType',
  type: 'SELECT',
  name: t('Teslimat', 'Доставка', 'Delivery'),
  required: true,
  options: [
    option('manual', t('Satıcı teslim eder', 'Ръчна доставка от продавача', 'Delivered by seller')),
  ],
};
const denomination: SeedAttribute = {
  key: 'denomination',
  type: 'TEXT',
  name: t('Paket / tutar', 'Пакет / стойност', 'Package / amount'),
  required: true,
  maxLength: 60,
};
const server: SeedAttribute = {
  key: 'server',
  type: 'TEXT',
  name: t('Sunucu', 'Сървър', 'Server'),
  maxLength: 60,
};

const REGIONS: SeedOption[] = [
  option('global', t('Global', 'Глобален', 'Global')),
  option('turkiye', t('Türkiye', 'Турция', 'Türkiye')),
  option('europe', t('Avrupa', 'Европа', 'Europe')),
  option('north-america', t('Kuzey Amerika', 'Северна Америка', 'North America')),
  option('asia', t('Asya', 'Азия', 'Asia')),
  option('other', t('Diğer', 'Друг', 'Other')),
];

/** Oyun içi rank / lig (ör. "Altın 2", "Immortal"); hesap ve boost ilanlarında. */
const rank: SeedAttribute = {
  key: 'rank',
  type: 'TEXT',
  name: t('Rank / lig', 'Ранг / лига', 'Rank / league'),
  maxLength: 40,
};

const clothingSize: SeedAttribute = {
  key: 'size',
  type: 'SELECT',
  name: t('Beden', 'Размер', 'Size'),
  required: true,
  filterable: true,
  options: ['xs', 's', 'm', 'l', 'xl', 'xxl'].map((v) => option(v, same(v.toUpperCase()))),
};

const BASE_CATALOG: readonly SeedCategory[] = [
  {
    key: 'vehicles',
    name: t('Vasıta', 'Превозни средства', 'Vehicles'),
    listingType: 'VEHICLE',
    icon: 'car',
    attributes: [
      year(1950),
      km(true),
      fuel(true, Object.values(FUELS)),
      color,
      {
        key: 'damageRecord',
        type: 'BOOLEAN',
        name: t('Hasar kaydı var', 'Има регистрирани щети', 'Has damage record'),
        filterable: true,
      },
      {
        key: 'vignette',
        type: 'BOOLEAN',
        name: t('Geçerli vinyet', 'Валидна винетка', 'Valid vignette'),
        markets: ['BG'],
      },
      {
        key: 'registered',
        type: 'BOOLEAN',
        name: t('Tescilli', 'Регистриран', 'Registered'),
        markets: ['BG'],
      },
    ],
    children: [
      {
        key: 'vehicles.cars',
        name: t('Otomobil', 'Автомобили', 'Cars'),
        attributes: [
          ...vehicleChain(false),
          gear,
          select('body', t('Kasa tipi', 'Тип купе', 'Body type'), [
            option('sedan', t('Sedan', 'Седан', 'Saloon')),
            option('hatchback', t('Hatchback', 'Хечбек', 'Hatchback')),
            option('station-wagon', t('Station wagon', 'Комби', 'Estate')),
            option('suv', t('SUV', 'Джип', 'SUV')),
            option('coupe', t('Coupe', 'Купе', 'Coupé')),
            option('cabrio', t('Cabrio', 'Кабрио', 'Convertible')),
            option('mpv', t('MPV', 'Ван', 'MPV')),
          ]),
          powerHp,
          engineCc(0, 10_000),
          equipment,
          ...BODY_PART_ATTRIBUTES,
        ],
      },
      {
        key: 'vehicles.suv',
        name: t('Arazi, SUV ve Pickup', 'Джипове и пикапи', 'SUVs and pickups'),
        attributes: [
          ...vehicleChain(true),
          asInCars(gear),
          select('body', t('Kasa tipi', 'Тип купе', 'Body type'), [
            option('suv', t('SUV', 'Джип', 'SUV')),
            option('off-road', t('Arazi aracı', 'Високопроходим', 'Off-roader')),
            option('pickup', t('Pickup', 'Пикап', 'Pickup')),
          ]),
          drive,
          powerHp,
          engineCc(0, 10_000),
          asInCars(equipment),
          ...BODY_PART_ATTRIBUTES.map(asInCars),
        ],
      },
      {
        key: 'vehicles.electric',
        name: t('Elektrikli Araçlar', 'Електромобили', 'Electric vehicles'),
        attributes: [
          fuel(true, [FUELS.electric, FUELS.hybrid]),
          ...vehicleChain(true),
          count('rangeKm', t('Menzil', 'Пробег с едно зареждане', 'Range'), 1, 2_000, same('km')),
          count(
            'batteryKwh',
            t('Batarya kapasitesi', 'Капацитет на батерията', 'Battery capacity'),
            1,
            500,
            same('kWh'),
          ),
          powerHp,
          asInCars(equipment),
          ...BODY_PART_ATTRIBUTES.map(asInCars),
        ],
      },
      {
        key: 'vehicles.motorcycles',
        name: t('Motosiklet', 'Мотоциклети', 'Motorcycles'),
        attributes: [
          select(
            'brand',
            t('Marka', 'Марка', 'Make'),
            [
              ...MOTORCYCLE_BRANDS.map((label) =>
                option(label.toLowerCase().replaceAll(' ', '-'), same(label)),
              ),
              OTHER_VEHICLE,
            ],
            true,
          ),
          engineCc(49, 3_000),
          modelText,
          powerHp,
          select('body', t('Tip', 'Тип', 'Type'), [
            option('scooter', t('Scooter', 'Скутер', 'Scooter')),
            option('naked', same('Naked')),
            option('racing', t('Racing', 'Пистов', 'Sport')),
            option('touring', t('Touring', 'Туристически', 'Touring')),
            option('chopper', t('Chopper ve cruiser', 'Чопър и круизър', 'Chopper and cruiser')),
            option('enduro', t('Enduro', 'Ендуро', 'Enduro')),
            option('cross', t('Cross', 'Крос', 'Motocross')),
            option('cub', t('Cub', 'Мотопед', 'Moped')),
            OTHER_VEHICLE,
          ]),
        ],
      },
      {
        key: 'vehicles.vans',
        name: t('Minivan ve Panelvan', 'Минивани и ванове', 'Minivans and panel vans'),
        attributes: [
          ...vehicleChain(true),
          asInCars(gear),
          select('body', t('Kasa tipi', 'Тип купе', 'Body type'), [
            option('minivan', t('Minivan', 'Миниван', 'Minivan')),
            option('panel-van', t('Panelvan', 'Товарен ван', 'Panel van')),
            option('combi', t('Camlı van', 'Комби', 'Window van')),
            option('minibus', t('Minibüs', 'Микробус', 'Minibus')),
          ]),
          count('seats', t('Koltuk sayısı', 'Брой места', 'Seats'), 1, 30),
          powerHp,
          engineCc(0, 10_000),
          asInCars(equipment),
          ...BODY_PART_ATTRIBUTES.map(asInCars),
        ],
      },
      {
        key: 'vehicles.commercial',
        name: t('Ticari Araçlar', 'Бусове и камиони', 'Commercial vehicles'),
        attributes: [
          makeText,
          modelText,
          select('commercialType', t('Araç tipi', 'Вид', 'Vehicle type'), [
            option('light-truck', t('Kamyonet', 'Лекотоварен', 'Light truck')),
            option('truck', t('Kamyon', 'Камион', 'Lorry')),
            option('tractor-unit', t('Çekici', 'Влекач', 'Tractor unit')),
            option('trailer', t('Dorse ve römork', 'Ремарке', 'Trailer')),
            option('bus', t('Otobüs', 'Автобус', 'Bus')),
            option('minibus', t('Minibüs', 'Микробус', 'Minibus')),
            option('recovery', t('Oto kurtarıcı', 'Пътна помощ', 'Recovery truck')),
            OTHER_VEHICLE,
          ]),
          powerHp,
        ],
      },
      {
        key: 'vehicles.rental',
        name: t('Kiralık Araçlar', 'Автомобили под наем', 'Vehicles for rent'),
        attributes: [
          select(
            'rentalPeriod',
            t('Kira dönemi', 'Период на наем', 'Rental period'),
            [
              option('daily', t('Günlük', 'На ден', 'Daily')),
              option('weekly', t('Haftalık', 'На седмица', 'Weekly')),
              option('monthly', t('Aylık', 'На месец', 'Monthly')),
            ],
            true,
          ),
          ...vehicleChain(true),
          asInCars(gear),
          count('seats', t('Koltuk sayısı', 'Брой места', 'Seats'), 1, 30),
          km(false),
        ],
      },
      {
        key: 'vehicles.marine',
        name: t('Deniz Araçları', 'Лодки и яхти', 'Boats and yachts'),
        attributes: [
          select(
            'marineType',
            t('Tekne tipi', 'Вид', 'Boat type'),
            [
              option('motor-yacht', t('Motoryat', 'Моторна яхта', 'Motor yacht')),
              option('sailboat', t('Yelkenli', 'Ветроходна лодка', 'Sailing boat')),
              option('speedboat', t('Sürat teknesi', 'Моторна лодка', 'Speedboat')),
              option('inflatable', t('Şişme bot', 'Надуваема лодка', 'Inflatable boat')),
              option('fishing', t('Balıkçı teknesi', 'Рибарска лодка', 'Fishing boat')),
              option('gulet', t('Gulet', 'Гулет', 'Gulet')),
              option('jet-ski', t('Jet ski', 'Джет', 'Jet ski')),
              OTHER_VEHICLE,
            ],
            true,
          ),
          makeText,
          modelText,
          count('lengthM', t('Boy', 'Дължина', 'Length'), 1, 200, same('m')),
          count('engineHours', t('Motor saati', 'Моточасове', 'Engine hours'), 0, 100_000, {
            tr: 'saat',
            bg: 'ч.',
            en: 'h',
          }),
          powerHp,
          fuel(false, Object.values(FUELS)),
          km(false),
        ],
      },
      {
        key: 'vehicles.damaged',
        name: t('Hasarlı Araçlar', 'Катастрофирали автомобили', 'Damaged vehicles'),
        attributes: [
          select(
            'damageType',
            t('Hasar türü', 'Вид щета', 'Damage type'),
            [
              option('crash', t('Kazalı', 'Катастрофирал', 'Crash damage')),
              option('total-loss', t('Pert kayıtlı', 'Тотална щета', 'Written off')),
              option('mechanical', t('Mekanik arızalı', 'Технически проблем', 'Mechanical fault')),
              option('flood', t('Su baskını', 'Наводнен', 'Flood damage')),
              option('fire', t('Yangın', 'Опожарен', 'Fire damage')),
              option('hail', t('Dolu hasarı', 'Градушка', 'Hail damage')),
            ],
            true,
          ),
          ...vehicleChain(true),
          asInCars(gear),
          powerHp,
          engineCc(0, 10_000),
          ...BODY_PART_ATTRIBUTES.map(asInCars),
        ],
      },
      {
        key: 'vehicles.caravans',
        name: t('Karavan', 'Каравани и кемпери', 'Caravans and motorhomes'),
        attributes: [
          select(
            'caravanType',
            t('Karavan tipi', 'Вид', 'Type'),
            [
              option('motorhome', t('Motokaravan', 'Кемпер', 'Motorhome')),
              option('trailer', t('Çekme karavan', 'Каравана', 'Touring caravan')),
              option('pop-up', t('Çadır karavan', 'Палаткова каравана', 'Folding camper')),
            ],
            true,
          ),
          makeText,
          modelText,
          count('beds', t('Yatak sayısı', 'Брой легла', 'Berths'), 1, 12),
          fuel(false, Object.values(FUELS)),
          km(false),
        ],
      },
      {
        key: 'vehicles.classic',
        name: t('Klasik Araçlar', 'Ретро автомобили', 'Classic vehicles'),
        attributes: [
          year(1885),
          ...vehicleChain(true),
          asInCars(gear),
          powerHp,
          engineCc(0, 10_000),
          ...BODY_PART_ATTRIBUTES.map(asInCars),
        ],
      },
      {
        key: 'vehicles.air',
        name: t('Hava Araçları', 'Летателни апарати', 'Aircraft'),
        attributes: [
          select(
            'airType',
            t('Hava aracı tipi', 'Вид', 'Aircraft type'),
            [
              option('airplane', t('Uçak', 'Самолет', 'Aeroplane')),
              option('ultralight', t('Ultralight', 'Свръхлек самолет', 'Ultralight')),
              option('helicopter', t('Helikopter', 'Хеликоптер', 'Helicopter')),
              option('gyrocopter', t('Gyrocopter', 'Жирокоптер', 'Gyrocopter')),
              option('glider', t('Planör', 'Безмоторен самолет', 'Glider')),
              option('paramotor', t('Paramotor', 'Парамотор', 'Paramotor')),
              option('balloon', t('Balon', 'Балон', 'Balloon')),
              OTHER_VEHICLE,
            ],
            true,
          ),
          makeText,
          modelText,
          count('flightHours', t('Uçuş saati', 'Летателни часове', 'Flight hours'), 0, 200_000, {
            tr: 'saat',
            bg: 'ч.',
            en: 'h',
          }),
          fuel(false, Object.values(FUELS)),
          km(false),
        ],
      },
      { key: 'vehicles.atv', name: t('ATV', 'АТВ', 'ATVs'), attributes: OFFROAD_ATTRIBUTES },
      { key: 'vehicles.utv', name: t('UTV', 'UTV', 'UTVs'), attributes: OFFROAD_ATTRIBUTES },
    ],
  },
  REAL_ESTATE,
  {
    key: 'secondHand',
    name: t('İkinci El', 'Втора употреба', 'Second-hand'),
    listingType: 'PHYSICAL',
    icon: 'shopping-bag',
    attributes: [condition],
    children: [
      {
        key: 'secondHand.electronics',
        name: t('Elektronik', 'Електроника', 'Electronics'),
        children: [
          {
            key: 'secondHand.electronics.phones',
            name: t('Cep Telefonu', 'Мобилни телефони', 'Mobile phones'),
            attributes: [
              {
                key: 'brand',
                type: 'SELECT',
                name: t('Marka', 'Марка', 'Brand'),
                required: true,
                filterable: true,
                options: [
                  ...['Apple', 'Samsung', 'Xiaomi', 'Huawei', 'Google'].map((label) =>
                    option(label.toLowerCase(), same(label)),
                  ),
                  option('other', t('Diğer', 'Друга', 'Other')),
                ],
              },
              {
                key: 'storage',
                type: 'SELECT',
                name: t('Depolama', 'Памет', 'Storage'),
                filterable: true,
                options: ['64', '128', '256', '512', '1024'].map((gb) =>
                  option(`${gb}gb`, same(gb === '1024' ? '1 TB' : `${gb} GB`)),
                ),
              },
            ],
          },
          {
            key: 'secondHand.electronics.computers',
            name: t('Bilgisayar', 'Компютри', 'Computers'),
            attributes: [
              { key: 'brand', type: 'TEXT', name: t('Marka', 'Марка', 'Brand'), maxLength: 60 },
            ],
          },
          { key: 'secondHand.electronics.tablets', name: t('Tablet', 'Таблети', 'Tablets') },
          { key: 'secondHand.electronics.tv', name: t('Televizyon', 'Телевизори', 'TVs') },
          {
            key: 'secondHand.electronics.audio',
            name: t('Kulaklık ve ses', 'Слушалки и аудио', 'Headphones & audio'),
          },
          {
            key: 'secondHand.electronics.consoles',
            name: t('Oyun konsolu', 'Игрови конзоли', 'Game consoles'),
          },
          {
            key: 'secondHand.electronics.cameras',
            name: t('Fotoğraf makinesi', 'Фотоапарати', 'Cameras'),
          },
        ],
      },
      {
        key: 'secondHand.home',
        name: t('Ev ve Yaşam', 'Дом и градина', 'Home & garden'),
        children: [
          { key: 'secondHand.home.furniture', name: t('Mobilya', 'Мебели', 'Furniture') },
          { key: 'secondHand.home.decor', name: t('Ev dekorasyonu', 'Декорация', 'Home decor') },
          { key: 'secondHand.home.kitchen', name: t('Mutfak', 'Кухня', 'Kitchen') },
          {
            key: 'secondHand.home.appliances',
            name: t('Beyaz eşya', 'Бяла техника', 'Appliances'),
          },
          { key: 'secondHand.home.garden', name: t('Bahçe', 'Градина', 'Garden') },
        ],
      },
      {
        key: 'secondHand.hobby',
        name: t('Hobi ve Oyuncak', 'Хоби и играчки', 'Hobbies & toys'),
        children: [
          { key: 'secondHand.hobby.toys', name: t('Oyuncak', 'Играчки', 'Toys') },
          { key: 'secondHand.hobby.books', name: t('Kitap', 'Книги', 'Books') },
          {
            key: 'secondHand.hobby.instruments',
            name: t('Müzik aleti', 'Музикални инструменти', 'Musical instruments'),
          },
          {
            key: 'secondHand.hobby.sports',
            name: t('Spor ve outdoor', 'Спорт и туризъм', 'Sports & outdoors'),
          },
          {
            key: 'secondHand.hobby.collectibles',
            name: t('Koleksiyon', 'Колекционерски', 'Collectibles'),
          },
        ],
      },
    ],
  },
  {
    key: 'fashion',
    name: t('Moda', 'Мода', 'Fashion'),
    listingType: 'PHYSICAL',
    icon: 'shirt',
    attributes: [
      {
        key: 'condition',
        type: 'SELECT',
        name: t('Kullanım durumu', 'Състояние', 'Condition'),
        required: true,
        filterable: true,
        options: [
          option('with-tag', t('Etiketli', 'С етикет', 'New with tags')),
          option('barely-used', t('Az kullanılmış', 'Малко ползван', 'Barely used')),
          option('good', t('İyi', 'Добро', 'Good')),
        ],
      },
      {
        key: 'brand',
        type: 'TEXT',
        name: t('Marka', 'Марка', 'Brand'),
        filterable: true,
        maxLength: 60,
      },
      color,
    ],
    children: [
      {
        key: 'fashion.women',
        name: t('Kadın', 'Дамска мода', 'Women'),
        attributes: [clothingSize],
        children: [
          {
            key: 'fashion.women.tops',
            name: t('Üst Giyim', 'Горнища', 'Tops'),
            children: [
              { key: 'fashion.women.tops.tshirts', name: t('Tişört', 'Тениски', 'T-shirts') },
              { key: 'fashion.women.tops.blouses', name: t('Bluz', 'Блузи', 'Blouses') },
              { key: 'fashion.women.tops.shirts', name: t('Gömlek', 'Ризи', 'Shirts') },
              { key: 'fashion.women.tops.sweaters', name: t('Kazak', 'Пуловери', 'Sweaters') },
              {
                key: 'fashion.women.tops.sweatshirts',
                name: t('Sweatshirt', 'Суитшърти', 'Sweatshirts'),
              },
            ],
          },
          {
            key: 'fashion.women.bottoms',
            name: t('Alt Giyim', 'Долнища', 'Bottoms'),
            children: [
              {
                key: 'fashion.women.bottoms.trousers',
                name: t('Pantolon', 'Панталони', 'Trousers'),
              },
              { key: 'fashion.women.bottoms.jeans', name: t('Jean', 'Дънки', 'Jeans') },
              { key: 'fashion.women.bottoms.skirts', name: t('Etek', 'Поли', 'Skirts') },
              { key: 'fashion.women.bottoms.shorts', name: t('Şort', 'Къси панталони', 'Shorts') },
            ],
          },
          {
            key: 'fashion.women.dresses',
            name: t('Elbise ve Tulum', 'Рокли и гащеризони', 'Dresses & jumpsuits'),
            children: [
              { key: 'fashion.women.dresses.dresses', name: t('Elbise', 'Рокли', 'Dresses') },
              {
                key: 'fashion.women.dresses.jumpsuits',
                name: t('Tulum', 'Гащеризони', 'Jumpsuits'),
              },
              {
                key: 'fashion.women.dresses.evening',
                name: t('Abiye', 'Официални рокли', 'Evening dresses'),
              },
            ],
          },
          {
            key: 'fashion.women.outerwear',
            name: t('Dış Giyim', 'Връхни дрехи', 'Outerwear'),
            children: [
              { key: 'fashion.women.outerwear.coats', name: t('Mont', 'Якета', 'Coats') },
              { key: 'fashion.women.outerwear.jackets', name: t('Ceket', 'Сака', 'Jackets') },
              { key: 'fashion.women.outerwear.overcoats', name: t('Kaban', 'Палта', 'Overcoats') },
              {
                key: 'fashion.women.outerwear.trench',
                name: t('Trençkot', 'Шлифери', 'Trench coats'),
              },
            ],
          },
        ],
      },
      {
        key: 'fashion.men',
        name: t('Erkek', 'Мъжка мода', 'Men'),
        attributes: [clothingSize],
        children: [
          {
            key: 'fashion.men.tops',
            name: t('Üst Giyim', 'Горнища', 'Tops'),
            children: [
              { key: 'fashion.men.tops.tshirts', name: t('Tişört', 'Тениски', 'T-shirts') },
              { key: 'fashion.men.tops.shirts', name: t('Gömlek', 'Ризи', 'Shirts') },
              {
                key: 'fashion.men.tops.sweatshirts',
                name: t('Sweatshirt', 'Суитшърти', 'Sweatshirts'),
              },
              { key: 'fashion.men.tops.sweaters', name: t('Kazak', 'Пуловери', 'Sweaters') },
            ],
          },
          {
            key: 'fashion.men.bottoms',
            name: t('Alt Giyim', 'Долнища', 'Bottoms'),
            children: [
              { key: 'fashion.men.bottoms.trousers', name: t('Pantolon', 'Панталони', 'Trousers') },
              { key: 'fashion.men.bottoms.jeans', name: t('Jean', 'Дънки', 'Jeans') },
              { key: 'fashion.men.bottoms.shorts', name: t('Şort', 'Къси панталони', 'Shorts') },
            ],
          },
          {
            key: 'fashion.men.outerwear',
            name: t('Dış Giyim', 'Връхни дрехи', 'Outerwear'),
            children: [
              { key: 'fashion.men.outerwear.coats', name: t('Mont', 'Якета', 'Coats') },
              { key: 'fashion.men.outerwear.jackets', name: t('Ceket', 'Сака', 'Jackets') },
              { key: 'fashion.men.outerwear.overcoats', name: t('Kaban', 'Палта', 'Overcoats') },
            ],
          },
        ],
      },
      {
        key: 'fashion.kids',
        name: t('Çocuk', 'Детска мода', 'Kids'),
        children: [
          {
            key: 'fashion.kids.girls',
            name: t('Kız Çocuk', 'Момичета', 'Girls'),
            children: [
              {
                key: 'fashion.kids.girls.clothing',
                name: t('Kız çocuk giyim', 'Дрехи за момичета', 'Girls’ clothing'),
              },
              { key: 'fashion.kids.girls.dresses', name: t('Elbise', 'Рокли', 'Dresses') },
              {
                key: 'fashion.kids.girls.shoes',
                name: t('Kız çocuk ayakkabı', 'Обувки за момичета', 'Girls’ shoes'),
              },
            ],
          },
          {
            key: 'fashion.kids.boys',
            name: t('Erkek Çocuk', 'Момчета', 'Boys'),
            children: [
              {
                key: 'fashion.kids.boys.clothing',
                name: t('Erkek çocuk giyim', 'Дрехи за момчета', 'Boys’ clothing'),
              },
              { key: 'fashion.kids.boys.tshirts', name: t('Tişört', 'Тениски', 'T-shirts') },
              {
                key: 'fashion.kids.boys.shoes',
                name: t('Erkek çocuk ayakkabı', 'Обувки за момчета', 'Boys’ shoes'),
              },
            ],
          },
          {
            key: 'fashion.kids.baby',
            name: t('Anne ve Bebek', 'Майка и бебе', 'Mother & baby'),
            children: [
              {
                key: 'fashion.kids.baby.clothing',
                name: t('Bebek giyim', 'Бебешки дрехи', 'Baby clothing'),
              },
              {
                key: 'fashion.kids.baby.maternity',
                name: t('Hamile giyim', 'Дрехи за бременни', 'Maternity'),
              },
              {
                key: 'fashion.kids.baby.strollers',
                name: t('Bebek arabası ve puset', 'Колички', 'Strollers'),
              },
              {
                key: 'fashion.kids.baby.carSeats',
                name: t('Oto koltuğu', 'Столчета за кола', 'Car seats'),
              },
            ],
          },
        ],
      },
      {
        key: 'fashion.shoes',
        name: t('Ayakkabı', 'Обувки', 'Shoes'),
        attributes: [
          {
            key: 'size',
            type: 'SELECT',
            name: t('Numara', 'Номер', 'Shoe size'),
            required: true,
            filterable: true,
            options: Array.from({ length: 12 }, (_, i) => String(35 + i)).map((v) =>
              option(v, same(v)),
            ),
          },
        ],
        children: [
          {
            key: 'fashion.shoes.women',
            name: t('Kadın Ayakkabı', 'Дамски обувки', 'Women’s shoes'),
            children: [
              {
                key: 'fashion.shoes.women.sneakers',
                name: t('Spor ayakkabı', 'Маратонки', 'Sneakers'),
              },
              {
                key: 'fashion.shoes.women.heels',
                name: t('Topuklu ayakkabı', 'Обувки на ток', 'Heels'),
              },
              {
                key: 'fashion.shoes.women.boots',
                name: t('Bot ve çizme', 'Боти и ботуши', 'Boots'),
              },
              { key: 'fashion.shoes.women.sandals', name: t('Sandalet', 'Сандали', 'Sandals') },
            ],
          },
          {
            key: 'fashion.shoes.men',
            name: t('Erkek Ayakkabı', 'Мъжки обувки', 'Men’s shoes'),
            children: [
              {
                key: 'fashion.shoes.men.sneakers',
                name: t('Spor ayakkabı', 'Маратонки', 'Sneakers'),
              },
              {
                key: 'fashion.shoes.men.classic',
                name: t('Klasik ayakkabı', 'Официални обувки', 'Dress shoes'),
              },
              { key: 'fashion.shoes.men.boots', name: t('Bot', 'Боти', 'Boots') },
            ],
          },
        ],
      },
      {
        key: 'fashion.bags',
        name: t('Çanta ve Aksesuar', 'Чанти и аксесоари', 'Bags & accessories'),
        children: [
          {
            key: 'fashion.bags.bags',
            name: t('Çanta', 'Чанти', 'Bags'),
            children: [
              {
                key: 'fashion.bags.bags.shoulder',
                name: t('Omuz çantası', 'Чанти за рамо', 'Shoulder bags'),
              },
              {
                key: 'fashion.bags.bags.backpacks',
                name: t('Sırt çantası', 'Раници', 'Backpacks'),
              },
              {
                key: 'fashion.bags.bags.handbags',
                name: t('El çantası', 'Ръчни чанти', 'Handbags'),
              },
              { key: 'fashion.bags.bags.wallets', name: t('Cüzdan', 'Портфейли', 'Wallets') },
            ],
          },
          {
            key: 'fashion.bags.accessories',
            name: t('Aksesuar', 'Аксесоари', 'Accessories'),
            children: [
              { key: 'fashion.bags.accessories.jewelry', name: t('Takı', 'Бижута', 'Jewellery') },
              { key: 'fashion.bags.accessories.watches', name: t('Saat', 'Часовници', 'Watches') },
              {
                key: 'fashion.bags.accessories.sunglasses',
                name: t('Güneş gözlüğü', 'Слънчеви очила', 'Sunglasses'),
              },
              { key: 'fashion.bags.accessories.hats', name: t('Şapka', 'Шапки', 'Hats') },
            ],
          },
        ],
      },
    ],
  },
  {
    key: 'parts',
    name: t('Yedek Parça', 'Авточасти', 'Spare parts'),
    listingType: 'PHYSICAL',
    icon: 'wrench',
    attributes: [condition],
  },
  {
    key: 'machinery',
    name: t('İş Makineleri', 'Строителна техника', 'Construction machinery'),
    listingType: 'VEHICLE',
    icon: 'truck',
    attributes: [
      year(1960),
      {
        key: 'hours',
        type: 'NUMBER',
        name: t('Çalışma saati', 'Моточасове', 'Operating hours'),
        min: 0,
        max: 500_000,
        unit: t('saat', 'ч.', 'h'),
      },
    ],
  },
  {
    key: 'services',
    name: t('Hizmetler', 'Услуги', 'Services'),
    listingType: 'SERVICE',
    icon: 'tool',
  },
  {
    key: 'animals',
    name: t('Hayvanlar Alemi', 'Животни', 'Pets & animals'),
    listingType: 'PHYSICAL',
    icon: 'paw',
  },
  {
    key: 'lessons',
    name: t('Özel Ders', 'Частни уроци', 'Private lessons'),
    listingType: 'SERVICE',
    icon: 'book',
    attributes: [
      {
        key: 'subject',
        type: 'TEXT',
        name: t('Ders', 'Предмет', 'Subject'),
        required: true,
        maxLength: 80,
      },
      {
        key: 'format',
        type: 'SELECT',
        name: t('Ders şekli', 'Формат', 'Format'),
        filterable: true,
        options: [
          option('online', t('Online', 'Онлайн', 'Online')),
          option('in-person', t('Yüz yüze', 'Присъствено', 'In person')),
        ],
      },
    ],
  },
  {
    key: 'jobs',
    name: t('İş İlanları', 'Работа', 'Jobs'),
    listingType: 'JOB',
    icon: 'briefcase',
    attributes: [
      {
        key: 'employmentType',
        type: 'SELECT',
        name: t('Çalışma şekli', 'Вид заетост', 'Employment type'),
        required: true,
        filterable: true,
        options: [
          option('full-time', t('Tam zamanlı', 'Пълно работно време', 'Full-time')),
          option('part-time', t('Yarı zamanlı', 'Непълно работно време', 'Part-time')),
          option('freelance', t('Serbest', 'Свободна практика', 'Freelance')),
          option('internship', t('Staj', 'Стаж', 'Internship')),
        ],
      },
    ],
  },
  {
    key: 'digital',
    name: t('E-pin ve Oyun', 'Игри и дигитални продукти', 'Games & digital'),
    listingType: 'DIGITAL',
    icon: 'gamepad',
    attributes: [
      {
        key: 'deliveryType',
        type: 'SELECT',
        name: t('Teslimat', 'Доставка', 'Delivery'),
        required: true,
        filterable: true,
        options: [
          option(
            'instant',
            t(
              'Anında otomatik teslim',
              'Моментална автоматична доставка',
              'Instant automatic delivery',
            ),
          ),
          option(
            'manual',
            t('Satıcı teslim eder', 'Ръчна доставка от продавача', 'Delivered by seller'),
          ),
        ],
      },
      game,
      {
        key: 'gameServer',
        type: 'SELECT',
        name: t('PvP sunucusu', 'PvP сървър', 'PvP server'),
        dependsOn: 'game',
        filterable: true,
        options: GAME_SERVERS,
      },
    ],
    children: [
      {
        key: 'digital.epin',
        name: t('E-pin', 'Е-пин кодове', 'E-pins'),
        attributes: [denomination],
      },
      {
        // Satıcı alıcının oyun kimliğine yükler; kimlik siparişteki teslim bilgisine yazılır.
        key: 'digital.topUp',
        name: t('ID Yükleme (Top Up)', 'Зареждане по ID (Top Up)', 'ID top-up'),
        attributes: [manualDelivery, denomination],
      },
      {
        key: 'digital.gameAccount',
        name: t('Oyun Hesabı', 'Игрови акаунти', 'Game accounts'),
        // Proje sahibinin kararı (09.12.2026): hesap satışı açık; hukuki risk proje sahibinde,
        // oyun yasak listesi market ayarında (`digital.accountBannedGames`). Kategori mevcut
        // veritabanlarında yönetim panelinden açılır (tohum yalnızca yeni kategori oluşturur).
        attributes: [
          // Üst kategorinin teslim seçeneklerinin yerine: hesap devri (ADR-0040).
          {
            key: 'deliveryType',
            type: 'SELECT',
            name: t('Teslimat', 'Доставка', 'Delivery'),
            required: true,
            options: [
              option('account', t('Hesap devri', 'Прехвърляне на акаунт', 'Account transfer')),
            ],
          },
          {
            key: 'mediation',
            type: 'SELECT',
            name: t('Devir şekli', 'Начин на прехвърляне', 'Transfer method'),
            required: true,
            filterable: true,
            options: [
              option(
                'direct',
                t('Taraflar arasında', 'Между страните', 'Between buyer and seller'),
              ),
              option(
                'mediated',
                t(
                  'Destek görevlisi aracılığıyla',
                  'Чрез служител на поддръжката',
                  'Mediated by support',
                ),
              ),
            ],
          },
          server,
          {
            key: 'level',
            type: 'NUMBER',
            name: t('Seviye', 'Ниво', 'Level'),
            min: 0,
            max: 100_000,
          },
          rank,
          {
            key: 'accountRegion',
            type: 'SELECT',
            name: t('Hesap bölgesi', 'Регион на акаунта', 'Account region'),
            filterable: true,
            options: REGIONS,
          },
          {
            key: 'firstMail',
            type: 'BOOLEAN',
            name: t('İlk mail', 'Първи имейл', 'Original e-mail'),
            filterable: true,
          },
          {
            key: 'mailTransfer',
            type: 'BOOLEAN',
            name: t('Mail devri', 'Прехвърляне на имейла', 'E-mail transfer'),
            filterable: true,
          },
          {
            key: 'nameChange',
            type: 'BOOLEAN',
            name: t('İsim değiştirme hakkı', 'Право на смяна на името', 'Name change available'),
          },
          {
            key: 'phoneVerified',
            type: 'BOOLEAN',
            name: t('Telefon doğrulanmış', 'Потвърден телефон', 'Phone verified'),
          },
        ],
      },
      {
        key: 'digital.randomAccounts',
        name: t('Random Hesap', 'Случайни акаунти', 'Random accounts'),
        attributes: [
          {
            key: 'packageContents',
            type: 'TEXT',
            name: t('Paket içeriği', 'Съдържание на пакета', 'Package contents'),
            maxLength: 100,
          },
        ],
      },
      {
        key: 'digital.items',
        name: t('Item ve Skin', 'Предмети и скинове', 'Items & skins'),
        attributes: [
          server,
          // Yalnızca CS2'de sorulur: seçenekler o oyunun altındadır, değer seçenekten sonra gelir.
          {
            key: SKIN_EXTERIOR,
            type: 'SELECT',
            name: t('Dış görünüm', 'Външен вид', 'Exterior'),
            dependsOn: 'game',
            filterable: true,
            options: SKIN_EXTERIOR_OPTIONS,
          },
          {
            key: SKIN_FLOAT,
            type: 'NUMBER',
            name: t('Aşınma değeri (float)', 'Износване (float)', 'Wear value (float)'),
            dependsOn: SKIN_EXTERIOR,
            filterable: true,
            min: 0,
            max: 1,
          },
        ],
      },
      {
        key: 'digital.gameCurrency',
        name: t('Oyun Parası', 'Игрова валута', 'Game currency'),
        attributes: [
          { ...server, required: true },
          {
            key: 'amount',
            type: 'NUMBER',
            name: t('Miktar', 'Количество', 'Amount'),
            required: true,
            min: 1,
            max: 1_000_000_000_000,
          },
        ],
      },
      {
        key: 'digital.cdKey',
        name: t('CD Key', 'CD ключове', 'CD keys'),
        attributes: [
          {
            key: 'keyRegion',
            type: 'SELECT',
            name: t('Anahtar bölgesi', 'Регион на ключа', 'Key region'),
            required: true,
            filterable: true,
            options: REGIONS,
          },
          {
            key: 'edition',
            type: 'TEXT',
            name: t('Oyun ve sürüm', 'Игра и издание', 'Title and edition'),
            maxLength: 80,
          },
        ],
      },
      {
        key: 'digital.giftCards',
        name: t('Hediye Kartı', 'Карти за подарък', 'Gift cards'),
      },
      {
        key: 'digital.subscriptions',
        name: t('Abonelik', 'Абонаменти', 'Subscriptions'),
      },
      {
        // Faz 6h (proje sahibinin kararı, 10.12.2026): boost, koçluk ve oyun içi hizmetler; satıcı
        // hizmeti verip elle teslim eder (ADR-0039 akışı).
        key: 'digital.boosting',
        name: t('Boost ve Hizmet', 'Буст и услуги', 'Boosting & services'),
        attributes: [
          manualDelivery,
          server,
          {
            key: 'serviceType',
            type: 'SELECT',
            name: t('Hizmet türü', 'Вид услуга', 'Service type'),
            required: true,
            filterable: true,
            options: [
              option('rank-boost', t('Rank yükseltme', 'Повишаване на ранг', 'Rank boost')),
              option('leveling', t('Seviye kasma', 'Качване на ниво', 'Leveling')),
              option('coaching', t('Koçluk', 'Коучинг', 'Coaching')),
              option('other', t('Diğer', 'Друга', 'Other')),
            ],
          },
          rank,
          {
            key: 'targetRank',
            type: 'TEXT',
            name: t('Hedef rank', 'Целеви ранг', 'Target rank'),
            maxLength: 40,
          },
        ],
      },
      {
        // Platformların kullanım koşulları: hukuki inceleme listesinde (ILERLEME, E). Kategori
        // panelden market bazında kapatılabilir.
        key: 'digital.socialMedia',
        name: t('Sosyal Medya', 'Социални мрежи', 'Social media'),
        attributes: [
          manualDelivery,
          {
            key: 'serviceType',
            type: 'SELECT',
            name: t('Hizmet türü', 'Вид услуга', 'Service type'),
            required: true,
            filterable: true,
            options: [
              option(
                'followers',
                t('Takipçi / abone', 'Последователи / абонати', 'Followers / subscribers'),
              ),
              option('likes', t('Beğeni', 'Харесвания', 'Likes')),
              option('views', t('İzlenme', 'Гледания', 'Views')),
              option('comments', t('Yorum', 'Коментари', 'Comments')),
              option('server-boost', t('Sunucu boost', 'Буст на сървър', 'Server boost')),
              option(
                'management',
                t('Hesap yönetimi', 'Управление на профил', 'Account management'),
              ),
              option('other', t('Diğer', 'Друга', 'Other')),
            ],
          },
          { ...denomination, required: false },
        ],
      },
      {
        key: 'digital.software',
        name: t('Yazılım Ürünleri', 'Софтуерни продукти', 'Software'),
        attributes: [
          optionalGame,
          {
            key: 'license',
            type: 'SELECT',
            name: t('Lisans süresi', 'Срок на лиценза', 'Licence term'),
            required: true,
            filterable: true,
            options: [
              option('lifetime', t('Süresiz', 'Безсрочен', 'Lifetime')),
              option('yearly', t('1 yıl', '1 година', '1 year')),
              option('monthly', t('1 ay', '1 месец', '1 month')),
              option('source-code', t('Kaynak kodu', 'Изходен код', 'Source code')),
            ],
          },
        ],
      },
      {
        key: 'digital.freelance',
        name: t('Freelancer', 'Фрийланс услуги', 'Freelance'),
        attributes: [
          manualDelivery,
          optionalGame,
          {
            key: 'serviceType',
            type: 'SELECT',
            name: t('Hizmet türü', 'Вид услуга', 'Service type'),
            required: true,
            filterable: true,
            options: [
              option('design', t('Grafik ve logo', 'Графика и лого', 'Graphics & logo')),
              option('video', t('Video kurgu', 'Видео монтаж', 'Video editing')),
              option('development', t('Yazılım ve bot', 'Софтуер и ботове', 'Software & bots')),
              option('server-setup', t('Sunucu kurulumu', 'Настройка на сървър', 'Server setup')),
              option('translation', t('Çeviri ve metin', 'Превод и текст', 'Translation & copy')),
              option('other', t('Diğer', 'Друга', 'Other')),
            ],
          },
        ],
      },
      {
        key: 'digital.adSales',
        name: t('Reklam Satışı', 'Рекламни места', 'Ad placements'),
        attributes: [
          manualDelivery,
          {
            key: 'serviceType',
            type: 'SELECT',
            name: t('Hizmet türü', 'Вид услуга', 'Service type'),
            required: true,
            filterable: true,
            options: [
              option('story', t('Hikâye', 'История', 'Story')),
              option('post', t('Gönderi', 'Публикация', 'Post')),
              option('video', t('Video içi', 'Във видео', 'In-video')),
              option(
                'stream',
                t('Yayın sponsorluğu', 'Спонсорство на стрийм', 'Stream sponsorship'),
              ),
              option(
                'announcement',
                t('Sunucu duyurusu', 'Съобщение в сървър', 'Server announcement'),
              ),
              option('other', t('Diğer', 'Друга', 'Other')),
            ],
          },
        ],
      },
      {
        key: 'digital.other',
        name: t('Diğer Ürünler', 'Други продукти', 'Other products'),
        attributes: [optionalGame],
      },
    ],
  },
];

/** Başlangıç kataloğu ve mağazalar dünyasının eklemeleri (giydirme d4). */
export const CATALOG: readonly SeedCategory[] = withStoreCatalog(BASE_CATALOG);

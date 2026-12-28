import type { SeedAttribute, SeedCategory, SeedOption, Text } from './catalog.data.js';
import { option, same, t } from './seed-text.js';

/**
 * Emlak ağacı (giydirme b4, ADR-0105). Her türün altında satılık ve kiralık vardır; arsada ayrıca
 * kat karşılığı. Konut projesi yalnızca satılıktır ve bölünmez.
 */
const OTHER = option('other', t('Diğer', 'Друго', 'Other'));

const propertyType = (options: readonly SeedOption[]): SeedAttribute => ({
  key: 'propertyType',
  type: 'SELECT',
  name: t('Emlak tipi', 'Вид имот', 'Property type'),
  required: true,
  filterable: true,
  options: [...options, OTHER],
});

const number = (
  key: string,
  name: Text,
  min: number,
  max: number,
  extra: Partial<SeedAttribute> = {},
): SeedAttribute => ({ key, type: 'NUMBER', name, min, max, ...extra });

const rooms = (required: boolean): SeedAttribute => ({
  key: 'rooms',
  type: 'SELECT',
  name: t('Oda sayısı', 'Брой стаи', 'Rooms'),
  required,
  filterable: true,
  options: [
    option('1-0', t('1+0', 'Едностаен', 'Studio')),
    option('1-1', t('1+1', 'Двустаен', '1 bedroom')),
    option('2-1', t('2+1', 'Тристаен', '2 bedrooms')),
    option('3-1', t('3+1', 'Четиристаен', '3 bedrooms')),
    option('4-1', t('4+1', 'Многостаен', '4 bedrooms')),
    option('5-plus', t('5+1 ve üzeri', 'Многостаен (5+ спални)', '5+ bedrooms')),
  ],
});

const buildingAge = number(
  'buildingAge',
  t('Bina yaşı', 'Възраст на сградата', 'Building age'),
  0,
  300,
  { unit: t('yıl', 'г.', 'years'), filterable: true },
);
const floor = number('floor', t('Bulunduğu kat', 'Етаж', 'Floor'), -5, 200);
const floorCount = (required: boolean) =>
  number('floorCount', t('Kat sayısı', 'Брой етажи', 'Number of floors'), 1, 200, {
    required,
    filterable: true,
  });
const unitCount = number(
  'unitCount',
  t('Daire sayısı', 'Брой апартаменти', 'Number of flats'),
  0,
  5000,
);
const roomCount = number('roomCount', t('Oda adedi', 'Брой стаи', 'Number of rooms'), 1, 5000, {
  filterable: true,
});
const duesMonthly = number(
  'duesMonthly',
  t('Aidat (aylık)', 'Месечна такса поддръжка', 'Monthly service charge'),
  0,
  1_000_000,
  { currencyUnit: true },
);

const heating: SeedAttribute = {
  key: 'heating',
  type: 'SELECT',
  name: t('Isıtma', 'Отопление', 'Heating'),
  filterable: true,
  options: [
    option('natural-gas', t('Doğalgaz (kombi)', 'Газ', 'Natural gas')),
    option('central', t('Merkezi', 'Централно (ТЕЦ)', 'Central heating')),
    option('electric', t('Elektrik', 'Електричество', 'Electric')),
    option('air-conditioning', t('Klima', 'Климатик', 'Air conditioning')),
    option('stove', t('Soba', 'Печка', 'Stove')),
    option('none', t('Yok', 'Без отопление', 'None')),
  ],
};

const act16: SeedAttribute = {
  key: 'act16',
  type: 'BOOLEAN',
  name: t('İskân (Акт 16)', 'Акт 16', 'Occupancy permit (Act 16)'),
  filterable: true,
  markets: ['BG'],
};

/** Satılık ve kiralık; adres parçası çakışınca üst kategorinin adını alır (`arsa-satilik`). */
const saleAndRent = (key: string, more: readonly SeedCategory[] = []): SeedCategory[] => [
  { key: `${key}.sale`, name: t('Satılık', 'Продажби', 'For sale') },
  { key: `${key}.rent`, name: t('Kiralık', 'Наеми', 'For rent') },
  ...more,
];

const kind = (
  name: string,
  label: Text,
  attributes: readonly SeedAttribute[],
  more: readonly SeedCategory[] = [],
): SeedCategory => {
  const key = `realEstate.${name}`;
  return { key, name: label, attributes, children: saleAndRent(key, more) };
};

export const REAL_ESTATE: SeedCategory = {
  key: 'realEstate',
  name: t('Emlak', 'Имоти', 'Real estate'),
  listingType: 'REAL_ESTATE',
  icon: 'home',
  attributes: [
    number('area', t('Alan', 'Площ', 'Area'), 1, 1_000_000, {
      required: true,
      filterable: true,
      unit: same('m²'),
    }),
    {
      key: 'titleStatus',
      type: 'SELECT',
      name: t('Tapu durumu', 'Вид собственост', 'Title deed'),
      filterable: true,
      markets: ['TR'],
      options: [
        option('condominium', t('Kat mülkiyetli', 'Етажна собственост', 'Condominium')),
        option(
          'construction-servitude',
          t('Kat irtifaklı', 'Право на строеж', 'Construction servitude'),
        ),
        option('shared', t('Hisseli tapu', 'Дялова собственост', 'Shared title')),
        option('detached', t('Müstakil tapulu', 'Самостоятелен акт', 'Detached title')),
      ],
    },
  ],
  children: [
    kind('housing', t('Konut', 'Жилищни имоти', 'Housing'), [
      propertyType([
        option('apartment', t('Daire', 'Апартамент', 'Apartment')),
        option('residence', t('Rezidans', 'Апартамент в комплекс', 'Serviced residence')),
        option('maisonette', t('Dubleks', 'Мезонет', 'Maisonette')),
        option('house', t('Müstakil ev', 'Къща', 'Detached house')),
        option('house-floor', t('Müstakil ev katı', 'Етаж от къща', 'Floor of a house')),
        option('villa', t('Villa', 'Вила', 'Villa')),
        option('summerhouse', t('Yazlık', 'Ваканционен имот', 'Holiday home')),
        option('farmhouse', t('Çiftlik evi', 'Селска къща', 'Farmhouse')),
        option('prefabricated', t('Prefabrik ev', 'Сглобяема къща', 'Prefabricated house')),
      ]),
      rooms(true),
      buildingAge,
      floor,
      floorCount(false),
      heating,
      duesMonthly,
      act16,
    ]),
    kind('commercial', t('İşyeri', 'Търговски имоти', 'Commercial property'), [
      propertyType([
        option('shop', t('Dükkân ve mağaza', 'Магазин', 'Shop')),
        option('office', t('Ofis ve büro', 'Офис', 'Office')),
        option('warehouse', t('Depo ve antrepo', 'Склад', 'Warehouse')),
        option('factory', t('Fabrika ve imalathane', 'Промишлено помещение', 'Factory')),
        option('workshop', t('Atölye', 'Ателие', 'Workshop')),
        option('restaurant', t('Restoran ve kafe', 'Заведение', 'Restaurant or café')),
        option('garage', t('Garaj ve otopark', 'Гараж или паркинг', 'Garage or car park')),
        option('farm', t('Çiftlik', 'Ферма', 'Farm')),
      ]),
      buildingAge,
      floor,
      heating,
      duesMonthly,
    ]),
    kind(
      'land',
      t('Arsa', 'Парцели и земя', 'Land'),
      [
        {
          key: 'zoning',
          type: 'SELECT',
          name: t('İmar durumu', 'Предназначение', 'Zoning'),
          filterable: true,
          options: [
            option('residential', t('Konut imarlı', 'Жилищно застрояване', 'Residential')),
            option('commercial', t('Ticari', 'Търговско', 'Commercial')),
            option('industrial', t('Sanayi', 'Промишлено', 'Industrial')),
            option('tourism', t('Turizm imarlı', 'Курортно', 'Tourism')),
            option('agricultural', t('Tarla', 'Земеделска земя', 'Agricultural')),
            option('garden', t('Bağ ve bahçe', 'Лозе или градина', 'Vineyard or garden')),
            option('forest', t('Orman', 'Гора', 'Forest')),
          ],
        },
      ],
      [
        {
          key: 'realEstate.land.flatForLand',
          name: t('Kat Karşılığı', 'Срещу обезщетение', 'Land for flats'),
        },
      ],
    ),
    {
      key: 'realEstate.projects',
      name: t('Konut Projeleri', 'Ново строителство', 'New developments'),
      attributes: [
        {
          key: 'completion',
          type: 'SELECT',
          name: t('Teslim durumu', 'Етап на строителство', 'Completion'),
          required: true,
          filterable: true,
          options: [
            option('ready', t('Teslime hazır', 'Завършено', 'Ready')),
            option('under-construction', t('İnşaat hâlinde', 'В строеж', 'Under construction')),
            option('off-plan', t('Projeden satış', 'На зелено', 'Off-plan')),
          ],
        },
        rooms(false),
        floorCount(false),
        unitCount,
        act16,
      ],
    },
    kind('building', t('Bina', 'Сгради', 'Buildings'), [
      floorCount(true),
      unitCount,
      buildingAge,
      heating,
    ]),
    kind('timeshare', t('Devremülk', 'Таймшер', 'Timeshare'), [
      {
        key: 'season',
        type: 'SELECT',
        name: t('Dönem', 'Сезон', 'Season'),
        filterable: true,
        options: [
          option('spring', t('İlkbahar', 'Пролет', 'Spring')),
          option('summer', t('Yaz', 'Лято', 'Summer')),
          option('autumn', t('Sonbahar', 'Есен', 'Autumn')),
          option('winter', t('Kış', 'Зима', 'Winter')),
          option('flexible', t('Değişken', 'По избор', 'Flexible')),
        ],
      },
      number('stayNights', t('Yılda gece', 'Нощувки годишно', 'Nights per year'), 1, 365, {
        filterable: true,
      }),
      rooms(false),
      duesMonthly,
    ]),
    kind('tourism', t('Turistik Tesis', 'Хотели и туристически имоти', 'Tourist facilities'), [
      propertyType([
        option('hotel', t('Otel', 'Хотел', 'Hotel')),
        option('apart-hotel', t('Apart otel', 'Апартхотел', 'Aparthotel')),
        option('boutique-hotel', t('Butik otel', 'Бутиков хотел', 'Boutique hotel')),
        option('guesthouse', t('Pansiyon', 'Къща за гости', 'Guest house')),
        option('holiday-village', t('Tatil köyü', 'Ваканционно селище', 'Holiday village')),
        option('campsite', t('Kamp yeri', 'Къмпинг', 'Campsite')),
        option('beach', t('Plaj', 'Плаж', 'Beach')),
      ]),
      roomCount,
      buildingAge,
      heating,
    ]),
  ],
};

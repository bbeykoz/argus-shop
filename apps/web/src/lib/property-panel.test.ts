import { PROPERTY_TABS } from '@argus/config';
import { describe, expect, it } from 'vitest';
import type { CategoryNode, CategorySchema, PublicAttribute } from './listing-api';
import { carryOver, panelSearch, propertyTabs, type PanelValues } from './property-panel';

const node = (id: string, key: string, children: CategoryNode[] = []): CategoryNode => ({
  id,
  key,
  name: `Ad ${id}`,
  slug: id,
  listingType: 'REAL_ESTATE',
  icon: null,
  children,
});

const attribute = (key: string, type: string, values: string[] = []) =>
  ({
    key,
    type,
    name: key,
    unit: key === 'area' ? 'm²' : null,
    min: 1,
    max: 200,
    filterable: true,
    dependsOn: null,
    options: values.map((value) => ({ value, label: value.toUpperCase() })),
  }) as unknown as PublicAttribute;

const root = node('emlak', 'realEstate', [
  node('konut', 'realEstate.housing', [
    node('ks', 'realEstate.housing.sale'),
    node('kk', 'realEstate.housing.rent'),
  ]),
  node('arsa', 'realEstate.land', [
    node('as', 'realEstate.land.sale'),
    node('ak', 'realEstate.land.rent'),
    node('kat', 'realEstate.land.flatForLand'),
  ]),
  node('proje', 'realEstate.projects'),
]);
const schema = (categoryId: string, attributes: PublicAttribute[]): CategorySchema => ({
  categoryId,
  listingType: 'REAL_ESTATE',
  attributes,
});
const schemas = new Map([
  [
    'konut',
    schema('konut', [
      attribute('propertyType', 'SELECT', ['apartment', 'villa']),
      attribute('rooms', 'SELECT', ['1-1', '2-1']),
      attribute('area', 'NUMBER'),
    ]),
  ],
  [
    'arsa',
    schema('arsa', [attribute('zoning', 'SELECT', ['residential']), attribute('area', 'NUMBER')]),
  ],
]);
const tabs = propertyTabs(PROPERTY_TABS, root, schemas);

const values = (extra: Partial<PanelValues> = {}): PanelValues => ({
  deal: 'sale',
  province: '',
  district: '',
  neighborhood: '',
  min: '',
  max: '',
  attributes: {},
  ...extra,
});

describe('emlak paneli', () => {
  it('sekmeler yapılandırma sırasıyla; markette kapalı kategori atlanır', () => {
    expect(tabs.map((tab) => tab.id)).toEqual(['housing', 'land']);
    expect(tabs[1]!.deals).toEqual([
      { id: 'as', name: 'Ad as', kind: 'sale' },
      { id: 'ak', name: 'Ad ak', kind: 'rent' },
      { id: 'kat', name: 'Ad kat', kind: 'flatForLand' },
    ]);
  });

  it('kategoride olmayan alan sorulmaz (ör. BG’de tapu durumu)', () => {
    expect(tabs[0]!.fields.map((f) => f.key)).toEqual(['propertyType', 'rooms']);
    expect(tabs[0]!.more.map((f) => f.key)).toEqual(['area']);
    expect(tabs[1]!.more).toEqual([]);
  });

  it('sekme değişince yer ve fiyat kalır, yeni sekmede olmayan alan düşer', () => {
    const before = values({
      deal: 'rent',
      province: 'il',
      district: 'ilce',
      neighborhood: 'Moda',
      min: '1.000',
      attributes: { rooms: '2-1', 'area.min': '80', propertyType: 'villa' },
    });
    expect(carryOver(before, tabs[1]!)).toEqual({ ...before, attributes: { 'area.min': '80' } });
  });

  it('yeni sekmede olmayan işlem ve seçenek düşer', () => {
    const land = values({ deal: 'flatForLand', attributes: { propertyType: 'hotel' } });
    expect(carryOver(land, tabs[0]!)).toEqual(values({ deal: 'sale' }));
  });

  it('canlı sayının araması: işlem kategorisi, ilçe, yerel yazımla fiyat, alanlar', () => {
    const search = panelSearch(
      tabs[0]!,
      values({
        province: 'il',
        district: 'ilce',
        neighborhood: ' Moda ',
        min: '1.500.000',
        attributes: { rooms: '2-1', 'area.min': '80', 'area.max': 'x' },
      }),
      { currency: 'TRY', locale: 'tr' },
    );
    expect(search).toEqual({
      categoryId: 'ks',
      placeId: 'ilce',
      q: 'Moda',
      priceMin: 150_000_000,
      attributes: { rooms: { values: ['2-1'] }, area: { min: 80 } },
    });
  });

  it('ters yazılmış fiyat aralığı düzelir', () => {
    expect(
      panelSearch(tabs[0]!, values({ min: '900', max: '100' }), { currency: 'EUR', locale: 'bg' }),
    ).toMatchObject({ priceMin: 10_000, priceMax: 90_000 });
  });
});

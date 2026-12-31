import type { Database } from '../infra/database-router.js';
import { demoGarage, writeDemoGarage } from './demo-garage.js';

const NOW = new Date('2026-12-30T09:00:00Z');
const car = (brand: string, priceMinor: bigint) => ({
  categoryId: 'cars',
  categoryKey: 'vehicles.cars',
  attributes: { brand, series: 's', year: 2020, km: 1, sunroof: true },
  priceMinor,
  placeId: 'p',
});
const home = { ...car('x', 500n), categoryId: 'homes', categoryKey: 'realEstate.housing.sale' };
const listings = [
  car('tek', 1_000n),
  car('cok', 100_000n),
  car('cok', 300_000n),
  { ...home, attributes: { rooms: '3-1', area: 100 } },
];

describe('demoGarage', () => {
  it('en çok benzeri olan araç ve ev; geçmiş geçen haftadan geriye, son günler ileride', () => {
    const garage = demoGarage({ market: 'TR', userId: 'u', listings, now: NOW });
    expect(garage.map(({ item }) => item.categoryId)).toEqual(['cars', 'homes']);
    const [first, second] = garage;
    expect(first!.item).toMatchObject({
      attributes: { brand: 'cok', series: 's', year: 2020, km: 1 },
      placeId: null,
    });
    expect(second!.item.placeId).toBe('p');
    expect(first!.values).toHaveLength(40);
    expect(first!.values[0]!.week).toEqual(new Date('2026-12-21T00:00:00Z'));
    expect(first!.dates[0]).toMatchObject({
      kind: 'inspection',
      dueOn: new Date('2027-01-05T00:00:00Z'),
    });
  });

  it('uygun ilan yoksa garaj boş', () => {
    expect(demoGarage({ market: 'BG', userId: 'u', listings: [], now: NOW })).toEqual([]);
  });
});

it('writeDemoGarage: eski kaydı silip yeniden yazar', async () => {
  const table = () => ({ deleteMany: vi.fn(), create: vi.fn(), createMany: vi.fn() });
  const db = { garageItem: table(), garageValue: table(), garageDate: table() };
  const garage = demoGarage({ market: 'TR', userId: 'u', listings, now: NOW });
  expect(await writeDemoGarage(db as unknown as Database, garage)).toBe(2);
  expect(db.garageItem.deleteMany).toHaveBeenCalledTimes(1);
  expect(db.garageItem.create).toHaveBeenCalledTimes(2);
});

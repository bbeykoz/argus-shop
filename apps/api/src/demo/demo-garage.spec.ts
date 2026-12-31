import type { Database } from '../infra/database-router.js';
import { demoGarage, writeDemoGarage } from './demo-garage.js';

const NOW = new Date('2026-12-30T09:00:00Z');
const places = [
  { id: 'kad', level: 2, path: ['ist', 'kad'] },
  { id: 'uzak', level: 2, path: ['van', 'uzak'] },
] as unknown as Parameters<typeof demoGarage>[0]['places'];
const car = (series: string, i: number, priceMinor: bigint) => ({
  sellerId: `s${i}`,
  categoryId: 'cars',
  categoryKey: 'vehicles.cars',
  attributes: { brand: 'b', series, year: 2020, km: 50_000, sunroof: true },
  priceMinor,
  placeId: 'kad',
});
const home = (placeId: string, i: number, area: number) => ({
  ...car('x', i, BigInt(area) * 1_000n),
  categoryId: 'homes',
  categoryKey: 'realEstate.housing.sale',
  attributes: { rooms: '3-1', area },
  placeId,
});
const listings = [
  car('tek', 0, 1_000n),
  ...[1, 2, 3, 4, 5].map((i) => car('cok', i, BigInt(i) * 100_000n)),
  home('uzak', 0, 100),
  ...[1, 2, 3, 4, 5].map((i) => home('kad', i, 100 + i)),
];

describe('demoGarage', () => {
  it('en çok benzeri olan araç ve ev; geçmiş bugünkü tahmine varır, son günler ileride', () => {
    const garage = demoGarage({ market: 'TR', userId: 'u', listings, places, now: NOW });
    const [first, second] = garage;
    expect(garage).toHaveLength(2);
    expect(first!.item).toMatchObject({
      categoryId: 'cars',
      attributes: { brand: 'b', series: 'cok', year: 2020, km: 50_000 },
      placeId: null,
    });
    expect(second!.item).toMatchObject({ categoryId: 'homes', placeId: 'kad' });
    expect(first!.values).toHaveLength(40);
    const last = first!.values[0]!;
    expect(last.week).toEqual(new Date('2026-12-21T00:00:00Z'));
    // Ortanca 300.000: geçen hafta ona çok yakın, en eski hafta belirgin düşük.
    expect(Number(last.medianMinor)).toBeGreaterThan(290_000);
    expect(Number(last.medianMinor)).toBeLessThan(310_000);
    expect(Number(first!.values.at(-1)!.medianMinor)).toBeLessThan(270_000);
    expect(first!.dates[0]).toMatchObject({
      kind: 'inspection',
      dueOn: new Date('2027-01-05T00:00:00Z'),
    });
  });

  it('değeri hesaplanabilen ilan yoksa garaj boş', () => {
    const few = listings.slice(0, 3);
    expect(demoGarage({ market: 'BG', userId: 'u', listings: few, places, now: NOW })).toEqual([]);
  });
});

it('writeDemoGarage: eski kaydı silip yeniden yazar', async () => {
  const table = () => ({ deleteMany: vi.fn(), create: vi.fn(), createMany: vi.fn() });
  const db = { garageItem: table(), garageValue: table(), garageDate: table() };
  const garage = demoGarage({ market: 'TR', userId: 'u', listings, places, now: NOW });
  expect(await writeDemoGarage(db as unknown as Database, garage)).toBe(2);
  expect(db.garageItem.deleteMany).toHaveBeenCalledTimes(1);
  expect(db.garageItem.create).toHaveBeenCalledTimes(2);
});

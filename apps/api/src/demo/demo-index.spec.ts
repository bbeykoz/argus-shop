import type { Database } from '../infra/database-router.js';
import { demoIndexPoints, writeDemoIndex } from './demo-index.js';

const NOW = new Date('2026-12-30T12:00:00.000Z');
const PLACES = [
  { id: 'kad', path: ['ist', 'kad'], names: [], location: null },
  { id: 'cank', path: ['ank', 'cank'], names: [], location: null },
];
const homes = (count: number, placeId: string, priceMinor: bigint, key = 'sale') =>
  Array.from({ length: count }, () => ({
    categoryKey: `realEstate.housing.${key}`,
    attributes: { area: 100 },
    priceMinor,
    placeId,
  }));
const points = (listings: ReturnType<typeof homes>) =>
  demoIndexPoints({ market: 'TR', listings, places: PLACES, now: NOW });

describe('demoIndexPoints', () => {
  it('ülke, il ve ilçe için bir yıllık geçmiş; son hafta ilanların ortancası', () => {
    const all = points([...homes(6, 'kad', 900_000_000n), ...homes(2, 'cank', 300_000_000n)]);
    expect(new Set(all.map((point) => point.scope))).toEqual(new Set(['all', 'ist', 'kad']));
    const kad = all.filter((point) => point.scope === 'kad');
    expect(kad).toHaveLength(53);
    expect(kad[0]).toEqual({
      scope: 'kad',
      kind: 'SALE',
      week: new Date('2026-12-28T00:00:00.000Z'),
      medianMinor: 9_000_000n,
      currency: 'TRY',
      count: 6,
    });
    // Bir yıl önce yaklaşık %31 daha ucuzdu.
    expect(Number(kad[52]!.medianMinor)).toBeGreaterThan(6_600_000);
    expect(Number(kad[52]!.medianMinor)).toBeLessThan(7_200_000);
  });

  it('alanı olmayan ve konut dışı ilan sayılmaz', () => {
    const noArea = homes(6, 'kad', 1n).map((home) => ({ ...home, attributes: { area: 0 } }));
    expect(points([...noArea, ...homes(6, 'kad', 1n, 'other')])).toEqual([]);
  });
});

describe('writeDemoIndex', () => {
  it('eski kayıtları silip yeniden yazar', async () => {
    const table = { deleteMany: vi.fn(), createMany: vi.fn() };
    const data = points(homes(5, 'kad', 900_000_000n));
    expect(await writeDemoIndex({ propertyIndexPoint: table } as unknown as Database, data)).toBe(
      data.length,
    );
    expect(table.deleteMany).toHaveBeenCalledTimes(1);
    expect(table.createMany).toHaveBeenCalledWith({ data });
  });
});

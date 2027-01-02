import { SKIN_EXTERIOR, SKIN_FLOAT } from '@argus/config';
import { refreshDemoListings } from './demo-refresh.js';

type Args = { where: Record<string, unknown>; data?: Record<string, unknown> };

/** Yalnızca yenilemenin kullandığı çağrılar; yazılanlar sırayla toplanır. */
function fakeDb(rows: readonly object[]) {
  const writes: [string, Args][] = [];
  const write = (name: string) => (args: Args) => writes.push([name, args]);
  const db = {
    listing: { findMany: async () => rows, update: write('listing') },
    listingVariant: { createMany: write('variants') },
    listingPhoto: { deleteMany: write('photos') },
    favorite: { updateMany: write('favorite') },
    $transaction: async () => undefined,
  };
  return { db: db as never, writes };
}

const row = (attributes: object) => ({
  id: 'a',
  title: 'Counter-Strike 2 Item',
  description: 'Counter-Strike 2 Item\nAçıklama',
  attributes,
  priceMinor: 100n,
  hasVariants: false,
  _count: { priceChanges: 0 },
});
const wanted = (attributes: Record<string, unknown>) => ({
  id: 'a',
  title: 'AK-47 | Redline (FT)',
  description: 'AK-47 | Redline (FT)\nAçıklama',
  attributes,
  priceMinor: 100n,
  placeId: null,
  delivery: ['DIGITAL' as const],
  stock: 1,
  variants: [],
});
const SKIN = { game: 'cs2', [SKIN_EXTERIOR]: 'cs2-ft', [SKIN_FLOAT]: 0.1534 };

describe('refreshDemoListings', () => {
  it('dijital ilandan yalnızca skin yenilenir; teslim türü kalır, fotoğrafı kalkar', async () => {
    const { db, writes } = fakeDb([row({ game: 'roblox', deliveryType: 'instant' })]);
    expect(await refreshDemoListings(db, [wanted({ ...SKIN, deliveryType: 'manual' })])).toBe(1);
    expect(writes.map(([name]) => name)).toEqual(['listing', 'photos']);
    expect(writes[0]![1].data).toMatchObject({
      title: 'AK-47 | Redline (FT)',
      attributes: { ...SKIN, deliveryType: 'instant' },
    });
  });

  it('öbür dijital ilana ve güncel skine dokunulmaz', async () => {
    const other = fakeDb([row({ game: 'roblox', deliveryType: 'instant' })]);
    expect(await refreshDemoListings(other.db, [wanted({ game: 'cs2' })])).toBe(0);
    const skin = wanted({ ...SKIN, deliveryType: 'manual' });
    const current = { ...row({ ...SKIN, deliveryType: 'instant' }), ...skin };
    const same = fakeDb([{ ...current, attributes: { ...SKIN, deliveryType: 'instant' } }]);
    expect(await refreshDemoListings(same.db, [skin])).toBe(0);
    expect([...other.writes, ...same.writes]).toEqual([]);
  });
});

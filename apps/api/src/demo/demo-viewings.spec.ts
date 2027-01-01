import type { Database } from '../infra/database-router.js';
import { demoViewings, writeDemoViewings } from './demo-viewings.js';

const NOW = new Date('2027-01-04T09:00:00Z');
const home = (id: string, sellerId: string, categoryKey = 'realEstate.housing.sale') => ({
  id,
  sellerId,
  categoryKey,
});
const slots = demoViewings({
  market: 'TR',
  ownerId: 'owner',
  visitorId: 'visitor',
  listings: [
    home('mine', 'owner'),
    home('a', 's1'),
    home('b', 's2'),
    home('c', 's3'),
    home('d', 's4'),
    home('car', 's1', 'vehicles.cars'),
  ],
  now: NOW,
});

it('emlak ilanlarının yarısında ileri tarihli saatler; araçta yok', () => {
  expect([...new Set(slots.map((slot) => slot.listingId))]).toEqual(['mine', 'b', 'd']);
  expect(slots.every((slot) => (slot.startsAt as Date) > NOW)).toBe(true);
  expect(new Set(slots.map((slot) => slot.id)).size).toBe(slots.length);
});

it('deneme hesabının bir aldığı, bir de ilanına alınan randevusu vardır', () => {
  expect(
    slots.filter((slot) => slot.buyerId).map((slot) => [slot.listingId, slot.buyerId]),
  ).toEqual([
    ['mine', 'visitor'],
    ['b', 'owner'],
  ]);
});

it('writeDemoViewings: yalnızca boş saatleri yeniler, örnek randevuyu yinelemez, notu şifreli yazar', async () => {
  const db = {
    viewingSlot: {
      deleteMany: vi.fn(),
      findMany: vi.fn(async () => [{ listingId: 'b' }]),
      createMany: vi.fn(async ({ data }: { data: unknown[] }) => ({ count: data.length })),
    },
    viewingPlan: { createMany: vi.fn() },
  };
  const pii = { encrypt: () => 'enc' };
  expect(await writeDemoViewings(db as unknown as Database, pii, 'TR', slots)).toBe(
    slots.length - 1,
  );
  expect(db.viewingSlot.deleteMany).toHaveBeenCalledWith({
    where: { listingId: { in: ['mine', 'b', 'd'] }, buyerId: null },
  });
  expect(db.viewingPlan.createMany).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.arrayContaining([{ listingId: 'mine', noteEnc: 'enc' }]),
    }),
  );
});

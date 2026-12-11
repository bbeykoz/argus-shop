import { memoryRouter } from '../../test/memory-db.js';
import { rejection } from '../../test/kyc-helpers.js';
import { assertListingQuota } from './listing-quota.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const VEHICLES = id(100);
const CARS = id(101);
const FASHION = id(200);
const NOW = new Date('2027-01-10T00:00:00Z');

async function setup() {
  const { dbs } = memoryRouter();
  const db = dbs.TR;
  await db.user.create({ data: { id: SELLER } });
  const category = (cid: string, key: string, path: string) =>
    db.category.create({ data: { id: cid, key, path, depth: path.split('/').length - 2 } });
  await category(VEHICLES, 'vehicles', `/${VEHICLES}/`);
  await category(CARS, 'vehicles.cars', `/${VEHICLES}/${CARS}/`);
  await category(FASHION, 'fashion', `/${FASHION}/`);
  let n = 1000;
  const listing = (categoryId: string, status: string) =>
    db.listing.create({ data: { id: id((n += 1)), sellerId: SELLER, categoryId, status } });
  const check = (categoryId: string, listingId = id(999)) =>
    assertListingQuota(db as never, 'TR', { id: listingId, sellerId: SELLER, categoryId }, NOW);
  return { db, listing, check };
}

describe('ilan kotası', () => {
  it('ücretsiz kota: yayında, incelemede ve siparişteki ilanlar sayılır; diğerleri sayılmaz', async () => {
    const s = await setup();
    await s.listing(CARS, 'ACTIVE');
    await s.listing(VEHICLES, 'PENDING_REVIEW');
    await s.listing(CARS, 'PASSIVE');
    await s.listing(CARS, 'EXPIRED');
    await s.listing(CARS, 'SOLD');
    await s.listing(FASHION, 'ACTIVE');
    await expect(s.check(CARS)).resolves.toBeUndefined();
    await s.listing(CARS, 'RESERVED');
    const error = await rejection(s.check(CARS));
    expect(error.key).toBe('listing.errors.quotaExceeded');
    expect(error.getStatus()).toBe(409);
    expect(error.details.values).toEqual({ limit: 3 });
  });

  it('ilanın kendisi sayılmaz (yenileme ve yeniden etkinleştirme)', async () => {
    const s = await setup();
    await s.listing(CARS, 'ACTIVE');
    await s.listing(CARS, 'ACTIVE');
    const own = await s.listing(CARS, 'ACTIVE');
    await expect(s.check(CARS, own.id as string)).resolves.toBeUndefined();
    await s.listing(CARS, 'ACTIVE');
    expect(await rejection(s.check(CARS, own.id as string))).toMatchObject({
      key: 'listing.errors.quotaExceeded',
    });
  });

  it('kotasız kök kategori sınırsız', async () => {
    const s = await setup();
    for (let i = 0; i < 5; i += 1) await s.listing(FASHION, 'ACTIVE');
    await expect(s.check(FASHION)).resolves.toBeUndefined();
    await expect(
      assertListingQuota(
        s.db as never,
        'TR',
        { id: id(1), sellerId: SELLER, categoryId: id(7) },
        NOW,
      ),
    ).resolves.toBeUndefined();
  });

  it('etkin plan kotayı yükseltir; biten veya iptal edilen plan yükseltmez', async () => {
    const s = await setup();
    for (let i = 0; i < 3; i += 1) await s.listing(CARS, 'ACTIVE');
    const sub = await s.db.storeSubscription.create({
      data: {
        userId: SELLER,
        plan: 'gallery',
        startsAt: NOW,
        endsAt: new Date(NOW.getTime() + 86_400_000),
        renewMonths: 1,
      },
    });
    await expect(s.check(CARS)).resolves.toBeUndefined();
    sub.cancelledAt = NOW;
    s.db.storeSubscription.rows[0]!.cancelledAt = NOW;
    expect(await rejection(s.check(CARS))).toMatchObject({ key: 'listing.errors.quotaExceeded' });
    s.db.storeSubscription.rows[0]!.cancelledAt = null;
    s.db.storeSubscription.rows[0]!.endsAt = NOW;
    expect(await rejection(s.check(CARS))).toMatchObject({ key: 'listing.errors.quotaExceeded' });
  });
});

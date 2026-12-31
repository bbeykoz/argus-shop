import { applyMarketOverrides } from '@argus/config';
import { encodeId } from '@argus/types';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { HolidayService } from './holiday.service.js';

const SELLER = '0193a5b2-7c1e-7f00-8a00-000000000001';
const META = { ip: '203.0.113.5', userAgent: 'test' };
const NOW = new Date('2027-01-10T09:00:00Z');
const later = (days: number) => new Date(NOW.getTime() + days * 86_400_000);
const auth: AuthUser = {
  userId: SELLER,
  publicId: encodeId('TR', SELLER),
  market: 'TR',
  sessionId: SELLER,
};

async function setup() {
  const { dbs, router } = memoryRouter();
  const db = dbs.TR;
  await db.user.create({ data: { id: SELLER, emailHash: 'satici', status: 'ACTIVE' } });
  const audit = { record: vi.fn(async () => undefined) };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const service = new HolidayService(
    router as unknown as DatabaseRouter,
    audit as never,
    notifications as never,
  );
  const row = () => db.user.findUniqueOrThrow({ where: { id: SELLER } });
  return { db, service, audit, notifications, row };
}

afterEach(() => applyMarketOverrides('TR', {}));

describe('tatil modu', () => {
  it('başlar: dönüş anı yazılır, ilan ve bekleyen sipariş sayılır', async () => {
    const { db, service, audit, row } = await setup();
    for (const status of ['ACTIVE', 'ACTIVE', 'DRAFT']) {
      await db.listing.create({ data: { sellerId: SELLER, title: 'İlan', status } });
    }
    expect(await service.get(auth, NOW)).toEqual({
      enabled: true,
      until: null,
      returnDay: null,
      min: '2027-01-11',
      max: '2027-03-11',
      listings: 2,
      openOrders: 0,
    });
    expect(await service.start(auth, '2027-01-17', META, NOW)).toMatchObject({
      until: '2027-01-16T21:00:00.000Z',
      returnDay: '2027-01-17',
    });
    expect((await row()).awaySince).toEqual(NOW);
    expect(audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({
        action: 'profile.holiday_changed',
        metadata: { until: '2027-01-17' },
      }),
    );
  });

  it('gün değişince tatilin başı kalır; biten tatilden sonra yeniden başlar', async () => {
    const { service, row } = await setup();
    await service.start(auth, '2027-01-17', META, NOW);
    await service.start(auth, '2027-01-20', META, later(2));
    expect((await row()).awaySince).toEqual(NOW);
    await service.start(auth, '2027-02-20', META, later(20));
    expect((await row()).awaySince).toEqual(later(20));
  });

  it('erken dönüş: tatil o an biter; tatilde olmayan için kayıt yazılmaz', async () => {
    const { service, audit, row } = await setup();
    await service.stop(auth, META, NOW);
    expect(audit.record).not.toHaveBeenCalled();
    await service.start(auth, '2027-01-17', META, NOW);
    expect((await service.stop(auth, META, later(1))).until).toBeNull();
    expect((await row()).awayUntil).toEqual(later(1));
    expect(audit.record).toHaveBeenLastCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({ metadata: { until: null } }),
    );
  });

  it('aralık dışındaki gün 400; kapalı marketin satıcısı 403', async () => {
    const { service, row } = await setup();
    expect(await rejection(service.start(auth, '2027-01-10', META, NOW))).toMatchObject({
      key: 'profile.errors.holidayDay',
      status: 400,
    });
    applyMarketOverrides('TR', { sellerHoliday: { enabled: false } });
    expect(await rejection(service.start(auth, '2027-01-17', META, NOW))).toMatchObject({
      key: 'profile.errors.holidayDisabled',
      status: 403,
    });
    expect((await row()).awayUntil).toBeNull();
  });
});

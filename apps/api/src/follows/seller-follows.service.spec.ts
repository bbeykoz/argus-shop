import type { AuthUser } from '../auth/auth.types.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { ListingsService } from '../listings/listings.service.js';
import type { UsersService } from '../users/users.service.js';
import { SellerFollowController, MyFollowsController } from './follows.controller.js';
import { FOLLOWED_SELLERS_MAX, SellerFollowsService } from './seller-follows.service.js';

const ME = '0193a5b2-7c1e-7f00-8a00-000000000001';
const SELLER = '0193a5b2-7c1e-7f00-8a00-000000000002';
const auth = { market: 'TR', userId: ME } as AuthUser;

function setup(options: { status?: string | null; following?: number; row?: boolean } = {}) {
  const db = {
    user: {
      findUnique: vi.fn(async () =>
        options.status === null ? null : { status: options.status ?? 'ACTIVE' },
      ),
    },
    sellerFollow: {
      count: vi.fn(async () => options.following ?? 0),
      upsert: vi.fn(async () => ({})),
      deleteMany: vi.fn(async () => ({ count: 1 })),
      findUnique: vi.fn(async () => (options.row ? { userId: ME } : null)),
      findMany: vi.fn(async () => [
        {
          sellerId: SELLER,
          createdAt: new Date('2026-12-28T10:00:00.000Z'),
          seller: {
            status: 'ACTIVE',
            profile: { displayName: 'Ayşe', avatarKey: 'a' },
            _count: { listings: 3 },
          },
        },
        {
          sellerId: ME,
          createdAt: new Date('2026-12-27T10:00:00.000Z'),
          seller: { status: 'DELETED', profile: null, _count: { listings: 0 } },
        },
      ]),
    },
    listing: { findMany: vi.fn(async () => [{ id: 'l1' }]) },
    $queryRaw: vi.fn(async () => [{ id: 'l1' }]),
  };
  const service = new SellerFollowsService(
    { db: () => db } as unknown as DatabaseRouter,
    {
      avatarUrl: async (key?: string | null) => (key ? `https://cdn/${key}` : null),
    } as unknown as UsersService,
    { cards: vi.fn(async (_m, _l, rows) => rows) } as unknown as ListingsService,
  );
  return { service, db };
}

describe('SellerFollowsService', () => {
  it('takip idempotenttir; bırakma satıcının durumuna bakmaz', async () => {
    const { service, db } = setup();
    const controller = new SellerFollowController(service);
    await controller.follow(auth, `tr_${SELLER}`);
    expect(db.sellerFollow.upsert).toHaveBeenCalledWith({
      where: { userId_sellerId: { userId: ME, sellerId: SELLER } },
      create: { userId: ME, sellerId: SELLER },
      update: {},
    });
    await controller.unfollow(auth, `tr_${SELLER}`);
    expect(db.sellerFollow.deleteMany).toHaveBeenCalledWith({
      where: { userId: ME, sellerId: SELLER },
    });
    expect(db.user.findUnique).toHaveBeenCalledTimes(1);
  });

  it('kendisi 400; başka market, bozuk kimlik ve kapalı hesap 404; sınır dolunca 409', async () => {
    const { service } = setup();
    await expect(service.follow(auth, `tr_${ME}`)).rejects.toMatchObject({
      key: 'profile.errors.ownFollow',
    });
    for (const id of [`bg_${SELLER}`, 'x']) {
      await expect(service.follow(auth, id)).rejects.toMatchObject({ status: 404 });
    }
    for (const status of [null, 'SUSPENDED']) {
      await expect(setup({ status }).service.follow(auth, `tr_${SELLER}`)).rejects.toMatchObject({
        status: 404,
      });
    }
    const full = setup({ following: FOLLOWED_SELLERS_MAX });
    await expect(full.service.follow(auth, `tr_${SELLER}`)).rejects.toMatchObject({
      key: 'profile.errors.followLimit',
      status: 409,
    });
    expect(full.db.sellerFollow.upsert).not.toHaveBeenCalled();
  });

  it('durum: başka markette istek atmadan hayır', async () => {
    const { service, db } = setup({ row: true });
    const controller = new SellerFollowController(service);
    expect(await controller.status(auth, `tr_${SELLER}`)).toEqual({ following: true });
    expect(await controller.status(auth, `bg_${SELLER}`)).toEqual({ following: false });
    expect(db.sellerFollow.findUnique).toHaveBeenCalledTimes(1);
    expect(await setup().service.status(auth, `tr_${SELLER}`)).toEqual({ following: false });
  });

  it('listem: kapanan hesap pasif kalır; akış kart olarak döner', async () => {
    const { service } = setup();
    const controller = new MyFollowsController(service);
    expect((await controller.sellers(auth)).items).toEqual([
      {
        id: `tr_${SELLER}`,
        name: 'Ayşe',
        avatarUrl: 'https://cdn/a',
        listingCount: 3,
        followedAt: '2026-12-28T10:00:00.000Z',
        active: true,
      },
      expect.objectContaining({ name: '', avatarUrl: null, active: false }),
    ]);
    expect(await controller.listings(auth, { locale: 'tr' } as never)).toEqual({
      items: [{ id: 'l1' }],
    });
  });
});

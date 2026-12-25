import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { StoresService, VISIBLE_STATUSES } from './stores.service.js';

/** Takip listesinde en fazla gösterilen mağaza. */
export const FOLLOWED_STORES_MAX = 200;

/**
 * Mağaza takibi (giydirme d1, ADR-0099). Takip ve bırakma idempotent. Yalnızca etkin abonelikli,
 * görünür mağaza takip edilir; kendi mağazası edilemez. Bırakma mağazanın durumuna bakmaz.
 */
@Injectable()
export class StoreFollowsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly stores: StoresService,
  ) {}

  async follow(auth: AuthUser, slug: string): Promise<void> {
    const { store } = await this.stores.visible(auth.market, slug);
    if (store.userId === auth.userId) {
      throw new AppException('profile.errors.storeOwnFollow', HttpStatus.BAD_REQUEST);
    }
    await this.databases.db(auth.market).storeFollow.upsert({
      where: { userId_storeUserId: { userId: auth.userId, storeUserId: store.userId } },
      create: { userId: auth.userId, storeUserId: store.userId },
      update: {},
    });
  }

  async unfollow(auth: AuthUser, slug: string): Promise<void> {
    const db = this.databases.db(auth.market);
    const store = await db.store.findUnique({ where: { slug }, select: { userId: true } });
    if (!store) return;
    await db.storeFollow.deleteMany({ where: { userId: auth.userId, storeUserId: store.userId } });
  }

  async status(auth: AuthUser, slug: string): Promise<{ following: boolean }> {
    const db = this.databases.db(auth.market);
    const store = await db.store.findUnique({ where: { slug }, select: { userId: true } });
    if (!store) return { following: false };
    const row = await db.storeFollow.findUnique({
      where: { userId_storeUserId: { userId: auth.userId, storeUserId: store.userId } },
      select: { userId: true },
    });
    return { following: row !== null };
  }

  /**
   * Takip edilen mağazalar, en yeni takip önce. Aboneliği biten ya da gizlenen mağaza listede
   * kalır (`active: false`): sayfası açılmaz ama takip bırakılabilir.
   */
  async mine(auth: AuthUser, now = new Date()) {
    const rows = await this.databases.db(auth.market).storeFollow.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      take: FOLLOWED_STORES_MAX,
      select: {
        createdAt: true,
        store: {
          select: {
            slug: true,
            name: true,
            logoKey: true,
            user: {
              select: {
                status: true,
                storeSubscriptions: {
                  where: { cancelledAt: null, endsAt: { gt: now } },
                  select: { id: true },
                  take: 1,
                },
              },
            },
          },
        },
      },
    });
    return {
      items: await Promise.all(
        rows.map(async ({ store, createdAt }) => ({
          slug: store.slug,
          name: store.name,
          logoUrl: await this.stores.logoUrl(store),
          followedAt: createdAt.toISOString(),
          active:
            VISIBLE_STATUSES.includes(store.user.status) &&
            store.user.storeSubscriptions.length > 0,
        })),
      ),
    };
  }
}

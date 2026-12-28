import { decodeId, encodeId, type Locale } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ListingsService } from '../listings/listings.service.js';
import { VISIBLE_STATUSES } from '../stores/stores.service.js';
import { UsersService } from '../users/users.service.js';

/** Bir kullanıcının takip edebileceği en fazla satıcı. */
export const FOLLOWED_SELLERS_MAX = 200;
/** Akıştaki ilan sayısı; bir satıcı akışı doldurmasın diye satıcı başına sınır. */
export const FEED_SIZE = 24;
export const FEED_PER_SELLER = 4;

const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * Satıcı takibi (rakip farkı 5, ADR-0133): mağazası olmayan satıcı da takip edilir. Takip ve bırakma
 * idempotent. Satıcı yalnızca takipçi sayısını görür, kimler olduğunu görmez.
 */
@Injectable()
export class SellerFollowsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly users: UsersService,
    private readonly listings: ListingsService,
  ) {}

  /** Yalnızca kendi marketinin satıcısı takip edilir (güvenli alışveriş de market içindedir). */
  private sellerOf(auth: AuthUser, publicId: string): string {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    return decoded.uuid;
  }

  async follow(auth: AuthUser, publicId: string): Promise<void> {
    const sellerId = this.sellerOf(auth, publicId);
    if (sellerId === auth.userId) {
      throw new AppException('profile.errors.ownFollow', HttpStatus.BAD_REQUEST);
    }
    const db = this.databases.db(auth.market);
    const [seller, following] = await Promise.all([
      db.user.findUnique({ where: { id: sellerId }, select: { status: true } }),
      db.sellerFollow.count({ where: { userId: auth.userId, sellerId: { not: sellerId } } }),
    ]);
    if (!seller || !VISIBLE_STATUSES.includes(seller.status)) throw notFound();
    if (following >= FOLLOWED_SELLERS_MAX) {
      throw new AppException('profile.errors.followLimit', HttpStatus.CONFLICT, {
        values: { max: FOLLOWED_SELLERS_MAX },
      });
    }
    await db.sellerFollow.upsert({
      where: { userId_sellerId: { userId: auth.userId, sellerId } },
      create: { userId: auth.userId, sellerId },
      update: {},
    });
  }

  /** Hesabı kapanan satıcı da bırakılabilir. */
  async unfollow(auth: AuthUser, publicId: string): Promise<void> {
    const sellerId = this.sellerOf(auth, publicId);
    await this.databases
      .db(auth.market)
      .sellerFollow.deleteMany({ where: { userId: auth.userId, sellerId } });
  }

  async status(auth: AuthUser, publicId: string): Promise<{ following: boolean }> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market) return { following: false };
    const row = await this.databases.db(auth.market).sellerFollow.findUnique({
      where: { userId_sellerId: { userId: auth.userId, sellerId: decoded.uuid } },
      select: { userId: true },
    });
    return { following: row !== null };
  }

  /** Takip ettiğim satıcılar, en yeni takip önce. Hesabı kapalı satıcı `active: false` ile kalır. */
  async mine(auth: AuthUser) {
    const rows = await this.databases.db(auth.market).sellerFollow.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      take: FOLLOWED_SELLERS_MAX,
      select: {
        sellerId: true,
        createdAt: true,
        seller: {
          select: {
            status: true,
            profile: { select: { displayName: true, avatarKey: true } },
            _count: { select: { listings: { where: { status: 'ACTIVE' } } } },
          },
        },
      },
    });
    return {
      items: await Promise.all(
        rows.map(async ({ sellerId, createdAt, seller }) => ({
          id: encodeId(auth.market, sellerId),
          name: seller.profile?.displayName ?? '',
          avatarUrl: await this.users.avatarUrl(seller.profile?.avatarKey),
          listingCount: seller._count.listings,
          followedAt: createdAt.toISOString(),
          active: VISIBLE_STATUSES.includes(seller.status),
        })),
      ),
    };
  }

  /**
   * Takip edilen satıcı ve mağazaların en yeni ilanları. Engelleme varsa (iki yönde) ilan gelmez;
   * aboneliği biten mağazanın ilanı da gelmez.
   */
  async feed(auth: AuthUser, locale: Locale, now = new Date()) {
    const db = this.databases.db(auth.market);
    const found = await db.$queryRaw<{ id: string }[]>`
      SELECT x."id" FROM (
        SELECT l."id", l."publishedAt",
          row_number() OVER (
            PARTITION BY l."sellerId" ORDER BY l."publishedAt" DESC, l."id" DESC
          ) AS "rank"
        FROM "Listing" l
        JOIN "User" owner ON owner."id" = l."sellerId"
        WHERE l."status" = 'ACTIVE' AND owner."status" IN ('ACTIVE', 'RESTRICTED')
          AND l."sellerId" IN (
            SELECT f."sellerId" FROM "SellerFollow" f WHERE f."userId" = ${auth.userId}::uuid
            UNION
            SELECT s."storeUserId" FROM "StoreFollow" s
            WHERE s."userId" = ${auth.userId}::uuid AND EXISTS (
              SELECT 1 FROM "StoreSubscription" sub
              WHERE sub."userId" = s."storeUserId" AND sub."cancelledAt" IS NULL
                AND sub."endsAt" > ${now}
            )
          )
          AND NOT EXISTS (
            SELECT 1 FROM "UserBlock" b
            WHERE (b."blockerId" = ${auth.userId}::uuid AND b."blockedId" = l."sellerId")
              OR (b."blockerId" = l."sellerId" AND b."blockedId" = ${auth.userId}::uuid)
          )
      ) x
      WHERE x."rank" <= ${FEED_PER_SELLER}
      ORDER BY x."publishedAt" DESC, x."id" DESC
      LIMIT ${FEED_SIZE}`;
    const rows = await db.listing.findMany({
      where: { id: { in: found.map((row) => row.id) } },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
    });
    return { items: await this.listings.cards(auth.market, locale, rows) };
  }
}

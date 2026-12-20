import { decodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { UsersService, type UserSummary } from '../users/users.service.js';
import type { Party } from './conversation-access.js';

/** Bir kullanıcının engelleyebileceği en fazla kişi. */
export const MAX_BLOCKS = 500;

const userNotFound = () => new AppException('messaging.errors.userNotFound', HttpStatus.NOT_FOUND);

/**
 * Kullanıcı engelleme (ADR-0024). Kayıt engelleyenin marketinde durur; engellenen başka
 * marketten olabilir. Engel iki yönde de ileti ve teklifi durdurur; eski iletiler görünür kalır.
 */
@Injectable()
export class BlocksService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly users: UsersService,
  ) {}

  async block(auth: AuthUser, publicId: string): Promise<void> {
    const target = decodeId(publicId);
    if (!target) throw userNotFound();
    if (target.market === auth.market && target.uuid === auth.userId) {
      throw new AppException('messaging.errors.blockSelf', HttpStatus.BAD_REQUEST);
    }
    const exists = await this.databases
      .db(target.market)
      .user.findUnique({ where: { id: target.uuid }, select: { id: true } });
    if (!exists) throw userNotFound();
    const db = this.databases.db(auth.market);
    const key = { blockerId: auth.userId, blockedMarket: target.market, blockedId: target.uuid };
    if (await db.userBlock.findFirst({ where: key, select: { id: true } })) return;
    if ((await db.userBlock.count({ where: { blockerId: auth.userId } })) >= MAX_BLOCKS) {
      throw new AppException('messaging.errors.tooManyBlocks', HttpStatus.CONFLICT);
    }
    try {
      await db.userBlock.create({ data: key });
    } catch (error) {
      // Eş zamanlı ikinci istek: zaten engelli.
      if ((error as { code?: unknown } | null)?.code !== 'P2002') throw error;
    }
  }

  async unblock(auth: AuthUser, publicId: string): Promise<void> {
    const target = decodeId(publicId);
    if (!target) throw userNotFound();
    await this.databases.db(auth.market).userBlock.deleteMany({
      where: { blockerId: auth.userId, blockedMarket: target.market, blockedId: target.uuid },
    });
  }

  /** Engellediklerim: herkese açık profil özetiyle (silinmiş hesap adsız). */
  async list(auth: AuthUser) {
    const rows = await this.databases.db(auth.market).userBlock.findMany({
      where: { blockerId: auth.userId },
      orderBy: { createdAt: 'desc' },
    });
    const users = await this.profiles(
      rows.map((row) => ({ market: row.blockedMarket as Market, userId: row.blockedId })),
    );
    return rows.map((row, i) => ({ user: users[i]!, createdAt: row.createdAt.toISOString() }));
  }

  /** `a` ile `b` arasında herhangi bir yönde engel var mı. */
  async between(a: Party, b: Party): Promise<{ byA: boolean; byB: boolean }> {
    const [byA, byB] = await Promise.all([this.blocks(a, b), this.blocks(b, a)]);
    return { byA, byB };
  }

  private async blocks(blocker: Party, blocked: Party): Promise<boolean> {
    const row = await this.databases.db(blocker.market).userBlock.findFirst({
      where: {
        blockerId: blocker.userId,
        blockedMarket: blocked.market,
        blockedId: blocked.userId,
      },
      select: { id: true },
    });
    return row !== null;
  }

  /** Karşı tarafın profil özeti; hesap silinmiş veya askıdaysa yalnızca kimlik. */
  async profile(party: Party): Promise<UserSummary> {
    const [summary] = await this.users.summaries([party]);
    return summary!;
  }

  /** Birden çok tarafın özeti, aynı sırada (gelen kutusu: market başına tek sorgu). */
  profiles(parties: readonly Party[]): Promise<UserSummary[]> {
    return this.users.summaries(parties);
  }
}
